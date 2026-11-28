import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ShieldCheck, MapPin, CheckCircle2, ArrowLeft, Upload } from 'lucide-react'
import { request, getData } from '../api'

const label = (v) => String(v || '').replaceAll('_', ' ')

export default function QRRoom() {
  const { token } = useParams()
  const [room, setRoom] = useState(null), [form, setForm] = useState({ title: '', description: '' }), [photos, setPhotos] = useState([])
  const [err, setErr] = useState(''), [done, setDone] = useState(false), [busy, setBusy] = useState(false)

  useEffect(() => { request(`/public/qr/${token}`).then((r) => setRoom(getData(r))).catch((e) => setErr(e.message)) }, [token])

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const fd = new FormData()
      fd.append('description', form.description)
      if (form.title.trim()) fd.append('title', form.title.trim())
      photos.forEach((p) => fd.append('photos', p))
      await request(`/public/qr/${token}/issues`, { method: 'POST', body: fd })
      setDone(true)
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  if (!room && !err) return <div className="loading">Loading room details…</div>
  const known = room?.openIssues || []

  return (
    <div className="public-page">
      <header className="public-header"><Link to="/login" className="brand"><span className="brand-icon"><ShieldCheck /></span><b>SchoolSafe</b></Link><span className="public-tag">QR ROOM REPORT</span></header>
      <main className="public-card">
        <div className="eyebrow">QUICK ROOM REPORTING</div>
        <h1>{room?.asset?.name || 'Report an issue'}</h1>
        {room && <p className="room-location"><MapPin size={16} />{[room.school?.name, label(room.asset?.type), room.asset?.location].filter(Boolean).join(' · ')}</p>}
        {err && <div className="alert error">{err}</div>}
        {room && (done ? (
          <div className="success-panel"><CheckCircle2 size={34} /><h3>Report submitted</h3><p>Your report has been sent to the school team. Thank you!</p></div>
        ) : (
          <form onSubmit={submit}>
            <p className="muted">No login is required. Describe the problem in this room and attach photos if helpful.</p>
            {known.length > 0 && <div className="notice small"><div><b>Already reported for this room</b><p>{known.map((i) => `${i.title} (${label(i.status)})`).join(' · ')}</p></div></div>}
            <label className="field"><span>Title (optional)</span><input maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Damaged desk" /></label>
            <label className="field"><span>What is the problem? *</span><textarea rows="5" required maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe what needs attention…" /></label>
            <label className="field"><span>Photos (up to 5)</span>
              <div className="upload"><Upload /><span>{photos.length ? `${photos.length} selected` : 'Attach photos'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos(Array.from(e.target.files || []).slice(0, 5))} /></div></label>
            <button className="primary full" disabled={busy}>{busy ? 'Sending…' : 'Send room report'}</button>
          </form>
        ))}
        <div className="public-bottom"><Link to="/report"><ArrowLeft size={14} /> General anonymous report</Link><span>SchoolSafe</span></div>
      </main>
    </div>
  )
}
