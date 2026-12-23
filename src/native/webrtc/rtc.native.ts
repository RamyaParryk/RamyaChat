import { RTCPeerConnection, RTCIceCandidate, RTCSessionDescription, mediaDevices } from 'react-native-webrtc';
export const PeerConnectionClass = RTCPeerConnection,
  IceCandidateClass = RTCIceCandidate,
  SessionDescriptionClass = RTCSessionDescription;
export const getUserMediaFn = mediaDevices.getUserMedia.bind(mediaDevices);
