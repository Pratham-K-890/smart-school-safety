import { useEffect, useState } from 'react'
import { Plus, Check, X } from 'lucide-react'
import { useWorkspace } from '../workspace'
import { request, getData, listOf, qs } from '../api'
import Modal from '../components/Modal'
import { PageHeader, Panel, Badge, ScoreBadge, Empty, ErrorBox, Field, SchoolField, useLoad, useForm, fmtDate } from '../components/ui'

function InspectionModal({ close, done }) {
  const { defaultSchool, notify } = useWorkspace()
  const [f, bind] = useForm({ school: defaultSchool, type: 'safety', notes: '' })
  const [templates, setTemplates] = useState({ safety: [], inclusivity: [] }), [checks, setChecks] = useState({})
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { request('/inspections/templates').then((r) => setTemplates(getData(r))).catch((e) => setErr(e.message)) }, [])
  useEffect(() => setChecks({}), [f.type])
  const items = templates[f.type] || []
  const ticked = items.filter((i) => checks[i.key]).length

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const body = { type: f.type, notes: f.notes || undefined, items: items.map((i) => ({ key: i.key, compliant: !!checks[i.key] })) }
      if (f.school) body.school = f.school
      const r = await request('/inspections', { method: 'POST', body: JSON.stringify(body) })
      notify(`Audit saved: score ${r.data.score}%${r.school?.riskLevel ? `, risk ${r.school.riskLevel}` : ''}`); done()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="New safety / inclusivity audit" close={close} wide>
      <form onSubmit={submit}>
        <ErrorBox msg={err} />
        <div className="form-grid">
          <SchoolField bind={bind} />
          <Field label="Audit type"><select {...bind('type')}><option value="safety">Safety</option><option value="inclusivity">Inclusivity</option></select></Field>
        </div>
        <div className="audit-checklist">
          <b>Tick everything that is compliant ({ticked}/{items.length}). Unticked items count as non-compliant.</b>
          {items.map((i) => (
            <label key={i.key} className="check-row"><input type="checkbox" checked={!!checks[i.key]} onChange={(e) => setChecks({ ...checks, [i.key]: e.target.checked })} /><span>{i.label}</span></label>
          ))}
        </div>
        <Field label="Notes (optional)"><textarea rows="2" maxLength={1000} {...bind('notes')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : `Save audit (${items.length ? Math.round((ticked / items.length) * 100) : 0}%)`}</button></div>
      </form>
    </Modal>
  )
}

function DetailModal({ item, close }) {
  return (
    <Modal title={`${item.type} audit · ${item.school?.name || ''}`} close={close} wide>
      <p className="muted">{fmtDate(item.createdAt, true)} · by {item.conductedBy?.name || '—'} · score <ScoreBadge value={item.score} /></p>
      <div className="audit-checklist" style={{ maxHeight: 'none' }}>
        {item.items.map((i) => <div key={i.key} className="check-row">{i.compliant ? <Check size={16} color="#23865c" /> : <X size={16} color="#c75a4e" />}<span>{i.label}</span></div>)}
      </div>
      {item.notes && <p><b>Notes:</b> {item.notes}</p>}
    </Modal>
  )
}

export default function Audits() {
  const { refresh, bump, schools, schoolParam, scope } = useWorkspace()
  const [type, setType] = useState(''), [modal, setModal] = useState(null)
  const { data, loading, error, reload } = useLoad(
    async () => listOf(await request('/inspections' + qs({ limit: 100, type, ...schoolParam }))),
    [refresh, type, JSON.stringify(schoolParam)],
  )
  const shown = scope ? schools.filter((s) => s._id === scope) : schools

  return (
    <>
      <PageHeader title="Safety audits" desc="Run safety and inclusivity checklists. Scores and risk levels are calculated automatically.">
        <button className="primary" onClick={() => setModal({ kind: 'new' })}><Plus size={17} />New audit</button>
      </PageHeader>
      <ErrorBox msg={error} />
      <Panel title="Latest scores" sub="Most recent audit per school">
        {!shown.length ? <Empty>No schools.</Empty> : (
          <div className="table-wrap"><table><thead><tr><th>SCHOOL</th><th>SAFETY</th><th>LAST SAFETY AUDIT</th><th>INCLUSIVITY</th><th>LAST INCLUSIVITY AUDIT</th></tr></thead>
            <tbody>{shown.map((s) => <tr key={s._id}><td><b>{s.name}</b><small>{s.code}</small></td><td><ScoreBadge value={s.safetyScore} /></td><td>{fmtDate(s.lastSafetyAuditAt)}</td><td><ScoreBadge value={s.inclusivityScore} /></td><td>{fmtDate(s.lastInclusivityAuditAt)}</td></tr>)}</tbody></table></div>
        )}
      </Panel>
      <Panel title="Audit history" sub={`${data?.length ?? 0} audits`} actions={
        <select className="mini-select" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option><option value="safety">Safety</option><option value="inclusivity">Inclusivity</option></select>}>
        {loading ? <Empty>Loading…</Empty> : !data?.length ? <Empty>No audits yet. Click “New audit”.</Empty> : (
          <div className="table-wrap"><table><thead><tr><th>DATE</th><th>SCHOOL</th><th>TYPE</th><th>SCORE</th><th>CONDUCTED BY</th><th></th></tr></thead>
            <tbody>{data.map((i) => <tr key={i._id}><td>{fmtDate(i.createdAt, true)}</td><td>{i.school?.name}</td><td><Badge value={i.type} /></td><td><ScoreBadge value={i.score} /></td><td>{i.conductedBy?.name}</td><td><button className="mini" onClick={() => setModal({ kind: 'detail', item: i })}>View checklist</button></td></tr>)}</tbody></table></div>
        )}
      </Panel>
      {modal?.kind === 'new' && <InspectionModal close={() => setModal(null)} done={() => { setModal(null); reload(); bump() }} />}
      {modal?.kind === 'detail' && <DetailModal item={modal.item} close={() => setModal(null)} />}
    </>
  )
}
