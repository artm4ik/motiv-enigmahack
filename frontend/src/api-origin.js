export function isProtectedEndpoint(address, androidEmulator = false) {
  try {
    const url = new URL(address);
    if (url.username || url.password) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:'
      && (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        || (androidEmulator && url.hostname === '10.0.2.2'));
  } catch {
    return false;
  }
}
