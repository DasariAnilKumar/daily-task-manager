import { useCallback, useEffect, useState } from 'react';
import { AuthContext } from './auth';
import { apiFetch } from '../utils/api';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const expire = () => setUser(null);
    window.addEventListener('session-expired', expire);
    const previousToken = localStorage.getItem('token');
    apiFetch('/api/auth/me', { signal: controller.signal, headers: previousToken ? { Authorization: 'Bearer ' + previousToken } : {} })
      .then(response => response.json())
      .then(profile => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setUser(profile);
      })
      .catch(error => {
        if (error.status === 401) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
        }
        if (!controller.signal.aborted && error.status !== 401) setSessionError('Could not check your session. Reload to try again.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => {
      controller.abort();
      window.removeEventListener('session-expired', expire);
    };
  }, []);

  const authenticate = useCallback(async (path, body) => {
    try {
      const response = await apiFetch('/api/auth/' + path, { method: 'POST', body: JSON.stringify(body) });
      const data = await response.json();
      setUser(data.user);
      setSessionError('');
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }, []);
  const loginWithGoogle = useCallback(idToken => authenticate('google', { idToken }), [authenticate]);

  async function logout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      setUser(null);
      setSessionError('');
    } catch (error) {
      setSessionError('Could not sign out. ' + error.message);
    }
  }

  return <AuthContext.Provider value={{ user, loading, sessionError, setUser, logout,
    login: (email, password, captchaToken) => authenticate('login', { email, password, captchaToken }),
    register: (email, password, captchaToken) => authenticate('register', { email, password, captchaToken }),
    loginWithGoogle,
    startDemo: () => authenticate('demo', {}),
  }}>{children}</AuthContext.Provider>;
}
