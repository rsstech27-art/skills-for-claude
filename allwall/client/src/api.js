/**
 * Тонкая обёртка над fetch для общения с backend API (server/server.js).
 * Все функции возвращают Promise с распарсенными данными или бросают Error
 * с текстом из { error } бэкенда, если ответ не ok.
 */

async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  if (!res.ok) {
    let message = `Ошибка запроса (${res.status})`;
    try {
      const body = await res.json();
      if (body.error) message = body.error;
    } catch {
      // тело не JSON — оставляем дефолтное сообщение
    }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  listBrands: () => request('/brands'),
  listPanels: (brandId) => request(brandId ? `/panels?brandId=${brandId}` : '/panels'),
  createPanel: (data) => request('/panels', { method: 'POST', body: JSON.stringify(data) }),

  listRates: () => request('/rates'),
  updateRate: (code, price) => request(`/rates/${code}`, { method: 'PATCH', body: JSON.stringify({ price }) }),

  listProjects: () => request('/projects'),
  createProject: (data) => request('/projects', { method: 'POST', body: JSON.stringify(data) }),
  getProject: (id) => request(`/projects/${id}`),
  updateProjectStatus: (id, status) => request(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  addProjectItem: (projectId, data) =>
    request(`/projects/${projectId}/items`, { method: 'POST', body: JSON.stringify(data) }),
  updateProjectItem: (itemId, data) =>
    request(`/items/${itemId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteProjectItem: (itemId) => request(`/items/${itemId}`, { method: 'DELETE' }),

  kpUrl: (projectId, variant) => `/api/projects/${projectId}/kp?variant=${variant}`
};
