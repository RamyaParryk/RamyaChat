import { idToken } from '../services/identity';
const BASE_URL = process.env.EXPO_PUBLIC_API_URL;

export const apiClient = {
  // 🌟 GETリクエスト用（データ取得）
  get: async (endpoint: string) => {
    const res = await fetch(`${BASE_URL}${endpoint}`, { headers: { Authorization: 'Bearer ' + await idToken() } });
    if (!res.ok) throw new Error(`API Error: ${res.status}`);
    return res.json();
  },
  
  // 🌟 POSTリクエスト用（JSONデータの送信）
  post: async (endpoint: string, body: unknown, expectedUid?: string, signal?: AbortSignal) => {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST', signal,
      headers: { Authorization: 'Bearer ' + await idToken(expectedUid), 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`API Error: ${res.status}`);
    return res.json();
  },

  // 🌟 画像やファイルのアップロード用（FormDataの送信）
  postForm: async (endpoint: string, formData: FormData) => {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST',
      // FormDataを送る時は、システムが自動でContent-Typeを設定してくれるからヘッダーは不要
      headers: { Authorization: 'Bearer ' + await idToken() },
      body: formData, 
    });
    if (!res.ok) throw new Error(`API Error: ${res.status}`);
    return res.json();
  }
};