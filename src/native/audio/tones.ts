import { playSound, type Playback } from './playback';

export function ring() {
  try {
    return playSound(require('../../assets/sounds/call_start.mp3'), true);
  } catch (e) {
    console.warn('Ringtone unavailable', e);
    return undefined;
  }
}

// The call modal unmounts immediately. Keep only the final tone alive until it ends.
let lastStop: (() => void) | undefined;
export function stopEndTone() { lastStop?.(); }
export function endTone() {
  stopEndTone();
  let sound: Playback | undefined;
  const stop = () => {
    clearTimeout(timer);
    if (lastStop === stop) lastStop = undefined;
    sound?.dispose();
  };
  const timer = setTimeout(stop, 4000);
  lastStop = stop;
  try {
    sound = playSound(require('../../assets/sounds/call_end.mp3'), false, stop);
  } catch (e) {
    stop();
    console.warn('End tone unavailable', e);
  }
}
