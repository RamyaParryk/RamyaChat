import React, { useState, useEffect } from 'react';
import { TouchableOpacity, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../utils/translator';
import { useIsFocused } from '@react-navigation/native';
import { useCalls } from '../../contexts/CallContext';
import { playSound, type Playback } from '../../native/audio/playback';
import type { AppThemeColors } from '../../styles/themes';

type Props = {
  currentMessage: { audio?: string };
  isMyMessage: boolean;
  colors: AppThemeColors;
};

export const AudioPlayer = ({ currentMessage, isMyMessage, colors }: Props) => {
  const sound = React.useRef<Playback | undefined>(undefined);
  const [isPlaying, setIsPlaying] = useState(false);
  const { active } = useCalls();
  const focused = useIsFocused();
  const uri = currentMessage.audio;

  function dispose() {
    sound.current?.dispose();
    sound.current = undefined;
  }
  useEffect(() => {
    setIsPlaying(false);
    return dispose;
  }, [uri, active, focused]);

  function togglePlayback() {
    if (!uri || active || !focused) return;
    try {
      if (!sound.current) {
        sound.current = playSound(uri, false, () => {
          dispose();
          setIsPlaying(false);
        });
      } else if (isPlaying) sound.current.pause();
      else sound.current.play();
      setIsPlaying(!isPlaying);
    } catch (e) {
      dispose();
      setIsPlaying(false);
      console.warn('Playback failed', e);
    }
  }

  return (
    <TouchableOpacity
      style={{ padding: 10, flexDirection: 'row', alignItems: 'center', minWidth: 120 }}
      disabled={active || !uri}
      onPress={togglePlayback}
    >
      <Ionicons
        name={isPlaying ? 'stop-circle' : 'play-circle'}
        size={32}
        color={isMyMessage ? colors.primaryText : colors.primary}
      />
      <Text
        style={{ marginLeft: 10, fontWeight: 'bold', color: isMyMessage ? colors.primaryText : colors.text }}
      >
        {isPlaying ? t('stopAudio') : t('playAudio')}
      </Text>
    </TouchableOpacity>
  );
};
