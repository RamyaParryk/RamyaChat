const admin = require('../config/firebase');
const pool = require('../config/db');

// The same UID can be processed again after a network or Firebase failure.
async function complete({uid,username}) {
  const profile = admin.firestore().collection('users').doc(uid);
  await profile.set({deleted:true, username});
  try { await admin.auth().deleteUser(uid); }
  catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  await pool.query('DELETE FROM account_deletions WHERE uid=$1',[uid]);
}

async function enqueue({uid,name}) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('INSERT INTO account_deletions(uid,username) VALUES ($1,$2) ON CONFLICT (uid) DO NOTHING',[uid,name]);
    const {rows} = await db.query(`UPDATE users SET is_active=false,deleted_at=now(),
      push_token=NULL,fcm_token=NULL,display_name='Deleted',avatar_url=NULL
      WHERE username=$1 AND firebase_uid=$2 AND deleted_at IS NULL RETURNING user_id`,[name,uid]);
    if (!rows.length) throw Error('Account mismatch');
    await db.query('UPDATE rooms SET deleted_at=now() WHERE $1 IN (user_id_1,user_id_2) AND deleted_at IS NULL',[rows[0].user_id]);
    await db.query('UPDATE messages SET deleted_at=now() WHERE sender_id=$1 AND deleted_at IS NULL',[rows[0].user_id]);
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally { db.release(); }
}

function install(app,io) {
  app.post('/v2/delete-account', async (req,res) => {
    const {uid,name,authTime} = req.actor;
    const age = Date.now()/1000-authTime;
    if (!Number.isFinite(age) || age < -60 || age > 300) return res.sendStatus(401);
    try {
      await enqueue(req.actor);
      for (const s of io.sockets.sockets.values()) {
        if (s.data.actor?.uid === uid) s.disconnect(true);
      }
      await complete({uid,username:name});
      res.json({success:true,uid});
    } catch { res.status(503).json({success:false}); }
  });
}
async function retry() {
  const {rows} = await pool.query('SELECT uid,username FROM account_deletions ORDER BY requested_at');
  for (const job of rows) {
    try { await complete(job); }
    catch { console.error('Account deletion pending'); process.exitCode = 1; }
  }
}
module.exports = { install, retry, enqueue, complete };
