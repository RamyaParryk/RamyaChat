import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';

import { androidToken, refreshToken, configureCalls } from '../native/callBridge';
// 🌟 APIクライアントとテーマシステムをインポート！
import { apiClient } from '../utils/api';
export function usePushRegistration(username?: string) {
  useEffect(() => {
    if (!username || Platform.OS === 'web') return;
    let alive = true;
    const save = async (token?: string) => {
      if (!token || !alive) return;
      try {
        await apiClient.post('/update-push-token', { username: username, token });
      } catch {
        console.warn('Push registration failed');
      }
    };
    const unsubscribe = refreshToken(save);
    registerForPushNotificationsAsync()
      .then(save)
      .catch(() => console.warn('Notifications unavailable'))
      .finally(() => {
        if (alive && Platform.OS === 'android')
          configureCalls().catch(() => console.warn('Check calling accounts'));
      });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [username]);
}
// 🌟 スマホの通知用住所（Push Token）を取得する関数
async function registerForPushNotificationsAsync() {
  if (Platform.OS === 'web') {
    console.log('🌐 Web環境のため、プッシュ通知のセットアップをスキップします');
    return undefined;
  }
  let token;

  if (Platform.OS === 'android') {
    // 既存の通常の通知チャンネル
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  if (Device.isDevice) {
    const hasNotificationPermission = (permissions: Notifications.NotificationPermissionsStatus) => {
      if (Platform.OS === 'ios') {
        const iosStatus = permissions.ios?.status;

        return (
          iosStatus === Notifications.IosAuthorizationStatus.AUTHORIZED ||
          iosStatus === Notifications.IosAuthorizationStatus.PROVISIONAL ||
          iosStatus === Notifications.IosAuthorizationStatus.EPHEMERAL
        );
      }

      if (Platform.OS === 'android') {
        // Read the fallback before narrowing SDK versions where granted is required.
        const enabled = (permissions.android?.importance ?? 0) > 0;
        return 'granted' in permissions ? permissions.granted === true : enabled;
      }

      return false;
    };

    let permissions = await Notifications.getPermissionsAsync();
    let isGranted = hasNotificationPermission(permissions);

    if (!isGranted) {
      permissions = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });

      isGranted = hasNotificationPermission(permissions);
    }

    if (!isGranted) {
      console.log('通知の許可が得られませんでした（拒否されました）');
      return;
    }

    try {
      if (Platform.OS === 'android') {
        // Android は Firebase Cloud Messaging から直接 FCM トークンを取得
        token = await androidToken();
      } else {
        // iOS は現状 Expo Push Token を使用
        const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;

        token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      }
    } catch (error) {
      console.error('❌ トークン取得エラー:', error);
    }
  } else {
    console.log('実機でないとプッシュ通知はテストできません（エミュレーター不可）');
  }

  return token;
}
