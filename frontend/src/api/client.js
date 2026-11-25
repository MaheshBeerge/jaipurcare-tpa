const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

const STORAGE_KEY = 'jaipurcare_auth';

export function getStoredAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredAuth(auth) {
  if (!auth) {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
  }
}

let refreshPromise = null;

async function refreshTokens() {
  if (refreshPromise) return refreshPromise;
  const auth = getStoredAuth();
  if (!auth?.refreshToken) return null;

  refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: auth.refreshToken }),
  })
    .then(async (res) => {
      if (!res.ok) {
        setStoredAuth(null);
        return null;
      }
      const data = await res.json();
      setStoredAuth(data);
      return data;
    })
    .catch(() => {
      setStoredAuth(null);
      return null;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, isFormData = false, retry = true } = options;
  const auth = getStoredAuth();

  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth?.accessToken) {
    headers.Authorization = `Bearer ${auth.accessToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && retry && auth?.refreshToken && !path.startsWith('/auth/')) {
    const refreshed = await refreshTokens();
    if (refreshed?.accessToken) {
      return apiRequest(path, { ...options, retry: false });
    }
  }

  if (res.status === 204) {
    return null;
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = payload?.error?.message || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.code = payload?.error?.code;
    err.details = payload?.error?.details;
    throw err;
  }

  return payload;
}

export function getAttachmentDownloadUrl(id) {
  return `${API_BASE}/attachments/${id}/download`;
}
