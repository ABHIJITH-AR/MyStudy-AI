const TOKEN_KEY = 'msai_token';
const USER_KEY = 'msai_user';

export class ApiError extends Error {
  constructor(message, status = 0, code = 'ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshing = null;

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const getCachedUser = () => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
};

export const setSession = (accessToken, user) => {
  if (accessToken) localStorage.setItem(TOKEN_KEY, accessToken);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
};

export const setUser = (user) => {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
};

export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

const parseResponse = async (response) => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
};

const refreshToken = async () => {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const response = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' }
        });
        const data = await parseResponse(response);
        if (!response.ok) throw new ApiError(data?.message || 'Session expired.', response.status, data?.code);
        setSession(data.accessToken, data.user);
        return data.accessToken;
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
};

export const request = async (path, { method = 'GET', body, headers = {}, raw = false, retry = true, timeout = 0 } = {}) => {
  const finalHeaders = { ...headers };
  const token = getToken();
  if (token) finalHeaders.Authorization = `Bearer ${token}`;

  let payload = body;
  if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') {
    finalHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const controller = timeout > 0 ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;

  let response;
  try {
    response = await fetch(path, {
      method,
      headers: finalHeaders,
      body: payload,
      credentials: 'include',
      signal: controller?.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ApiError('Request timed out. Please try again.', 0, 'TIMEOUT');
    }
    throw new ApiError('Network error. Check your connection and try again.', 0, 'NETWORK_ERROR');
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (response.status === 401 && retry && !path.includes('/auth/refresh') && !path.includes('/auth/login')) {
    try {
      await refreshToken();
      return await request(path, { method, body, headers, raw, retry: false });
    } catch {
      clearSession();
      if (!location.pathname.includes('login') && !location.pathname.includes('register')) {
        location.replace('/login.html');
      }
      throw new ApiError('Your session expired. Please sign in again.', 401, 'AUTH_REQUIRED');
    }
  }

  if (raw) {
    if (!response.ok) {
      const data = await parseResponse(response);
      throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status, data?.code);
    }
    return response;
  }

  const data = await parseResponse(response);
  if (!response.ok) {
    throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status, data?.code, data?.details);
  }
  return data;
};

export const api = {
  get: (path, options = {}) => request(path, options),
  post: (path, body, options = {}) => request(path, { method: 'POST', body, ...options }),
  patch: (path, body, options = {}) => request(path, { method: 'PATCH', body, ...options }),
  put: (path, body, options = {}) => request(path, { method: 'PUT', body, ...options }),
  del: (path, body, options = {}) => request(path, { method: 'DELETE', body, ...options }),
  upload: (path, formData, options = {}) => request(path, { method: 'POST', body: formData, ...options }),
  raw: (path, options = {}) => request(path, { ...options, raw: true })
};

export const blobUrl = async (path) => {
  const response = await api.raw(path);
  const blob = await response.blob();
  return URL.createObjectURL(blob);
};

export const ensureSession = async () => {
  const cached = getCachedUser();
  try {
    const data = await request('/api/auth/me', { retry: true });
    setSession(null, data.user);
    return data.user;
  } catch (error) {
    if (cached && getToken()) {
      // refresh already attempted inside request; if still failing the user is signed out
    }
    throw error;
  }
};

export const login = async (email, password, rememberMe = false) => {
  const data = await api.post('/api/auth/login', { email, password, rememberMe });
  setSession(data.accessToken, data.user);
  return data;
};

export const logout = async () => {
  try {
    await api.post('/api/auth/logout');
  } catch {
    // ignore
  }
  clearSession();
};

export const hasSession = () => Boolean(getToken() || getCachedUser());
