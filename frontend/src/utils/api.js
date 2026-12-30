const DEFAULT_API_BASE = 'http://192.168.188.44:4050/api';
const RUNTIME_API_KEY = 'attendflow-api-url';
const apiDiagBuffer = [];

function isLoopbackApiUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function recordApiDiag(entry) {
  const row = { ts: new Date().toISOString(), ...entry };
  apiDiagBuffer.push(row);
  if (apiDiagBuffer.length > 100) apiDiagBuffer.shift();
  if (import.meta.env.DEV && (row.category || row.durationMs >= 1000)) {
    console.info('[APIDiag]', row);
  }
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.__ATTENDFLOW_API_DIAGNOSTICS__ = () => [...apiDiagBuffer];
}

export function normalizeApiBase(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${parsed.origin}/api`;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function getApiBase() {
  const desktopServerUrl = (() => {
    try {
      return normalizeApiBase(window?.electronAPI?.serverUrl);
    } catch {
      return null;
    }
  })();

  const buildUrl = normalizeApiBase(import.meta.env.VITE_API_URL);
  const isPackagedDesktop = Boolean(typeof window !== 'undefined' && window.electronAPI?.isPackaged);

  try {
    const storedOverride = normalizeApiBase(localStorage.getItem(RUNTIME_API_KEY));
    if (storedOverride) {
      // Guard packaged desktop builds from ANY stale localhost cache overriding the central LAN backend
      const ignoreStaleLocalhost = isPackagedDesktop && isLoopbackApiUrl(storedOverride);
      if (!ignoreStaleLocalhost) {
        return storedOverride;
      }
    }
  } catch {
    // Ignore storage access errors
  }

  if (desktopServerUrl) return desktopServerUrl;
  return buildUrl || DEFAULT_API_BASE;
}

export async function setRuntimeApiBase(nextUrl) {
  if (!nextUrl || !nextUrl.trim()) {
    try {
      localStorage.removeItem(RUNTIME_API_KEY);
    } catch {
      // Ignore storage errors
    }
    if (window?.electronAPI?.setServerUrl) {
      await window.electronAPI.setServerUrl(null);
    }
    return getApiBase();
  }

  const normalized = normalizeApiBase(nextUrl);
  if (!normalized) {
    throw new Error('Enter a valid http:// or https:// server URL (e.g. http://192.168.1.10:4050/api).');
  }

  try {
    localStorage.setItem(RUNTIME_API_KEY, normalized);
  } catch {
    // Ignore storage errors
  }
  if (window?.electronAPI?.setServerUrl) {
    await window.electronAPI.setServerUrl(normalized);
  }
  return normalized;
}

const API_BASE = getApiBase();

const REFRESH_TOKEN_KEY = 'attendflow-refresh-token';

export function getToken() {
  return localStorage.getItem('attendflow-token');
}

export function setToken(token) {
  if (token) localStorage.setItem('attendflow-token', token);
  else localStorage.removeItem('attendflow-token');
}

export function getRefreshToken() {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setRefreshToken(token) {
  try {
    if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
    else localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

let pendingRefreshPromise = null;

export async function refreshAuthSession() {
  if (pendingRefreshPromise) return pendingRefreshPromise;
  const rt = getRefreshToken();
  if (!rt) return null;

  pendingRefreshPromise = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
    try {
      const base = getApiBase();
      const res = await fetch(`${base}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: rt }),
        signal: controller?.signal,
      });
      if (res.status === 401 || res.status === 403) {
        // Server explicitly rejected/revoked the refresh token
        setToken(null);
        setRefreshToken(null);
        return { revoked: true };
      }
      if (!res.ok) {
        // Transient server error — keep tokens so user is NOT logged out
        return { networkError: true, status: res.status };
      }
      const data = await res.json();
      if (data?.token) setToken(data.token);
      if (data?.refreshToken) setRefreshToken(data.refreshToken);
      return data;
    } catch {
      // Network timeout / offline — keep tokens so persistent login survives outages!
      return { networkError: true };
    } finally {
      if (timer) clearTimeout(timer);
      pendingRefreshPromise = null;
    }
  })();

  return pendingRefreshPromise;
}

export function classifyConnectionError(err, baseUrl) {
  const rawMsg = String(err?.message || '');
  if (err?.name === 'AbortError' || /timed?\s*out/i.test(rawMsg)) {
    return {
      type: 'timeout',
      message: `Connection timeout: AttendFlow server at ${baseUrl} did not respond in time.`,
    };
  }
  if (/cert|ssl|tls|self[-_ ]signed|authority invalid/i.test(rawMsg)) {
    return {
      type: 'ssl_error',
      message: `SSL certificate error while connecting to ${baseUrl}. Check HTTPS certificate trust.`,
    };
  }
  return {
    type: 'unreachable',
    message: `Server unreachable (${baseUrl}). Ensure the central AttendFlow backend is running and accessible on the network.`,
  };
}

export async function testServerConnection(rawUrl) {
  const target = rawUrl === undefined ? getApiBase() : normalizeApiBase(rawUrl);
  if (!target) {
    return {
      ok: false,
      status: 'invalid_url',
      url: String(rawUrl || ''),
      database: null,
      message: 'Enter a valid http:// or https:// server URL (e.g. http://192.168.188.44:4050/api).',
    };
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${target}/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

    if (res.status === 503 || data?.database?.connected === false) {
      return {
        ok: false,
        status: 'db_unavailable',
        url: target,
        database: data?.database || { connected: false },
        message: data?.error || 'Backend reached, but central MySQL database is unavailable.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: 'server_error',
        url: target,
        database: data?.database || null,
        message: data?.error || `Server error (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      status: 'connected',
      url: target,
      database: data?.database || { connected: true },
      message: 'Connected to AttendFlow central server.',
    };
  } catch (err) {
    const classified = classifyConnectionError(err, target);
    return {
      ok: false,
      status: classified.type,
      url: target,
      database: null,
      message: classified.message,
    };
  } finally {
    clearTimeout(timerId);
  }
}

export function notifySessionExpired(detail = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('attendflow:session-expired', { detail }));
  } catch {
    // Ignore event dispatch failure
  }
}

export function notifyApiConnectivity(detail = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('attendflow:api-connectivity', { detail }));
  } catch {
    // Ignore event dispatch failure
  }
}

function resolveRequestTimeoutMs(path, explicitTimeoutMs) {
  if (Number.isFinite(explicitTimeoutMs) && explicitTimeoutMs > 0) {
    return explicitTimeoutMs;
  }
  const cleanPath = String(path || '').toLowerCase();
  if (cleanPath.startsWith('/reports') || cleanPath.includes('export')) {
    return 60000;
  }
  if (cleanPath.startsWith('/health')) {
    return 5000;
  }
  return 15000;
}

export async function apiRequest(path, options = {}) {
  const baseUrl = getApiBase();
  const method = String(options.method || 'GET').toUpperCase();
  const isSafeMethod = method === 'GET' || method === 'HEAD';
  const maxAttempts = isSafeMethod && !options.noRetry && !options.signal ? 2 : 1;
  const timeoutMs = resolveRequestTimeoutMs(path, options.timeoutMs);

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const token = getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    const controller = !options.signal && timeoutMs > 0 ? new AbortController() : null;
    const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    const startMs = Date.now();
    const cleanEndpoint = String(path || '').split('?')[0];

    let res;
    try {
      const {
        timeoutMs: _ignoredTimeout,
        suppressSessionExpiredEvent,
        noRetry,
        ...fetchOptions
      } = options;
      void _ignoredTimeout;
      void suppressSessionExpiredEvent;
      void noRetry;
      if (
        fetchOptions.body !== undefined &&
        fetchOptions.body !== null &&
        typeof fetchOptions.body === 'object' &&
        !(fetchOptions.body instanceof FormData) &&
        !(fetchOptions.body instanceof Blob) &&
        !(fetchOptions.body instanceof ArrayBuffer) &&
        !(fetchOptions.body instanceof URLSearchParams)
      ) {
        fetchOptions.body = JSON.stringify(fetchOptions.body);
      }
      res = await fetch(`${baseUrl}${path}`, {
        ...fetchOptions,
        headers,
        signal: options.signal || controller?.signal,
      });
    } catch (err) {
      if (timerId) clearTimeout(timerId);
      const durationMs = Date.now() - startMs;
      if (options.signal?.aborted) {
        throw err;
      }
      const classified = classifyConnectionError(err, baseUrl);
      const networkErr = new Error(classified.message);
      networkErr.code = classified.type;
      networkErr.retryable = true;
      lastError = networkErr;

      recordApiDiag({
        endpoint: cleanEndpoint,
        method,
        durationMs,
        status: 0,
        category: classified.type,
      });

      if (attempt < maxAttempts) {
        const jitter = 250 + Math.floor(Math.random() * 300);
        await new Promise((r) => setTimeout(r, jitter));
        continue;
      }

      notifyApiConnectivity({
        ok: false,
        category: classified.type,
        endpoint: cleanEndpoint,
        durationMs,
        message: classified.message,
      });
      throw networkErr;
    } finally {
      if (timerId) clearTimeout(timerId);
    }

    const durationMs = Date.now() - startMs;

    if (res.status === 401) {
      const isAuthPath =
        String(path || '').startsWith('/auth/login') ||
        String(path || '').startsWith('/auth/refresh');
      if (!isAuthPath && !options._refreshRetried && !options.skipAutoRefresh && getRefreshToken()) {
        const refreshed = await refreshAuthSession();
        if (refreshed?.token) {
          return apiRequest(path, { ...options, _refreshRetried: true });
        }
      }
      if (!options.skipAutoRefresh) {
        setToken(null);
      }
      if (!options.suppressSessionExpiredEvent && !isAuthPath) {
        notifySessionExpired({ status: 401, code: 'SESSION_EXPIRED', path });
      }
    }

    if (res.status === 503 && attempt < maxAttempts) {
      recordApiDiag({
        endpoint: cleanEndpoint,
        method,
        durationMs,
        status: 503,
        category: 'db_unavailable_retry',
      });
      const jitter = 300 + Math.floor(Math.random() * 300);
      await new Promise((r) => setTimeout(r, jitter));
      continue;
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (!res.ok) {
        let message = data.error || data.message || `Request failed (${res.status})`;
        let code = data.code;
        let retryable =
          data.retryable !== undefined
            ? Boolean(data.retryable)
            : res.status === 429 || res.status >= 500;
        if (res.status === 401) {
          code = code || 'SESSION_EXPIRED';
          retryable = false;
        } else if (res.status === 503) {
          message = data.error || data.message || 'Database unavailable. Please contact your administrator.';
          code = code || 'DATABASE_UNAVAILABLE';
          retryable = true;
        } else if (res.status >= 500 && !data.error && !data.message) {
          message = `Server error (${res.status}). Please try again later.`;
          code = code || 'SERVER_ERROR';
          retryable = true;
        }

        recordApiDiag({
          endpoint: cleanEndpoint,
          method,
          durationMs,
          status: res.status,
          category: code || `http_${res.status}`,
        });

        if (res.status >= 500) {
          notifyApiConnectivity({
            ok: false,
            category: code || 'server_error',
            status: res.status,
            endpoint: cleanEndpoint,
            durationMs,
            message,
          });
        } else {
          notifyApiConnectivity({ ok: true, status: res.status, endpoint: cleanEndpoint, durationMs });
        }

        const err = new Error(message);
        err.status = res.status;
        err.retryable = retryable;
        if (code) err.code = code;
        throw err;
      }

      recordApiDiag({ endpoint: cleanEndpoint, method, durationMs, status: res.status, category: null });
      notifyApiConnectivity({ ok: true, status: res.status, endpoint: cleanEndpoint, durationMs });
      return data;
    }

    if (!res.ok) {
      const err = new Error(
        res.status === 503
          ? 'Database unavailable. Please contact your administrator.'
          : res.status >= 500
            ? `Server error (${res.status}). Please try again later.`
            : `Request failed (${res.status})`
      );
      err.status = res.status;
      err.retryable = res.status === 429 || res.status >= 500;
      recordApiDiag({ endpoint: cleanEndpoint, method, durationMs, status: res.status, category: `http_${res.status}` });
      if (res.status >= 500) {
        notifyApiConnectivity({
          ok: false,
          category: 'server_error',
          status: res.status,
          endpoint: cleanEndpoint,
          durationMs,
          message: err.message,
        });
      }
      throw err;
    }

    recordApiDiag({ endpoint: cleanEndpoint, method, durationMs, status: res.status, category: null });
    notifyApiConnectivity({ ok: true, status: res.status, endpoint: cleanEndpoint, durationMs });
    return res;
  }

  throw lastError || new Error('Unable to complete request.');
}

export function getSocketOrigin() {
  return getApiBase().replace(/\/api\/?$/, '');
}

export function uploadChatMessageWithProgress(conversationId, formData, onProgress, abortSignal = null) {
  return new Promise((resolve, reject) => {
    const token = getToken();
    const baseUrl = getApiBase();
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${baseUrl}/chat/conversations/${conversationId}/messages`, true);
    xhr.timeout = 10 * 60 * 1000;
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    const onAbortSignal = () => xhr.abort();
    if (abortSignal) {
      if (abortSignal.aborted) {
        const cancelErr = new Error('Upload canceled.');
        cancelErr.code = 'UPLOAD_CANCELED';
        cancelErr.retryable = false;
        reject(cancelErr);
        return;
      }
      abortSignal.addEventListener('abort', onAbortSignal, { once: true });
    }

    const cleanup = () => {
      if (abortSignal) abortSignal.removeEventListener('abort', onAbortSignal);
    };

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      cleanup();
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status === 401) {
        setToken(null);
        notifySessionExpired({ status: 401, code: 'SESSION_EXPIRED', path: '/chat/messages' });
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        const err = new Error(data.error || data.message || `Upload failed (${xhr.status})`);
        err.status = xhr.status;
        err.code = data.code || (xhr.status === 401 ? 'SESSION_EXPIRED' : xhr.status >= 500 ? 'TEMPORARY_CONNECTION_FAILURE' : 'VALIDATION_ERROR');
        err.retryable =
          data.retryable !== undefined
            ? Boolean(data.retryable)
            : xhr.status === 429 || xhr.status >= 500;
        reject(err);
      }
    };

    xhr.onabort = () => {
      cleanup();
      const cancelErr = new Error('Upload canceled.');
      cancelErr.code = 'UPLOAD_CANCELED';
      cancelErr.retryable = false;
      reject(cancelErr);
    };

    xhr.ontimeout = () => {
      cleanup();
      const timeoutErr = new Error('Upload timed out. Please check your connection and try again.');
      timeoutErr.code = 'timeout';
      timeoutErr.retryable = true;
      reject(timeoutErr);
    };

    xhr.onerror = () => {
      cleanup();
      const netErr = new Error(`Unable to upload file to server (${baseUrl}).`);
      netErr.code = 'TEMPORARY_CONNECTION_FAILURE';
      netErr.retryable = true;
      reject(netErr);
    };

    xhr.send(formData);
  });
}

export async function sendChatMessageViaHttp({
  conversationId,
  text = '',
  clientMessageId,
  files = [],
  onUploadProgress = null,
  abortSignal = null,
}) {
  const convId = Number(conversationId);
  if (Array.isArray(files) && files.length > 0) {
    const formData = new FormData();
    if (text) formData.append('text', text);
    if (clientMessageId) formData.append('clientMessageId', clientMessageId);
    for (const f of files) {
      formData.append('files', f);
    }
    return uploadChatMessageWithProgress(convId, formData, onUploadProgress, abortSignal);
  }

  return apiRequest(`/chat/conversations/${convId}/messages`, {
    method: 'POST',
    timeoutMs: 15000,
    signal: abortSignal || undefined,
    body: JSON.stringify({
      text,
      clientMessageId,
    }),
  });
}

export async function checkChatMessageStatus(conversationId, clientMessageId) {
  const convId = Number(conversationId);
  const cid = String(clientMessageId || '').trim();
  if (!convId || !cid) return { exists: false, message: null };
  return apiRequest(
    `/chat/conversations/${convId}/messages/status/${encodeURIComponent(cid)}`,
    {
      method: 'GET',
      timeoutMs: 8000,
      noRetry: true,
    }
  );
}

export async function fetchAuthorizedAttachmentBlob(attachmentId, { inline = false } = {}) {
  const token = getToken();
  const baseUrl = getApiBase();
  const qs = inline ? '?inline=1' : '';
  const res = await fetch(`${baseUrl}/chat/attachments/${attachmentId}/download${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401) {
    setToken(null);
    notifySessionExpired({ status: 401, code: 'SESSION_EXPIRED', path: '/chat/attachments' });
  }
  if (!res.ok) {
    let errText = `Download failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) errText = json.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(errText);
  }
  return res.blob();
}

export async function createGroupChatApi({ groupName, description = '', memberUserIds = [], avatarFile = null }) {
  if (avatarFile) {
    const token = getToken();
    const baseUrl = getApiBase();
    const formData = new FormData();
    formData.append('groupName', groupName);
    if (description) formData.append('description', description);
    formData.append('memberUserIds', JSON.stringify(memberUserIds));
    formData.append('avatar', avatarFile);

    const res = await fetch(`${baseUrl}/chat/groups`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to create group (${res.status})`);
    }
    return data;
  }

  return apiRequest('/chat/groups', {
    method: 'POST',
    body: JSON.stringify({ groupName, description, memberUserIds }),
  });
}

export async function uploadGroupAvatarApi(groupId, avatarFile) {
  const token = getToken();
  const baseUrl = getApiBase();
  const formData = new FormData();
  formData.append('avatar', avatarFile);
  const res = await fetch(`${baseUrl}/chat/groups/${Number(groupId)}/avatar`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to upload group picture (${res.status})`);
  }
  return data;
}

export async function fetchAuthorizedGroupAvatarBlob(groupId) {
  const token = getToken();
  const baseUrl = getApiBase();
  const res = await fetch(`${baseUrl}/chat/groups/${Number(groupId)}/avatar`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401) {
    setToken(null);
    notifySessionExpired({ status: 401, code: 'SESSION_EXPIRED', path: `/chat/groups/${groupId}/avatar` });
  }
  if (!res.ok) {
    throw new Error(`Unable to fetch group picture (${res.status})`);
  }
  return res.blob();
}

export { API_BASE, DEFAULT_API_BASE };
