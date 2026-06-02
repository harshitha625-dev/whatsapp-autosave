/**
 * FileWatcher.js
 * Watches WhatsApp folder every 5 seconds for new files.
 * Runs as background service — works even when app is closed.
 */
import RNFS from 'react-native-fs';
import BackgroundActions from 'react-native-background-actions';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { uploadFile } from '../utils/uploader';

// All WhatsApp document paths on Android
const WA_PATHS = [
  `${RNFS.ExternalStorageDirectoryPath}/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents`,
  `${RNFS.ExternalStorageDirectoryPath}/WhatsApp/Media/WhatsApp Documents`,
];

const ALLOWED_EXTS = ['.pdf','.docx','.doc','.pptx','.ppt','.xlsx','.xls','.jpg','.jpeg','.png','.txt'];
const SENT_KEY     = 'sent_files';

// Load already sent files from storage
async function getSentFiles() {
  try {
    const raw = await AsyncStorage.getItem(SENT_KEY);
    return new Set(JSON.parse(raw || '[]'));
  } catch { return new Set(); }
}

async function addSentFile(filename) {
  const sent = await getSentFiles();
  sent.add(filename);
  await AsyncStorage.setItem(SENT_KEY, JSON.stringify([...sent]));
}

// Find which WhatsApp path exists on this phone
async function getValidPath() {
  for (const p of WA_PATHS) {
    try {
      const exists = await RNFS.exists(p);
      if (exists) return p;
    } catch { }
  }
  return null;
}

// Main background task — runs every 5 seconds
const watchTask = async (taskData) => {
  const { delay } = taskData;
  const sentFiles = await getSentFiles();
  const waPath    = await getValidPath();

  if (!waPath) {
    console.log('WhatsApp folder not found');
    return;
  }

  while (BackgroundActions.isRunning()) {
    try {
      // Read all files in WhatsApp Documents folder
      const files = await RNFS.readDir(waPath);

      for (const file of files) {
        if (!file.isFile()) continue;

        const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
        if (!ALLOWED_EXTS.includes(ext)) continue;
        if (sentFiles.has(file.name)) continue; // already sent

        // New file found — upload to server!
        console.log('New file:', file.name);
        try {
          const result = await uploadFile(file.path, file.name);
          if (result) {
            sentFiles.add(file.name);
            await addSentFile(file.name);
            console.log('Uploaded:', file.name, '→', result.subject || 'unmatched');
          }
        } catch (err) {
          console.log('Upload error:', err.message);
        }
      }
    } catch (err) {
      console.log('Watch error:', err.message);
    }

    // Wait 5 seconds before checking again
    await new Promise(resolve => setTimeout(resolve, delay));
  }
};

// Background service options
const bgOptions = {
  taskName:        'WhatsAppAutoSave',
  taskTitle:       'AutoSave Active',
  taskDesc:        'Watching WhatsApp for new files...',
  taskIcon:        { name: 'ic_launcher', type: 'mipmap' },
  color:           '#6c63ff',
  linkingURI:      'whatsappaautosave://home',
  parameters:      { delay: 5000 }, // check every 5 seconds
};

export async function startWatcher() {
  await BackgroundActions.start(watchTask, bgOptions);
}

export async function stopWatcher() {
  await BackgroundActions.stop();
}

export function isWatcherRunning() {
  return BackgroundActions.isRunning();
}
