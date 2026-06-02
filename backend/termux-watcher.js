/**
 * termux-watcher.js
 * Run on Android phone using Termux.
 * Watches WhatsApp folder → sends new files to PC automatically.
 *
 * ═══════════════════════════════════════════════════════
 * SETUP (run once in Termux):
 *   pkg update -y && pkg upgrade -y
 *   pkg install nodejs -y
 *   termux-setup-storage       ← tap Allow when asked
 *   npm install chokidar axios form-data
 *
 * COPY TO PHONE:
 *   Send file to yourself on WhatsApp → download → then:
 *   cp /sdcard/Download/termux-watcher.js ~/termux-watcher.js
 *
 * FIND YOUR PC IP:
 *   PC → CMD → ipconfig → IPv4 Address (e.g. 192.168.1.34)
 *
 * EDIT SERVER URL:
 *   nano ~/termux-watcher.js
 *   Change 192.168.1.34 to your actual PC IP
 *   Ctrl+X → Y → Enter to save
 *
 * RUN:
 *   node ~/termux-watcher.js
 *
 * RUN IN BACKGROUND (keeps running when Termux closed):
 *   nohup node ~/termux-watcher.js &
 * ═══════════════════════════════════════════════════════
 */

const chokidar = require('chokidar');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');

// ── CHANGE THIS TO YOUR PC IP ─────────────────────────────────────────────────
const SERVER_URL = 'http://192.168.1.34:3001';

const ALLOWED_EXTS = ['.pdf', '.docx', '.doc', '.pptx', '.ppt', '.xlsx', '.xls', '.jpg', '.jpeg', '.png', '.txt'];

const WA_PATHS = [
    '/sdcard/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents',
    '/sdcard/WhatsApp/Media/WhatsApp Documents',
    '/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents',
    '/storage/emulated/0/WhatsApp/Media/WhatsApp Documents',
];

const sentFiles = new Set();

function getValidPaths() {
    return WA_PATHS.filter(p => { try { return fs.existsSync(p); } catch { return false; } });
}

async function pingServer() {
    try {
        const r = await axios.get(`${SERVER_URL}/termux/ping`, { timeout: 5000 });
        return r.data.alive === true;
    } catch { return false; }
}

async function uploadFile(filePath) {
    const filename = path.basename(filePath);
    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_EXTS.includes(ext)) return;
    if (sentFiles.has(filename)) return;
    if (filename.startsWith('.')) return;
    if (filename.startsWith('~')) return;

    sentFiles.add(filename);
    console.log(`\n📤 New file: ${filename}`);

    try {
        const form = new FormData();
        form.append('file', fs.createReadStream(filePath), filename);
        const res = await axios.post(`${SERVER_URL}/termux/upload`, form, {
            headers: form.getHeaders(), timeout: 60000,
            maxContentLength: Infinity, maxBodyLength: Infinity,
        });
        if (res.data.matched) {
            console.log(`  ✅ Saved to subject: ${res.data.subject}`);
        } else {
            console.log(`  ⚠️  No match → check Unmatched tab in dashboard`);
        }
    } catch (err) {
        sentFiles.delete(filename);
        if (err.code === 'ECONNREFUSED' || err.code === 'ETIMEDOUT') {
            console.error(`  ❌ Cannot reach ${SERVER_URL}`);
            console.error(`     → Make sure START.bat is running on PC`);
            console.error(`     → Phone and PC must be on same WiFi`);
            console.error(`     → Run on PC (as Admin): netsh advfirewall firewall add rule name="WhatsApp AutoSave" dir=in action=allow protocol=TCP localport=3001`);
        } else {
            console.error(`  ❌ Error: ${err.message}`);
        }
    }
}

async function start() {
    console.log('\n' + '═'.repeat(50));
    console.log('  📱 WhatsApp AutoSave — Termux Watcher');
    console.log('═'.repeat(50));
    console.log(`  🌐 Server : ${SERVER_URL}`);

    const validPaths = getValidPaths();
    if (!validPaths.length) {
        console.error('\n❌ WhatsApp folder not found!');
        console.error('   Run: termux-setup-storage  then tap Allow');
        process.exit(1);
    }

    console.log(`  📂 Watching ${validPaths.length} folder(s):`);
    validPaths.forEach(p => console.log(`    ✅ ${p}`));

    console.log('\n  🔍 Checking PC server...');
    const alive = await pingServer();
    console.log(alive ? '  ✅ Server reachable!' : '  ⚠️  Server not reachable — will retry on each file');

    console.log('\n  ⏳ Watching for new WhatsApp files...\n');

    const watcher = chokidar.watch(validPaths, {
        persistent: true, ignoreInitial: true, recursive: true,
        usePolling: true, interval: 2000,
        awaitWriteFinish: { stabilityThreshold: 3000, pollInterval: 500 }
    });

    watcher.on('add', fp => uploadFile(fp));
    watcher.on('error', err => console.error('Watch error:', err.message));
    setInterval(() => process.stdout.write('.'), 30000);
}

start();