// Review the proposed PostgreSQL user_id -> Firebase UID mappings privately.
// --apply requires the exact approved pairs. No updates on a mismatch.
require('dotenv').config();
const pool = require('./config/db');
const admin = require('./config/firebase');

async function run(args) {
  const [mode,...approved] = args;
  if (!(mode === '--check' && !approved.length || mode === '--apply' && approved.length))
    throw Error('Use --check or --apply userId=uid ...');
  const {rows} = await pool.query(`SELECT user_id,username,firebase_uid FROM users
    WHERE is_active AND deleted_at IS NULL ORDER BY user_id`);
  const candidates = new Map();
  for (const row of rows) {
    const {username,user_id,firebase_uid} = row;
    const result = await admin.firestore().collection('users').where('username','==',username).limit(2).get();
    const doc = result.size === 1 && result.docs[0];
    let valid = doc && doc.id === doc.data().uid && !doc.data().deleted &&
      /^[A-Za-z0-9_]+$/.test(username) && (!firebase_uid || firebase_uid === doc.id);
    if (valid) {
      try { valid = !(await admin.auth().getUser(doc.id)).disabled; }
      catch(e) { if (e.code !== 'auth/user-not-found') throw e; valid = false; }
    }
    if (!valid) { console.log('REVIEW',user_id,username); continue; }
    if (firebase_uid) { console.log('LINKED',user_id,username); continue; }
    const pair = user_id+'='+doc.id;
    candidates.set(pair,{user_id,username,uid:doc.id});
    console.log('CANDIDATE',username,pair);
  }
  if (mode === '--check') return;
  if (approved.some(pair=>!candidates.has(pair))) throw Error('Check approved pairs');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const pair of new Set(approved)) {
      const {user_id,username,uid} = candidates.get(pair);
      const result = await client.query(`UPDATE users SET firebase_uid=$3
        WHERE user_id=$1 AND username=$2 AND firebase_uid IS NULL AND is_active AND deleted_at IS NULL
        RETURNING user_id`,[user_id,username,uid]);
      if (result.rows.length!==1) throw Error('Account changed');
    }
    await client.query('COMMIT');
    console.log('Linked',new Set(approved).size);
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}
if (require.main===module) run(process.argv.slice(2))
  .catch(e=>{console.error('Link failed',e.code || e.message);process.exitCode=1;})
  .finally(()=>pool.end());
module.exports = run;
