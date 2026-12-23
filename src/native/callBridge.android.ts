import { socketAuth } from '../services/identity';
import * as Notifications from 'expo-notifications';
import { t } from '../utils/translator';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMessaging, getToken, onMessage, onTokenRefresh, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import CK from 'react-native-callkeep';
import { io } from 'socket.io-client';
import type { Invite } from './callBridge';

const fcm = getMessaging();
const KEY = '@ramyachat/android_call_v2';
const OWNER = KEY + '/owner';
// Resolve labels when CallKeep opens, including after in-app language changes.
const callOptions = () => ({
  ios: { appName: 'RamyaChat' },
  android: {
    alertTitle: 'RamyaChat',
    alertDescription: t('callingAccountHint'),
    cancelButton: t('cancel'),
    okButton: t('openCallSettings'),
    additionalPermissions: [],
    foregroundService: {
      channelId: 'ramya_active_calls',
      channelName: t('callsChannel'),
      notificationTitle: 'RamyaChat',
      notificationIcon: 'ic_launcher',
    },
  },
});
let current: Invite | undefined;
let muted = false, held = false;
let local: any;
function applyAudio() {
  local?.getAudioTracks().forEach((track:any) => { track.enabled = !muted && !held; });
  local?.getVideoTracks().forEach((track:any) => { track.enabled = !held; });
}
CK.addEventListener('didPerformSetMutedCallAction', e => {
  if (current?.callUUID === e.callUUID) { muted = e.muted; applyAudio(); }
});
CK.addEventListener('didToggleHoldCallAction', e => {
  if (current?.callUUID === e.callUUID) { held = e.hold; applyAudio(); }
});
let showCall: ((c: Invite) => void) | undefined;
let user = '', delivered = '', outgoing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let watch: ReturnType<typeof setInterval> | undefined;
const ended = new Set<(id: string) => void>();
const seen = new Set<string>();
let chain = Promise.resolve();
function queue(work: () => Promise<void>) {
  chain = chain.then(work).catch(e => console.warn('Call state', e));
  return chain;
}
function clearTimers() {
  clearTimeout(timer);
  clearInterval(watch);
}
function show() {
  const c = current;
  if (!c || !showCall || user !== c.owner || c.phase === 'active' || c.expires <= Date.now()) return;
  if (c.phase === 'ring' && (c.system || AppState.currentState !== 'active')) return;
  const key = c.callUUID + c.phase;
  if (key !== delivered) { delivered = key; showCall({...c}); }
}
function remember(id: string) {
  seen.add(id);
  if (seen.size > 64) seen.delete(Array.from(seen)[0]);
}
function close(c: Invite, systemEnded = false) {
  if (current !== c) return;
  current = undefined;
  local = undefined; muted = held = false;
  clearTimers();
  delivered = '';
  remember(c.callUUID);
  if (c.system && !systemEnded) CK.reportEndCallWithUUID(c.callUUID, 2);
  ended.forEach(fn => fn(c.callUUID));
  return AsyncStorage.removeItem(KEY);
}
// A separate socket avoids entering a conversation and marking it read just to decline.
function status(c: Invite, decline = false): Promise<boolean | undefined> {
  return new Promise(resolve => {
    const s = io(process.env.EXPO_PUBLIC_API_URL, { auth: socketAuth,  forceNew: true, reconnection: false, autoConnect: false });
    const timeout = setTimeout(() => done(undefined), 4500);
    function done(value?: boolean) {
      clearTimeout(timeout);
      s.removeAllListeners();
      s.disconnect();
      resolve(value);
    }
    s.once('connect_error', () => done());
    s.once('connect', () => s.emit('check_call_status', {roomId: c.roomId, callUUID:c.callUUID}));
    s.once('call_status_result', result => {
      const match = !!result?.isActive && (!result.callUUID || result.callUUID === c.callUUID);
      if (decline && match) {
        s.emit('reject_call', {roomId: c.roomId, callUUID: c.callUUID});
        setTimeout(() => done(true), 300);
      } else done(match);
    });
    s.connect();
  });
}
function arm(c: Invite) {
  clearTimers();
  timer = setTimeout(() => queue(async () => {
    if (current === c && c.phase !== 'active') await close(c);
  }), Math.max(0, c.expires - Date.now()));
  if (c.system && c.phase === 'ring') {
    watch = setInterval(async () => {
      if (await status(c) === false) void queue(async () => {
        if (current === c && c.phase === 'ring') await close(c);
      });
    }, 5500);
  }
}
async function restore() {
  if (current) return;
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return;
  const c: Invite = JSON.parse(raw);
  current = c;
  if (c.expires <= Date.now() || c.phase === 'active' || c.owner !== await AsyncStorage.getItem(OWNER)) {
    await close(c); return;
  }
  arm(c);
}
async function receive(d: Record<string, unknown>, sent = Date.now(), foregroundSocket = false) {
  const id = String(d.callUUID || '');
  const room = String(d.roomId || '');
  if (!room || seen.has(id)) return;
  await restore();
  if (d.action === 'cancel') {
    remember(id);
    if (current && current.callUUID === id && current.roomId === room && current.phase === 'ring') await close(current);
    return;
  }
  if (sent + 60000 <= Date.now()) return;
  const owner = user || await AsyncStorage.getItem(OWNER);
  if (!owner || (d.receiverUsername && d.receiverUsername !== owner)) return;
  const peer = String(d.callerUsername || (room.startsWith(owner+'_') ? room.slice(owner.length+1)
    : room.endsWith('_'+owner) ? room.slice(0,-owner.length-1) : ''));
  const numeric = /^dm:[1-9][0-9]*:[1-9][0-9]*$/.test(room) &&
    d.receiverUsername === owner && typeof d.callerUsername === 'string';
  if (!peer || peer === owner || (!numeric && room !== peer+'_'+owner && room !== owner+'_'+peer)) return;
  const system = AppState.currentState !== 'active' || !showCall;
  if (foregroundSocket && system) return;
  if (!foregroundSocket && !id) return;
  const c: Invite = {roomId: room, owner, callerUsername: peer, callerName: String(d.callerName || peer),
    callerAvatar: String(d.callerAvatar || ''), isVideo: d.isVideo === true || d.isVideo === 'true',
    callUUID: id || 'socket-'+Date.now(), phase: 'ring', system, expires: Math.min(sent, Date.now())+60000};
  if (current && current.phase !== 'active' && current.expires <= Date.now()) await close(current);
  if (current || outgoing) {
    if (current?.roomId !== room && (!outgoing || !!id)) await status(c, true);
    return;
  }
  if (!foregroundSocket && await status(c) === false) return;
  if (showCall && AppState.currentState === 'active') c.system = false;
  else if (!foregroundSocket) c.system = true;
  if (c.expires <= Date.now() || outgoing) return;
  current = c;
  arm(c);
  await AsyncStorage.setItem(KEY, JSON.stringify(c));
  if (c.system) {
    if (!await CK.hasPhoneAccount()) {
      c.system = false;
      await AsyncStorage.setItem(KEY, JSON.stringify(c));
      await Notifications.scheduleNotificationAsync({
        content:{title:c.callerName,body:t(c.isVideo ? 'callIncomingVideo' : 'callIncomingAudio'),sound:'default',
          data:{isCall:true,callUUID:c.callUUID,roomId:room}},
        trigger:{channelId:'default'}
      });
      console.warn('RamyaChat calling account disabled');
      show();
      return;
    }
    CK.displayIncomingCall(c.callUUID, peer, c.callerName, 'generic', c.isVideo);
  } else show();
}
function action(id: string, answer: boolean) {
  return queue(async () => {
    await restore();
    const c = current;
    if (!c || !c.system || c.callUUID !== id) return;
    if (answer) {
      if (c.phase !== 'ring') return;
      if (c.expires <= Date.now()) { await close(c); return; }
      c.phase = 'answer';
      arm(c);
      await AsyncStorage.setItem(KEY, JSON.stringify(c));
      CK.backToForeground();
      show();
    } else {
      const connected = c.phase === 'active';
      await close(c, true);
      if (!connected && Date.now() < c.expires) await status(c, true);
    }
  });
}
CK.addEventListener('answerCall', e => void action(e.callUUID, true));
CK.addEventListener('endCall', e => void action(e.callUUID, false));
CK.addEventListener('createIncomingConnectionFailed', e => void action(e.callUUID, false));
CK.addEventListener('checkReachability', () => CK.setReachable());
CK.addEventListener('didLoadWithEvents', events => {
  for (const e of events) {
    if (e.name === 'RNCallKeepPerformAnswerCallAction') void action(e.data.callUUID, true);
    if (e.name === 'RNCallKeepPerformEndCallAction') void action(e.data.callUUID, false);
  }
});
CK.registerPhoneAccount(callOptions());
CK.registerAndroidEvents();
CK.setAvailable(true);
async function push(m: { data?: Record<string, unknown>; sentTime?: number }) {
  const d = m.data;
  if (!d) return;
  if (d.isCall === 'true') return queue(() => receive(d, m.sentTime || Date.now()));
  if (d.kind !== 'ramya_message' || typeof d.senderUsername !== 'string' || typeof d.roomId !== 'string') return;
  const owner = await AsyncStorage.getItem(OWNER);
  if (!owner || owner !== d.receiverUsername) return;
  await Notifications.scheduleNotificationAsync({
    content:{title:'RamyaChat',body:d.senderUsername + t('newMsg'),sound:'default',
      data:{roomId:d.roomId, receiverUsername:owner, sender:{username:d.senderUsername,displayName:d.senderUsername}}},
    trigger:{channelId:'default'}
  });
}
setBackgroundMessageHandler(fcm, push);
onMessage(fcm, push);
export function socketInvite(d: Record<string, unknown>) { void queue(() => receive(d, Date.now(), true)); }
export function observeCalls(owner: string, fn: (c: Invite) => void) {
  user = owner;
  showCall = fn;
  void queue(async () => {
    await AsyncStorage.setItem(OWNER, owner);
    await restore();
    if (current && current.owner !== owner) await close(current);
    show();
  });
  const sub = AppState.addEventListener('change', state => { if (state === 'active') show(); });
  return () => { sub.remove(); showCall = undefined; user = ''; };
}
export function observeEnd(fn: (id: string) => void) { ended.add(fn); return () => { ended.delete(fn); }; }
export function finishNative(id: string | null) {
  void queue(async () => { if (current && current.callUUID === id) await close(current); });
}
export function connectedNative(id: string | null, stream: unknown) {
  const c = current;
  if (!c || id !== c.callUUID) return;
  clearTimers();
  c.phase = 'active';
  local = stream; applyAudio();
  if (c.system) CK.setCurrentCallActive(c.callUUID);
  void queue(async () => { if (current === c) await AsyncStorage.setItem(KEY, JSON.stringify(c)); });
}
export function isLive(id: string) { return current?.callUUID === id && current.expires > Date.now(); }
export function busy() { return !!current || outgoing; }
export function setOutgoing(value: boolean) { outgoing = value; }
export function resetCalls() {
  user = '';
  showCall = undefined;
  return queue(async () => {
    if (current) await close(current);
    await AsyncStorage.multiRemove([KEY, OWNER]);
  });
}
export async function configureCalls() {
  if (!await CK.hasPhoneAccount()) await CK.setup(callOptions());
  CK.setAvailable(true);
}
export function androidToken() { return getToken(fcm); }
export function refreshToken(fn: (token: string) => void) { return onTokenRefresh(fcm, fn); }
