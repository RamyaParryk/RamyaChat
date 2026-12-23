import { socketAuth, withRenewal } from '../services/identity';
import { io, type Socket } from 'socket.io-client';
export const createRoomSocket = () =>
  withRenewal(io(process.env.EXPO_PUBLIC_API_URL, { auth: socketAuth,  autoConnect: false, forceNew: true }));
// The call must retain the exact socket that joined the room.
const counts = new WeakMap<Socket, number>();
export function retain(socket: Socket) {
  counts.set(socket, (counts.get(socket) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (counts.get(socket) ?? 1) - 1;
    if (left) {
      counts.set(socket, left);
      return;
    }
    counts.delete(socket);
    socket.disconnect();
  };
}
