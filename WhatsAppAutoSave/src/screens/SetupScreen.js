/**
 * SetupScreen.js — First time setup
 * User enters PC server IP once. Never asked again.
 */
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView
} from 'react-native';
import { saveServerURL, pingServer } from '../utils/uploader';

export default function SetupScreen({ onSetupDone }) {
  const [ip,       setIp]       = useState('192.168.');
  const [testing,  setTesting]  = useState(false);

  const serverURL = `http://${ip}:3001`;

  async function handleConnect() {
    if (!ip || ip.length < 7) {
      Alert.alert('Enter IP', 'Please enter your PC IP address');
      return;
    }
    setTesting(true);
    const alive = await pingServer(serverURL);
    setTesting(false);

    if (alive) {
      await saveServerURL(serverURL);
      onSetupDone();
    } else {
      Alert.alert(
        'Cannot connect',
        `Could not reach ${serverURL}\n\nMake sure:\n• PC server is running (START.bat)\n• Phone & PC on same WiFi\n• IP address is correct`,
        [{ text: 'Try again' }]
      );
    }
  }

  return (
    <KeyboardAvoidingView style={s.container} behavior="padding">
      <View style={s.card}>
        <Text style={s.icon}>📂</Text>
        <Text style={s.title}>WhatsApp AutoSave</Text>
        <Text style={s.sub}>Enter your PC's IP address to connect</Text>

        <Text style={s.hint}>
          Find PC IP: open CMD → type ipconfig → look for IPv4 Address
        </Text>

        <View style={s.ipRow}>
          <Text style={s.prefix}>http://</Text>
          <TextInput
            style={s.input}
            value={ip}
            onChangeText={setIp}
            placeholder="192.168.1.34"
            placeholderTextColor="#555"
            keyboardType="numeric"
            autoFocus
          />
          <Text style={s.suffix}>:3001</Text>
        </View>

        <Text style={s.preview}>{serverURL}</Text>

        <TouchableOpacity
          style={[s.btn, testing && s.btnDisabled]}
          onPress={handleConnect}
          disabled={testing}
        >
          {testing
            ? <ActivityIndicator color="#fff"/>
            : <Text style={s.btnText}>Connect & Start ✓</Text>
          }
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container:  { flex:1, backgroundColor:'#0d0f14', justifyContent:'center', padding:24 },
  card:       { backgroundColor:'#161820', borderRadius:16, padding:24, borderWidth:1, borderColor:'rgba(255,255,255,0.08)' },
  icon:       { fontSize:40, textAlign:'center', marginBottom:10 },
  title:      { fontSize:22, fontWeight:'700', color:'#f0f0f0', textAlign:'center', marginBottom:6 },
  sub:        { fontSize:14, color:'#7a7d8a', textAlign:'center', marginBottom:18 },
  hint:       { fontSize:11, color:'#4e5060', backgroundColor:'#1e2029', padding:10, borderRadius:8, marginBottom:16, lineHeight:17 },
  ipRow:      { flexDirection:'row', alignItems:'center', backgroundColor:'#1e2029', borderRadius:10, borderWidth:1, borderColor:'rgba(255,255,255,0.12)', paddingHorizontal:12, marginBottom:8 },
  prefix:     { color:'#7a7d8a', fontSize:14 },
  suffix:     { color:'#7a7d8a', fontSize:14 },
  input:      { flex:1, color:'#f0f0f0', fontSize:16, paddingVertical:14, fontFamily:'monospace' },
  preview:    { fontSize:11, color:'#6c63ff', textAlign:'center', marginBottom:20, fontFamily:'monospace' },
  btn:        { backgroundColor:'#6c63ff', padding:15, borderRadius:10, alignItems:'center' },
  btnDisabled:{ opacity:0.6 },
  btnText:    { color:'#fff', fontSize:16, fontWeight:'600' },
});
