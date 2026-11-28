import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck, Upload, CheckCircle2, ArrowLeft } from 'lucide-react'
import { request, listOf } from '../api'

const CATEGORIES = ['safety', 'infrastructure', 'accessibility', 'sanitation', 'electrical', 'other']
const blank = { school: '', title: '', description: '', location: '', category: 'other' }

export default function PublicReport() {
  const [schools, setSchools] = useState([]), [form, setForm] = useState(blank), [photos, setPhotos] = useState([])
  const [done, setDone] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)

  useEffect(() => { request('/public/schools').then((r) => setSchools(listOf(r))).catch((e) => setErr(e.message)) }, [])
  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const description = form.location ? `${form.description}\n\nLocation: ${form.location}` : form.description
      // The backend requires a title; build one from the description when the reporter leaves it empty.
      const title = form.title.trim() || form.description.trim().slice(0, 80)
      const fd = new FormData()
      fd.append('school', form.school); fd.append('title', title); fd.append('description', description); fd.append('category', form.category)
      photos.forEach((p) => fd.append('photos', p))
      await request('/issues/anonymous', { method: 'POST', body: fd })
      setDone(true); setForm(blank); setPhotos([])
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  return (
    <div className="public-page">
      <header className="public-header"><Link to="/login" className="brand"><span className="brand-icon"><ShieldCheck /></span><b>SchoolSafe</b></Link><span className="public-tag">PUBLIC REPORTING</span></header>
      <main className="public-card">
        <div className="eyebrow">CAMPUS SAFETY</div>
        <h1>Report an issue</h1>
        <p className="muted">Report a maintenance or safety concern without creating an account. Please do not include personal details. For a specific room, scan that room’s QR label instead.</p>
        {done ? (
          <div className="success-panel"><CheckCircle2 size={34} /><h3>Report submitted</h3><p>Thank you for helping keep the campus safe.</p><button className="primary" onClick={() => setDone(false)}>Submit another report</button></div>
        ) : (
          <form onSubmit={submit}>
            {err && <div className="alert error">{err}</div>}
            <label className="field"><span>School *</span>
              <select name="school" value={form.school} onChange={change} required><option value="" disabled>Select your school…</option>{schools.map((s) => <option key={s._id} value={s._id}>{s.name}{s.district ? ` (${s.district})` : ''}</option>)}</select></label>
            <label className="field"><span>Issue title (optional)</span><input name="title" maxLength={150} value={form.title} onChange={change} placeholder="e.g. Broken classroom window" /></label>
            <label className="field"><span>Describe the issue *</span><textarea name="description" rows="5" maxLength={1800} value={form.description} onChange={change} required placeholder="Tell us what happened and any immediate risk…" /></label>
            <div className="form-grid">
              <label className="field"><span>Location</span><input name="location" value={form.location} onChange={change} placeholder="Block, floor, room" /></label>
              <label className="field"><span>Category</span><select name="category" value={form.category} onChange={change}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            </div>
            <label className="field"><span>Photos (up to 5)</span>
              <div className="upload"><Upload /><span>{photos.length ? `${photos.length} photo(s) selected` : 'Choose photos to help explain the issue'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos(Array.from(e.target.files || []).slice(0, 5))} /></div></label>
            <button className="primary full" disabled={busy}>{busy ? 'Submitting…' : 'Submit report'}</button>
          </form>
        )}
        <div className="public-bottom"><Link to="/login"><ArrowLeft size={14} /> Staff and technician sign in</Link><span>Reports are sent to the school safety team.</span></div>
      </main>
    </div>
  )
}
