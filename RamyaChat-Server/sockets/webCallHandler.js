const admin = require('../config/firebase');

module.exports = function webCallHandler(io, socket, { webListeners, activeRingingCalls, finish }) {
  let seq = 0;
  function clear() {
    const set = webListeners.get(socket.webOwner);
    if (set) {
      set.delete(socket);
      if (!set.size) webListeners.delete(socket.webOwner);
    }
    socket.webOwner = undefined;
  }
  socket.on('disconnect', () => {
    ++seq;
    clear();
  });
  socket.on('web_calls_subscribe', async (token, ack) => {
    if (typeof ack !== 'function' || typeof token !== 'string') return;
    const attempt = ++seq;
    try {
      const { uid, exp } = await admin.auth().verifyIdToken(token);
      const doc = await admin.firestore().collection('users').doc(uid).get();
      if (!socket.connected || seq !== attempt) return;
      if (uid !== socket.data.actor.uid || doc.data()?.username !== socket.data.actor.name) throw Error();
      const name = doc.data()?.username;
      if (typeof name !== 'string' || !name || !exp || exp * 1000 <= Date.now()) throw Error();
      clear();
      socket.webOwner = name;
      socket.webUntil = exp * 1000;
      if (!webListeners.has(name)) webListeners.set(name, new Set());
      webListeners.get(name).add(socket);
      ack({ owner: name, validFor: socket.webUntil - Date.now() });
      for (const c of activeRingingCalls.values()) {
        if (c.receiverUsername === name && c.invite && Date.now() - c.startTime < 60000)
          socket.emit('web_call_invite', { ...c.invite, remaining: 60000 - (Date.now() - c.startTime) });
      }
    } catch {
      if (seq === attempt) {
        clear();
        ack({ error: true });
      }
    }
  });
  socket.on('web_call_decline', (data) => {
    const c = activeRingingCalls.get(data?.roomId);
    if (
      c &&
      c.callUUID === data.callUUID &&
      c.receiverUsername === socket.webOwner &&
      socket.webUntil > Date.now()
    )
      finish(data.roomId, c);
  });
};
