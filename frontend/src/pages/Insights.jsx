import { useEffect, useState } from 'react'
import { Sparkles, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { useWorkspace } from '../workspace'
import { request, getData, qs } from '../api'
import { PageHeader, Panel, ErrorBox, Empty } from '../components/ui'

const SUGGESTIONS = [
  'Which school has the most critical open issues?',
  'How many issues were resolved this week?',
  'Which maintenance is overdue?',
  'What drills are coming up?',
  'Which issues have been open the longest?',
]

// Renders the model's simple markdown: "## heading", "- bullet", plain lines. Nothing else is interpreted.
function BriefText({ text }) {
  const lines = String(text || '').replace(/\*\*/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
  const out = []
  let bullets = []
  const flush = () => { if (bullets.length) { out.push(<ul key={`u${out.length}`}>{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>); bullets = [] } }
  lines.forEach((l, i) => {
    if (l.startsWith('- ')) bullets.push(l.slice(2))
    else if (l.startsWith('#')) { flush(); out.push(<h4 key={i}>{l.replace(/^#+\s*/, '')}</h4>) }
    else { flush(); out.push(<p key={i} className={out.length === 0 ? 'headline' : undefined}>{l}</p>) }
  })
  flush()
  return <div className="brief">{out}</div>
}

function Facts({ s }) {
  const rows = [
    ['Open issues', s.issues.totalOpen], ['Critical open', s.issues.openByPriority.critical],
    ['Reported (7 days)', s.issues.reportedLast7Days], ['Resolved (7 days)', s.issues.resolvedLast7Days],
    ['Maintenance overdue', s.assets.maintenanceOverdue], ['Active SOS alerts', s.alerts.active],
  ]
  return <div className="chip-row">{rows.map(([k, v]) => <span key={k} className="fact"><b>{v}</b> {k}</span>)}</div>
}

export default function Insights() {
  const { schoolParam, scope, refresh } = useWorkspace()
  const [brief, setBrief] = useState(null), [briefErr, setBriefErr] = useState(''), [loading, setLoading] = useState(false)
  const [q, setQ] = useState(''), [thread, setThread] = useState([]), [askErr, setAskErr] = useState(''), [asking, setAsking] = useState(false)

  async function generate() {
    setLoading(true); setBriefErr('')
    try { setBrief(getData(await request('/ai/brief' + qs(schoolParam)))) } catch (e) { setBriefErr(e.message) } finally { setLoading(false) }
  }
  useEffect(() => { generate() }, [refresh]) // eslint-disable-line react-hooks/exhaustive-deps

  async function ask(text) {
    const question = (text ?? q).trim()
    if (question.length < 3) return
    setAsking(true); setAskErr('')
    try {
      const d = getData(await request('/ai/ask', { method: 'POST', body: JSON.stringify({ question, school: scope || undefined }) }))
      setThread((t) => [{ q: d.question, a: d.answer }, ...t]); setQ('')
    } catch (e) { setAskErr(e.message) } finally { setAsking(false) }
  }

  return (
    <>
      <PageHeader title="AI insights" desc="A plain-language weekly brief and answers to your questions, written from your own safety data." />
      <section className="notice small"><ShieldCheck /><div><b>What the AI sees</b><p>Only counts, scores, drill dates and short issue titles from your database. It never receives photos or user accounts, and it cannot change any record.</p></div></section>
      <Panel title="Weekly safety brief" sub={brief ? `${brief.snapshot.scope} · generated ${new Date(brief.generatedAt).toLocaleString()}` : 'Written from the latest numbers'}
        actions={<button className="secondary" onClick={generate} disabled={loading}><RefreshCw size={15} /> {loading ? 'Writing…' : 'Regenerate'}</button>}>
        <ErrorBox msg={briefErr} />
        {loading && !brief ? <Empty>Writing your brief…</Empty> : brief ? (
          <>
            <BriefText text={brief.text} />
            <Facts s={brief.snapshot} />
            <p className="muted legend">The figures above come straight from the database. The sentences were written by AI ({brief.model}); check them against these numbers.</p>
          </>
        ) : !briefErr && <Empty>No brief yet.</Empty>}
      </Panel>
      <Panel title="Ask your data" sub="For example: “Which block has the most open critical issues?” Answers use only the numbers in your database.">
        <div className="chip-row">{SUGGESTIONS.map((s) => <button key={s} type="button" className="chip" disabled={asking} onClick={() => ask(s)}>{s}</button>)}</div>
        <form className="ask-form" onSubmit={(e) => { e.preventDefault(); ask() }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="Type a question about your school’s safety data…" />
          <button className="primary" disabled={asking || q.trim().length < 3}><Send size={15} /> {asking ? 'Thinking…' : 'Ask'}</button>
        </form>
        <ErrorBox msg={askErr} />
        {thread.map((m, i) => <div className="qa" key={i}><b>{m.q}</b><p>{m.a}</p></div>)}
      </Panel>
    </>
  )
}
