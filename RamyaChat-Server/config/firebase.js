// 🌟 Firebase Admin の初期化
const admin = require('firebase-admin');
const path = require('path');

try {
  if (!admin.apps.length) {
    // サーバーのルートディレクトリにある鍵を指定
    const serviceAccount = require(path.join(__dirname, '../firebase-adminsdk.json'));

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
    console.log('🔥 Firebase Admin SDK initialized!');
  }
} catch (e) {
  console.error('❌ Firebase Admin Init Error:', e);
}
module.exports = admin;
