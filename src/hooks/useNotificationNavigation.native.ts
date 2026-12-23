import { observeCalls, busy } from '../native/callBridge';
import { useEffect } from 'react';
import { Platform, DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
const PENDING_CALL_ACTION_KEY = '@ramyachat/pending_call_action';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data;
      const isCall = toBoolean(data?.isCall);

      return {
        shouldShowAlert: !isCall,
        shouldShowBanner: !isCall,
        shouldShowList: true,
        shouldPlaySound: !isCall,
        shouldSetBadge: false,
      };
    },
  });
}

const toBoolean = (value: unknown) => value === true || value === 'true';

export function useNotificationNavigation(user: any) {
  const navigation = useNavigation();
  useEffect(() => {
    if (!user?.username) return;

    const openCallScreen = (data: any, action: 'answer' | 'reject') => {
      if (!data?.roomId || !user) return;

      const callerUsername = data.callerUsername || data.sender?.username || data.callerName;

      const callerDisplayName = data.callerName || data.sender?.displayName || callerUsername;

      const callerAvatar = data.callerAvatar || data.sender?.avatar || '';

      if (!callerUsername) {
        console.warn('⚠️ callerUsername が無いため CallKeep 着信を開けません');
        return;
      }

      // @ts-ignore
      navigation.navigate('Chat', {
        user,
        roomId: data.roomId,
        callUUID: data.callUUID,
        chatPartner: {
          username: callerUsername,
          displayName: callerDisplayName,
          avatar: callerAvatar,
        },
        autoAnswerCall: action === 'answer' ? true : undefined,
        autoRejectCall: action === 'reject' ? true : undefined,
        isVideoCall: toBoolean(data.isVideo),
      });
    };

    const recoverPendingCallAction = async () => {
      try {
        const raw = await AsyncStorage.getItem(PENDING_CALL_ACTION_KEY);
        if (!raw) return;

        const pending = JSON.parse(raw);

        // 古すぎるイベントを誤実行しない（2分）
        if (pending?.savedAt && Date.now() - Number(pending.savedAt) > 2 * 60 * 1000) {
          await AsyncStorage.removeItem(PENDING_CALL_ACTION_KEY);
          return;
        }

        if (pending?.action === 'answer' || pending?.action === 'reject') {
          openCallScreen(pending, pending.action);
          await AsyncStorage.removeItem(PENDING_CALL_ACTION_KEY);
        }
      } catch (error) {
        console.warn('⚠️ 保留中CallKeepイベントの復元失敗:', error);
      }
    };

    const unsubscribe = observeCalls(user.username, (c) => {
      // @ts-expect-error Root stack parameters are not typed yet.
      navigation.navigate('Chat', {
        user,
        roomId: c.roomId,
        callUUID: c.callUUID,
        chatPartner: { username: c.callerUsername, displayName: c.callerName, avatar: c.callerAvatar },
        autoAnswerCall: c.phase === 'answer',
        isIncomingCall: c.phase === 'ring',
        isVideoCall: c.isVideo,
        expires: c.expires,
        androidInvite: true,
      });
    });
    let alive = true;
    const openPush = (data: Record<string, unknown>, received = false) => {
      if (data.receiverUsername && data.receiverUsername !== user?.username) return;
      const call = toBoolean(data.isCall);
      if (!alive || !user || !data.roomId || busy() || (received && !call)) return;
      if (Platform.OS === 'android' && call && data.callUUID && !data.sender) return;
      let sender = data.sender;
      if (typeof sender === 'string') {
        try {
          sender = JSON.parse(sender);
        } catch {
          return;
        }
      }
      if (!sender || typeof sender !== 'object' || !('username' in sender)) return;
      // @ts-expect-error Root stack parameters are not typed yet.
      navigation.navigate('Chat', {
        user,
        roomId: data.roomId,
        chatPartner: sender,
        isIncomingCall: call,
        isVideoCall: toBoolean(data.isVideo),
        callUUID: data.callUUID,
      });
    };
    const tapped = (response: Notifications.NotificationResponse) => {
      if (!alive) return;
      openPush(response.notification.request.content.data ?? {});
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    };
    if (Platform.OS === 'ios') void recoverPendingCallAction();
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response && !busy()) tapped(response);
      })
      .catch(() => {});
    const subscription = Notifications.addNotificationResponseReceivedListener(tapped);
    const foregroundSubscription = Notifications.addNotificationReceivedListener((n) =>
      openPush(n.request.content.data ?? {}, true),
    );

    const answerListener = DeviceEventEmitter.addListener('CallKeep_AnswerCall', (data) => {
      openCallScreen(data, 'answer');
      AsyncStorage.removeItem(PENDING_CALL_ACTION_KEY).catch(() => {});
    });

    const endListener = DeviceEventEmitter.addListener('CallKeep_EndCall', (data) => {
      openCallScreen(data, 'reject');
      AsyncStorage.removeItem(PENDING_CALL_ACTION_KEY).catch(() => {});
    });

    return () => {
      alive = false;
      unsubscribe();
      subscription.remove();
      foregroundSubscription.remove();
      answerListener.remove();
      endListener.remove();
    };
  }, [user, navigation]);
}
