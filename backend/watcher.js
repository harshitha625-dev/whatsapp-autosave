require('dotenv').config();
const chokidar = require('chokidar');
const path = require('path');
const fs = require('fs-extra');
const mongoose = require('mongoose');
const { Subject, File } = require('./models');
const { matchSubject } = require('./matcher');
const connectDB = require('./db');

const WATCH_FOLDER = process.env.WATCH_FOLDER || path.join(__dirname, 'whatsapp_media');
const SAVE_DIR = process.env.SAVE_FOLDER || path.join(__dirname, 'saved_files');

// Connect to MongoDB
connectDB();

// Ensure folders exist
fs.ensureDirSync(WATCH_FOLDER);
fs.ensureDirSync(SAVE_DIR);

console.log(`👀 Watching for new files in: ${WATCH_FOLDER}`);

const watcher = chokidar.watch(WATCH_FOLDER, {
  persistent: true,
  ignoreInitial: true, // Don't process existing files
  awaitWriteFinish: {
    stabilityThreshold: 2000,
    pollInterval: 100
  }
});

watcher.on('add', async (filePath) => {
  const fileName = path.basename(filePath);
  console.log(`✨ New file detected: ${fileName}`);

  try {
    const subjects = await Subject.find();
    const result = matchSubject(fileName, subjects);

    let savedPath = null;
    let status = 'unmatched';
    let subjectShort = null;
    let subjectFull = null;
    let subjectId = null;

    if (result.matched) {
      const subjectDir = path.join(SAVE_DIR, result.subject.short);
      await fs.ensureDir(subjectDir);
      savedPath = path.join(subjectDir, fileName);
      
      // Move file to subject folder
      await fs.move(filePath, savedPath, { overwrite: true });

      status = 'auto_saved';
      subjectShort = result.subject.short;
      subjectFull = result.subject.full;
      subjectId = result.subject._id;

      await Subject.findByIdAndUpdate(result.subject._id, { $inc: { fileCount: 1 } });
      console.log(`✅ Auto-saved to: ${result.subject.short}`);
    } else {
      const unmatchedDir = path.join(SAVE_DIR, '_unmatched');
      await fs.ensureDir(unmatchedDir);
      savedPath = path.join(unmatchedDir, fileName);
      
      await fs.move(filePath, savedPath, { overwrite: true });
      console.log(`⚠️ No match found. Moved to _unmatched.`);
    }

    // Save record to MongoDB
    const stats = await fs.stat(savedPath);
    const record = new File({
      originalName: fileName,
      savedName: fileName,
      subjectId,
      subjectShort,
      subjectFull,
      matchScore: result.score,
      matchedKeyword: result.keyword,
      filePath: savedPath,
      fileType: path.extname(fileName).replace('.', '').toUpperCase(),
      fileSize: stats.size,
      status,
      source: 'watcher'
    });
    await record.save();

  } catch (e) {
    console.error(`❌ Error processing ${fileName}:`, e.message);
  }
});
