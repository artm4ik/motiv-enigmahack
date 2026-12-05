import { Platform } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { chatStreamType, readChatStream } from './chat-stream';
import { isProtectedEndpoint } from './api-origin';

const localUrl = Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
const baseUrl = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'web' ? '' : localUrl);

export async function request(path, { token, data, onProgress } = {}) {
  const isWeb = Platform.OS === 'web';
  if ((isWeb && !isProtectedEndpoint(window.location.origin))
    || (!baseUrl && !isWeb)
    || (baseUrl && !isProtectedEndpoint(baseUrl, Platform.OS === 'android'))) {
    throw new Error('Для подключения вне локальной разработки нужен HTTPS.');
  }
  const streaming = onProgress && typeof ReadableStream === 'function' && typeof TextDecoder === 'function';
  const headers = { Accept: streaming ? chatStreamType : 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (data) headers['Content-Type'] = 'application/json';
  const send = streaming ? expoFetch : fetch;
  const response = await send(`${baseUrl}/api${path}`, {
    method: data ? 'POST' : 'GET',
    headers,
    cache: 'no-store',
    body: data ? JSON.stringify(data) : undefined,
  });
  if (streaming && response.ok && response.headers.get('Content-Type')?.startsWith(chatStreamType)) {
    return readChatStream(response.body, onProgress);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    const error = new Error(payload?.message ?? 'Сервис временно недоступен. Попробуйте ещё раз.');
    error.code = payload?.code;
    error.status = response.status;
    throw error;
  }
  return payload;
}
