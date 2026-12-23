import React from 'react';
import { RTCView } from 'react-native-webrtc';
export function Video({ stream, style, isVideoCall }: { stream: any; style: any; isVideoCall?: boolean }) {
  if (!isVideoCall) return null;
  const { muted, ...layout } = style;
  return <RTCView streamURL={stream.toURL()} style={layout} objectFit="cover" zOrder={muted ? 1 : 0} />;
}
