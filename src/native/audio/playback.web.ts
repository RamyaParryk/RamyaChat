import { Asset } from 'expo-asset';
import type { Playback } from './playback';

// HTMLMediaElement exposes the promise needed to handle browser autoplay rejection.
export function playSound(source: number | string, loop = false, ended?: () => void): Playback {
  const audio = new Audio(typeof source === 'string' ? source : Asset.fromModule(source).uri);
  let closed = false;
  let attempt = 0;
  const finish = () => { if (!closed) ended?.(); };
  audio.loop = loop;
  audio.onended = finish;
  audio.onerror = finish;
  const play = () => {
    const id = ++attempt;
    void audio.play().catch(() => { if (id === attempt) finish(); });
  };
  const pause = () => { attempt++; audio.pause(); };
  const dispose = () => {
    if (closed) return;
    closed = true;
    pause();
    audio.onended = audio.onerror = null;
    audio.removeAttribute('src');
    audio.load();
  };
  play();
  return { play, pause, dispose };
}
export function preparePlayback() {}
