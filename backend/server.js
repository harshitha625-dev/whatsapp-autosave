require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const { Subject, File } = require('./models');
const { matchSubject } = require('./matcher');
const connectDB = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend/public')));
app.use('/files', express.static(process.env.SAVE_FOLDER || path.join(__dirname, 'saved_files')));

// ── MongoDB Connection ──────────────────────────────────────────────────────
// DB connection is now awaited at the bottom of the file before starting the server.

async function seedDefaultSubjects() {
  const count = await Subject.countDocuments();
  if (count === 0) {
    await Subject.insertMany([
      { short: 'MCS', full: 'Microcontroller Systems', keywords: ['mcs', 'microcontroller', 'micro', 'atmega', 'arduino', 'embedded'], color: '#534AB7' },
      { short: 'ADE', full: 'Analog & Digital Electronics', keywords: ['ade', 'analog', 'digital', 'opamp', 'op amp', 'transistor', 'amplifier'], color: '#0F6E56' },
      { short: 'PED', full: 'Power Electronics', keywords: ['ped', 'power', 'inverter', 'converter', 'rectifier', 'pwm', 'mosfet'], color: '#993C1D' },
    ]);
    console.log('✅ Default subjects seeded');
  }
}

// ── Multer Setup for file uploads ───────────────────────────────────────────
const upload = multer({ dest: 'uploads/temp/' });

// ── SUBJECT ROUTES ──────────────────────────────────────────────────────────

// GET all subjects
app.get('/api/subjects', async (req, res) => {
  try {
    const subjects = await Subject.find().sort({ createdAt: 1 });
    res.json(subjects);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST create subject
app.post('/api/subjects', async (req, res) => {
  try {
    const { short, full, extraKeywords, color } = req.body;
    const subject = new Subject({
      short: short.toUpperCase(),
      full,
      keywords: extraKeywords || [],
      color: color || '#534AB7'
    });
    await subject.save();
    res.json(subject);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// PUT update subject
app.put('/api/subjects/:id', async (req, res) => {
  try {
    const subject = await Subject.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    res.json(subject);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// DELETE subject
app.delete('/api/subjects/:id', async (req, res) => {
  try {
    await Subject.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── FILE ROUTES ─────────────────────────────────────────────────────────────

// GET all files (with optional subject filter)
app.get('/api/files', async (req, res) => {
  try {
    const filter = {};
    if (req.query.subject) filter.subjectShort = req.query.subject;
    if (req.query.status) filter.status = req.query.status;
    const files = await File.find(filter).sort({ savedAt: -1 }).limit(100);
    res.json(files);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST upload + auto-match + save file
app.post('/api/files/upload', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const subjects = await Subject.find();
    const result = matchSubject(file.originalname, subjects);

    const saveDir = process.env.SAVE_FOLDER || path.join(__dirname, 'saved_files');

    let savedPath = null;
    let status = 'unmatched';
    let subjectShort = null;
    let subjectFull = null;
    let subjectId = null;

    if (result.matched) {
      // Save to subject subfolder
      const subjectDir = path.join(saveDir, result.subject.short);
      await fs.ensureDir(subjectDir);
      savedPath = path.join(subjectDir, file.originalname);
      await fs.move(file.path, savedPath, { overwrite: true });

      status = 'manual';
      subjectShort = result.subject.short;
      subjectFull = result.subject.full;
      subjectId = result.subject._id;

      // Increment file count
      await Subject.findByIdAndUpdate(result.subject._id, { $inc: { fileCount: 1 } });
    } else {
      // Save to unmatched folder
      const unmatchedDir = path.join(saveDir, '_unmatched');
      await fs.ensureDir(unmatchedDir);
      savedPath = path.join(unmatchedDir, file.originalname);
      await fs.move(file.path, savedPath, { overwrite: true });
    }

    // Save record to MongoDB
    const record = new File({
      originalName: file.originalname,
      savedName: file.originalname,
      subjectId,
      subjectShort,
      subjectFull,
      matchScore: result.score,
      matchedKeyword: result.keyword,
      filePath: savedPath,
      fileType: path.extname(file.originalname).replace('.', '').toUpperCase(),
      fileSize: file.size,
      status,
      source: 'upload'
    });
    await record.save();

    res.json({
      success: true,
      file: record,
      match: result
    });

  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST manually assign a file to a subject
app.post('/api/files/:id/assign', async (req, res) => {
  try {
    const { subjectId } = req.body;
    const subject = await Subject.findById(subjectId);
    if (!subject) return res.status(404).json({ error: 'Subject not found' });

    const file = await File.findById(req.params.id);
    if (!file) return res.status(404).json({ error: 'File not found' });

    const saveDir = process.env.SAVE_FOLDER || path.join(__dirname, 'saved_files');
    const oldPath = file.filePath;
    const newDir = path.join(saveDir, subject.short);
    const newPath = path.join(newDir, file.originalName);

    // Move on disk if exists
    if (await fs.exists(oldPath)) {
      await fs.ensureDir(newDir);
      await fs.move(oldPath, newPath, { overwrite: true });
    }

    file.subjectId = subject._id;
    file.subjectShort = subject.short;
    file.subjectFull = subject.full;
    file.status = 'manual';
    file.filePath = newPath;
    await file.save();

    await Subject.findByIdAndUpdate(subjectId, { $inc: { fileCount: 1 } });
    res.json(file);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE file record
app.delete('/api/files/:id', async (req, res) => {
  try {
    const file = await File.findById(req.params.id);
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    // Delete from disk if it exists
    if (file.filePath && await fs.exists(file.filePath)) {
      await fs.unlink(file.filePath);
    }
    
    // Decrease count for subject if it has one
    if (file.subjectId) {
       await Subject.findByIdAndUpdate(file.subjectId, { $inc: { fileCount: -1 } });
    }
    
    await File.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET dashboard stats
app.get('/api/stats', async (req, res) => {
  try {
    const totalFiles = await File.countDocuments();
    const autoSaved = await File.countDocuments({ status: 'auto_saved' });
    const manual = await File.countDocuments({ status: 'manual' });
    const unmatched = await File.countDocuments({ status: 'unmatched' });
    const subjects = await Subject.find().select('short full fileCount color');
    res.json({ totalFiles, autoSaved, manual, unmatched, subjects });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Serve frontend for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/public/index.html'));
});
connectDB().then(async () => {
  await seedDefaultSubjects();
  
  app.listen(PORT, async () => {
    console.log(`🚀 Server running at http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('❌ Failed to connect to any database:', err.message);
  process.exit(1);
});
