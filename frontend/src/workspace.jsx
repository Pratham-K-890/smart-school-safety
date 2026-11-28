import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react'
import { io } from 'socket.io-client'
import { useAuth, schoolIdOf } from './auth'
import { request, listOf, getToken, API_ORIGIN } from './api'

const Ctx = createContext(null)

// Shared state for the signed-in area: school list, the admin's school filter,
// a refresh counter and real-time (Socket.io) events.
export function WorkspaceProvider({ children }) {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [schools, setSchools] = useState([])
  const [scope, setScopeState] = useState(() => (isAdmin ? localStorage.getItem('ss_scope') || '' : ''))
  const [refresh, setRefresh] = useState(0)
  const [toast, setToast] = useState('')

  const loadSchools = useCallback(() => {
    request('/schools?limit=100').then((r) => setSchools(listOf(r))).catch(() => {})
  }, [])
  useEffect(() => { loadSchools() }, [loadSchools, refresh])

  const setScope = (id) => { localStorage.setItem('ss_scope', id); setScopeState(id) }
  const bump = () => setRefresh((x) => x + 1)
  const notify = (msg) => { setToast(msg); setTimeout(() => setToast((t) => (t === msg ? '' : t)), 4500) }

  // Real-time events: new SOS alerts and issue changes refresh whatever page is open.
  useEffect(() => {
    const token = getToken()
    if (!token || !API_ORIGIN) return undefined
    const socket = io(API_ORIGIN, { auth: { token }, transports: ['websocket', 'polling'] })
    socket.on('alert:new', (a) => { notify(`🚨 New ${a?.type || 'SOS'} alert${a?.location ? ' at ' + a.location : ''}`); bump() })
    socket.on('alert:resolved', bump)
    socket.on('issue:new', () => { notify('New issue reported'); bump() })
    socket.on('issue:updated', bump)
    socket.on('connect_error', () => {})
    return () => socket.disconnect()
  }, [user?._id])

  // Which school new records are created in: staff use their own, admins pick (defaults to the filter).
  const ownSchool = schoolIdOf(user)
  const defaultSchool = isAdmin ? scope || schools[0]?._id || '' : ownSchool
  const schoolParam = useMemo(() => (isAdmin && scope ? { school: scope } : {}), [isAdmin, scope])
  const schoolName = (id) => schools.find((s) => s._id === id)?.name || ''

  const value = { schools, loadSchools, scope, setScope, refresh, bump, toast, setToast, notify, isAdmin, ownSchool, defaultSchool, schoolParam, schoolName }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useWorkspace = () => useContext(Ctx)
