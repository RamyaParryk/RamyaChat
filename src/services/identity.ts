import { auth } from '../utils/firebaseConfig';

export async function idToken(expectedUid?: string) {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user || (expectedUid && user.uid !== expectedUid)) throw Error('Sign in required');
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw Error('Account changed');
  return token;
}

// Socket.IO calls this again on every reconnect.
export function socketAuth(done: (credentials: {token?: string}) => void) {
  void idToken().then(token => done({token}), () => done({}));
}

// Keep a long-running call on the same socket when its sign-in token expires.
export function withRenewal<T extends import('socket.io-client').Socket>(socket: T): T {
  socket.on('identity_refresh', (reply: unknown) => {
    if (typeof reply === 'function') void idToken().then(token => reply(token), () => reply(null));
  });
  return socket;
}
