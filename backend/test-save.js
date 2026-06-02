require('dotenv').config();
const path = require('path');
const fs = require('fs-extra');
const mongoose = require('mongoose');
const { Subject, File } = require('./models');
const { matchSubject } = require('./matcher');
const connectDB = require('./db');

async function runTest() {
  await connectDB();
  
  console.log('\n🧪 Starting File Saving Test...');
  
  // 1. Create a dummy file
  const testFileName = `ADE_Test_Lecture_${Date.now()}.pdf`;
  const tempPath = path.join(__dirname, testFileName);
  await fs.writeFile(tempPath, 'dummy content');
  console.log(`📄 Created test file: ${testFileName}`);

  try {
    // 2. Try to match it
    const subjects = await Subject.find();
    const result = matchSubject(testFileName, subjects);
    console.log(`🔍 Match Result: ${result.matched ? '✅ ' + result.subject.short : '❌ No Match'}`);

    // 3. Trigger the saving logic
    const SAVE_FOLDER = process.env.SAVE_FOLDER || path.join(__dirname, 'saved_files');
    const targetDir = result.matched ? path.join(SAVE_FOLDER, result.subject.short) : path.join(SAVE_FOLDER, '_unmatched');
    
    await fs.ensureDir(targetDir);
    const finalPath = path.join(targetDir, testFileName);
    
    await fs.move(tempPath, finalPath);
    console.log(`💾 File moved to: ${finalPath}`);

    // 4. Create DB record
    const record = new File({
      originalName: testFileName,
      savedName: testFileName,
      subjectShort: result.subject?.short,
      status: result.matched ? 'auto_saved' : 'unmatched',
      filePath: finalPath,
      source: 'test_script'
    });
    await record.save();
    console.log(`📝 DB Record created: ${record._id}`);
    
    console.log('\n✨ TEST SUCCESSFUL! Check your dashboard/folders.');
  } catch (err) {
    console.error('❌ Test Failed:', err.message);
  } finally {
    mongoose.disconnect();
  }
}

runTest();
