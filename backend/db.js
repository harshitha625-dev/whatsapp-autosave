const mongoose = require('mongoose');

async function connectDB() {
  const primaryUri = process.env.MONGODB_URI;
  const fallbackUri = 'mongodb://localhost:27017/whatsapp_autosave';

  // If no primary URI is provided, just use fallback
  if (!primaryUri) {
    console.log('ℹ️ No MONGODB_URI in .env, using local fallback.');
    return mongoose.connect(fallbackUri);
  }

  try {
    // Attempt primary connection (Atlas)
    // Set a shorter timeout for the attempt so it doesn't hang too long
    console.log('⏳ Connecting to MongoDB Atlas...');
    await mongoose.connect(primaryUri, {
      serverSelectionTimeoutMS: 5000, // 5 seconds timeout
    });
    console.log('✅ Connected to MongoDB Atlas');
  } catch (err) {
    console.error('❌ MongoDB Atlas Error:', err.message);
    
    if (err.message.includes('whitelist') || err.name === 'MongooseServerSelectionError') {
      console.log('⚠️  Falling back to local MongoDB (localhost:27017)...');
      try {
        await mongoose.connect(fallbackUri, {
          serverSelectionTimeoutMS: 5000
        });
        console.log('✅ Connected to local MongoDB');
      } catch (fallbackErr) {
        console.error('❌ Local MongoDB also failed:', fallbackErr.message);
        process.exit(1);
      }
    } else {
      process.exit(1);
    }
  }
}

module.exports = connectDB;
