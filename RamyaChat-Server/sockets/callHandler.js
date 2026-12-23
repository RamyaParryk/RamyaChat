const pool = require('../config/db');
const { randomUUID: uuidv4 } = require('node:crypto');
const { notifyCall, cancelPush } = require('../services/notificationService');

module.exports = function callHandler(
  io,
  socket,
  { activeRingingCalls, connectedCalls, pendingChecks, notifyWeb, finish, disconnect },
) {
  socket.on('initiate_call', async (data) => {
    console.log(`📞 Call initiated in room ${data.roomId}`);

    const callerUsername = socket.userId;
    if (!callerUsername) return;

    const receiverUsername = data.verifiedPeer;
    if (!receiverUsername) return;
    if (
      activeRingingCalls.has(data.roomId) ||
      connectedCalls.has(data.roomId) ||
      pendingChecks.has(data.roomId)
    ) {
      socket.emit('call_rejected', { roomId: data.roomId });
      return;
    }
    const check = { socketId: socket.id };
    pendingChecks.set(data.roomId, check);

    try {
      // 🛡️ 1. 相互のブロック・友達関係を厳格チェック
      const relationCheck = await pool.query(
        `
          SELECT f.status FROM friendships f
          WHERE (f.user_id = (SELECT user_id FROM users WHERE username = $1 AND is_active = true) AND f.friend_id = (SELECT user_id FROM users WHERE username = $2 AND is_active = true))
             OR (f.user_id = (SELECT user_id FROM users WHERE username = $2 AND is_active = true) AND f.friend_id = (SELECT user_id FROM users WHERE username = $1 AND is_active = true))
        `,
        [receiverUsername, callerUsername],
      );

      if (pendingChecks.get(data.roomId) !== check) return;
      pendingChecks.delete(data.roomId);
      let isBlocked = false;
      let isFriend = false;
      relationCheck.rows.forEach((row) => {
        if (row.status === 'blocked') isBlocked = true;
        if (row.status === 'accepted') isFriend = true;
      });

      // ブロックされている、または友達でないなら強制終了
      if (isBlocked || !isFriend) {
        console.log(`🛡️ Call blocked from ${callerUsername} to ${receiverUsername}`);
        socket.emit('call_rejected');
        return;
      }

      const callUUID = uuidv4();
      const roomId = data.roomId;
      const c = { callUUID, caller: socket.id, receiverUsername, startTime: Date.now() };
      c.timeoutId = setTimeout(() => finish(roomId, c, true), 60000);
      activeRingingCalls.set(roomId, c);
      socket.emit('call_started', { roomId, callUUID });
      c.invite = {
        roomId,
        callUUID,
        callerUsername,
        receiverUsername,
        callerName: data.callerName,
        isVideo: data.isVideo,
        fromSocketId: socket.id,
      };
      socket.to(roomId).emit('incoming_call', c.invite);
      notifyWeb(receiverUsername, 'web_call_invite', c.invite);

      await notifyCall(data, c, () => activeRingingCalls.get(roomId) === c);
    } catch (err) {
      if (pendingChecks.get(data.roomId) === check) pendingChecks.delete(data.roomId);
      if (activeRingingCalls.get(data.roomId)?.caller === socket.id) return;
      console.error('Call check failed');
      socket.emit('call_rejected');
    }
  });

  socket.on('accept_call', ({ roomId, callUUID, webAnswer }) => {
    const c = activeRingingCalls.get(roomId);
    if (!c || c.receiverUsername !== socket.userId || (callUUID && callUUID !== c.callUUID)) {
      socket.emit('call_rejected', { roomId, callUUID });
      return;
    }
    clearTimeout(c.timeoutId);
    activeRingingCalls.delete(roomId);
    c.receiver = socket.id;
    connectedCalls.set(roomId, c);
    notifyWeb(c.receiverUsername, 'web_call_closed', {
      roomId,
      callUUID: c.callUUID,
      winnerId: socket.id,
    });
    if (webAnswer === true) cancelPush(roomId, c);
    io.to(c.caller).emit('call_accepted', { roomId, callUUID: c.callUUID, fromSocketId: socket.id });
  });

  socket.on('reject_call', ({ roomId, callUUID }) => {
    const c = activeRingingCalls.get(roomId) || connectedCalls.get(roomId);
    if (!c) {
      if (pendingChecks.get(roomId)?.socketId === socket.id) pendingChecks.delete(roomId);
      return;
    }
    if (callUUID && c.callUUID !== callUUID) return;
    if (
      socket.id !== c.caller &&
      socket.id !== c.receiver &&
      (c.receiver || (socket.userId !== c.receiverUsername && callUUID !== c.callUUID))
    )
      return;
    finish(roomId, c);
  });

  socket.on('check_call_status', ({ roomId, callUUID }) => {
    const c = activeRingingCalls.get(roomId);
    const isActive = !!c && Date.now() - c.startTime < 60000 && (!callUUID || callUUID === c.callUUID);
    socket.emit('call_status_result', {
      roomId,
      isActive,
      callUUID: isActive && callUUID ? c.callUUID : undefined,
    });
  });

  socket.on('save_call_history', async (data) => {
    try {
      const { roomId, callerId, receiverId, callType, status, duration } = data;
      await pool.query(
        `
          INSERT INTO calls (room_id, caller_id, receiver_id, call_type, status, duration) 
          VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [roomId, callerId, receiverId, callType, status, duration || 0],
      );

      io.to('user:'+receiverId).emit('call_history_updated');
      io.to('user:'+callerId).emit('call_history_updated');
      console.log(`🐘 Call history saved: room:${roomId}, status:${status}`);
    } catch (err) {
      console.error('❌ Failed to save call history into database:', err);
    }
  });
  socket.on('disconnect', () => disconnect(socket));
};
