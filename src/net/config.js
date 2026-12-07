// Where the lane server is. SERVER_URL is filled in when the server goes live on Render (empty = play solo).
export const SERVER_URL = 'https://newton-cup-server.onrender.com';

export function serverUrl(params, loc = location) {
  if (params.has('solo')) return null;
  if (params.get('server')) return params.get('server');
  const local = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
  if (local) return params.has('test') ? 'http://localhost:3998' : 'http://localhost:3000';
  return SERVER_URL || null;
}
