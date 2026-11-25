import React, { createContext, useContext, useState } from 'react';
import { apiRequest, getStoredAuth, setStoredAuth } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(() => getStoredAuth());

  async function login(email, password) {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setStoredAuth(data);
    setAuth(data);
    return data;
  }

  async function register(payload) {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: payload,
    });
    setStoredAuth(data);
    setAuth(data);
    return data;
  }

  async function logout() {
    try {
      if (auth?.accessToken) {
        await apiRequest('/auth/logout', {
          method: 'POST',
          body: { refreshToken: auth.refreshToken },
        });
      }
    } catch {
      // Ignore network errors during logout
    }
    setStoredAuth(null);
    setAuth(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user: auth?.user || null,
        isAuthenticated: Boolean(auth?.accessToken),
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
