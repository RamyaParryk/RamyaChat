module.exports = function presenceHandler(io, socket, activeUsers) {
  socket.on('user_online', async (data) => {
    const username = socket.data.actor.name;
    activeUsers.set(socket.id, username);
    if (socket.connected === false) return;
    socket.join('user:'+username);
    const onlineIds = [...new Set(activeUsers.values())];
    io.emit('update_online_users', onlineIds);
  });
  socket.on('disconnect', () => {
    if (!activeUsers.delete(socket.id)) return;
    const onlineIds = [...new Set(activeUsers.values())];
    io.emit('update_online_users', onlineIds);
  });
};
