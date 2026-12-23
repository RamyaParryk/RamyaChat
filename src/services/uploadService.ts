import { apiClient } from '../utils/api';
import { makeForm } from '../native/attachments/form';
export async function upload(kind: 'audio' | 'image' | 'file', uri: string, name: string, type: string) {
  const form = await makeForm(kind, uri, name, type);
  const data = await apiClient.postForm('/upload-chat-' + kind, form);
  if (!data?.url) throw Error('Missing URL');
  return kind === 'file' ? { file: data.url, fileName: data.fileName || name } : { [kind]: data.url };
}
