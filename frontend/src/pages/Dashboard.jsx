import { Link } from 'react-router-dom'
import { ClipboardList, AlertTriangle, Siren, CalendarDays, Package, Clock3, Wrench, CheckCircle2, Plus, QrCode, ClipboardCheck, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth'
import { useWorkspace } from '../workspace'
import { request, getData, listOf, qs } from '../api'
import { Stat, Panel, useLoad, Badge, Empty, ErrorBox, fmtDate } from '../components/ui'

export function IssueRows({ rows }) {
  if (!rows.length) return <Empty>No issues yet.</Empty>
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>ISSUE</th><th>LOCATION</th><th>PRIORITY</th><th>STATUS</th><th>REPORTED</th></tr></thead>
      <tbody>{rows.map((x) => (
        <tr key={x._id}>
          <td><b>{x.title}</b><small>#{String(x._id).slice(-6)}</small></td>
          <td>{x.asset?.name || x.asset?.location || '—'}</td>
          <td><Badge value={x.priority} /></td><td><Badge value={x.status} /></td><td>{fmtDate(x.createdAt)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { refresh, schoolParam } = useWorkspace()
  const role = user.role
  const { data, error } = useLoad(async () => {
    const issues = listOf(await request('/issues' + qs({ limit: 100, ...schoolParam })))
    const overview = role === 'technician' ? null : getData(await request('/analytics/overview' + qs(schoolParam)))
    return { issues, overview }
  }, [refresh, JSON.stringify(schoolParam)])

  const issues = data?.issues || []
  const o = data?.overview
  const count = (s) => issues.filter((i) => i.status === s).length
  const assetTotal = o ? Object.values(o.assets.byCondition).reduce((a, b) => a + b, 0) : null
  const attention = o ? o.assets.byCondition.poor + o.assets.byCondition.critical : null

  const cards = role === 'technician'
    ? [['Assigned to me', count('assigned'), Wrench, 'blue'], ['In progress', count('in_progress'), Clock3, 'orange'], ['Resolved', count('resolved'), CheckCircle2, 'green']]
    : [['Open issues', o?.issues.totalOpen, ClipboardList, 'blue'], ['Critical open issues', o?.issues.openByPriority.critical, AlertTriangle, 'red'], ['Active SOS alerts', o?.activeAlerts, Siren, 'orange'], ['Upcoming drills', o?.upcomingDrills, CalendarDays, 'green']]

  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">YOUR CAMPUS AT A GLANCE</div>
          <h1>Hello, {user.name?.split(' ')[0] || 'there'}.</h1>
          <p className="muted">{role === 'technician' ? 'Review your assigned work and update repair progress.' : 'Monitor reported concerns and coordinate campus safety.'}</p>
        </div>
        <div className="date-chip"><Clock3 size={16} />{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}</div>
      </div>
      <ErrorBox msg={error} />
      <div className="stats-grid">{cards.map(([l, v, I, t]) => <Stat key={l} label={l} value={v} icon={I} tone={t} />)}</div>
      {o && (
        <div className="stats-grid">
          <Stat label="Assets" value={assetTotal} sub="Registered" icon={Package} tone="green" />
          <Stat label="Assets needing attention" value={attention} sub="Poor or critical condition" icon={AlertTriangle} tone="red" />
          <Stat label="Avg. resolution time" value={o.issues.avgResolutionHours == null ? '—' : `${o.issues.avgResolutionHours} h`} icon={Clock3} />
          <Stat label="Resolved issues" value={o.issues.byStatus.resolved} sub="All time" icon={CheckCircle2} tone="green" />
        </div>
      )}
      <div className="content-grid">
        <Panel title={role === 'technician' ? 'My latest work' : 'Recent issues'} sub="Most recent reports" actions={<Link to="/issues" className="text-link">View all →</Link>}>
          <IssueRows rows={issues.slice(0, 6)} />
        </Panel>
        {role !== 'technician' && (
          <section className="panel quick-panel">
            <div className="panel-head"><div><h3>Quick actions</h3><p>Common tasks</p></div></div>
            <Link className="quick-action" to="/issues"><span className="quick-icon blue"><Plus /></span><span><b>Review issues</b><small>Track and assign reports</small></span></Link>
            <Link className="quick-action" to="/rooms"><span className="quick-icon violet"><QrCode /></span><span><b>Manage QR labels</b><small>Print room reporting labels</small></span></Link>
            <Link className="quick-action" to="/sos"><span className="quick-icon red"><Siren /></span><span><b>Emergency alerts</b><small>View campus SOS activity</small></span></Link>
            <Link className="quick-action" to="/audits"><span className="quick-icon green"><ClipboardCheck /></span><span><b>Safety audits</b><small>Review inspection scores</small></span></Link>
          </section>
        )}
      </div>
      {role !== 'technician' && (
        <section className="notice"><ShieldCheck /><div><b>Public QR reporting is active</b><p>Students and visitors can scan a room label and submit a report without signing in.</p></div><a href="/report" target="_blank" rel="noreferrer">Open public report page ↗</a></section>
      )}
    </>
  )
}
