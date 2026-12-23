import type { CallState, CallRef, CallEvents } from '../types/events';
import * as calls from '../native/callBridge';
import { useState, useEffect, useRef } from 'react';
import { Platform, Alert } from 'react-native';
import type { CallRequest } from '../services/callTypes';
import {
  PeerConnectionClass,
  IceCandidateClass,
  SessionDescriptionClass,
  getUserMediaFn,
} from '../native/webrtc/rtc';
import { t } from '../utils/translator';
import { ring, endTone, stopEndTone } from '../native/audio/tones';
import { preparePlayback, type Playback } from '../native/audio/playback';
const configuration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

export type SessionProps = {
  request: CallRequest;
  finish: () => void;
  register: (stop: () => void, answer: () => void) => void;
};
export function useCallSession({ request, finish, register }: SessionProps) {
  const { socket, roomId, user, chatPartner } = request;
  // --- 📞 通話用ステート・履歴管理 ---
  const [callStatus, setCallStatus] = useState<CallState>('idle');
  const callStatusRef = useRef<CallState>('idle');
  const updateCallStatus = (status: CallState) => {
    setCallStatus(status);
    callStatusRef.current = status;
  };

  const [isVideoCall, setIsVideoCall] = useState(false);
  const isCallerRef = useRef(false);
  const callStartTime = useRef<number | null>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const partnerSocketId = useRef<string | null>(null);
  const currentCallUUID = useRef<string | null>(null);

  const media = useRef<MediaStream | null>(null);
  const candidates = useRef<RTCIceCandidate[]>([]);
  const videoRef = useRef(false);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const watchdog = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ringtoneSound = useRef<Playback | undefined>(undefined);
  function stopRingtone() {
    ringtoneSound.current?.dispose();
    ringtoneSound.current = undefined;
  }
  function playRingtone() {
    ringtoneSound.current ??= ring();
  }
  useEffect(() => {
    stopEndTone();
    preparePlayback();
    return stopRingtone;
  }, []);

  const endCallSimple = (status?: string, remote = false) => {
    const state = callStatusRef.current;
    if (state === 'idle') return;
    updateCallStatus('idle');
    clearTimeout(expiry.current);
    clearTimeout(watchdog.current);
    const id = currentCallUUID.current;
    currentCallUUID.current = null;
    if (isCallerRef.current) {
      calls.setOutgoing(false);
      if (socket.connected)
        socket.emit('save_call_history', {
          roomId,
          callerId: user._id,
          receiverId: chatPartner.username,
          callType: videoRef.current ? 'video' : 'audio',
          status: status || (state === 'connected' ? 'completed' : 'missed'),
          duration: callStartTime.current ? Math.floor((Date.now() - callStartTime.current) / 1000) : 0,
        });
    }
    if (!remote && socket.connected) socket.emit('reject_call', { roomId, callUUID: id });
    calls.finishNative(id);
    void stopRingtone();
    endTone();
    const pc = peerConnection.current;
    peerConnection.current = null;
    media.current?.getTracks().forEach(track => track.stop());
    media.current = null;
    pc?.close();
    candidates.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    partnerSocketId.current = null;
    callStartTime.current = null;
    finish();
  };
  const rejectCall = () => endCallSimple(callStatusRef.current === 'incoming' ? 'rejected' : undefined);
  const setupWebRTC = async (video: boolean) => {
    let pc: RTCPeerConnection | undefined;
    try {
      const connection = pc = new PeerConnectionClass(configuration);
      peerConnection.current = pc;
      const stream = await getUserMediaFn({ audio: true, video: video ? { facingMode: 'user' } : false });
      if (pc !== peerConnection.current) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }
      media.current = stream;
      if (!stream.getAudioTracks().length || (video && !stream.getVideoTracks().length)) throw Error('media');
      setLocalStream(stream);
      stream.getTracks().forEach(track => connection.addTrack(track, stream));
      pc.ontrack = event => {
        if (peerConnection.current === pc && event.streams?.[0]) setRemoteStream(event.streams[0]);
      };
      pc.onicecandidate = e => {
        if (e.candidate && pc === peerConnection.current && socket.connected)
          socket.emit('webrtc_ice_candidate', {
            roomId,
            candidate: e.candidate,
            callUUID: currentCallUUID.current,
          });
      };
      pc.onconnectionstatechange = () => {
        if (!pc || pc !== peerConnection.current) return;
        if (pc.connectionState === 'connected' && callStatusRef.current === 'connecting') {
          clearTimeout(watchdog.current);
          callStartTime.current = Date.now();
          updateCallStatus('connected');
        }
        if (pc.connectionState === 'failed') endCallSimple();
      };
      return true;
    } catch {
      if (!pc || peerConnection.current === pc) {
        endCallSimple('rejected');
        if (Platform.OS === 'web') window.alert(t('cameraMicError'));
        else Alert.alert(t('error'), t('cameraMicError'));
      }
      return false;
    }
  };
  function connecting() {
    clearTimeout(expiry.current);
    void stopRingtone();
    updateCallStatus('connecting');
    watchdog.current = setTimeout(() => endCallSimple(), 30000);
  }
  async function startCall(video: boolean) {
    if (callStatusRef.current !== 'idle' || calls.busy() || !socket.connected) return;
    calls.setOutgoing(true);
    isCallerRef.current = true;
    videoRef.current = video;
    setIsVideoCall(video);
    updateCallStatus('calling');
    if (!(await setupWebRTC(video)) || !peerConnection.current) return;
    void playRingtone();
    socket.emit('initiate_call', { roomId, callerName: user.name || user.displayName, isVideo: video });
    expiry.current = setTimeout(() => endCallSimple('missed'), 60000);
  }
  async function acceptCall() {
    if (callStatusRef.current !== 'incoming' || !socket.connected || peerConnection.current) return;
    const id = currentCallUUID.current;
    void stopRingtone();
    if (!(await setupWebRTC(videoRef.current)) || !peerConnection.current) return;
    if (id && request.kind === 'incoming' && request.tracked && !calls.isLive(id)) {
      endCallSimple('missed', true);
      return;
    }
    connecting();
    calls.connectedNative(id, media.current, socket.id);
    socket.emit('accept_call', {
      roomId,
      webAnswer: Platform.OS === 'web',
      toSocketId: partnerSocketId.current,
      callUUID: id,
    });
  }
  function incoming(video: boolean, id: string | null, auto: boolean, expires: number) {
    if (callStatusRef.current !== 'idle') return;
    currentCallUUID.current = id;
    isCallerRef.current = false;
    videoRef.current = video;
    setIsVideoCall(video);
    updateCallStatus('incoming');
    expiry.current = setTimeout(() => endCallSimple('missed', true), Math.max(0, expires - Date.now()));
    if (auto) void acceptCall();
    else void playRingtone();
  }
  useEffect(() => {
    const match = (d?: CallRef) =>
      (!d?.roomId || d.roomId === roomId) &&
      (!d?.callUUID || !currentCallUUID.current || d.callUUID === currentCallUUID.current);
    const failed = (pc: RTCPeerConnection) => {
      if (pc && peerConnection.current === pc) endCallSimple();
    };
    const remoteSDP = async (pc: RTCPeerConnection, desc: RTCSessionDescriptionInit) => {
      await pc.setRemoteDescription(new SessionDescriptionClass(desc));
      if (!pc || pc !== peerConnection.current) return;
      for (const ice of candidates.current.splice(0)) await pc.addIceCandidate(ice);
    };
    const cleanups: Array<() => void> = [];
    function listen<K extends keyof CallEvents>(event: K, fn: (data: CallEvents[K]) => void) {
      const name: string = event;
      socket.on(name, fn);
      cleanups.push(() => {
        socket.off(name, fn);
      });
    }
    listen('call_started', (d) => {
      if (d?.roomId === roomId && callStatusRef.current === 'calling') currentCallUUID.current = d.callUUID;
    });
    listen('call_accepted', async (d) => {
      const pc = peerConnection.current;
      if (!d || !match(d) || !pc || callStatusRef.current !== 'calling') return;
      connecting();
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc === peerConnection.current)
          socket.emit('webrtc_offer', { roomId, offer, callUUID: currentCallUUID.current });
      } catch {
        failed(pc);
      }
    });
    listen('call_rejected', (d) => {
      if (match(d))
        endCallSimple(
          callStatusRef.current === 'connected' ? 'completed' : callStatusRef.current === 'connecting' || d?.missed ? 'missed' : 'rejected',
          true,
        );
    });
    listen('disconnect', () => endCallSimple(undefined, true));
    listen('webrtc_offer', async (d) => {
      const pc = peerConnection.current;
      if (!pc || !d || !match(d) || isCallerRef.current) return;
      try {
        await remoteSDP(pc, d.offer);
        if (!pc || pc !== peerConnection.current) return;
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (pc === peerConnection.current)
          socket.emit('webrtc_answer', { roomId, answer, callUUID: currentCallUUID.current });
      } catch {
        failed(pc);
      }
    });
    listen('webrtc_answer', (d) => {
      const pc = peerConnection.current;
      if (pc && d && match(d) && isCallerRef.current) void remoteSDP(pc, d.answer).catch(() => failed(pc));
    });
    listen('webrtc_ice_candidate', async (d) => {
      const pc = peerConnection.current;
      if (!pc || !d || !match(d)) return;
      try {
        const ice = new IceCandidateClass(d.candidate);
        if (pc.remoteDescription) await pc.addIceCandidate(ice);
        else if (candidates.current.length < 128) candidates.current.push(ice);
      } catch {
        console.warn('ICE candidate ignored');
      }
    });
    const off = calls.observeEnd((id) => {
      if (id === currentCallUUID.current) endCallSimple(undefined, callStatusRef.current === 'incoming');
    });

    register(rejectCall, () => void acceptCall());
    if (!socket.connected || (request.kind === 'outgoing' && calls.busy())) finish();
    else if (request.kind === 'outgoing') void startCall(request.video);
    else if (request.expires <= Date.now() || (request.tracked && request.id && !calls.isLive(request.id))) {
      calls.finishNative(request.id);
      finish();
    } else {
      partnerSocketId.current = request.from ?? null;
      incoming(request.video, request.id, request.auto, request.expires);
    }
    return () => {
      off();
      cleanups.forEach((clean) => clean());
      endCallSimple();
    };
  }, [request]);
  return { callStatus, rejectCall, acceptCall, localStream, remoteStream, isVideoCall };
}
