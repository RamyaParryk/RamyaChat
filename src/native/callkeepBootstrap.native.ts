import { DeviceEventEmitter, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// @ts-ignore
import RNCallKeep from 'react-native-callkeep';

const PENDING_CALL_ACTION_KEY = '@ramyachat/pending_call_action';
const LATEST_CALL_DATA_KEY = '@ramyachat/latest_call_data';

type CallData = Record<string, string>;

const options = {
  ios: {
    appName: 'RamyaChat',
  },

  android: {
    alertTitle: '通話の権限',
    alertDescription:
      '電話着信画面を表示するために通話機能の許可が必要です',

    cancelButton: 'キャンセル',
    okButton: 'OK',

    imageName: 'phone_account_icon',

    additionalPermissions: [],

    foregroundService: {
      channelId: 'call_channel',
      channelName: 'Call Notifications',
      notificationTitle: '着信中',
    },
  },
};

/* =========================================================
 * CallKeep 初期化
 * ======================================================= */

const callKeepReady = RNCallKeep.setup(options)
  .then(() => {
    RNCallKeep.setAvailable(true);
    console.log('📞 CallKeep initialized');
  })
  .catch((error: unknown) => {
    console.error('❌ CallKeep setup error:', error);
  });

/* =========================================================
 * 最新の着信情報
 * ======================================================= */

let latestCallData: CallData | null = null;

const saveLatestCallData = async (
  data: CallData,
): Promise<void> => {
  latestCallData = data;

  try {
    await AsyncStorage.setItem(
      LATEST_CALL_DATA_KEY,
      JSON.stringify(data),
    );
  } catch (error) {
    console.warn('⚠️ 着信データ保存失敗:', error);
  }
};

const loadLatestCallData =
  async (): Promise<CallData | null> => {
    if (latestCallData) {
      return latestCallData;
    }

    try {
      const raw =
        await AsyncStorage.getItem(LATEST_CALL_DATA_KEY);

      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw) as CallData;

      latestCallData = parsed;

      return parsed;
    } catch (error) {
      console.warn('⚠️ 着信データ読込失敗:', error);
      return null;
    }
  };

/* =========================================================
 * CallKeepの操作を保存
 *
 * DeviceEventEmitterはアプリ起動前だと取りこぼす場合があるため
 * AsyncStorageにも保存してApp.tsx側で復元する。
 * ======================================================= */

const savePendingCallAction = async (
  action: 'answer' | 'reject',
  callUUID: string,
  data: CallData | null,
): Promise<void> => {
  try {
    await AsyncStorage.setItem(
      PENDING_CALL_ACTION_KEY,
      JSON.stringify({
        action,
        callUUID,

        ...(data || {}),

        savedAt: Date.now(),
      }),
    );
  } catch (error) {
    console.warn(
      '⚠️ CallKeepイベント保存失敗:',
      error,
    );
  }
};

/* =========================================================
 * CallKeep：応答
 * ======================================================= */

RNCallKeep.addEventListener(
  'answerCall',

  async ({
    callUUID,
  }: {
    callUUID: string;
  }) => {
    console.log(
      '📞 CallKeepで応答:',
      callUUID,
    );

    const callData =
      await loadLatestCallData();

    await savePendingCallAction(
      'answer',
      callUUID,
      callData,
    );

    /*
     * AndroidではRamyaChatを前面へ戻す。
     *
     * iOSではCallKitからアプリへのイベント処理を利用するため、
     * backToForegroundは使用しない。
     */
    if (Platform.OS === 'android') {
      try {
        RNCallKeep.backToForeground();
      } catch (error) {
        console.warn(
          '⚠️ backToForeground失敗:',
          error,
        );
      }
    }

    /*
     * アプリがすでに起動していれば
     * App.tsxが即座に受け取れる。
     */
    DeviceEventEmitter.emit(
      'CallKeep_AnswerCall',
      {
        callUUID,

        ...(callData || {}),
      },
    );
  },
);

/* =========================================================
 * CallKeep：拒否 / 終了
 * ======================================================= */

RNCallKeep.addEventListener(
  'endCall',

  async ({
    callUUID,
  }: {
    callUUID: string;
  }) => {
    console.log(
      '📴 CallKeepで通話終了/拒否:',
      callUUID,
    );

    const callData =
      await loadLatestCallData();

    await savePendingCallAction(
      'reject',
      callUUID,
      callData,
    );

    DeviceEventEmitter.emit(
      'CallKeep_EndCall',
      {
        callUUID,

        ...(callData || {}),
      },
    );
  },
);

