import { socketAuth, withRenewal } from '../services/identity';
import { io, type Socket } from 'socket.io-client';
import { auth } from '../utils/firebaseConfig';
import type { Invite } from './callBridge';

let current: Invite | undefined;
let declineInRoom: (() => void) | undefined;
let socket: Socket | undefined;
let owner = '', winner = '', outgoing = false;
let render: ((c?: Invite) => void) | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;
let dispose: (() => void) | undefined;
const observers = new Set<(id: string) => void>();
const finished = new Set<string>();

function remember(id: string) {
  finished.add(id);
  if (finished.size > 128) finished.delete(Array.from(finished)[0]);
}
function clear(id: string, remote = false) {
  remember(id);
  if (current?.callUUID !== id) return;
  current = undefined;
  declineInRoom = undefined;
  winner = '';
  clearTimeout(expiry);
  render?.();
  if (remote) observers.forEach(fn => fn(id));
}
export function socketInvite(d: Record<string, unknown>) {
  if (current && current.phase !== 'active' && current.expires <= Date.now()) clear(current.callUUID,true);
  const {callUUID, callerUsername, roomId} = d;
  if (current && current.callUUID === callUUID && typeof d.decline === 'function') {
    declineInRoom = d.decline as () => void;
  }
  if (!owner || d.receiverUsername !== owner || typeof callerUsername !== 'string' ||
      typeof callUUID !== 'string' || !callUUID || finished.has(callUUID) || busy()) return;
  if (typeof roomId !== 'string' || !callerUsername || callerUsername === owner) return;
  if (!/^dm:[1-9][0-9]*:[1-9][0-9]*$/.test(roomId) && roomId !== owner+'_'+callerUsername && roomId !== callerUsername+'_'+owner) return;
  const remaining = typeof d.remaining === 'number' ? Math.min(60000,d.remaining) : 60000;
  if (!(remaining > 0)) return;
  declineInRoom = typeof d.decline === 'function' ? d.decline as () => void : undefined;
  current = {roomId,callUUID,owner,callerUsername,
    callerName:typeof d.callerName === 'string' && d.callerName ? d.callerName : callerUsername,
    callerAvatar:'',isVideo:d.isVideo === true || d.isVideo === 'true',
    expires:Date.now()+remaining,phase:'ring',system:false};
  expiry = setTimeout(() => clear(callUUID,true),remaining);
  render?.(current);
}

export function observeCalls(username: string, show: (c?: Invite) => void) {
  dispose?.();
  owner = username;
  render = show;
  const s = withRenewal(io(process.env.EXPO_PUBLIC_API_URL, { auth: socketAuth, forceNew:true,autoConnect:false}));
  socket = s;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopped = false, generation = 0;
  async function subscribe() {
    clearTimeout(retry);
    const user = auth.currentUser;
    if (!user || !s.connected || stopped) return;
    const seq = ++generation;
    try {
      const token = await user.getIdToken();
      if (seq !== generation || stopped || !s.connected || user !== auth.currentUser) return;
      const ack = await s.timeout(10000).emitWithAck('web_calls_subscribe',token);
      if (stopped || seq !== generation || !s.connected) return;
      if (ack?.owner !== username) throw Error();
      retry = setTimeout(subscribe,Math.max(10000,(ack.validFor || 3600000)-120000));
    } catch {
      if (seq !== generation || stopped || !s.connected) return;
      console.warn('RamyaChat Web call subscription unavailable');
      retry = setTimeout(subscribe,30000);
    }
  }
  s.on('connect',subscribe);
  s.on('web_call_invite',socketInvite);
  s.on('web_call_closed',d => {
    if (!d?.callUUID || (winner && d.winnerId === winner)) return;
    clear(d.callUUID,true);
  });
  s.on('disconnect',() => {
    if (current?.phase === 'ring') {
      clearTimeout(expiry);
      current = undefined;
      render?.();
    }
  });
  const unwatch = auth.onIdTokenChanged(user => {
    if (stopped) return;
    if (!user) { s.disconnect(); return; }
    if (s.connected) void subscribe(); else s.connect();
  });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(retry);
    unwatch();
    s.removeAllListeners();
    s.disconnect();
    render = undefined;
    if (current) clear(current.callUUID,true);
    outgoing = false;
    owner = '';
    socket = undefined;
    dispose = undefined;
  };
  dispose = stop;
  return stop;
}

export function respond(id: string, answer: boolean) {
  if (current?.phase !== 'ring' || current.callUUID !== id) return;
  if (!isLive(id)) { clear(id); return; }
  if (!answer) {
    if (declineInRoom) declineInRoom();
    else if (socket?.connected) socket.emit('web_call_decline',{roomId:current.roomId,callUUID:id});
    clear(id);
    return;
  }
  current.phase = 'answer';
  render?.();
  return {...current};
}
export function observeEnd(fn:(id:string)=>void) { observers.add(fn); return () => {observers.delete(fn);}; }
export function finishNative(id:string|null) { if (id) clear(id); }
export function connectedNative(id:string|null, stream:unknown, socketId?:string) {
  if (!current || current.callUUID !== id) return;
  winner = socketId || '';
  current.phase = 'active';
  clearTimeout(expiry);
}
export function isLive(id:string) { return current?.callUUID === id && current.expires > Date.now(); }
export function busy() { return outgoing || !!current; }
export function setOutgoing(value:boolean) { outgoing = value; }
export async function resetCalls() { dispose?.(); }
export async function configureCalls() {}
export async function androidToken() { return undefined; }
export function refreshToken(fn:(token:string)=>void) { return () => {}; }
