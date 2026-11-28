import { useEffect } from 'react'
import { X } from 'lucide-react'

export default function Modal({ title, close, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="modal" style={wide ? { width: 'min(760px,100%)' } : undefined}>
        <div className="modal-head"><h3>{title}</h3><button type="button" className="icon-button" onClick={close} aria-label="Close"><X size={18} /></button></div>
        {children}
      </section>
    </div>
  )
}
