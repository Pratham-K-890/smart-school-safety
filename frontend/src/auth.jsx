import { createContext, useContext, useEffect, useState } from 'react'
import { request, getData } from './api'

const Ctx = createContext(null)
export const schoolIdOf = (user) => user?.school?._id || user?.school || ''

const readUser = () => { try { return JSON.parse(localStorage.getItem('ss_user')) } catch { return null } }
const clearSession = () => { localStorage.removeItem('ss_token'); localStorage.removeItem('ss_user') }

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readUser)
  const [loading, setLoading] = useState(!!localStorage.getItem('ss_token'))

  const save = (u) => { localStorage.setItem('ss_user', JSON.stringify(u)); setUser(u) }
  const logout = () => { clearSession(); setUser(null) }

  // Restore the session on page load (also fetches the school name).
  useEffect(() => {
    if (!localStorage.getItem('ss_token')) { setLoading(false); return }
    request('/auth/me').then((r) => save(getData(r))).catch(() => {}).finally(() => setLoading(false))
  }, [])

  // Any 401 from the API (expired token, disabled account) signs the user out.
  useEffect(() => {
    const onUnauthorized = () => logout()
    window.addEventListener('ss:unauthorized', onUnauthorized)
    return () => window.removeEventListener('ss:unauthorized', onUnauthorized)
  }, [])

  const login = async (email, password) => {
    const r = await request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
    const d = getData(r)
    localStorage.setItem('ss_token', d.token)
    let u = d.user
    try { u = getData(await request('/auth/me')) } catch { /* fall back to the login payload */ }
    save(u)
    return u
  }

  return <Ctx.Provider value={{ user, login, logout, loading }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
