const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema({
  short: { type: String, required: true, uppercase: true, unique: true },
  full: { type: String, required: true },
  keywords: [{ type: String }],
  color: { type: String, default: '#534AB7' },
  fileCount: { type: Number, default: 0 }
}, { timestamps: true });

const fileSchema = new mongoose.Schema({
  originalName: { type: String, required: true },
  savedName: { type: String, required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
  subjectShort: { type: String },
  subjectFull: { type: String },
  matchScore: { type: Number, default: 0 },
  matchedKeyword: { type: String },
  filePath: { type: String, required: true },
  fileType: { type: String },
  fileSize: { type: Number },
  status: { type: String, enum: ['unmatched', 'auto_saved', 'manual'], default: 'unmatched' },
  source: { type: String, default: 'upload' },
  savedAt: { type: Date, default: Date.now }
});

const Subject = mongoose.model('Subject', subjectSchema);
const File = mongoose.model('File', fileSchema);

module.exports = { Subject, File };
