import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useAuth } from '../auth'
import { useWorkspace } from '../workspace'
import { request, listOf } from '../api'
import Modal from '../components/Modal'
import { PageHeader, Panel, Badge, Empty, ErrorBox, Field, SchoolField, useLoad, useForm } from '../components/ui'

function UserModal({ close, done }) {
  const { notify, defaultSchool } = useWorkspace()
  const [f, bind] = useForm({ name: '', email: '', password: '', role: 'staff', school: defaultSchool, phone: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''))
    if (f.role === 'admin') delete body.school
    try { await request('/users', { method: 'POST', body: JSON.stringify(body) }); notify('User created'); done() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Add user" close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <Field label="Full name *"><input required {...bind('name')} /></Field>
        <Field label="Email *"><input type="email" required {...bind('email')} /></Field>
        <Field label="Temporary password * (min 8 characters)"><input type="password" required minLength={8} {...bind('password')} /></Field>
        <Field label="Role"><select {...bind('role')}><option value="staff">Staff</option><option value="technician">Technician</option><option value="admin">Admin</option></select></Field>
        {f.role !== 'admin' && <SchoolField bind={bind} required={f.role === 'staff'} any={f.role === 'technician'} />}
        <Field label="Phone"><input maxLength={20} {...bind('phone')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Create user'}</button></div>
      </form>
    </Modal>
  )
}

export default function Users() {
  const { user: me } = useAuth()
  const { refresh, notify } = useWorkspace()
  const [modal, setModal] = useState(false), [err, setErr] = useState('')
  const { data, loading, error, reload } = useLoad(async () => listOf(await request('/users?limit=100')), [refresh])
  async function toggle(u) {
    setErr('')
    try { await request(`/users/${u._id}`, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) }); notify(u.active ? 'User disabled' : 'User enabled'); reload() } catch (e) { setErr(e.message) }
  }
  return (
    <>
      <PageHeader title="User management" desc="Create school accounts and manage staff and technician access.">
        <button className="primary" onClick={() => setModal(true)}><Plus size={17} />Add user</button>
      </PageHeader>
      <ErrorBox msg={error || err} />
      <Panel title="Users" sub={`${data?.length ?? 0} accounts`}>
        {loading ? <Empty>Loading…</Empty> : !data?.length ? <Empty>No users.</Empty> : (
          <div className="table-wrap"><table><thead><tr><th>NAME</th><th>ROLE</th><th>SCHOOL</th><th>STATUS</th><th></th></tr></thead>
            <tbody>{data.map((u) => (
              <tr key={u._id}>
                <td><b>{u.name}</b><small>{u.email}{u.phone ? ` · ${u.phone}` : ''}</small></td><td><Badge value={u.role} /></td><td>{u.school?.name || (u.role === 'admin' ? 'All schools' : 'District-wide')}</td>
                <td><Badge value={u.active ? 'active' : 'disabled'} /></td>
                <td>{u._id !== me._id && <button className="mini" onClick={() => toggle(u)}>{u.active ? 'Disable' : 'Enable'}</button>}</td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Panel>
      {modal && <UserModal close={() => setModal(false)} done={() => { setModal(false); reload() }} />}
    </>
  )
}
