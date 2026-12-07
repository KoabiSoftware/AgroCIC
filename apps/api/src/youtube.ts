export const youtubeWatchUrl = /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/;

export function normalizeYoutubeUrl(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const input = value.trim();
  if (!input) return null;
  if (input.length > 2048) return input;
  try {
    const url = new URL(input);
    if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password) return input;
    const [, route, pathId, extra] = url.pathname.split('/');
    let id: string | null = null;
    if (url.hostname === 'youtu.be' && !pathId) id = route;
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      if (route === 'watch' && !pathId) id = url.searchParams.get('v');
      if (['shorts', 'live', 'embed'].includes(route) && !extra) id = pathId;
    }
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return `https://www.youtube.com/watch?v=${id}`;
  } catch {
    // Let DTO validation report an invalid URL.
  }
  return input;
}
