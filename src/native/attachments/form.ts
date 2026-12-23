export async function makeForm(kind: string, uri: string, name: string, type: string) {
  const form = new FormData();
  form.append(kind, { uri, name, type } as any);
  return form;
}
