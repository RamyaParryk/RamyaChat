// Web and iOS use their existing Socket.IO / Expo paths.
export type Invite = {
  roomId: string; callUUID: string; callerUsername: string; callerName: string;
  callerAvatar: string; isVideo: boolean; owner: string; expires: number;
  phase: 'ring' | 'answer' | 'active'; system: boolean;
};
export function observeCalls(owner: string, show: (call: Invite) => void) { return () => {}; }
export function observeEnd(fn: (id: string) => void) { return () => {}; }
export function socketInvite(data: Record<string, unknown>) {}
export function finishNative(id: string | null) {}
export function connectedNative(id: string | null, stream: unknown, socketId?:string) {}
export function isLive(id: string) { return true; }
export function setOutgoing(value: boolean) {}
export function busy() { return false; }
export async function resetCalls() {}
export async function configureCalls() {}
export async function androidToken(): Promise<string | undefined> { return undefined; }
export function refreshToken(fn: (token: string) => void) { return () => {}; }
