export class UnauthorizedError extends Error {}

async function request(path, options) {
  const response = await fetch(path, options);
  if (response.ok) return response.json();
  const { error } = await response.json().catch(() => ({}));
  const message = error ?? `Le serveur a répondu ${response.status}.`;
  throw response.status === 401 ? new UnauthorizedError(message) : new Error(message);
}

export const signIn = (password) =>
  request('/api/session', { method: 'POST', body: new URLSearchParams({ password }) });
export const signOut = () => request('/api/session', { method: 'DELETE' });
export const fetchState = () => request('/api/properties');
export const startCollection = () => request('/api/collection', { method: 'POST' });
export const setFavorite = (id, isFavorite) =>
  request(`/api/listings/${id}/favorite`, { method: isFavorite ? 'PUT' : 'DELETE' });
