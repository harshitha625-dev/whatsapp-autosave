import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

const ALLOWED_EXTS = ['.pdf','.docx','.doc','.pptx','.ppt','.xlsx','.xls','.jpg','.jpeg','.png','.txt'];

export async function getServerURL() {
  return await AsyncStorage.getItem('server_url') || '';
}
export async function saveServerURL(url) {
  await AsyncStorage.setItem('server_url', url.trim());
}
export async function pingServer(url) {
  try {
    const res = await axios.get(`${url}/termux/ping`, { timeout: 5000 });
    return res.data.alive === true;
  } catch { return false; }
}
export async function uploadFile(filePath, filename) {
  const serverUrl = await getServerURL();
  if (!serverUrl) throw new Error('Server URL not set');
  const ext = filename.substring(filename.lastIndexOf('.')).toLowerCase();
  if (!ALLOWED_EXTS.includes(ext)) return null;
  const form = new FormData();
  form.append('file', { uri: `file://${filePath}`, type: getMimeType(ext), name: filename });
  const res = await axios.post(`${serverUrl}/termux/upload`, form, {
    headers: { 'Content-Type': 'multipart/form-data' }, timeout: 30000,
  });
  return res.data;
}
function getMimeType(ext) {
  const t = { '.pdf':'application/pdf', '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.doc':'application/msword', '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png', '.txt':'text/plain' };
  return t[ext] || 'application/octet-stream';
}
