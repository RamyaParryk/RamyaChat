const admin = require('../config/firebase');
const pool = require('../config/db');

async function identify(token) {
  if (typeof token !== 'string' || !token) throw Error('Sign in required');
  const claims = await admin.auth().verifyIdToken(token, true);
  const users = admin.firestore().collection('users');
  const profile = (await users.doc(claims.uid).get()).data();
  const name = profile?.username;
  if (typeof name !== 'string' || name.length>255 || profile.deleted || profile.uid !== claims.uid || !/^[a-zA-Z0-9_]+$/.test(name)) throw Error('Profile');
  const matches = await users.where('username', '==', name).limit(2).get();
  if (matches.size !== 1 || matches.docs[0].id !== claims.uid) throw Error('Ambiguous profile');
  const blocked = await pool.query('SELECT 1 FROM users WHERE username=$1 AND deleted_at IS NOT NULL UNION ALL SELECT 1 FROM account_deletions WHERE username=$1 OR uid=$2',[name,claims.uid]);
  if (blocked.rows.length) throw Error('Deleted');
  const lookup = async () => (await pool.query(
    'SELECT user_id FROM users WHERE username=$1 AND firebase_uid=$2 AND is_active AND deleted_at IS NULL',
    [name,claims.uid])).rows[0];
  let account = await lookup();
  if (!account) {
    // Never assign an existing username to a UID during login.
    await pool.query(`INSERT INTO users(username,display_name,firebase_uid,is_active)
      VALUES ($1,$2,$3,true) ON CONFLICT DO NOTHING`,[name,profile.displayName || name,claims.uid]);
    account = await lookup();
  }
  if (!account) throw Error('Account link required');
  return {name, id:account.user_id, uid:claims.uid, authTime:claims.auth_time, exp:claims.exp};
}

async function peer(roomId, name) {
  if (typeof roomId !== 'string' || roomId.length > 255 || !/^(?:[a-zA-Z0-9_]+|dm:[1-9][0-9]*:[1-9][0-9]*)$/.test(roomId)) return null;
  const result = await pool.query('SELECT ramya_peer($1,$2) AS peer',[roomId,name]);
  return result.rows[0]?.peer;
}

const fields = new Map(Object.entries({
  '/friend-request':'fromUsername', '/friend-respond':'toUsername',
  '/toggle-favorite':'username', '/friend-manage':'currentUsername',
  '/update-push-token':'username', '/update-language':'username',
  '/clear-chat':'username', '/reports':'reporterId'
}));
async function http(req,res,next) {
  try {
    const token = /^Bearer (\S+)$/i.exec(req.get('authorization') || '')?.[1];
    req.actor = await identify(token);
  } catch { return res.sendStatus(401); }
  const {name} = req.actor;
  const path = req.path.toLowerCase().replace(/\/+$/, '');
  const field = fields.get(path);
  if (field && req.body?.[field] !== name) return res.sendStatus(403);
  if (['/search-users','/search-messages'].includes(path) && req.query.currentUsername !== name) return res.sendStatus(403);
  if (path === '/check-block' && req.query.me !== name) return res.sendStatus(403);
  if (path === '/clear-chat' && !await peer(req.body.roomId,name)) return res.sendStatus(403);
  next();
}

function install(io) {
  io.use(async (socket,next) => {
    try {
      const actor = await identify(socket.handshake.auth.token);
      socket.data.actor = actor;
      socket.userId = actor.name;
      let refresh, expire;
      function schedule(exp) {
        clearTimeout(refresh);
        clearTimeout(expire);
        const remaining = Math.max(1, exp * 1000 - Date.now());
        expire = setTimeout(() => socket.conn.close(), remaining);
        refresh = setTimeout(() => {
          socket.timeout(20000).emit('identity_refresh', async (error,token) => {
            if (error || !socket.connected) return;
            try {
              const fresh = await identify(token);
              if (fresh.uid !== actor.uid || fresh.name !== actor.name) return socket.disconnect(true);
              if (socket.connected && fresh.exp > exp) schedule(fresh.exp);
            } catch { /* Expire the connection if renewal fails. */ }
          });
        }, Math.max(1000, remaining - 120000));
        expire.unref();
        refresh.unref();
      }
      schedule(actor.exp);
      socket.once('disconnect', () => { clearTimeout(expire); clearTimeout(refresh); });
      let queue = Promise.resolve();
      socket.use(([event,d], proceed) => {
        // Preserve order while the first room check is in flight.
        queue = queue.then(async () => {
          if (!socket.connected) return;
          const name = actor.name;
          if (event === 'user_online') {
            if ((typeof d === 'string' ? d : d?.username) !== name) throw Error();
          } else if (event !== 'web_calls_subscribe') {
            if (!d || typeof d !== 'object') throw Error();
            const other = await peer(d.roomId,name);
            if (!other || !socket.connected) throw Error();
            if (['typing_start','typing_stop','join_room','mark_as_read'].includes(event) && d.userId !== name) throw Error();
            if (event === 'send_message') {
              if (d.user?._id !== name || d.receiverId !== other) throw Error();
              d.user.username = name;
            }
            if (event === 'save_call_history' && (d.callerId !== name || d.receiverId !== other)) throw Error();
            if (event === 'initiate_call') d.verifiedPeer = other;
          }
          proceed();
        }).catch(() => {
          if (event === 'send_message') socket.emit('message_save_failed',{roomId:d?.roomId});
          if (event === 'initiate_call') socket.emit('call_rejected',{roomId:d?.roomId});
          if (event === 'join_room') socket.emit('load_history',[]);
          if (event === 'load_more_history') socket.emit('receive_more_history',[]);
        });
      });
    } catch { return next(Error('Sign in required')); }
    next();
  });
}
module.exports = { http, install, identify };
