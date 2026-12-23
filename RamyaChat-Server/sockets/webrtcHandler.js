module.exports = function webrtcHandler(io, socket, { connectedCalls }) {
  for (const event of ['webrtc_offer', 'webrtc_answer', 'webrtc_ice_candidate']) {
    socket.on(event, (data) => {
      const c = connectedCalls.get(data.roomId);
      if (!c || (data.callUUID && data.callUUID !== c.callUUID)) return;
      const target = socket.id === c.caller ? c.receiver : socket.id === c.receiver ? c.caller : null;
      if (target) io.to(target).emit(event, { ...data, callUUID: c.callUUID });
    });
  }
};
