import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ApiError } from '../services/api'

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="dialog-title"><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X /></button></div>
    {children}
  </dialog>
}

export function ErrorMessage({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : 'The operation could not be completed.'
  return <p className="notice error" role="alert">{message}{error instanceof ApiError && error.requestId && <> Request ID {error.requestId}.</>}</p>
}

export function Page({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return <section className="page"><h1 id="page-title" tabIndex={-1}>{title}</h1>{intro && <p className="muted page-intro">{intro}</p>}{children}</section>
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <section className="empty"><h2>{title}</h2>{children}</section>
}
