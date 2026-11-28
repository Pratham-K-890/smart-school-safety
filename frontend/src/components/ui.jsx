import { useEffect, useState } from 'react'
import { useWorkspace } from '../workspace'

export const fmtDate = (d, withTime) =>
  d ? new Date(d).toLocaleString(undefined, withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : '—'
export const label = (v) => String(v ?? '').replaceAll('_', ' ')
export const idOf = (x) => x?._id || x || ''

export function Badge({ value }) {
  const v = label(value || 'unknown').toLowerCase()
  return <span className={`badge ${v.replaceAll(' ', '-')}`}>{v}</span>
}

// Audit score: green >= 75, amber 50-74, red < 50 (same bands as the backend risk levels).
export function ScoreBadge({ value }) {
  if (typeof value !== 'number') return <span className="badge">not audited</span>
  const cls = value >= 75 ? 'low' : value >= 50 ? 'medium' : 'critical'
  return <span className={`badge ${cls}`}>{value}%</span>
}

export const Empty = ({ children = 'No records found.' }) => <div className="empty">{children}</div>
export const ErrorBox = ({ msg }) => (msg ? <div className="alert error">{msg}</div> : null)

export function Stat({ label: l, value, sub, icon: Icon, tone = 'blue' }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={19} /></div>
      <div><span>{l}</span><strong>{value ?? '—'}</strong>{sub && <small>{sub}</small>}</div>
    </div>
  )
}

export function PageHeader({ title, desc, children }) {
  return (
    <div className="page-intro">
      <div><div className="eyebrow">MANAGE YOUR CAMPUS</div><h1>{title}</h1><p>{desc}</p></div>
      {children && <div className="head-actions">{children}</div>}
    </div>
  )
}

export function Panel({ title, sub, actions, children }) {
  return (
    <section className="panel">
      <div className="panel-head"><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{actions && <div className="head-actions">{actions}</div>}</div>
      {children}
    </section>
  )
}

// Runs an async loader and re-runs it whenever deps change or reload() is called.
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: '' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, loading: true, error: '' }))
    loader().then((data) => live && setState({ data, loading: false, error: '' }))
      .catch((e) => live && setState({ data: null, loading: false, error: e.message }))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { ...state, reload: () => setTick((t) => t + 1) }
}

// Small controlled-form helper: const [f, bind, setF] = useForm({a: ''});  <input {...bind('a')} />
export function useForm(initial) {
  const [f, setF] = useState(initial)
  const bind = (k) => ({ value: f[k] ?? '', onChange: (e) => setF((p) => ({ ...p, [k]: e.target.value })) })
  return [f, bind, setF]
}

// Admins choose which school a new record belongs to. Staff never see this field.
export function SchoolField({ bind, required = true, any = false }) {
  const { isAdmin, schools } = useWorkspace()
  if (!isAdmin) return null
  return (
    <label className="field">
      <span>School{required ? ' *' : ''}</span>
      <select {...bind('school')} required={required}>
        {any && <option value="">District-wide (no school)</option>}
        {!any && <option value="" disabled>Select a school…</option>}
        {schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
      </select>
    </label>
  )
}

export function Select({ options, bind, name, ...rest }) {
  return (
    <select {...bind(name)} {...rest}>
      {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
    </select>
  )
}

export function Field({ label: l, children }) {
  return <label className="field"><span>{l}</span>{children}</label>
}
