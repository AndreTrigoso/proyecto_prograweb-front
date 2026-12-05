const BASE_URL = import.meta.env.VITE_API_URL?.replace(/\/+$/, '');

export async function apiRequest(endpoint, method = 'GET', body) {
  if (!BASE_URL) {
    throw new Error('VITE_API_URL no está configurada');
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json'
    },
    ...(body !== undefined && {
      body: JSON.stringify(body)
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Error en la solicitud');
  }

  return data;
}

export default apiRequest;
