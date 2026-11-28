import { useEffect, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { useAuth } from '../auth'
import { useWorkspace } from '../workspace'
import { request, getData, listOf, qs, photoUrl } from '../api'
import Modal from '../components/Modal'
import { PageHeader, Panel, Badge, Empty, ErrorBox, Field, SchoolField, useLoad, useForm, fmtDate, label, idOf } from '../components/ui'

const CATEGORIES = ['safety', 'infrastructure', 'accessibility', 'sanitation', 'electrical', 'other']
const PRIORITIES = ['low', 'medium', 'high', 'critical']
const STATUSES = ['open', 'assigned', 'in_progress', 'resolved']

function CreateModal({ close, done }) {
  const { defaultSchool, notify } = useWorkspace()
  const [f, bind] = useForm({ school: defaultSchool, title: '', description: '', category: 'other', priority: 'medium', asset: '' })
  const [photos, setPhotos] = useState([]), [assets, setAssets] = useState([]), [err, setErr] = useState(''), [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!f.school) return
    request('/assets' + qs({ limit: 100, school: f.school })).then((r) => setAssets(listOf(r))).catch(() => setAssets([]))
  }, [f.school])

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const fd = new FormData()
      Object.entries(f).forEach(([k, v]) => { if (v !== '' && v != null) fd.append(k, v) })
      photos.forEach((p) => fd.append('photos', p))
      await request('/issues', { method: 'POST', body: fd })
      notify('Issue reported'); done()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  return (
    <Modal title="Create issue" close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <SchoolField bind={bind} />
        <Field label="Title *"><input required maxLength={150} {...bind('title')} placeholder="e.g. Broken window in Room 204" /></Field>
        <Field label="Description *"><textarea required rows="3" maxLength={2000} {...bind('description')} /></Field>
        <Field label="Category"><select {...bind('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
        <Field label="Priority"><select {...bind('priority')}>{PRIORITIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
        <Field label="Room / asset (optional)"><select {...bind('asset')}><option value="">— none —</option>{assets.map((a) => <option key={a._id} value={a._id}>{a.name} ({label(a.type)})</option>)}</select></Field>
        <Field label="Photos (up to 5)"><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos(Array.from(e.target.files || []).slice(0, 5))} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Create issue'}</button></div>
      </form>
    </Modal>
  )
}

function AssignModal({ issue, close, done }) {
  const { notify } = useWorkspace()
  const [techs, setTechs] = useState([]), [technicianId, setTech] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    request('/users/technicians' + qs({ school: idOf(issue.school) })).then((r) => setTechs(listOf(r))).catch((e) => setErr(e.message))
  }, [issue])
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await request(`/issues/${issue._id}/assign`, { method: 'PATCH', body: JSON.stringify({ technicianId }) }); notify('Technician assigned'); done() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Assign: ${issue.title}`} close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <Field label="Technician"><select required value={technicianId} onChange={(e) => setTech(e.target.value)}><option value="" disabled>Select a technician…</option>{techs.map((t) => <option key={t._id} value={t._id}>{t.name} ({t.email})</option>)}</select></Field>
        {!techs.length && !err && <p className="muted">No active technicians found for this school. Add one on the Users page.</p>}
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy || !technicianId}>{busy ? 'Assigning…' : 'Assign'}</button></div>
      </form>
    </Modal>
  )
}

function ResolveModal({ issue, close, done }) {
  const { notify } = useWorkspace()
  const [f, bind] = useForm({ note: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const body = { status: 'resolved', note: f.note || undefined }
    try { await request(`/issues/${issue._id}/status`, { method: 'PATCH', body: JSON.stringify(body) }); notify('Issue resolved'); done() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Mark as resolved" close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <Field label="Note (optional)"><textarea rows="3" {...bind('note')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Resolve issue'}</button></div>
      </form>
    </Modal>
  )
}

function DetailModal({ issue, close }) {
  return (
    <Modal title={issue.title} close={close} wide>
      <div className="detail">
        <p>{issue.description}</p>
        <div className="detail-grid">
          <div><small>Status</small><Badge value={issue.status} /></div>
          <div><small>Priority</small><Badge value={issue.priority} /></div>
          <div><small>Category</small><span>{issue.category}</span></div>
          <div><small>Source</small><span>{issue.source}</span></div>
          <div><small>School</small><span>{issue.school?.name || '—'}</span></div>
          <div><small>Room / asset</small><span>{issue.asset ? `${issue.asset.name}${issue.asset.location ? ' · ' + issue.asset.location : ''}` : '—'}</span></div>
          <div><small>Reported by</small><span>{issue.anonymous ? 'Anonymous' : issue.reportedBy?.name || '—'}</span></div>
          <div><small>Assigned to</small><span>{issue.assignedTo?.name || '—'}</span></div>
          <div><small>Reported</small><span>{fmtDate(issue.createdAt, true)}</span></div>
        </div>
        {issue.photos?.length > 0 && <div className="photo-grid">{issue.photos.map((p) => <a key={p} href={photoUrl(p)} target="_blank" rel="noreferrer"><img src={photoUrl(p)} alt="Issue" /></a>)}</div>}
        {issue.statusHistory?.length > 0 && (
          <div className="history"><b>History</b>{issue.statusHistory.map((h, i) => <div key={i}><Badge value={h.status} /><span>{fmtDate(h.at, true)}{h.note ? ` — ${h.note}` : ''}</span></div>)}</div>
        )}
      </div>
    </Modal>
  )
}

export default function Issues() {
  const { user } = useAuth()
  const { refresh, bump, schoolParam, notify } = useWorkspace()
  const isTech = user.role === 'technician'
  const [status, setStatus] = useState(''), [priority, setPriority] = useState(''), [search, setSearch] = useState('')
  const [modal, setModal] = useState(null) // { kind, issue }
  const [actionErr, setActionErr] = useState('')

  const { data, loading, error, reload } = useLoad(
    async () => listOf(await request('/issues' + qs({ limit: 100, status, priority, ...schoolParam }))),
    [refresh, status, priority, JSON.stringify(schoolParam)],
  )
  const rows = (data || []).filter((x) => JSON.stringify([x.title, x.description, x.asset?.name, x.school?.name]).toLowerCase().includes(search.toLowerCase()))
  const closeModal = () => setModal(null)
  const finish = () => { closeModal(); reload(); bump() }

  async function run(path, method, body, msg) {
    setActionErr('')
    try { await request(path, { method, body: body ? JSON.stringify(body) : undefined }); notify(msg); reload() } catch (e) { setActionErr(e.message) }
  }
  async function openDetail(issue) {
    try { setModal({ kind: 'detail', issue: getData(await request(`/issues/${issue._id}`)) }) } catch (e) { setActionErr(e.message) }
  }

  return (
    <>
      <PageHeader title={isTech ? 'Assigned issues' : 'Issue management'} desc={isTech ? 'Work assigned to you. Start work and mark issues resolved.' : 'Review reports, assign technicians and follow repair progress.'}>
        {!isTech && <button className="primary" onClick={() => setModal({ kind: 'create' })}><Plus size={17} />Create issue</button>}
      </PageHeader>
      <ErrorBox msg={error || actionErr} />
      <Panel title="Issues" sub={`${rows.length} shown`} actions={
        <div className="filters">
          <select className="mini-select" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
          <select className="mini-select" value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">All priorities</option>{PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <div className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" /></div>
        </div>}>
        {loading ? <Empty>Loading…</Empty> : !rows.length ? <Empty>No issues found.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>ISSUE</th><th>LOCATION</th><th>PRIORITY</th><th>STATUS</th><th>ASSIGNED</th><th>ACTIONS</th></tr></thead>
            <tbody>{rows.map((x) => (
              <tr key={x._id}>
                <td><b className="link" onClick={() => openDetail(x)}>{x.title}</b><small>{x.school?.name} · {x.source}{x.photos?.length ? ` · ${x.photos.length} photo(s)` : ''}</small></td>
                <td>{x.asset?.name || '—'}</td>
                <td>{isTech ? <Badge value={x.priority} /> : (
                  <select className="mini-select" value={x.priority} onChange={(e) => run(`/issues/${x._id}`, 'PATCH', { priority: e.target.value }, 'Priority updated')}>{PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}</select>)}</td>
                <td><Badge value={x.status} /></td>
                <td>{x.assignedTo?.name || '—'}</td>
                <td><div className="row-actions">
                  {!isTech && ['open', 'assigned'].includes(x.status) && <button className="mini" onClick={() => setModal({ kind: 'assign', issue: x })}>{x.assignedTo ? 'Reassign' : 'Assign'}</button>}
                  {x.status === 'assigned' && <button className="mini" onClick={() => run(`/issues/${x._id}/status`, 'PATCH', { status: 'in_progress' }, 'Work started')}>Start work</button>}
                  {x.status === 'in_progress' && <button className="mini" onClick={() => setModal({ kind: 'resolve', issue: x })}>Resolve</button>}
                  {!isTech && x.status === 'resolved' && <button className="mini" onClick={() => run(`/issues/${x._id}/status`, 'PATCH', { status: 'open', note: 'Reopened' }, 'Issue reopened')}>Reopen</button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      {modal?.kind === 'create' && <CreateModal close={closeModal} done={finish} />}
      {modal?.kind === 'assign' && <AssignModal issue={modal.issue} close={closeModal} done={finish} />}
      {modal?.kind === 'resolve' && <ResolveModal issue={modal.issue} close={closeModal} done={finish} />}
      {modal?.kind === 'detail' && <DetailModal issue={modal.issue} close={closeModal} />}
    </>
  )
}
