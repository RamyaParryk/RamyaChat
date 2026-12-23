export async function makeForm(kind: string, uri: string, name: string, type: string) {
  const response = await fetch(uri);
  if (!response.ok) throw Error('Attachment unavailable');
  const blob = await response.blob();
  const form = new FormData();
  if (kind === 'audio' && blob.type.includes('webm')) name = 'voice_message.webm';
  form.append(kind, blob.type ? blob : blob.slice(0, blob.size, type), name);
  return form;
}
