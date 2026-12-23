const pool = require('../config/db');

async function saveMessageToDB(msg, roomId, actorId) {
  const {rows} = await pool.query(`
    INSERT INTO messages(room_id,sender_id,text,image_url,file_url,file_name,audio,timestamp,is_read)
    SELECT room_id,actor_id,$3,$4,$5,$6,$7,clock_timestamp(),false
    FROM ramya_members r WHERE room_id=$1 AND actor_id=$2 AND peer_name=$8
    AND (SELECT bool_or(status='accepted') AND NOT bool_or(status='blocked')
         FROM friendships WHERE (user_id,friend_id) IN
         ((r.actor_id,r.peer_id),(r.peer_id,r.actor_id)))
    RETURNING message_id,timestamp`,[roomId,actorId,msg.text || '',msg.image || null,
      msg.file || null,msg.fileName || null,msg.audio || null,msg.receiverId]);
  if (!rows.length) throw Error('Message not allowed');
  return rows[0];
}
module.exports = {saveMessageToDB};
