import { AppState, Platform } from 'react-native';
import type { ChatEvents } from '../types/events';
import type { CallRequest } from '../services/callTypes';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { GiftedChat, type IMessage } from 'react-native-gifted-chat';
import { useIsFocused } from '@react-navigation/native';
import { createRoomSocket, retain } from '../services/roomSocket';
import { sendError } from '../services/sendError';
export function useChat(
  roomId: string,
  user: CallRequest['user'] & {avatar?:string},
  chatPartner: CallRequest['chatPartner'],
  targetMessageId: unknown,
  navigation: {setParams(params:{targetMessageId?:undefined}):void},
) {
  const socket = React.useMemo(createRoomSocket, [roomId, user._id]);
  const focused = useIsFocused();
  const front = () => Platform.OS === 'web'
    ? typeof document !== 'undefined' && document.visibilityState === 'visible'
    : AppState.currentState === 'active';
  const [foreground, setForeground] = useState(front);
  const visible = useRef(false);
  const viewing = focused && foreground;
  visible.current = viewing && front();
  useEffect(() => {
    const changed = () => {
      const active = front();
      visible.current = active && focused;
      setForeground(active);
    };
    changed();
    if (Platform.OS === 'web') {
      document.addEventListener('visibilitychange', changed);
      return () => document.removeEventListener('visibilitychange', changed);
    }
    const sub = AppState.addEventListener('change', changed);
    return () => sub.remove();
  }, [focused]);
  const unread = useRef(false);
  // join_room marks the entire conversation read on the server.
  const pendingJoin = useRef(false);
  const target = useRef(targetMessageId);
  target.current = targetMessageId;
  const join = useCallback(() => {
    pendingJoin.current = false;
    unread.current = false;
    socket.emit('join_room', { roomId, userId: user._id, targetMessageId: target.current });
  }, [socket, roomId, user._id]);
  useEffect(() => {
    if (!visible.current) return;
    if (socket.connected && pendingJoin.current) join();
    else if (unread.current && socket.connected) {
      socket.emit('mark_as_read', { roomId, userId: user._id });
      unread.current = false;
    }
  }, [viewing, roomId, user._id, socket, join]);
  const [messages, setMessages] = useState<IMessage[]>([]);
  const [isPartnerOnline, setIsPartnerOnline] = useState(false);
  const [isPartnerTyping, setIsPartnerTyping] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const typingStateRef = useRef(false);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [isViewingSearch, setIsViewingSearch] = useState(!!targetMessageId);
  useEffect(() => {
    const release = retain(socket);
    const cleanups: Array<() => void> = [];
    function listen<K extends keyof ChatEvents>(event: K, fn: (data: ChatEvents[K]) => void) {
      const name: string = event;
      socket.on(name, fn);
      cleanups.push(() => {
        socket.off(name, fn);
      });
    }
    listen('message_save_failed', sendError);
    listen('connect', () => {
      socket.emit('user_online', user._id);
      if (visible.current) join();
      else pendingJoin.current = true;
    });


    listen('load_history', (pastMessages: IMessage[]) => {
      const fixedMessages = pastMessages.map((msg) =>
        msg.user._id === user._id ? { ...msg, user: { ...msg.user, avatar: user.avatar } } : msg,
      );
      setMessages(fixedMessages);
      if (pastMessages.length < 50) setHasMoreMessages(false);
    });

    listen('receive_message', (message: IMessage) => {
      let fixedMessage = message;
      if (message.user._id === user._id) {
        fixedMessage = { ...message, user: { ...message.user, avatar: user.avatar } };
      } else {
        if (!visible.current) unread.current = true;
        else socket.emit('mark_as_read', { roomId, userId: user._id });
        setIsPartnerTyping(false);
      }
      setMessages((prev) => GiftedChat.append(prev, [fixedMessage]));
    });

    listen('messages_read', (d) => {
      if (!d?.roomId || d.roomId === roomId)
        setMessages((prev) => prev.map((msg) => (msg.user._id === user._id ? { ...msg, isRead: true } : msg)));
    });
    listen('update_online_users', (onlineIds: string[]) =>
      setIsPartnerOnline(onlineIds.includes(chatPartner.username)),
    );
    listen('display_typing', (data: { userId: string; isTyping: boolean }) => {
      if (data.userId === chatPartner.username) setIsPartnerTyping(data.isTyping);
    });

    listen('receive_more_history', (olderMessages: IMessage[]) => {
      const fixedMessages = olderMessages.map((msg) =>
        msg.user._id === user._id ? { ...msg, user: { ...msg.user, avatar: user.avatar } } : msg,
      );
      setMessages((prev) => GiftedChat.prepend(prev, fixedMessages));
      setIsLoadingEarlier(false);
      if (olderMessages.length < 50) setHasMoreMessages(false);
    });

    socket.connect();
    return () => {
      clearTimeout(typingTimerRef.current);
      if (typingStateRef.current && socket.connected) socket.emit('typing_stop', { roomId, userId: user._id });
      typingStateRef.current = false;
      cleanups.forEach((clean) => clean());
      release();
    };
  }, [roomId, user._id, chatPartner.username, socket, join]);
  const onLoadEarlier = () => {
    setIsLoadingEarlier(true);
    const oldestMessage = messages[messages.length - 1];
    socket.emit('load_more_history', {
      roomId,
      cursorId: oldestMessage?._id,
      cursor: oldestMessage ? oldestMessage.createdAt : new Date().toISOString(),
    });
  };

  const jumpToPresent = () => {
    setIsViewingSearch(false);
    try {
      navigation.setParams({ targetMessageId: undefined });
    } catch (e) {}
    setMessages([]);
    setHasMoreMessages(true);
    target.current = undefined;
    if (visible.current && socket.connected) join();
    else pendingJoin.current = true;
  };
  /* ======================== Typing & Send ======================== */
  const handleTyping = (text: string) => {
    if (!typingStateRef.current && text.length > 0) {
      typingStateRef.current = true;
      socket.emit('typing_start', { roomId, userId: user._id });
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      typingStateRef.current = false;
      socket.emit('typing_stop', { roomId, userId: user._id });
    }, 2000);
  };

  const onSend = useCallback(
    (newMessages: IMessage[] = []) => {
      socket.emit('typing_stop', { roomId, userId: user._id });
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingStateRef.current = false;
      socket.emit('send_message', {
        ...newMessages[0],
        roomId,
        isRead: false,
        receiverId: chatPartner.username,
      });
    },
    [roomId, chatPartner.username, socket, user._id],
  );

  return {
    socket,
    messages,
    isPartnerOnline,
    isPartnerTyping,
    isLoadingEarlier,
    hasMoreMessages,
    isViewingSearch,
    onLoadEarlier,
    jumpToPresent,
    handleTyping,
    onSend,
  };
}
