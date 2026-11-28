import { useState } from 'react'
import { Download, ClipboardList, Clock3, Siren, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../auth'
import { useWorkspace } from '../workspace'
import { request, getData, qs, saveBlob } from '../api'
import { PageHeader, Panel, Stat, Badge, ScoreBadge, Empty, ErrorBox, useLoad, label } from '../components/ui'

function Bars({ data, colors = {} }) {
  const entries = Object.entries(data || {})
  const max = Math.max(1, ...entries.map(([, v]) => v))
  if (!entries.length) return <Empty>No data yet.</Empty>
  return (
    <div className="bars">{entries.map(([k, v]) => (
      <div className="bar-row" key={k}><span>{label(k)}</span><div className="bar-track"><i style={{ width: `${(v / max) * 100}%`, background: colors[k] || '#285b9d' }} /></div><b>{v}</b></div>
    ))}</div>
  )
}

export default function Analytics() {
  const { user } = useAuth()
  const { refresh, schoolParam, schools, scope, ownSchool, isAdmin } = useWorkspace()
  const [reportSchool, setReportSchool] = useState(''), [err, setErr] = useState('')
  const dep = [refresh, JSON.stringify(schoolParam)]

  const overview = useLoad(async () => getData(await request('/analytics/overview' + qs(schoolParam))), dep)
  const trend = useLoad(async () => getData(await request('/analytics/issues-by-month' + qs({ months: 6, ...schoolParam }))), dep)
  const ranking = useLoad(async () => (isAdmin ? getData(await request('/analytics/ranking')) : []), [refresh])
  const o = overview.data
  const maxTrend = Math.max(1, ...(trend.data || []).flatMap((m) => [m.reported, m.resolved]))

  async function downloadPdf() {
    const id = isAdmin ? reportSchool || scope : ownSchool
    if (!id) return setErr('Choose a school for the report first.')
    setErr('')
    try { saveBlob(await request(`/reports/school/${id}/pdf`), 'school-safety-report.pdf') } catch (e) { setErr(e.message) }
  }

  return (
    <>
      <PageHeader title="Analytics & reports" desc="School-level overview, trends and a downloadable safety report." />
      <ErrorBox msg={overview.error || trend.error || ranking.error || err} />
      {o && (
        <div className="stats-grid">
          <Stat label="Open issues" value={o.issues.totalOpen} icon={ClipboardList} />
          <Stat label="Active SOS alerts" value={o.activeAlerts} icon={Siren} tone="red" />
          <Stat label="Avg. resolution time" value={o.issues.avgResolutionHours == null ? '—' : `${o.issues.avgResolutionHours} h`} icon={Clock3} tone="orange" />
          <Stat label="Resolved issues" value={o.issues.byStatus.resolved} sub="All time" icon={CheckCircle2} tone="green" />
        </div>
      )}
      <div className="content-grid even">
        <Panel title="Issues by status"><Bars data={o?.issues.byStatus} colors={{ open: '#5075b1', assigned: '#d69a3a', in_progress: '#e0833a', resolved: '#2f9b6d' }} /></Panel>
        <Panel title="Open issues by priority"><Bars data={o?.issues.openByPriority} colors={{ low: '#2f9b6d', medium: '#d69a3a', high: '#e0833a', critical: '#c75a4e' }} /></Panel>
      </div>
      <div className="content-grid even">
        <Panel title="Issues by category"><Bars data={o?.issues.byCategory} /></Panel>
        <Panel title="Assets by condition"><Bars data={o?.assets.byCondition} colors={{ good: '#2f9b6d', fair: '#d69a3a', poor: '#e0833a', critical: '#c75a4e' }} /></Panel>
      </div>
      <Panel title="Reported vs resolved (last 6 months)">
        {!trend.data?.length ? <Empty>No data yet.</Empty> : (
          <div className="trend">{trend.data.map((m) => (
            <div key={m.month} className="trend-col">
              <div className="trend-bars"><i title={`Reported ${m.reported}`} style={{ height: `${(m.reported / maxTrend) * 100}%`, background: '#285b9d' }} /><i title={`Resolved ${m.resolved}`} style={{ height: `${(m.resolved / maxTrend) * 100}%`, background: '#2f9b6d' }} /></div>
              <small>{m.month}</small><small>{m.reported} / {m.resolved}</small>
            </div>
          ))}</div>
        )}
        <p className="muted legend"><i style={{ background: '#285b9d' }} /> Reported <i style={{ background: '#2f9b6d' }} /> Resolved</p>
      </Panel>
      {isAdmin && (
        <Panel title="School ranking" sub="Lowest combined audit score first">
          {!ranking.data?.length ? <Empty>No schools.</Empty> : (
            <div className="table-wrap"><table><thead><tr><th>SCHOOL</th><th>SAFETY</th><th>INCLUSIVITY</th><th>COMBINED</th><th>RISK</th><th>OPEN ISSUES</th></tr></thead>
              <tbody>{ranking.data.map((s) => <tr key={s.schoolId}><td><b>{s.name}</b><small>{s.district || s.code}</small></td><td><ScoreBadge value={s.safetyScore} /></td><td><ScoreBadge value={s.inclusivityScore} /></td><td><ScoreBadge value={s.combinedScore} /></td><td><Badge value={s.riskLevel === 'high' ? 'critical' : s.riskLevel === 'medium' ? 'medium' : s.riskLevel === 'low' ? 'low' : 'unknown'} /></td><td>{s.openIssues}</td></tr>)}</tbody></table></div>
          )}
        </Panel>
      )}
      <Panel title="School safety report (PDF)" sub="Open issues, assets in poor condition, items due for service and the latest audit scores."
        actions={<>
          {isAdmin && !scope && <select className="mini-select" value={reportSchool} onChange={(e) => setReportSchool(e.target.value)}><option value="">Choose school…</option>{schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select>}
          <button className="primary" onClick={downloadPdf}><Download size={16} /> Download report</button>
        </>} />
    </>
  )
}
