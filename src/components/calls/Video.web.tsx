import React, { useEffect, useRef } from 'react';
export const Video = ({ stream, style, isVideoCall }: { stream: any; style: any; isVideoCall?: boolean }) => {
  const ref = useRef<any>(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
      ref.current.muted = !!style.muted;
      ref.current.play().catch((err: any) => console.warn('自動再生がブロックされました:', err));
    }
  }, [stream, style.muted]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      style={
        isVideoCall === false
          ? { width: 1, height: 1, position: 'absolute', opacity: 0 }
          : {
              width: style.width || '100%',
              height: style.height || '100%',
              objectFit: 'cover',
              position: style.position || 'relative',
              top: style.top,
              right: style.right,
              borderRadius: style.borderRadius,
              borderWidth: style.borderWidth,
              borderColor: style.borderColor,
            }
      }
    />
  );
};
