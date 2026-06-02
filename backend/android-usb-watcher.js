/**
 * universal-watcher.js
 * Supports ALL connection methods:
 * 1. USB + ADB
 * 2. ADB over WiFi (wireless)
 * 3. Termux (phone sends files to server)
 * Auto-detects which method is available and uses it.
 */

require('dotenv').config();
const { exec, execSync } = require('child_process');
const path     = require('path');
const fs       = require('fs-extra');
const mongoose = require('mongoose');
const os       = require('os');
const express  = require('express');
const multer   = require('multer');
const { Subject, File } = require('./models');
const { matchSubject }  = require('./matcher');

const SAVE_FOLDER    = process.env.SAVE_FOLDER || path.join(__dirname, 'saved_files');
const MIRROR_FOLDER  = path.join(os.tmpdir(), 'whatsapp_adb_mirror');
const SYNC_INTERVAL  = 6000;
const ALLOWED_EXTS   = ['.pdf','.docx','.doc','.pptx','.ppt','.xlsx','.xls','.jpg','.jpeg','.png','.txt'];
const TERMUX_PORT    = process.env.TERMUX_PORT || 3001;

const WHATSAPP_PATHS = [
  '/sdcard/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents',
  '/sdcard/WhatsApp/Media/WhatsApp Documents',
  '/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents',
];

const processedFiles = new Set();
let   whatsappPath   = null;
let   syncRunning    = false;
let   activeMethod   = null; // 'usb', 'wifi', 'termux', 'none'

// ── MongoDB ───────────────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/whatsapp_autosave')
  .then(async () => {
    console.log('✅ MongoDB connected');
    const saved = await File.find({ source: 'whatsapp_watch' }).select('originalName');
    saved.forEach(f => processedFiles.add(f.originalName));
    console.log(`   ℹ️  ${processedFiles.size} files already in DB (will skip duplicates)`);
  })
  .catch(err => { console.error('❌ MongoDB:', err.message); process.exit(1); });

// ══════════════════════════════════════════════════════════════════════════════
// SHARED: Process & save file
// ══════════════════════════════════════════════════════════════════════════════
async function processAndSave(localPath, filename, source) {
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_EXTS.includes(ext)) return null;
  if (processedFiles.has(filename)) {
    console.log(`  ℹ️  Already saved: ${filename}`);
    return null;
  }
  processedFiles.add(filename);

  try {
    const subjects = await Subject.find();
    if (!subjects.length) {
      console.log('  ⚠️  No subjects in DB! Add subjects in the dashboard first.');
      return null;
    }

    const result = matchSubject(filename, subjects);
    const stat   = fs.statSync(localPath);
    let savedPath, status;
    let subjectShort = null, subjectFull = null, subjectId = null;

    if (result.matched) {
      const dir = path.join(SAVE_FOLDER, result.subject.short);
      await fs.ensureDir(dir);
      savedPath = path.join(dir, filename);
      if (fs.existsSync(savedPath)) {
        savedPath = path.join(dir, `${path.basename(filename, ext)}_${Date.now()}${ext}`);
      }
      await fs.copy(localPath, savedPath);
      status       = 'auto_saved';
      subjectShort = result.subject.short;
      subjectFull  = result.subject.full;
      subjectId    = result.subject._id;
      await Subject.findByIdAndUpdate(result.subject._id, { $inc: { fileCount: 1 } });
      console.log(`  ✅ [${source}] ${result.subject.short} — "${result.keyword}" (${result.confidence}%)`);
      console.log(`  💾 ${savedPath}`);
    } else {
      const dir = path.join(SAVE_FOLDER, '_unmatched');
      await fs.ensureDir(dir);
      savedPath = path.join(dir, filename);
      await fs.copy(localPath, savedPath);
      status = 'unmatched';
      console.log(`  ⚠️  [${source}] No match → _unmatched/`);
    }

    const record = new File({
      originalName: filename, savedName: path.basename(savedPath),
      subjectId, subjectShort, subjectFull,
      matchScore: result.score || 0, matchedKeyword: result.keyword || '',
      filePath: savedPath, fileType: ext.replace('.', '').toUpperCase(),
      fileSize: stat.size, status, source: 'whatsapp_watch'
    });
    await record.save();
    console.log(`  📝 MongoDB: ${record._id}`);
    return record;
  } catch (err) {
    processedFiles.delete(filename);
    console.error(`  ❌ Error:`, err.message);
    return null;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// METHOD 1 & 2: ADB (USB or WiFi)
// ══════════════════════════════════════════════════════════════════════════════
function adbAvailable() {
  try { execSync('adb version', { stdio: 'pipe' }); return true; } catch { return false; }
}

function adbDeviceConnected() {
  try {
    const out   = execSync('adb devices', { encoding: 'utf8' });
    const lines = out.trim().split('\n').slice(1).filter(l => l.trim());
    return lines.some(l => l.includes('\tdevice'));
  } catch { return false; }
}

function adbFindWhatsAppPath() {
  for (const p of WHATSAPP_PATHS) {
    try {
      const r = execSync(`adb shell ls "${p}"`, { encoding: 'utf8', stdio: 'pipe' });
      if (r && !r.includes('No such file')) return p;
    } catch { }
  }
  return null;
}

function adbListFiles(remotePath) {
  try {
    const out = execSync(`adb shell ls "${remotePath}"`, { encoding: 'utf8', stdio: 'pipe' });
    return out.trim().split('\n')
      .map(f => f.trim())
      .filter(f => f && ALLOWED_EXTS.includes(path.extname(f).toLowerCase()));
  } catch { return []; }
}

function adbPullFile(remotePath, localPath) {
  return new Promise((resolve, reject) => {
    exec(`adb pull "${remotePath}" "${localPath}"`, { windowsHide: true }, (err) => {
      err ? reject(err) : resolve();
    });
  });
}

async function adbSync() {
  if (syncRunning) return;
  syncRunning = true;
  try {
    if (!adbDeviceConnected()) {
      if (activeMethod === 'usb' || activeMethod === 'wifi') {
        console.log('\n  📵 ADB device disconnected — waiting...');
        activeMethod = null;
      }
      syncRunning = false;
      return;
    }

    if (!whatsappPath) {
      whatsappPath = adbFindWhatsAppPath();
      if (!whatsappPath) { syncRunning = false; return; }
      console.log(`\n  📂 WhatsApp path: ${whatsappPath}`);
    }

    const files    = adbListFiles(whatsappPath);
    const newFiles = files.filter(f => !processedFiles.has(f));

    if (newFiles.length) {
      console.log(`\n📥 ${newFiles.length} new file(s) via ${activeMethod?.toUpperCase() || 'ADB'}:`);
      await fs.ensureDir(MIRROR_FOLDER);
      for (const filename of newFiles) {
        processedFiles.add(filename);
        const local = path.join(MIRROR_FOLDER, filename);
        console.log(`\n  ⬇️  ${filename}`);
        try {
          await adbPullFile(`${whatsappPath}/${filename}`, local);
          await processAndSave(local, filename, activeMethod || 'adb');
        } catch (err) {
          console.error(`  ❌ Pull failed: ${err.message}`);
          processedFiles.delete(filename);
        }
      }
    } else {
      process.stdout.write('.');
    }
  } catch (err) {
    console.error('\n❌ ADB sync error:', err.message);
  }
  syncRunning = false;
}

// ══════════════════════════════════════════════════════════════════════════════
// METHOD 3: Termux receiver (HTTP endpoint on PC, Termux posts files to it)
// ══════════════════════════════════════════════════════════════════════════════
function startTermuxReceiver() {
  const app     = express();
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      fs.ensureDirSync(MIRROR_FOLDER);
      cb(null, MIRROR_FOLDER);
    },
    filename: (req, file, cb) => cb(null, file.originalname)
  });
  const upload = multer({ storage });

  // Termux posts files here
  app.post('/termux/upload', upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file' });
    console.log(`\n📱 [Termux] Received: ${req.file.originalname}`);
    const record = await processAndSave(req.file.path, req.file.originalname, 'termux');
    res.json({ success: true, matched: !!record?.subjectShort, subject: record?.subjectShort || null });
  });

  // Termux checks server is alive
  app.get('/termux/ping', (req, res) => {
    res.json({ alive: true, time: new Date().toISOString() });
  });

  app.listen(TERMUX_PORT, '0.0.0.0', () => {
    console.log(`\n  📡 Termux receiver listening on port ${TERMUX_PORT}`);
    console.log(`  📲 On your phone (Termux), set SERVER_URL=http://<your-pc-ip>:${TERMUX_PORT}`);
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// AUTO-DETECT: which method to use
// ══════════════════════════════════════════════════════════════════════════════
function detectMethod() {
  if (!adbAvailable()) return 'none';
  if (adbDeviceConnected()) {
    // Check if USB or WiFi by looking at device identifier
    try {
      const out = execSync('adb devices', { encoding: 'utf8' });
      const lines = out.trim().split('\n').slice(1).filter(l => l.includes('\tdevice'));
      // WiFi ADB devices show as IP:port, USB shows as serial number
      const isWifi = lines.some(l => /\d+\.\d+\.\d+\.\d+:\d+/.test(l));
      return isWifi ? 'wifi' : 'usb';
    } catch { return 'usb'; }
  }
  return 'none';
}

// ══════════════════════════════════════════════════════════════════════════════
// STARTUP
// ══════════════════════════════════════════════════════════════════════════════
async function start() {
  console.log('\n' + '═'.repeat(60));
  console.log('  📱 WhatsApp AutoSave — Universal Watcher');
  console.log('  Supports: USB · ADB WiFi · Termux');
  console.log('═'.repeat(60));

  await fs.ensureDir(MIRROR_FOLDER);
  await fs.ensureDir(SAVE_FOLDER);

  // Always start Termux receiver so phone can send files anytime
  startTermuxReceiver();

  // ADB loop — auto-detects USB or WiFi
  if (adbAvailable()) {
    console.log('  ✅ ADB found — USB & WiFi methods available');
    setInterval(async () => {
      const method = detectMethod();
      if (method !== 'none' && method !== activeMethod) {
        console.log(`\n  🔗 Connected via ${method.toUpperCase()}`);
        activeMethod  = method;
        whatsappPath  = null; // re-detect path on new connection
      }
      if (method !== 'none') await adbSync();
      else if (activeMethod) {
        activeMethod = null;
        process.stdout.write('⏳');
      }
    }, SYNC_INTERVAL);
  } else {
    console.log('  ⚠️  ADB not found — USB/WiFi methods disabled');
    console.log('  📲 Termux method still works — see setup below');
  }

  console.log('\n' + '═'.repeat(60));
  console.log('  🚀 All listeners active! Waiting for files...');
  console.log('═'.repeat(60) + '\n');
}

process.on('SIGINT', () => {
  console.log('\n\n👋 Watcher stopped.');
  mongoose.disconnect();
  process.exit(0);
});

start();