import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { auth } from '../utils/firebaseConfig';
import { apiClient } from '../utils/api';

export async function deleteOwnAccount(password: string, expectedUid: string) {
  const user = auth.currentUser;
  if (!user?.email || !password || user.uid !== expectedUid) throw Error('Sign in required');
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  if (auth.currentUser !== user) throw Error('Account changed');
  // No legacy fallback. Only the authenticated server completes deletion.
  const result = await apiClient.post('/v2/delete-account', {}, expectedUid);
  if (result?.success !== true || result.uid !== expectedUid) throw Error('Deletion not confirmed');
}
