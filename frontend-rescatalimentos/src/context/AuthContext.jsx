import { useState } from 'react'
import { apiRequest } from '../api/client.js'
import { AuthContext } from './authContext.js'

const ROUTES_BY_ROLE = {
  DONANTE: '/donante/publicar-lote',
  COMEDOR: '/comedor/dashboard',
  DRIVER: '/logistica/dashboard',
  ADMIN: '/admin/usuarios',
}

const SESSION_STORAGE_KEY = 'rescatalimentos-access-token'

class InvalidSessionTokenError extends Error {}

function getSessionFromToken(token) {
  const encodedPayload = token.split('.')[1]
  if (!encodedPayload) {
    throw new InvalidSessionTokenError(
      'El backend devolvió un token inválido.',
    )
  }

  const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  let claims
  try {
    claims = JSON.parse(window.atob(padded))
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error && error.name === 'InvalidCharacterError')
    ) {
      throw new InvalidSessionTokenError(
        'El backend devolvió un token inválido.',
      )
    }
    throw error
  }

  if (
    !claims ||
    typeof claims !== 'object' ||
    !claims.sub ||
    !ROUTES_BY_ROLE[claims.role] ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= Math.floor(Date.now() / 1000)
  ) {
    throw new InvalidSessionTokenError(
      'El backend devolvió un token inválido o vencido.',
    )
  }

  return { userId: claims.sub, role: claims.role }
}

function getStoredSession() {
  const token = window.localStorage.getItem(SESSION_STORAGE_KEY)
  if (!token) return null

  try {
    return { ...getSessionFromToken(token), token }
  } catch (error) {
    if (!(error instanceof InvalidSessionTokenError)) throw error
    window.localStorage.removeItem(SESSION_STORAGE_KEY)
    return null
  }
}

function AuthProvider({ children }) {
  const [session, setSession] = useState(getStoredSession)

  async function login(credentials) {
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      body: credentials,
    })
    const user = getSessionFromToken(result.access_token)
    const newSession = { ...user, token: result.access_token }
    window.localStorage.setItem(SESSION_STORAGE_KEY, result.access_token)
    setSession(newSession)
    return newSession
  }

  async function register(data) {
    return apiRequest('/auth/registro', { method: 'POST', body: data })
  }

  function logout() {
    window.localStorage.removeItem(SESSION_STORAGE_KEY)
    setSession(null)
  }

  return (
    <AuthContext.Provider
      value={{ session, login, register, logout, routesByRole: ROUTES_BY_ROLE }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export { AuthProvider }