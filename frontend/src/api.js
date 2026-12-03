import { API_URL } from './config.js';

// RNF-02: el JWT vive en sessionStorage (se borra al cerrar la pestaña) y viaja en
// el encabezado Authorization: Bearer en cada petición.
const TOKEN_KEY = 'bic_token';
const USER_KEY = 'bic_usuario';

export const session = {
  getToken: () => sessionStorage.getItem(TOKEN_KEY),
  getUser: () => {
    try {
      return JSON.parse(sessionStorage.getItem(USER_KEY));
    } catch {
      return null;
    }
  },
  save: (token, usuario) => {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(usuario));
  },
  clear: () => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  },
};

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = 'GET', json, form } = {}) {
  const headers = {};
  const token = session.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  }
  if (form) body = form;

  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, { method, headers, body });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor');
  }

  if (!res.ok) {
    // Token vencido o turno cerrado en otro lugar: se avisa a la app para volver al login
    if (res.status === 401 && token) {
      session.clear();
      window.dispatchEvent(new Event('auth-expired'));
    }
    let msg = `Error ${res.status}`;
    try {
      msg = (await res.json()).error || msg;
    } catch {
      /* sin cuerpo JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return res;
}

const jsonOf = async (p, o) => (await request(p, o)).json();

export const qs = (params) => {
  const u = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') u.set(k, v);
  });
  const s = u.toString();
  return s ? `?${s}` : '';
};

export const api = {
  get: (p) => jsonOf(p),
  post: (p, json) => jsonOf(p, { method: 'POST', json }),
  patch: (p, json) => jsonOf(p, { method: 'PATCH', json }),
  delete: (p) => jsonOf(p, { method: 'DELETE' }),
  upload: (p, form) => jsonOf(p, { method: 'POST', form }),
  /** Descarga binaria (PDF) con el token; devuelve { blob, headers }. */
  blob: async (p) => {
    const res = await request(p);
    return { blob: await res.blob(), headers: res.headers };
  },
  /** Descarga un archivo (Excel) y dispara el guardado en el navegador. */
  download: async (p, filename) => {
    const { blob } = await api.blob(p);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};
