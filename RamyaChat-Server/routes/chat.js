const router = require('express').Router();
const pool = require('../config/db');
const baseUrl = process.env.EXPO_PUBLIC_API_URL || 'https://chat.ratolab.uk';

router.post('/v2/room', async (req,res) => {
  const {partner,roomId} = req.body || {};
  if (typeof partner !== 'string' || !partner || partner === req.actor.name ||
      (roomId != null && typeof roomId !== 'string')) return res.sendStatus(400);
  const args = [req.actor.id,partner];
  const find = async () => (await pool.query(
    'SELECT room_id FROM ramya_members WHERE actor_id=$1 AND peer_name=$2',args)).rows[0]?.room_id;
  let id = await find();
  // A stale invitation must never create a replacement room.
  if (roomId != null && id !== roomId) return res.sendStatus(403);
  if (!id) {
    await pool.query(`
      WITH pair AS (
        SELECT least(a.user_id,b.user_id) lo,greatest(a.user_id,b.user_id) hi
        FROM users a JOIN users b ON a.user_id<>b.user_id
        WHERE a.user_id=$1 AND b.username=$2 AND a.is_active AND b.is_active
          AND a.deleted_at IS NULL AND b.deleted_at IS NULL
          AND (SELECT bool_or(status='accepted') AND NOT bool_or(status='blocked')
               FROM friendships WHERE (user_id,friend_id) IN
               ((a.user_id,b.user_id),(b.user_id,a.user_id)))
      )
      INSERT INTO rooms(room_id,room_name,user_id_1,user_id_2)
      SELECT 'dm:'||lo||':'||hi,'Private Room',lo,hi FROM pair
      WHERE NOT EXISTS (SELECT FROM rooms WHERE least(user_id_1,user_id_2)=lo
                         AND greatest(user_id_1,user_id_2)=hi)
      ON CONFLICT DO NOTHING`,args);
    id = await find();
  }
  if (!id) return res.sendStatus(403);
  res.json({roomId:id});
});

router.post('/clear-chat', async (req,res) => {
  const result = await pool.query(`UPDATE rooms SET
    user1_cleared_at=CASE WHEN user_id_1=$2 THEN now() ELSE user1_cleared_at END,
    user2_cleared_at=CASE WHEN user_id_2=$2 THEN now() ELSE user2_cleared_at END
    WHERE room_id=$1 AND $2 IN (user_id_1,user_id_2) AND deleted_at IS NULL RETURNING room_id`,
    [req.body.roomId,req.actor.id]);
  if (!result.rows.length) return res.sendStatus(403);
  res.json({success:true});
});

function withPeer({peer_name,peer_display,peer_avatar,...item}) {
  return {...item,user:{username:peer_name,display_name:peer_display || peer_name,
    avatar:peer_avatar || baseUrl+'/avatars/default.png'}};
}

router.get('/dm-list/:username', async (req,res) => {
  if (req.params.username !== req.actor.name) return res.sendStatus(403);
  const {rows} = await pool.query(`
    SELECT * FROM (
      SELECT DISTINCT ON (room_id) room_id,peer_name,peer_display,peer_avatar,
        CASE WHEN text<>'' THEN text WHEN image_url IS NOT NULL THEN '__IMAGE__'
        WHEN file_url IS NOT NULL THEN '__FILE__' WHEN audio IS NOT NULL THEN '__AUDIO__'
        ELSE '' END AS last_message, timestamp AS last_time,
        (count(*) FILTER(WHERE sender_id=peer_id AND is_read=false) OVER(PARTITION BY room_id))::int AS unread
      FROM ramya_visible WHERE actor_id=$1 ORDER BY room_id,timestamp DESC,message_id DESC
    ) items ORDER BY last_time DESC,room_id`,[req.actor.id]);
  res.json(rows.map(withPeer));
});

router.get('/search-messages', async (req,res) => {
  const q = req.query.q;
  if (typeof q !== 'string' || !q) return res.json([]);
  const {rows} = await pool.query(`SELECT m.message_id,m.room_id,m.text,m.timestamp,
    u.display_name sender_name,m.peer_name,m.peer_display,m.peer_avatar
    FROM ramya_visible m JOIN users u ON m.sender_id=u.user_id
    WHERE m.actor_id=$1 AND m.text ILIKE $2 ORDER BY m.timestamp DESC,m.message_id DESC LIMIT 50`,
    [req.actor.id,'%'+q+'%']);
  res.json(rows.map(withPeer));
});

router.get('/call-history/:username', async (req, res) => {
  const username = req.params.username;
  if (username !== req.actor.name) return res.sendStatus(403);
  try {
    const result = await pool.query(`
      SELECT c.*,
        u_caller.display_name AS caller_name, u_caller.avatar_url AS caller_avatar,
        u_receiver.display_name AS receiver_name, u_receiver.avatar_url AS receiver_avatar
      FROM calls c
      JOIN users u_caller ON c.caller_id = u_caller.username
      JOIN users u_receiver ON c.receiver_id = u_receiver.username
      WHERE (c.caller_id = $1 OR c.receiver_id = $1) AND u_caller.is_active AND u_receiver.is_active
      ORDER BY c.created_at DESC LIMIT 50
    `, [username]);
    
    res.json(result.rows);
  } catch (err) {
    console.error('❌ Call history fetch error', err);
    res.status(500).json({ error: 'DB error' });
  }
});

module.exports = router;