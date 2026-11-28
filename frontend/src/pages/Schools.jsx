import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useWorkspace } from '../workspace'
import { request, listOf } from '../api'
import Modal from '../components/Modal'
import { PageHeader, Panel, Empty, ErrorBox, Field, ScoreBadge, useLoad, useForm } from '../components/ui'

function SchoolModal({ school, close, done }) {
  const { notify } = useWorkspace()
  const [f, bind] = useForm({ name: school?.name || '', code: school?.code || '', district: school?.district || '', address: school?.address || '', principal: school?.principal || '', studentCount: school?.studentCount ?? '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''))
    if (body.studentCount !== undefined) body.studentCount = Number(body.studentCount)
    try {
      await request(school ? `/schools/${school._id}` : '/schools', { method: school ? 'PATCH' : 'POST', body: JSON.stringify(body) })
      notify(school ? 'School updated' : 'School added'); done()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <Modal title={school ? 'Edit school' : 'Add school'} close={close}>
      <form className="modal-form" onSubmit={submit}>
        <ErrorBox msg={err} />
        <Field label="School name *"><input required maxLength={150} {...bind('name')} /></Field>
        <Field label="School code * (unique)"><input required maxLength={30} {...bind('code')} /></Field>
        <Field label="District"><input {...bind('district')} /></Field>
        <Field label="Address"><input {...bind('address')} /></Field>
        <Field label="Principal"><input {...bind('principal')} /></Field>
        <Field label="Student count"><input type="number" min="0" {...bind('studentCount')} /></Field>
        <div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  )
}

export default function Schools() {
  const { refresh, loadSchools } = useWorkspace()
  const [modal, setModal] = useState(null)
  const { data, loading, error, reload } = useLoad(async () => listOf(await request('/schools?limit=100')), [refresh])
  const done = () => { setModal(null); reload(); loadSchools() }
  return (
    <>
      <PageHeader title="School management" desc="Manage school records and campus identities.">
        <button className="primary" onClick={() => setModal({})}><Plus size={17} />Add school</button>
      </PageHeader>
      <ErrorBox msg={error} />
      <Panel title="Schools" sub={`${data?.length ?? 0} records`}>
        {loading ? <Empty>Loading…</Empty> : !data?.length ? <Empty>No schools yet.</Empty> : (
          <div className="table-wrap"><table><thead><tr><th>SCHOOL</th><th>DISTRICT</th><th>PRINCIPAL</th><th>STUDENTS</th><th>SAFETY</th><th>INCLUSIVITY</th><th></th></tr></thead>
            <tbody>{data.map((s) => (
              <tr key={s._id}>
                <td><b>{s.name}</b><small>{s.code}</small></td><td>{s.district || '—'}</td><td>{s.principal || '—'}</td><td>{s.studentCount ?? '—'}</td>
                <td><ScoreBadge value={s.safetyScore} /></td><td><ScoreBadge value={s.inclusivityScore} /></td>
                <td><button className="mini" onClick={() => setModal({ school: s })}>Edit</button></td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Panel>
      {modal && <SchoolModal school={modal.school} close={() => setModal(null)} done={done} />}
    </>
  )
}
