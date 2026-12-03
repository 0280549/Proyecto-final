import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, session } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(() => (session.getToken() ? session.getUser() : null));
  const [aviso, setAviso] = useState('');

  // El cliente HTTP avisa cuando el servidor responde 401 (token vencido o turno cerrado en otro lugar)
  useEffect(() => {
    const onExpired = () => {
      setUsuario(null);
      setAviso('Tu sesión terminó. Inicia sesión de nuevo.');
    };
    window.addEventListener('auth-expired', onExpired);
    return () => window.removeEventListener('auth-expired', onExpired);
  }, []);

  const entrar = useCallback((data) => {
    session.save(data.token, data.usuario);
    setAviso('');
    setUsuario(data.usuario);
  }, []);

  const login = useCallback(
    async (numero, password) => entrar(await api.post('/auth/login', { numero_empleado: numero, password })),
    [entrar]
  );

  const loginGoogle = useCallback(
    async (credential) => entrar(await api.post('/auth/google', { credential })),
    [entrar]
  );

  // RF-24: cerrar sesión termina el turno y elimina el token
  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* si el token ya no sirve, igual se limpia el navegador */
    }
    session.clear();
    setUsuario(null);
  }, []);

  const value = useMemo(
    () => ({ usuario, aviso, login, loginGoogle, logout }),
    [usuario, aviso, login, loginGoogle, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
