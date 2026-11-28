import { useState } from 'react'
import { FileText, Download, Plus, Trash2, ShieldCheck } from 'lucide-react'
import { useWorkspace } from '../workspace'
import { request, getData, saveBlob } from '../api'
import { PageHeader, Panel, ErrorBox, Field, Badge, ScoreBadge } from '../components/ui'

const URGENCY = { immediate: 'Immediate', within_30_days: 'Within 30 days', within_90_days: 'Within 90 days' }
const lines = (arr) => (arr || []).join('\n')
const toLines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean)

export default function Compliance() {
  const { isAdmin, schools, scope, ownSchool, notify } = useWorkspace()
  const [school, setSchool] = useState(scope || (isAdmin ? '' : ownSchool))
  const [draft, setDraft] = useState(null), [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const schoolId = isAdmin ? school : ownSchool

  async function generate() {
    if (!schoolId) return setErr('Choose a school first.')
    setBusy(true); setErr('')
    try {
      const d = getData(await request(`/reports/school/${schoolId}/narrative`, { method: 'POST' }))
      setDraft(d)
      setForm({ ...d.sections, strengths: lines(d.sections.strengths), gaps: lines(d.sections.gaps) })
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  async function download() {
    setBusy(true); setErr('')
    const sections = { ...form, strengths: toLines(form.strengths), gaps: toLines(form.gaps) }
    try {
      saveBlob(await request(`/reports/school/${schoolId}/narrative.pdf`, { method: 'POST', body: JSON.stringify({ sections }) }), `${draft.school.code}-compliance-report.pdf`)
      notify('PDF downloaded')
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const setAction = (i, k, v) => setForm((f) => ({ ...f, actions: f.actions.map((a, j) => (j === i ? { ...a, [k]: v } : a)) }))

  return (
    <>
      <PageHeader title="Compliance report" desc="AI drafts the narrative for the district office from your audit, issue and maintenance data. You edit it, then download a PDF." />
      <section className="notice small"><ShieldCheck /><div><b>A draft, not a finished report</b><p>The AI only rewrites facts from your database and may miss context. Read and edit everything before you submit. Scores and counts in the PDF header are taken from the database, not from the text below.</p></div></section>
      <ErrorBox msg={err} />
      <Panel title="1. Draft the narrative" actions={<>
        {isAdmin && <select className="mini-select" value={school} onChange={(e) => { setSchool(e.target.value); setDraft(null); setForm(null) }}><option value="">Choose school…</option>{schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select>}
        <button className="primary" onClick={generate} disabled={busy || !schoolId}><FileText size={16} /> {busy && !form ? 'Drafting…' : form ? 'Draft again' : 'Draft with AI'}</button>
      </>}>
        {draft ? (
          <div className="chip-row">
            <span className="fact"><b>{draft.school.name}</b></span>
            <span className="fact">Safety <ScoreBadge value={draft.facts.scores.safety} /></span>
            <span className="fact">Inclusivity <ScoreBadge value={draft.facts.scores.inclusivity} /></span>
            <span className="fact">Risk <Badge value={draft.facts.scores.riskLevel === 'high' ? 'critical' : draft.facts.scores.riskLevel} /></span>
            <span className="fact"><b>{draft.facts.openIssues.total}</b> open issues</span>
          </div>
        ) : <p className="muted">Pick a school (admins) and click “Draft with AI”. This usually takes a few seconds.</p>}
      </Panel>
      {form && (
        <Panel title="2. Review and edit" sub={`Drafted by ${draft.model}. Every field is editable.`}
          actions={<button className="primary" onClick={download} disabled={busy}><Download size={16} /> Download PDF</button>}>
          <div className="modal-form" style={{ display: 'block' }}>
            <Field label="Summary"><textarea rows="6" value={form.summary} onChange={set('summary')} /></Field>
            <Field label="Strengths (one per line)"><textarea rows="3" value={form.strengths} onChange={set('strengths')} /></Field>
            <Field label="Gaps and concerns (one per line)"><textarea rows="4" value={form.gaps} onChange={set('gaps')} /></Field>
            <Field label="Inclusivity and accessibility"><textarea rows="3" value={form.inclusivity} onChange={set('inclusivity')} /></Field>
            <div className="field"><span>Recommended actions</span>
              {form.actions.map((a, i) => (
                <div className="action-row" key={i}>
                  <input value={a.action} placeholder="Action" onChange={(e) => setAction(i, 'action', e.target.value)} />
                  <select value={a.urgency} onChange={(e) => setAction(i, 'urgency', e.target.value)}>{Object.entries(URGENCY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <input value={a.reason} placeholder="Reason" onChange={(e) => setAction(i, 'reason', e.target.value)} />
                  <button type="button" className="icon-button" title="Remove" onClick={() => setForm((f) => ({ ...f, actions: f.actions.filter((_, j) => j !== i) }))}><Trash2 size={16} /></button>
                </div>
              ))}
              <button type="button" className="secondary" onClick={() => setForm((f) => ({ ...f, actions: [...f.actions, { action: '', urgency: 'within_30_days', reason: '' }] }))}><Plus size={15} /> Add action</button>
            </div>
          </div>
        </Panel>
      )}
    </>
  )
}
