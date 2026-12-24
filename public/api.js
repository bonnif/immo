async function request(path, method = 'GET') {
  const response = await fetch(path, { method });
  if (!response.ok) throw new Error(`Le serveur a répondu ${response.status}.`);
  return response.json();
}

export const fetchState = () => request('/api/properties');
export const startCollection = () => request('/api/collection', 'POST');
export const setFavorite = (id, isFavorite) =>
  request(`/api/listings/${id}/favorite`, isFavorite ? 'PUT' : 'DELETE');
