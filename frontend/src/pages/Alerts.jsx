import { useState } from 'react'
import { Siren } from 'lucide-react'
import { useWorkspace } from '../workspace'
import { request, listOf, qs } from '../api'
import Modal from '../components/Modal'
import { PageHeader, Panel, Badge, Empty, ErrorBox, Field, SchoolField, useLoad, useForm, fmtDate } from '../components/ui'

const TYPES = ['sos', 'fire', 'medical', 'security', 'other']

function RaiseModal({ close, done }) {
  const { defaultSchool, notify } = useWorkspace()
  const [f, bind] = useForm({ school: defaultSchool, type: 'sos', location: '', message: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''))
    try { await request('/alerts/sos', { method: 'POST', body: JSON.stringify(body) }); notify('Alert sent to the school team'); done() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Raise an emergency alert" close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <p className="muted">This immediately notifies everyone connected to the school. Use it for real emergencies.</p>
        <SchoolField bind={bind} />
        <Field label="Alert type"><select {...bind('type')}>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
        <Field label="Location"><input maxLength={150} {...bind('location')} placeholder="Block B, ground floor" /></Field>
        <Field label="Message"><textarea rows="3" maxLength={500} {...bind('message')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary danger-btn" disabled={busy}>{busy ? 'Sending…' : 'Send alert'}</button></div>
      </form>
    </Modal>
  )
}

export default function Alerts() {
  const { refresh, bump, schoolParam, notify } = useWorkspace()
  const [status, setStatus] = useState(''), [modal, setModal] = useState(false), [err, setErr] = useState('')
  const { data, loading, error, reload } = useLoad(
    async () => listOf(await request('/alerts' + qs({ limit: 100, status, ...schoolParam }))),
    [refresh, status, JSON.stringify(schoolParam)],
  )
  async function resolve(a) {
    setErr('')
    try { await request(`/alerts/${a._id}/resolve`, { method: 'PATCH' }); notify('Alert resolved'); reload(); bump() } catch (e) { setErr(e.message) }
  }
  const active = (data || []).filter((a) => a.status === 'active').length
  return (
    <>
      <PageHeader title="SOS alerts" desc="Monitor active emergencies in real time and mark them resolved.">
        <button className="primary danger-btn" onClick={() => setModal(true)}><Siren size={17} />Raise SOS alert</button>
      </PageHeader>
      <ErrorBox msg={error || err} />
      <Panel title="Alerts" sub={`${active} active`} actions={<select className="mini-select" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="active">Active</option><option value="resolved">Resolved</option></select>}>
        {loading ? <Empty>Loading…</Empty> : !data?.length ? <Empty>No alerts. All clear.</Empty> : (
          <div className="table-wrap"><table><thead><tr><th>ALERT</th><th>SCHOOL</th><th>RAISED BY</th><th>WHEN</th><th>STATUS</th><th></th></tr></thead>
            <tbody>{data.map((a) => (
              <tr key={a._id}>
                <td><b>{a.type.toUpperCase()}{a.location ? ` · ${a.location}` : ''}</b><small>{a.message || '—'}</small></td>
                <td>{a.school?.name}</td><td>{a.raisedBy?.name}{a.raisedBy?.phone ? ` (${a.raisedBy.phone})` : ''}</td>
                <td>{fmtDate(a.createdAt, true)}</td><td><Badge value={a.status} /></td>
                <td>{a.status === 'active' && <button className="mini" onClick={() => resolve(a)}>Resolve</button>}</td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Panel>
      {modal && <RaiseModal close={() => setModal(false)} done={() => { setModal(false); reload(); bump() }} />}
    </>
  )
}
