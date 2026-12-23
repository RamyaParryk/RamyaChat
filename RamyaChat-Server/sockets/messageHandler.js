const pool = require('../config/db');
const { saveMessageToDB } = require('../services/messageService');
const { notifyMessage } = require('../services/notificationService');

module.exports = function messageHandler(io, socket) {
  socket.on('typing_start', ({ roomId, userId }) =>
    socket.to(roomId).emit('display_typing', { userId, isTyping: true }),
  );
  socket.on('typing_stop', ({ roomId, userId }) =>
    socket.to(roomId).emit('display_typing', { userId, isTyping: false }),
  );

  const actorId = socket.data.actor.id;
  async function mark({roomId}) {
    try {
      const {rows} = await pool.query(`UPDATE messages m SET is_read=true
        FROM ramya_visible v WHERE v.room_id=$1 AND v.actor_id=$2
        AND m.message_id=v.message_id AND v.sender_id=v.peer_id AND m.is_read=false
        RETURNING v.peer_name`,[roomId,actorId]);
      if (rows.length) socket.to(roomId).to('user:'+rows[0].peer_name).emit('messages_read',{roomId});
    } catch (e) { console.warn('Read state',e.code); }
  }
  socket.on('mark_as_read',mark);

  async function history({roomId,targetMessageId,cursorId,cursor},more) {
    const event = more ? 'receive_more_history' : 'load_history';
    const args = [roomId,actorId];
    const source = 'SELECT * FROM ramya_visible WHERE room_id=$1 AND actor_id=$2';
    const order = ' ORDER BY timestamp DESC,message_id DESC';
    const key = '(timestamp,message_id)';
    const anchor = '(SELECT timestamp,message_id FROM ramya_visible WHERE room_id=$1 AND actor_id=$2 AND message_id=$3)';
    let query = source+order+' LIMIT 50';
    if (!more && targetMessageId != null) {
      args.push(targetMessageId);
      query = '('+source+' AND '+key+'>='+anchor+' ORDER BY timestamp,message_id LIMIT 10) UNION ALL ('+
        source+' AND '+key+'<'+anchor+order+' LIMIT 40)';
    } else if (more) {
      if (/^[1-9][0-9]{0,9}$/.test(String(cursorId))) {
        args.push(cursorId);
        query = source+' AND '+key+'<'+anchor+order+' LIMIT 50';
      } else {
        args.push(cursor);
        query = source+' AND timestamp<$3'+order+' LIMIT 50';
      }
    }
    try {
      const {rows} = await pool.query(`SELECT m.*,u.username,u.display_name,u.avatar_url
        FROM (${query}) m JOIN users u ON u.user_id=m.sender_id
        ORDER BY m.timestamp DESC,m.message_id DESC`,args);
      socket.emit(event,rows.map(m=>({
        _id:String(m.message_id),text:m.text,image:m.image_url,file:m.file_url,fileName:m.file_name,
        audio:m.audio,createdAt:m.timestamp,isRead:m.is_read,
        user:{_id:m.username,username:m.username,name:m.display_name,avatar:m.avatar_url}
      })));
    } catch (e) { console.warn('History',e.code); socket.emit(event,[]); }
  }
  socket.on('join_room',async data=>{
    socket.join(data.roomId);
    await mark(data);
    await history(data,false);
  });
  socket.on('load_more_history',data=>history(data,true));

  socket.on('send_message',async data=>{
    const {roomId} = data;
    try {
      const saved = await saveMessageToDB(data,roomId,actorId);
      data._id = String(saved.message_id);
      data.createdAt = saved.timestamp;
      data.isRead = false;
    } catch (e) {
      socket.emit('message_save_failed',{roomId,id:data._id});
      return;
    }
    io.to(roomId).emit('receive_message', data);
    io.to('user:'+data.user._id).emit('dm_list_update');
    if (data.receiverId) io.to('user:'+data.receiverId).emit('dm_list_update');

    await notifyMessage(data);
  });

};
