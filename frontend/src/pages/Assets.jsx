import { useEffect, useState } from 'react'
import { Plus, Download, QrCode, Search } from 'lucide-react'
import { useWorkspace } from '../workspace'
import { request, getData, listOf, qs, saveBlob } from '../api'
import Modal from '../components/Modal'
import { PageHeader, Panel, Badge, Empty, ErrorBox, Field, SchoolField, useLoad, useForm, fmtDate, label } from '../components/ui'

const TYPES = ['classroom', 'lab', 'toilet', 'ramp', 'lift', 'fire_extinguisher', 'fire_alarm', 'cctv', 'first_aid_kit', 'water_supply', 'electrical', 'exit', 'furniture', 'other']
const CONDITIONS = ['good', 'fair', 'poor', 'critical']

function AssetModal({ close, done }) {
  const { defaultSchool, notify } = useWorkspace()
  const [f, bind] = useForm({ school: defaultSchool, name: '', type: 'classroom', location: '', condition: 'good', expiryDate: '', nextServiceDue: '', notes: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''))
    try { await request('/assets', { method: 'POST', body: JSON.stringify(body) }); notify('Asset added'); done() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Add asset" close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <SchoolField bind={bind} />
        <Field label="Name *"><input required maxLength={150} {...bind('name')} placeholder="e.g. Fire extinguisher, Block A" /></Field>
        <Field label="Type"><select {...bind('type')}>{TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
        <Field label="Location"><input {...bind('location')} placeholder="Block A, 2nd floor" /></Field>
        <Field label="Condition"><select {...bind('condition')}>{CONDITIONS.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
        <Field label="Expiry date (optional)"><input type="date" {...bind('expiryDate')} /></Field>
        <Field label="Next service due (optional)"><input type="date" {...bind('nextServiceDue')} /></Field>
        <Field label="Notes"><textarea rows="2" maxLength={500} {...bind('notes')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save asset'}</button></div>
      </form>
    </Modal>
  )
}

function QRModal({ asset, close, notify }) {
  const [state, setState] = useState({ url: '', link: '', err: '' })
  useEffect(() => {
    let objectUrl = ''
    Promise.all([request(`/assets/${asset._id}/qr.png`), request(`/assets/${asset._id}/qr`)])
      .then(([blob, info]) => { objectUrl = URL.createObjectURL(blob); setState({ url: objectUrl, link: getData(info).url, err: '' }) })
      .catch((e) => setState({ url: '', link: '', err: e.message }))
    return () => objectUrl && URL.revokeObjectURL(objectUrl)
  }, [asset])
  function print() {
    const w = window.open('', '_blank')
    if (!w) return notify('Allow pop-ups to print the label')
    w.document.write(`<title>${asset.name}</title><body style="font-family:Arial;text-align:center;padding:30px"><h1>${asset.name.replace(/</g, '&lt;')}</h1><img src="${state.url}" style="width:320px;height:320px"/><h2>Scan to report a problem</h2></body>`)
    w.document.close(); w.onload = () => w.print()
  }
  return (
    <Modal title={`QR label: ${asset.name}`} close={close}>
      <ErrorBox msg={state.err} />
      {state.url ? (
        <div className="qr-view">
          <img src={state.url} alt="QR code" />
          <small className="muted">{state.link}</small>
          <div className="row-actions"><a className="secondary" href={state.url} download={`qr-${asset.name}.png`}><Download size={15} /> Download PNG</a>
            <button className="primary" onClick={print}>Print label</button></div>
        </div>
      ) : !state.err && <Empty>Generating…</Empty>}
    </Modal>
  )
}

function RoomsPanel({ onDone }) {
  const { defaultSchool, notify } = useWorkspace()
  const [f, bind, setF] = useForm({ school: defaultSchool, names: '', type: 'classroom', location: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const names = f.names.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
    try {
      const r = await request('/assets/bulk', { method: 'POST', body: JSON.stringify({ school: f.school || undefined, type: f.type, location: f.location || undefined, names }) })
      notify(`${r.created} room(s) created${r.skipped?.length ? `, ${r.skipped.length} already existed` : ''}`)
      setF((p) => ({ ...p, names: '' })); onDone()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Panel title="Bulk create room labels" sub="Enter room names separated by commas or new lines. Each room gets its own QR code.">
      <ErrorBox msg={err} />
      <form className="bulk-form" onSubmit={submit}>
        <SchoolField bind={bind} />
        <Field label="Room names *"><textarea required rows="3" {...bind('names')} placeholder="501, 502, 503, Lab 1" /></Field>
        <Field label="Type"><select {...bind('type')}>{TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
        <Field label="Block / floor"><input {...bind('location')} placeholder="Block A, 1st floor" /></Field>
        <button className="primary" disabled={busy}><QrCode size={16} />{busy ? 'Creating…' : 'Create rooms'}</button>
      </form>
    </Panel>
  )
}

export default function Assets({ rooms = false }) {
  const { refresh, bump, schoolParam, notify, isAdmin, schools, scope, ownSchool } = useWorkspace()
  const [type, setType] = useState(''), [condition, setCondition] = useState(''), [search, setSearch] = useState('')
  const [modal, setModal] = useState(null), [err, setErr] = useState('')
  const [sheetSchool, setSheetSchool] = useState('')

  const { data, loading, error, reload } = useLoad(
    async () => listOf(await request('/assets' + qs({ limit: 100, type, condition, ...schoolParam }))),
    [refresh, type, condition, JSON.stringify(schoolParam)],
  )
  const due = useLoad(async () => listOf(await request('/assets/due' + qs({ days: 30, ...schoolParam }))), [refresh, JSON.stringify(schoolParam)])
  const rows = (data || []).filter((x) => JSON.stringify([x.name, x.type, x.location]).toLowerCase().includes(search.toLowerCase()))
  const refreshAll = () => { setModal(null); reload(); due.reload(); bump() }

  async function patch(a, body, msg) {
    setErr('')
    try { await request(`/assets/${a._id}`, { method: 'PATCH', body: JSON.stringify(body) }); notify(msg); reload() } catch (e) { setErr(e.message) }
  }
  async function regenerate(a) {
    if (!confirm(`Regenerate the QR code for ${a.name}? Printed labels will stop working.`)) return
    setErr('')
    try { await request(`/assets/${a._id}/qr/regenerate`, { method: 'POST' }); notify('New QR code created. Print the new label.') } catch (e) { setErr(e.message) }
  }
  async function remove(a) {
    if (!confirm(`Delete ${a.name}? This cannot be undone.`)) return
    setErr('')
    try { await request(`/assets/${a._id}`, { method: 'DELETE' }); notify('Asset deleted'); refreshAll() } catch (e) { setErr(e.message) }
  }
  async function printSheet() {
    const id = isAdmin ? sheetSchool || scope : ownSchool
    if (!id) return setErr('Choose a school for the QR sheet first.')
    setErr('')
    try { saveBlob(await request(`/schools/${id}/qr-sheet.pdf` + qs({ type }), {}), 'school-qr-labels.pdf') } catch (e) { setErr(e.message) }
  }

  return (
    <>
      <PageHeader title={rooms ? 'QR room management' : 'Asset management'} desc={rooms ? 'Create rooms in bulk, then print QR labels so anyone can report a problem without logging in.' : 'Maintain a record of rooms, equipment and campus infrastructure.'}>
        {!rooms && <button className="primary" onClick={() => setModal({ kind: 'add' })}><Plus size={17} />Add asset</button>}
      </PageHeader>
      <ErrorBox msg={error || err} />
      {rooms && <RoomsPanel key={`${scope}-${schools.length}`} onDone={refreshAll} />}
      {!rooms && due.data?.length > 0 && (
        <Panel title="Due for service or expiring (next 30 days)" sub="Maintenance reminders">
          <div className="table-wrap"><table><thead><tr><th>ASSET</th><th>TYPE</th><th>DUE</th><th>STATUS</th></tr></thead>
            <tbody>{due.data.map((a) => <tr key={a._id}><td><b>{a.name}</b><small>{a.school?.name}</small></td><td>{label(a.type)}</td><td>{fmtDate(a.dueDate)}</td><td><Badge value={a.overdue ? 'critical' : 'medium'} /></td></tr>)}</tbody></table></div>
        </Panel>
      )}
      <Panel title={rooms ? 'Registered rooms and assets' : 'Assets'} sub={`${rows.length} shown`} actions={
        <div className="filters">
          <select className="mini-select" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
          {!rooms && <select className="mini-select" value={condition} onChange={(e) => setCondition(e.target.value)}><option value="">All conditions</option>{CONDITIONS.map((t) => <option key={t} value={t}>{t}</option>)}</select>}
          <div className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" /></div>
          {rooms && isAdmin && !scope && <select className="mini-select" value={sheetSchool} onChange={(e) => setSheetSchool(e.target.value)}><option value="">School for QR sheet…</option>{schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select>}
          {rooms && <button className="secondary" onClick={printSheet}><Download size={16} /> Print QR sheet (PDF)</button>}
        </div>}>
        {loading ? <Empty>Loading…</Empty> : !rows.length ? <Empty>No assets found. {rooms ? 'Create some rooms above.' : 'Add your first asset.'}</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>NAME</th><th>TYPE</th><th>LOCATION</th><th>CONDITION</th><th>EXPIRY / SERVICE</th><th>ACTIONS</th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a._id}>
                <td><b>{a.name}</b></td><td>{label(a.type)}</td><td>{a.location || '—'}</td>
                <td><select className="mini-select" value={a.condition} onChange={(e) => patch(a, { condition: e.target.value }, 'Condition updated')}>{CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}</select></td>
                <td><small style={{ display: 'block' }}>{a.expiryDate ? `Expires ${fmtDate(a.expiryDate)}` : ''}</small><small style={{ display: 'block' }}>{a.nextServiceDue ? `Service ${fmtDate(a.nextServiceDue)}` : ''}</small>{!a.expiryDate && !a.nextServiceDue && '—'}</td>
                <td><div className="row-actions">
                  <button className="mini" onClick={() => setModal({ kind: 'qr', asset: a })}>QR</button>
                  <button className="mini" onClick={() => regenerate(a)}>New QR</button>
                  <button className="mini danger" onClick={() => remove(a)}>Delete</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      {modal?.kind === 'add' && <AssetModal close={() => setModal(null)} done={refreshAll} />}
      {modal?.kind === 'qr' && <QRModal asset={modal.asset} close={() => setModal(null)} notify={notify} />}
    </>
  )
}
