// Web globals can be absent during static export. Access them only at call setup.
export const PeerConnectionClass = globalThis.RTCPeerConnection;
export const IceCandidateClass = globalThis.RTCIceCandidate;
export const SessionDescriptionClass = globalThis.RTCSessionDescription;
export const getUserMediaFn = (options: MediaStreamConstraints) =>
  navigator.mediaDevices.getUserMedia(options);
