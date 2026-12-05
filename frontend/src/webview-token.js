// A URL fragment is kept on the device until the app exchanges the token.
export function takeWebViewToken(location, history) {
  const url = new URL(location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const inQuery = url.searchParams.getAll('token');
  const inFragment = fragment.getAll('token');
  const tokens = [...inQuery, ...inFragment];
  if (!tokens.length) return null;

  url.searchParams.delete('token');
  if (inFragment.length) {
    fragment.delete('token');
    url.hash = fragment.toString();
  }
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  return tokens.length === 1 && tokens[0] ? tokens[0] : null;
}
