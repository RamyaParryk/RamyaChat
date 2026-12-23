import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

export type Playback = { pause(): void; play(): void; dispose(): void };

export function playSound(source: number | string, loop = false, ended?: () => void): Playback {
  const player = createAudioPlayer(source);
  let closed = false;
  const subscription = player.addListener('playbackStatusUpdate', status => {
    if (!closed && !loop && (status.didJustFinish || status.playbackState === 'error')) ended?.();
  });
  const dispose = () => {
    if (closed) return;
    closed = true;
    // Android expo-audio 55 only unregisters the player on remove().
    // Stop playback explicitly before releasing its native resources.
    const cleanup = (step: () => void) => {
      try { step(); } catch (error) { console.warn('Audio cleanup', error); }
    };
    cleanup(() => subscription.remove());
    cleanup(() => player.pause());
    if (loop) cleanup(() => { player.loop = false; });
    cleanup(() => player.remove());
    cleanup(() => player.release());
  };
  try {
    player.loop = loop;
    player.play();
    return { play: () => player.play(), pause: () => player.pause(), dispose };
  } catch (e) {
    dispose();
    throw e;
  }
}

export function preparePlayback() {
  void setAudioModeAsync({ playsInSilentMode: true }).catch(e => console.warn('Audio mode', e));
}
