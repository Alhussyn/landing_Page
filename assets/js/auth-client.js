((root) => {
  const DEFAULT_HEADERS = {
    'X-Requested-With': 'DVTCH-Web'
  };

  const state = {
    accessToken: null,
    user: null,
    expiresAt: 0,
    refreshPromise: null,
    bootstrapped: false,
    listeners: new Set()
  };

  function notify() {
    const snapshot = {
      user: state.user,
      authenticated: Boolean(state.user && state.accessToken)
    };
    state.listeners.forEach(fn => {
      try {
        fn(snapshot);
      } catch {
        // Ignore subscriber errors.
      }
    });
  }

  function setSession(payload) {
    if (!payload || !payload.accessToken || !payload.user) {
      clearSession();
      return null;
    }
    const ttlSec = Number(payload.expiresIn || 900);
    state.accessToken = payload.accessToken;
    state.user = payload.user;
    state.expiresAt = Date.now() + Math.max(30, ttlSec - 15) * 1000;
    state.bootstrapped = true;
    notify();
    return state.user;
  }

  function clearSession() {
    state.accessToken = null;
    state.user = null;
    state.expiresAt = 0;
    state.bootstrapped = true;
    notify();
  }

  function sanitizeNextUrl(raw) {
    const fallback = '/account/';
    if (!raw || typeof raw !== 'string') return fallback;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
    return trimmed;
  }

  async function refreshSession({ force = false } = {}) {
    if (!force && state.accessToken && state.user && Date.now() < state.expiresAt) {
      return state.user;
    }
    if (state.refreshPromise) {
      return state.refreshPromise;
    }

    state.refreshPromise = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { ...DEFAULT_HEADERS }
        });
        if (!res.ok) {
          clearSession();
          return null;
        }
        const data = await res.json();
        return setSession(data);
      } catch {
        clearSession();
        return null;
      } finally {
        state.refreshPromise = null;
      }
    })();

    return state.refreshPromise;
  }

  function hasSessionHint() {
    return document.cookie.split(';').some(part => part.trim().startsWith('dvtch_session='));
  }

  async function ensureSession({ probe = false } = {}) {
    if (state.accessToken && state.user && Date.now() < state.expiresAt) {
      return state.user;
    }
    if (!probe && !hasSessionHint()) {
      clearSession();
      return null;
    }
    return refreshSession();
  }

  async function authFetch(url, options = {}) {
    await ensureSession();
    const buildHeaders = token => {
      const headers = new Headers(options.headers || {});
      headers.set('X-Requested-With', 'DVTCH-Web');
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return headers;
    };

    let res = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers: buildHeaders(state.accessToken)
    });

    // Single-flight refresh retry at most once on 401 to avoid infinite loops.
    if (res.status === 401 && !options._retried) {
      const refreshedUser = await refreshSession({ force: true });
      if (refreshedUser && state.accessToken) {
        res = await fetch(url, {
          ...options,
          _retried: true,
          credentials: 'same-origin',
          headers: buildHeaders(state.accessToken)
        });
      }
    }

    return res;
  }

  async function register(payload) {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...DEFAULT_HEADERS
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'Unable to create your account.');
      err.status = res.status;
      err.fieldErrors = data.fieldErrors || {};
      throw err;
    }
    setSession(data);
    return data.user;
  }

  async function login(payload) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...DEFAULT_HEADERS
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'Invalid email or password.');
      err.status = res.status;
      err.fieldErrors = data.fieldErrors || {};
      throw err;
    }
    setSession(data);
    return data.user;
  }

  async function logout() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { ...DEFAULT_HEADERS }
      });
    } finally {
      clearSession();
    }
  }

  async function requirePageAuth({ requiredRole = null } = {}) {
    const user = await ensureSession({ probe: true });
    if (!user) {
      const target = `${window.location.pathname}${window.location.search}`;
      window.location.replace(`/signin/?next=${encodeURIComponent(target)}`);
      return null;
    }
    if (requiredRole && !(Array.isArray(user.roles) && user.roles.includes(requiredRole))) {
      window.location.replace('/account/?forbidden=1');
      return null;
    }
    return user;
  }

  function onChange(listener) {
    state.listeners.add(listener);
    if (state.bootstrapped) {
      listener({
        user: state.user,
        authenticated: Boolean(state.user && state.accessToken)
      });
    }
    return () => state.listeners.delete(listener);
  }

  root.DVTCHAuth = {
    getUser: () => state.user,
    getAccessToken: () => state.accessToken,
    sanitizeNextUrl,
    ensureSession,
    refreshSession,
    authFetch,
    register,
    login,
    logout,
    requirePageAuth,
    onChange
  };
})(window);
