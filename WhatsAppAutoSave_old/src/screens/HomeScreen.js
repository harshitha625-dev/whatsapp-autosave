/**
 * HomeScreen.js — Main dashboard on phone
 * Shows watcher status, files saved, subject counts
 */
import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Switch, Alert, AppState, NativeModules
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { startWatcher, stopWatcher, isWatcherRunning } from '../services/FileWatcher';
import { getServerURL, pingServer } from '../utils/uploader';
import axios from 'axios';

export default function HomeScreen({ onDisconnect }) {
  const [running,    setRunning]    = useState(false);
  const [serverUrl,  setServerUrl]  = useState('');
  const [connected,  setConnected]  = useState(false);
  const [stats,      setStats]      = useState(null);
  const [lastFile,   setLastFile]   = useState('');
  const [checking,   setChecking]   = useState(false);

  useEffect(() => {
    init();
    // Refresh stats every 10 seconds
    const interval = setInterval(loadStats, 10000);
    return () => clearInterval(interval);
  }, []);

  async function init() {
    const url = await getServerURL();
    setServerUrl(url);
    const alive = await pingServer(url);
    setConnected(alive);
    if (alive) loadStats(url);

    const isRunning = isWatcherRunning();
    setRunning(isRunning);
    if (!isRunning) toggleWatcher(true); // auto-start on open
  }

  async function loadStats(url) {
    try {
      const base = url || serverUrl;
      if (!base) return;
      // Get stats from PC server
      const res = await axios.get(`${base.replace(':3001', ':3000')}/api/stats`, { timeout: 5000 });
      setStats(res.data);
    } catch { }
  }

  async function toggleWatcher(forceStart = null) {
    const shouldStart = forceStart !== null ? forceStart : !running;
    if (shouldStart) {
      await startWatcher();
      setRunning(true);
    } else {
      await stopWatcher();
      setRunning(false);
    }
  }

  async function checkConnection() {
    setChecking(true);
    const alive = await pingServer(serverUrl);
    setConnected(alive);
    setChecking(false);
    if (alive) {
      loadStats();
    } else {
      Alert.alert('Not connected', 'Make sure PC server is running (START.bat)');
    }
  }

  function handleDisconnect() {
    Alert.alert('Disconnect', 'Change server IP?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: async () => {
        await stopWatcher();
        await AsyncStorage.removeItem('server_url');
        onDisconnect();
      }}
    ]);
  }

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content}>

      {/* Header */}
      <View style={s.header}>
        <Text style={s.headerTitle}>📂 AutoSave</Text>
        <TouchableOpacity onPress={handleDisconnect}>
          <Text style={s.disconnectBtn}>Change IP</Text>
        </TouchableOpacity>
      </View>

      {/* Watcher Status Card */}
      <View style={[s.card, running ? s.cardActive : s.cardInactive]}>
        <View style={s.statusRow}>
          <View>
            <Text style={s.statusTitle}>
              {running ? '🟢 Watcher Active' : '🔴 Watcher Stopped'}
            </Text>
            <Text style={s.statusSub}>
              {running
                ? 'Watching WhatsApp files automatically'
                : 'Tap to start watching WhatsApp files'}
            </Text>
          </View>
          <Switch
            value={running}
            onValueChange={() => toggleWatcher()}
            trackColor={{ false:'#333', true:'rgba(108,99,255,0.5)' }}
            thumbColor={running ? '#6c63ff' : '#555'}
          />
        </View>

        {lastFile ? (
          <View style={s.lastFileRow}>
            <Text style={s.lastFileLabel}>Last file: </Text>
            <Text style={s.lastFileName} numberOfLines={1}>{lastFile}</Text>
          </View>
        ) : null}
      </View>

      {/* Server Connection Card */}
      <View style={s.card}>
        <View style={s.connRow}>
          <View style={[s.connDot, connected ? s.dotGreen : s.dotRed]}/>
          <View style={{ flex:1 }}>
            <Text style={s.connLabel}>{connected ? 'PC Server Connected' : 'PC Server Offline'}</Text>
            <Text style={s.connUrl} numberOfLines={1}>{serverUrl}</Text>
          </View>
          <TouchableOpacity style={s.refreshBtn} onPress={checkConnection}>
            <Text style={s.refreshTxt}>{checking ? '...' : '↺'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Stats */}
      {stats && (
        <View style={s.statsGrid}>
          <View style={s.statCard}>
            <Text style={[s.statVal, { color:'#8b85ff' }]}>{stats.totalFiles || 0}</Text>
            <Text style={s.statLabel}>Total Saved</Text>
          </View>
          <View style={s.statCard}>
            <Text style={[s.statVal, { color:'#22c97a' }]}>{stats.autoSaved || 0}</Text>
            <Text style={s.statLabel}>Auto-Saved</Text>
          </View>
          <View style={s.statCard}>
            <Text style={[s.statVal, { color:'#f5a623' }]}>{stats.unmatched || 0}</Text>
            <Text style={s.statLabel}>Unmatched</Text>
          </View>
        </View>
      )}

      {/* Subject Stats */}
      {stats?.subjects?.length > 0 && (
        <View style={s.card}>
          <Text style={s.sectionTitle}>Subjects</Text>
          {stats.subjects.map((sub, i) => (
            <View key={i} style={s.subjectRow}>
              <View style={[s.subjectDot, { backgroundColor: sub.color || '#6c63ff' }]}/>
              <Text style={s.subjectShort}>{sub.short}</Text>
              <Text style={s.subjectFull} numberOfLines={1}>{sub.full}</Text>
              <Text style={s.subjectCount}>{sub.fileCount || 0} files</Text>
            </View>
          ))}
        </View>
      )}

      {/* How it works */}
      <View style={[s.card, { borderColor:'rgba(108,99,255,0.2)' }]}>
        <Text style={s.sectionTitle}>How it works</Text>
        <Text style={s.howText}>
          1. Someone sends a file on WhatsApp{'\n'}
          2. You download it in WhatsApp{'\n'}
          3. This app detects it automatically{'\n'}
          4. AI matches the file name to your subject{'\n'}
          5. Saved to PC + MongoDB ✅{'\n\n'}
          App works in background — even when closed!
        </Text>
      </View>

    </ScrollView>
  );
}

const s = StyleSheet.create({
  container:    { flex:1, backgroundColor:'#0d0f14' },
  content:      { padding:16, paddingBottom:40 },
  header:       { flexDirection:'row', justifyContent:'space-between', alignItems:'center', marginBottom:16 },
  headerTitle:  { fontSize:20, fontWeight:'700', color:'#f0f0f0' },
  disconnectBtn:{ fontSize:13, color:'#7a7d8a', padding:4 },
  card:         { backgroundColor:'#161820', borderRadius:12, padding:16, marginBottom:12, borderWidth:1, borderColor:'rgba(255,255,255,0.07)' },
  cardActive:   { borderColor:'rgba(108,99,255,0.3)' },
  cardInactive: { borderColor:'rgba(240,96,96,0.2)' },
  statusRow:    { flexDirection:'row', justifyContent:'space-between', alignItems:'center' },
  statusTitle:  { fontSize:15, fontWeight:'600', color:'#f0f0f0', marginBottom:3 },
  statusSub:    { fontSize:12, color:'#7a7d8a', maxWidth:220 },
  lastFileRow:  { flexDirection:'row', marginTop:12, paddingTop:12, borderTopWidth:1, borderTopColor:'rgba(255,255,255,0.06)' },
  lastFileLabel:{ fontSize:11, color:'#7a7d8a' },
  lastFileName: { fontSize:11, color:'#8b85ff', flex:1, fontFamily:'monospace' },
  connRow:      { flexDirection:'row', alignItems:'center', gap:10 },
  connDot:      { width:10, height:10, borderRadius:5 },
  dotGreen:     { backgroundColor:'#22c97a' },
  dotRed:       { backgroundColor:'#f06060' },
  connLabel:    { fontSize:13, fontWeight:'500', color:'#f0f0f0' },
  connUrl:      { fontSize:11, color:'#7a7d8a', fontFamily:'monospace', marginTop:2 },
  refreshBtn:   { backgroundColor:'#1e2029', padding:8, borderRadius:8 },
  refreshTxt:   { fontSize:16, color:'#7a7d8a' },
  statsGrid:    { flexDirection:'row', gap:8, marginBottom:12 },
  statCard:     { flex:1, backgroundColor:'#161820', borderRadius:10, padding:12, borderWidth:1, borderColor:'rgba(255,255,255,0.07)', alignItems:'center' },
  statVal:      { fontSize:24, fontWeight:'700', fontFamily:'monospace' },
  statLabel:    { fontSize:10, color:'#7a7d8a', marginTop:4 },
  sectionTitle: { fontSize:12, color:'#7a7d8a', textTransform:'uppercase', letterSpacing:1, marginBottom:12, fontWeight:'500' },
  subjectRow:   { flexDirection:'row', alignItems:'center', gap:8, paddingVertical:8, borderBottomWidth:1, borderBottomColor:'rgba(255,255,255,0.05)' },
  subjectDot:   { width:8, height:8, borderRadius:4 },
  subjectShort: { fontSize:13, fontWeight:'700', color:'#f0f0f0', fontFamily:'monospace', width:40 },
  subjectFull:  { flex:1, fontSize:12, color:'#7a7d8a' },
  subjectCount: { fontSize:11, color:'#4e5060' },
  howText:      { fontSize:13, color:'#7a7d8a', lineHeight:22 },
});
