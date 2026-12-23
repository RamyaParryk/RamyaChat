import type { Incoming, CallRef, InviteParams } from '../types/events';
import type { CallRequest } from '../services/callTypes';
import * as calls from '../native/callBridge';
import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';
import { useCalls } from '../contexts/CallContext';
import type { Socket } from 'socket.io-client';
export function useChatCall(
  socket: Socket,
  roomId: string,
  user: CallRequest['user'],
  chatPartner: CallRequest['chatPartner'],
  route: {params: InviteParams},
  navigation: {setParams(params:InviteParams):void},
) {
  const { begin, occupied, active } = useCalls();
  const startCall = useCallback(
    (video: boolean) => begin({ kind: 'outgoing', socket, roomId, user, chatPartner, video }),
    [begin, socket, roomId, user, chatPartner],
  );
  useEffect(() => {
    const invite = (d: Incoming) => {
      if (!d || (d.roomId && d.roomId !== roomId) || occupied() || (d.receiverUsername && d.receiverUsername !== user._id)) return;
      if (Platform.OS === 'android' || (Platform.OS === 'web' && d.callUUID && d.receiverUsername)) {
        calls.socketInvite({
          ...d,
          roomId,
          decline: () => {
            if (socket.connected) socket.emit('reject_call', { roomId, callUUID: d.callUUID });
          },
          callerUsername: chatPartner.username,
          callerAvatar: chatPartner.avatar,
        });
        return;
      }

      begin({
        kind: 'incoming',
        socket,
        user,
        chatPartner,
        roomId,
        video: d.isVideo === true || d.isVideo === 'true',
        id: d.callUUID || null,
        auto: false,
        expires: Date.now() + 60000,
        tracked: false,
        from: d.fromSocketId,
      });
    };
    const rejected = (d?: CallRef) => {
      if (Platform.OS === 'web' && d?.callUUID && !occupied()) calls.finishNative(d.callUUID);
    };
    socket.on('incoming_call', invite);
    socket.on('call_rejected', rejected);
    return () => {
      socket.off('incoming_call', invite);
      socket.off('call_rejected', rejected);
    };
  }, [socket, roomId, user._id, chatPartner.username, begin, occupied]);
  useEffect(() => {
    const p = route.params;
    if (!p.autoAnswerCall && !p.autoRejectCall && !p.isIncomingCall) return;
    const id = p.callUUID || null;
    const done = () => {
      socket.off('connect', check);
      socket.off('call_status_result', result);
      clearTimeout(limit);
    };
    const clear = () =>
      navigation.setParams({
        autoAnswerCall: undefined,
        autoRejectCall: undefined,
        isIncomingCall: undefined,
        callUUID: undefined,
        androidInvite: undefined,
        webInvite: undefined,
        expires: undefined,
      });
    const check = () => socket.emit('check_call_status', { roomId, callUUID: id });
    const result = (r: CallRef & {isActive:boolean}) => {
      if (r.roomId && r.roomId !== roomId) return;
      done();
      if (
        r.isActive &&
        (!r.callUUID || !id || id === r.callUUID) &&
        (!(p.androidInvite || p.webInvite) || (id && calls.isLive(id))) &&
        (!p.expires || Date.now() < p.expires)
      ) {
        if (p.autoRejectCall) socket.emit('reject_call', { roomId, callUUID: id });
        else if (
          !begin({
            kind: 'incoming',
            socket,
            user,
            chatPartner,
            roomId,
            video: p.isVideoCall === true || p.isVideoCall === 'true',
            id: id || r.callUUID || null,
            auto: !!p.autoAnswerCall,
            expires: p.expires || Date.now() + 60000,
            tracked: !!(p.androidInvite || p.webInvite),
          })
        )
          calls.finishNative(id);
      } else calls.finishNative(id);
      clear();
    };
    const limit = setTimeout(() => {
      done();
      calls.finishNative(id);
      clear();
    }, 12000);
    socket.on('call_status_result', result);
    if (socket.connected) check();
    else socket.once('connect', check);
    return done;
  }, [
    socket,
    roomId,
    route.params?.callUUID,
    route.params?.autoAnswerCall,
    route.params?.autoRejectCall,
    route.params?.isIncomingCall,
  ]);

  // 🌟 履歴画面から「自動発信」の合図を受け取った場合の処理
  useEffect(() => {
    const kind = route.params?.autoStartCall;
    if (!kind) return;
    const launch = () => {
      void startCall(kind === 'video');
      navigation.setParams({ autoStartCall: undefined });
    };
    if (socket.connected) launch();
    else socket.once('connect', launch);
    return () => {
      socket.off('connect', launch);
    };
  }, [route.params?.autoStartCall, socket]);

  return { startCall, active };
}
