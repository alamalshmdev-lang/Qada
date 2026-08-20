import { logoutChef } from './authService';

export function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('chef_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiRequest<T>(input: RequestInfo | URL, init: RequestInit = {}): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      ...getAuthHeaders(),
      ...init.headers,
    },
  });

  const body = await response.json().catch(() => null);

  if (response.status === 401) {
    logoutChef();
    if (window.location.pathname !== '/login') {
      window.location.replace('/login');
    }
    throw new Error('Session expirée. Veuillez vous reconnecter.');
  }

  if (!response.ok) {
    throw new Error(body?.error || 'Une erreur est survenue');
  }

  return body as T;
}
