const createCalls = require('../services/callService');
const presence = require('./presenceHandler');
const messages = require('./messageHandler');
const calls = require('./callHandler');
const webCalls = require('./webCallHandler');
const webrtc = require('./webrtcHandler');

module.exports = function registerChat(io) {
  const activeUsers = new Map();
  const state = createCalls(io);
  io.on('connection', (socket) => {
    webCalls(io, socket, state);
    presence(io, socket, activeUsers);
    messages(io, socket);
    calls(io, socket, state);
    webrtc(io, socket, state);
  });
};
