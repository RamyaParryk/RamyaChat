import type { Socket } from 'socket.io-client';
export type CallRequest = {
  socket: Socket;
  roomId: string;
  user: { _id: string; name?: string; displayName?: string };
  chatPartner: { username: string; displayName: string; avatar?: string };
  video: boolean;
} & (
  | { kind: 'outgoing' }
  | { kind: 'incoming'; id: string | null; auto: boolean; expires: number; tracked: boolean; from?: string }
);
