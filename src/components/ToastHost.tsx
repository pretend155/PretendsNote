import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { OverlayPortal } from './OverlayPortal'
import type { ToastPayload } from '../toast'

function ToastIcon({ variant }: { variant: ToastPayload['variant'] }) {
  if (variant === 'success') return <CheckCircle2 size={16} />
  if (variant === 'warning') return <AlertTriangle size={16} />
  if (variant === 'error') return <XCircle size={16} />
  return <Info size={16} />
}

export function ToastHost() {
  const [items, setItems] = useState<ToastPayload[]>([])

  useEffect(() => {
    const timers = new Map<number, number>()
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastPayload>).detail
      if (!detail?.message) return
      setItems((current) => [...current.slice(-3), detail])
      const timer = window.setTimeout(() => {
        setItems((current) => current.filter((item) => item.id !== detail.id))
        timers.delete(detail.id)
      }, detail.duration || 3200)
      timers.set(detail.id, timer)
    }
    window.addEventListener('pretend:toast', onToast)
    return () => {
      window.removeEventListener('pretend:toast', onToast)
      timers.forEach((timer) => window.clearTimeout(timer))
      timers.clear()
    }
  }, [])

  if (!items.length) return null

  return (
    <OverlayPortal>
      <div className="v3-toast-host" aria-live="polite" aria-label="系统通知">
        {items.map((item) => (
          <div
            key={item.id}
            className={`v3-toast variant-${item.variant}`}
            role="status"
            style={{ '--toast-duration': `${item.duration}ms` } as React.CSSProperties}
          >
            <span className="v3-toast-icon">
              <ToastIcon variant={item.variant} />
            </span>
            <p>{item.message}</p>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}
            >
              <X size={13} />
            </button>
            <i className="v3-toast-progress" aria-hidden="true" />
          </div>
        ))}
      </div>
    </OverlayPortal>
  )
}
