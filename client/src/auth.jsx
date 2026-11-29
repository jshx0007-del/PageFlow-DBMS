import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { TOKEN_KEY } from './api';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [signedOut, setSignedOut] = useState(false); // true after a deliberate sign-out

  const signOut = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  // A deliberate sign-out must not send the next person to the previous user's page.
  const leave = useCallback(() => { setSignedOut(true); signOut(); }, [signOut]);

  useEffect(() => {
    window.addEventListener('pageflow:signout', signOut);
    if (sessionStorage.getItem(TOKEN_KEY)) {
      api.get('/auth/me').then((r) => setUser(r.data.user)).catch(() => {}).finally(() => setReady(true));
    } else setReady(true);
    return () => window.removeEventListener('pageflow:signout', signOut);
  }, [signOut]);

  const signIn = async (username, password) => {
    const { data } = await api.post('/auth/login', { username, password });
    sessionStorage.setItem(TOKEN_KEY, data.token);
    setSignedOut(false);
    setUser(data.user);
  };

  const isLibrarian = user?.role === 'LIBRARIAN';
  const isStaff = user?.role === 'STAFF';
  const canManage = isLibrarian || isStaff;

  return (
    <AuthContext.Provider value={{ user, ready, signIn, signOut: leave, signedOut, isLibrarian, isStaff, canManage }}>
      {children}
    </AuthContext.Provider>
  );
}
