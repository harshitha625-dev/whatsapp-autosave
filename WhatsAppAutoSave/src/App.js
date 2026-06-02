/**
 * App.js — Root component
 * Shows Setup screen first time, Home screen after connected
 */
import React, { useState, useEffect } from 'react';
import { StatusBar, PermissionsAndroid, Platform, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SetupScreen from './screens/SetupScreen';
import HomeScreen  from './screens/HomeScreen';

export default function App() {
  const [ready,     setReady]     = useState(false);
  const [hasServer, setHasServer] = useState(false);

  useEffect(() => {
    init();
  }, []);

  async function init() {
    // Request storage permissions
    await requestPermissions();
    // Check if server already configured
    const url = await AsyncStorage.getItem('server_url');
    setHasServer(!!url);
    setReady(true);
  }

  async function requestPermissions() {
    if (Platform.OS !== 'android') return;
    try {
      // Android 13+
      const granted = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
        PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      ]);
      const allGranted = Object.values(granted).every(
        v => v === PermissionsAndroid.RESULTS.GRANTED
      );
      if (!allGranted) {
        Alert.alert(
          'Permission needed',
          'Storage permission is required to watch WhatsApp files. Please allow in Settings.',
          [{ text: 'OK' }]
        );
      }
    } catch (err) {
      console.warn('Permission error:', err);
    }
  }

  if (!ready) return null;

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#0d0f14"/>
      {hasServer
        ? <HomeScreen  onDisconnect={() => setHasServer(false)}/>
        : <SetupScreen onSetupDone={() => setHasServer(true)}/>
      }
    </>
  );
}
