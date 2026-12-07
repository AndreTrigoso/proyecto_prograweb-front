const BASE_URL = import.meta.env.VITE_API_URL || 'https://proyecto-prograweb-back.vercel.app';

const getBaseUrl = () => BASE_URL.trim().replace(/\/+$/, '');

const request = async (method, path, body) => {
  const base = getBaseUrl();
  if (!base) {
    const error = new Error('Configura BASE_URL en frontend/src/services/api.js con tu enlace de Vercel.');
    error.status = 0;
    error.isNetworkError = true;
    throw error;
  }

  const headers = { 'Content-Type': 'application/json' };
  let res;

  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    const error = new Error('No se pudo conectar con el servidor backend.');
    error.status = 0;
    error.isNetworkError = true;
    throw error;
  }

  let data = null;
  const text = await res.text();

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const error = new Error(data?.message || `HTTP ${res.status}`);
    error.status = res.status;
    error.data = data;
    throw error;
  }

  return data;
};

const api = {
  baseUrl: getBaseUrl(),
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path)
};

export default api;
