import { useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder,
} from 'expo-audio';
import { useCalls } from '../contexts/CallContext';
import { t } from '../utils/translator';
import { sendError } from '../services/sendError';

function releaseUrl(uri: string | null) {
  if (Platform.OS === 'web' && uri?.startsWith('blob:')) URL.revokeObjectURL(uri);
}

export function useVoiceRecorder(roomId: string, send: (uri: string) => Promise<void>) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const { active, occupied } = useCalls();
  const focused = useIsFocused();
  const [recording, setRecording] = useState(false);
  const phase = useRef<'idle' | 'starting' | 'recording' | 'stopping'>('idle');
  const generation = useRef(0);

  async function reset() {
    try {
      await setAudioModeAsync({ allowsRecording: false });
    } catch (e) {
      console.warn('Audio reset failed', e);
    } finally {
      phase.current = 'idle';
    }
  }

  async function finish(submit: boolean) {
    if (phase.current !== 'recording') return;
    phase.current = 'stopping';
    const id = generation.current;
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
    } catch (e) {
      console.warn('Recording stopped unexpectedly', e);
    } finally {
      await reset();
    }
    try {
      if (!submit || id !== generation.current || occupied()) return;
      if (uri) await send(uri);
      else sendError();
    } finally {
      releaseUrl(uri);
    }
  }

  useEffect(() => {
    setRecording(false);
    return () => {
      generation.current++;
      void finish(false);
    };
  }, [roomId, focused, active, recorder]);

  async function startRecording() {
    if (!focused || occupied() || phase.current !== 'idle') return;
    phase.current = 'starting';
    const id = generation.current;
    const cancelled = () => generation.current !== id || occupied();
    let mode = false;
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (cancelled()) return;
      if (!permission.granted) {
        Alert.alert(t('error'), t('cameraMicError'));
        return;
      }
      mode = true;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (cancelled()) return;
      await recorder.prepareToRecordAsync();
      // On Web the recorder must start before stop() can release its microphone.
      recorder.record();
      phase.current = 'recording';
      if (cancelled()) void finish(false);
      else setRecording(true);
    } catch (e) {
      if (!cancelled()) Alert.alert(t('error'), t('cameraMicError'));
      console.warn('Recording unavailable', e);
    } finally {
      if (phase.current === 'starting') {
        if (mode) await reset();
        else phase.current = 'idle';
      }
    }
  }

  function stopRecording() {
    setRecording(false);
    return finish(true);
  }
  return { recording, startRecording, stopRecording };
}
