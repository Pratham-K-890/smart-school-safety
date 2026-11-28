// Base URL of the backend API. Set VITE_API_URL in .env (e.g. http://localhost:5000/api).
export const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '')
export const API_ORIGIN = (() => { try { return new URL(API).origin } catch { return '' } })()

export const getToken = () => localStorage.getItem('ss_token')

// Photos are stored by the backend as "/api/photos/<key>".
export const photoUrl = (p) => (!p ? '' : /^https?:/.test(p) ? p : API_ORIGIN + (p.startsWith('/') ? p : `/api/photos/${p}`))

export async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  const hasBody = options.body !== undefined && options.body !== null
  // FormData sets its own multipart boundary, so only JSON bodies get a content type.
  if (hasBody && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let res
  try {
    res = await fetch(`${API}${path}`, { ...options, headers })
  } catch {
    throw new Error(`Cannot reach the server at ${API}. Is the backend running?`)
  }

  const type = res.headers.get('content-type') || ''
  let data = null
  if (type.includes('application/json')) data = await res.json().catch(() => null)
  else if (res.ok) data = await res.blob()

  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('ss:unauthorized'))
    const err = data?.error
    let message = err?.message || data?.message || `Request failed (${res.status})`
    if (Array.isArray(err?.details) && err.details.length) {
      message += ': ' + err.details.map((d) => d.message || d.field).join('; ')
    }
    throw new Error(message)
  }
  return data
}

// Backend wraps results as { data: ... }. Lists are { data: [...], total, page, ... }.
export const getData = (r) => r?.data ?? r
export const listOf = (r) => (Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [])

export const qs = (obj) => {
  const p = new URLSearchParams()
  Object.entries(obj || {}).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v) })
  const s = p.toString()
  return s ? `?${s}` : ''
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
