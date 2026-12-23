const { cancelPush } = require('./notificationService');
// Socket.IO サーバーごとに1回だけ生成。全接続で通話状態を共有する。
module.exports = function createCalls(io) {
  const activeRingingCalls = new Map();
  const connectedCalls = new Map();
  const pendingChecks = new Map();
  // Independent of chat rooms: subscribing must never mark messages as read.
  const webListeners = new Map();
  function notifyWeb(username, event, data) {
    for (const peer of webListeners.get(username) || []) {
      if (peer.connected && peer.webUntil > Date.now()) peer.emit(event, data);
    }
  }
  function finish(roomId, c, missed = false) {
    if (activeRingingCalls.get(roomId) === c) {
      activeRingingCalls.delete(roomId);
      clearTimeout(c.timeoutId);
      cancelPush(roomId, c);
      notifyWeb(c.receiverUsername, 'web_call_closed', { roomId, callUUID: c.callUUID });
    } else if (connectedCalls.get(roomId) === c) connectedCalls.delete(roomId);
    else return;
    io.to(roomId).emit('call_rejected', { roomId, callUUID: c.callUUID, missed });
  }

  function disconnect(socket) {
    for (const [roomId, p] of pendingChecks) if (p.socketId === socket.id) pendingChecks.delete(roomId);
    for (const [roomId, c] of activeRingingCalls) if (c.caller === socket.id) finish(roomId, c, true);
    for (const [roomId, c] of connectedCalls)
      if (c.caller === socket.id || c.receiver === socket.id) finish(roomId, c);
  }
  return {
    activeRingingCalls,
    connectedCalls,
    pendingChecks,
    webListeners,
    notifyWeb,
    finish,
    disconnect,
  };
};
