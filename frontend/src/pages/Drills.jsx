import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useWorkspace } from '../workspace'
import { request, listOf, qs } from '../api'
import Modal from '../components/Modal'
import { PageHeader, Panel, Badge, Empty, ErrorBox, Field, SchoolField, useLoad, useForm, fmtDate, label } from '../components/ui'

const TYPES = ['fire', 'earthquake', 'evacuation', 'lockdown', 'other']

function ScheduleModal({ close, done }) {
  const { defaultSchool, notify } = useWorkspace()
  const [f, bind] = useForm({ school: defaultSchool, type: 'fire', scheduledAt: '', notes: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const body = { type: f.type, scheduledAt: new Date(f.scheduledAt).toISOString(), notes: f.notes || undefined }
    if (f.school) body.school = f.school
    try { await request('/drills', { method: 'POST', body: JSON.stringify(body) }); notify('Drill scheduled'); done() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Schedule drill" close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <SchoolField bind={bind} />
        <Field label="Drill type"><select {...bind('type')}>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
        <Field label="Date and time *"><input type="datetime-local" required {...bind('scheduledAt')} /></Field>
        <Field label="Notes"><textarea rows="3" maxLength={1000} {...bind('notes')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Schedule'}</button></div>
      </form>
    </Modal>
  )
}

function CompleteModal({ drill, close, done }) {
  const { notify } = useWorkspace()
  const [f, bind] = useForm({ participants: '', minutes: '', notes: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const body = { notes: f.notes || undefined }
    if (f.participants !== '') body.participants = Number(f.participants)
    if (f.minutes !== '') body.durationSeconds = Math.round(Number(f.minutes) * 60)
    try { await request(`/drills/${drill._id}/complete`, { method: 'PATCH', body: JSON.stringify(body) }); notify('Drill recorded as completed'); done() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Complete ${drill.type} drill`} close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <Field label="Participants"><input type="number" min="0" {...bind('participants')} /></Field>
        <Field label="Time taken (minutes)"><input type="number" min="0" step="0.5" {...bind('minutes')} /></Field>
        <Field label="Notes"><textarea rows="3" maxLength={1000} {...bind('notes')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Mark completed'}</button></div>
      </form>
    </Modal>
  )
}

export default function Drills() {
  const { refresh, bump, schoolParam, notify } = useWorkspace()
  const [status, setStatus] = useState(''), [modal, setModal] = useState(null), [err, setErr] = useState('')
  const { data, loading, error, reload } = useLoad(
    async () => listOf(await request('/drills' + qs({ limit: 100, status, ...schoolParam }))),
    [refresh, status, JSON.stringify(schoolParam)],
  )
  const done = () => { setModal(null); reload(); bump() }
  async function cancel(d) {
    if (!confirm('Cancel this drill?')) return
    setErr('')
    try { await request(`/drills/${d._id}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) }); notify('Drill cancelled'); reload() } catch (e) { setErr(e.message) }
  }
  return (
    <>
      <PageHeader title="Safety drills" desc="Schedule drills and record how they went.">
        <button className="primary" onClick={() => setModal({ kind: 'new' })}><Plus size={17} />Schedule drill</button>
      </PageHeader>
      <ErrorBox msg={error || err} />
      <Panel title="Drills" sub={`${data?.length ?? 0} records`} actions={<select className="mini-select" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>}>
        {loading ? <Empty>Loading…</Empty> : !data?.length ? <Empty>No drills yet.</Empty> : (
          <div className="table-wrap"><table><thead><tr><th>DRILL</th><th>SCHOOL</th><th>SCHEDULED</th><th>STATUS</th><th>RESULT</th><th></th></tr></thead>
            <tbody>{data.map((d) => (
              <tr key={d._id}>
                <td><b>{label(d.type)} drill</b><small>{d.notes || '—'}</small></td><td>{d.school?.name}</td><td>{fmtDate(d.scheduledAt, true)}</td><td><Badge value={d.status} /></td>
                <td>{d.status === 'completed' ? `${d.participants ?? '—'} people${d.durationSeconds ? ` · ${Math.round(d.durationSeconds / 6) / 10} min` : ''}` : '—'}</td>
                <td>{d.status === 'scheduled' && <div className="row-actions"><button className="mini" onClick={() => setModal({ kind: 'complete', drill: d })}>Complete</button><button className="mini danger" onClick={() => cancel(d)}>Cancel</button></div>}</td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Panel>
      {modal?.kind === 'new' && <ScheduleModal close={() => setModal(null)} done={done} />}
      {modal?.kind === 'complete' && <CompleteModal drill={modal.drill} close={() => setModal(null)} done={done} />}
    </>
  )
}
