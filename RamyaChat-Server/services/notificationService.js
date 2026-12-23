const pool = require('../config/db');
const baseUrl = process.env.EXPO_PUBLIC_API_URL || 'https://chat.ratolab.uk';
const translations = require('../utils/translations.json');
const admin = require('../config/firebase');
function getMsg(lang, key) {
  const l = translations[lang] || translations['ja'];
  return l[key] || translations['en'][key];
}

// 🌟 従来のExpo Push API送信関数（チャットメッセージ用）
async function sendPushNotification(expoPushToken, title, body, pushData = {}) {
  try {
    const message = {
      to: expoPushToken,
      sound: 'default',
      title: title,
      body: body,
      data: pushData,
    };
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });
    const receipt = await response.json();
    console.log(`📱 Push receipt: ${JSON.stringify(receipt)}`);
  } catch (err) {
    console.error('❌ Push notification failed', err);
  }
}

// 🌟 新規：Androidを叩き起こすFCM専用の送信関数（CallKit / 全画面着信用）
async function sendCallPushViaFCM(
  fcmToken,
  callerName,
  roomId,
  isVideo,
  callUUID,
  callerUsername,
  callerAvatar,
  receiverUsername,
) {
  const message = {
    token: fcmToken,
    data: {
      isCall: 'true', // FCMのdataプロパティは全て文字列にする必要がある
      callerName: String(callerName || callerUsername),
      callerUsername,
      callerAvatar: String(callerAvatar),
      receiverUsername,
      roomId: String(roomId),
      isVideo: isVideo ? 'true' : 'false',
      callUUID: String(callUUID),
    },
    android: {
      priority: 'high', // 🔥 端末を強制的に起こす
      ttl: 60 * 1000, // 60秒経過したら通知を破棄
    },
  };

  try {
    const response = await admin.messaging().send(message);
    console.log('📱 FCM Call Push sent successfully:', response);
  } catch (error) {
    console.error('❌ FCM Call Push error:', error);
  }
}

const isExpo = (t) => /^(ExponentPushToken|ExpoPushToken)\[/.test(t);
function cancelPush(roomId, c) {
  if (!c.token) return;
  admin
    .messaging()
    .send({
      token: c.token,
      android: { priority: 'high', ttl: 60000 },
      data: { isCall: 'true', action: 'cancel', roomId, callUUID: c.callUUID },
    })
    .catch(() => console.warn('Call cancellation delivery failed'));
}

async function notifyMessage(data) {
  const roomId = data.roomId;
  try {
    const receiverUsername = data.receiverId;
    const senderUsernameForPush = data.user.username || data.user._id;

    if (receiverUsername) {
      const receiverRes = await pool.query(
        'SELECT push_token, language FROM users WHERE username = $1 AND is_active = true',
        [receiverUsername],
      );
      if (receiverRes.rows.length > 0) {
        const pushToken = receiverRes.rows[0].push_token;
        const langCode = receiverRes.rows[0].language;

        // 🌟 Expo と Android FCM を区別
        if (pushToken && !isExpo(pushToken)) {
          // No message body is sent to a potentially stale device token.
          await admin
            .messaging()
            .send({
              token: pushToken,
              android: { priority: 'high', ttl: 3600000 },
              data: {
                kind: 'ramya_message',
                roomId,
                receiverUsername,
                senderUsername: senderUsernameForPush,
              },
            });
        } else if (pushToken) {
          const senderRes = await pool.query(
            'SELECT display_name, avatar_url FROM users WHERE username = $1',
            [senderUsernameForPush],
          );
          const senderDisplayName =
            senderRes.rows[0]?.display_name || data.user.name || senderUsernameForPush;
          const senderAvatar =
            senderRes.rows[0]?.avatar_url || data.user.avatar || `${baseUrl}/avatars/default.png`;

          const lang = langCode || 'ja';
          let msgBody = data.text;
          if (data.image) msgBody = getMsg(lang, 'imageSentMessage');
          if (data.file) msgBody = getMsg(lang, 'fileSentMessage');
          if (data.audio) msgBody = getMsg(lang, 'audioSentMessage');

          const pushData = {
            roomId: roomId,
            sender: {
              username: senderUsernameForPush,
              displayName: senderDisplayName,
              avatar: senderAvatar,
            },
          };
          const pushTitle = `${senderDisplayName}${getMsg(lang, 'newMsg')}`;
          await sendPushNotification(pushToken, pushTitle, msgBody, pushData);
        }
      }
    }
  } catch (err) {
    console.error('❌ push notification processing error:', err);
  }
}
async function notifyCall(data, c, isRinging) {
  const { roomId, callUUID, callerUsername, receiverUsername } = c.invite;
  // 3. プッシュ通知を送信
  const receiverRes = await pool.query(
    'SELECT push_token, language FROM users WHERE username = $1 AND is_active = true',
    [receiverUsername],
  );
  if (receiverRes.rows.length > 0) {
    const pushToken = receiverRes.rows[0].push_token;
    const langCode = receiverRes.rows[0].language;

    if (pushToken) {
      const senderRes = await pool.query(
        'SELECT display_name, avatar_url FROM users WHERE username = $1',
        [callerUsername],
      );
      const senderDisplayName = senderRes.rows[0]?.display_name || data.callerName;
      const senderAvatar = senderRes.rows[0]?.avatar_url || `${baseUrl}/avatars/default.png`;

      const lang = langCode || 'ja';

      if (!isRinging()) return;
      // 🌟 相手のトークンがExpoなら従来方式、それ以外(FCM)ならFirebaseを呼び出す
      if (isExpo(pushToken)) {
        const pushTitle = `${senderDisplayName} ${getMsg(lang, 'callPushTitle') || 'からの着信'}`;
        const pushBody = data.isVideo
          ? getMsg(lang, 'videoCallPushBody') || '📹 ビデオ通話の着信です'
          : getMsg(lang, 'audioCallPushBody') || '📞 音声通話の着信です';

        const pushData = {
          roomId: data.roomId,
          sender: { username: callerUsername, displayName: senderDisplayName, avatar: senderAvatar },
          isCall: true,
          callUUID,
          isVideo: data.isVideo,
        };

        await sendPushNotification(pushToken, pushTitle, pushBody, pushData);
      } else {
        // 🌟 FCMトークン（Androidダイレクト）の場合はこちら
        c.token = pushToken;
        await sendCallPushViaFCM(
          pushToken,
          senderDisplayName,
          roomId,
          data.isVideo,
          callUUID,
          callerUsername,
          senderAvatar,
          receiverUsername,
        );
      }
    }
  }
}
module.exports = { notifyCall, notifyMessage, cancelPush };
