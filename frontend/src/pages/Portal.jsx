import { useState } from 'react'
import { NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ShieldCheck, LayoutDashboard, ClipboardList, Package, QrCode, ClipboardCheck, Siren, CalendarDays, Users as UsersIcon, ChartNoAxesCombined, LogOut, Menu, X, RefreshCw, Building2, KeyRound, Sparkles, FileText } from 'lucide-react'
import { useAuth } from '../auth'
import { useWorkspace } from '../workspace'
import { request } from '../api'
import Modal from '../components/Modal'
import { useForm, Field, ErrorBox } from '../components/ui'
import Dashboard from './Dashboard'
import Issues from './Issues'
import Assets from './Assets'
import Audits from './Audits'
import Alerts from './Alerts'
import Drills from './Drills'
import Schools from './Schools'
import Users from './Users'
import Analytics from './Analytics'
import Insights from './Insights'
import Compliance from './Compliance'

const D = ['Dashboard', '/', LayoutDashboard]
const MENU = {
  admin: [D, ['Issues', '/issues', ClipboardList], ['Assets', '/assets', Package], ['QR room labels', '/rooms', QrCode], ['Safety audits', '/audits', ClipboardCheck], ['SOS alerts', '/sos', Siren], ['Safety drills', '/drills', CalendarDays], ['Schools', '/schools', Building2], ['Users', '/users', UsersIcon], ['Analytics & reports', '/analytics', ChartNoAxesCombined], ['AI insights', '/insights', Sparkles], ['Compliance report', '/compliance', FileText]],
  staff: [D, ['Report & manage issues', '/issues', ClipboardList], ['Assets', '/assets', Package], ['QR room labels', '/rooms', QrCode], ['Safety audits', '/audits', ClipboardCheck], ['SOS alerts', '/sos', Siren], ['Safety drills', '/drills', CalendarDays], ['Analytics & reports', '/analytics', ChartNoAxesCombined], ['AI insights', '/insights', Sparkles], ['Compliance report', '/compliance', FileText]],
  technician: [['My assigned work', '/', LayoutDashboard], ['Assigned issues', '/issues', ClipboardList]],
}
const PAGES = { '/': Dashboard, '/issues': Issues, '/assets': Assets, '/rooms': () => <Assets rooms />, '/audits': Audits, '/sos': Alerts, '/drills': Drills, '/schools': Schools, '/users': Users, '/analytics': Analytics, '/insights': Insights, '/compliance': Compliance }

function PasswordModal({ close }) {
  const { notify } = useWorkspace()
  const [f, bind] = useForm({ currentPassword: '', newPassword: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await request('/auth/password', { method: 'PATCH', body: JSON.stringify(f) }); notify('Password updated'); close() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Change password" close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <Field label="Current password"><input type="password" required {...bind('currentPassword')} /></Field>
        <Field label="New password (min 8 characters)"><input type="password" required minLength={8} {...bind('newPassword')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button></div>
      </form>
    </Modal>
  )
}

export default function Portal() {
  const { user, logout } = useAuth()
  const { isAdmin, schools, scope, setScope, bump, toast, setToast } = useWorkspace()
  const nav = useNavigate()
  const loc = useLocation()
  const [mobile, setMobile] = useState(false)
  const [pwd, setPwd] = useState(false)

  const role = MENU[user?.role] ? user.role : 'staff'
  const links = MENU[role]
  const path = loc.pathname.replace(/\/+$/, '') || '/'
  const current = links.find(([, to]) => to === path)
  if (!current) return <Navigate to="/" replace />
  const Page = PAGES[path]
  const title = current[0]
  const schoolLabel = user?.school?.name || (isAdmin ? 'All schools' : 'District-wide')

  function signout() { logout(); nav('/login', { replace: true }) }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? 'open' : ''}`}>
        <div className="side-brand"><span className="brand-icon"><ShieldCheck /></span><span><b>SchoolSafe</b><small>SAFETY MANAGEMENT</small></span><button className="mobile-close icon-button" onClick={() => setMobile(false)}><X /></button></div>
        <div className="school-chip"><span className="school-symbol"><Building2 /></span><span><b>{schoolLabel}</b><small>{role === 'admin' ? 'Administrator access' : role === 'technician' ? 'Technician workspace' : 'Staff workspace'}</small></span></div>
        <nav className="side-nav">
          <p className="nav-caption">WORKSPACE</p>
          {links.map(([name, to, Icon]) => (
            <NavLink end key={to} to={to} onClick={() => setMobile(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={18} /><span>{name}</span></NavLink>
          ))}
        </nav>
        <div className="side-bottom">
          <div className="profile">
            <div className="avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</div>
            <div className="profile-info"><b>{user?.name}</b><small>{role}</small></div>
            <button className="icon-button" title="Change password" onClick={() => setPwd(true)}><KeyRound size={17} /></button>
            <button className="icon-button" title="Sign out" onClick={signout}><LogOut size={17} /></button>
          </div>
          <div className="side-note"><ShieldCheck size={15} /> Campus safety workspace</div>
        </div>
      </aside>
      {mobile && <div className="scrim" onClick={() => setMobile(false)} />}
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobile(true)}><Menu /></button>
          <div><div className="breadcrumb">SchoolSafe <span>/</span> {title}</div><h2>{title}</h2></div>
          <div className="top-actions">
            {isAdmin && (
              <select className="scope-select" value={scope} onChange={(e) => setScope(e.target.value)} title="Filter all pages by school">
                <option value="">All schools</option>
                {schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
            )}
            <span className="online"><i /> Live</span>
            <button className="icon-button" onClick={bump} title="Refresh"><RefreshCw size={17} /></button>
            <div className="avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</div>
          </div>
        </header>
        <div className="page-content"><Page key={`${path}-${scope}`} /></div>
        <footer className="footer">© 2026 SchoolSafe <span>Smart School Safety & Infrastructure Management</span></footer>
        {toast && <div className="toast" onClick={() => setToast('')}>{toast}</div>}
      </main>
      {pwd && <PasswordModal close={() => setPwd(false)} />}
    </div>
  )
}
