import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { motion } from 'motion/react'
import { OverlayPortal } from './OverlayPortal'
import { usePreferences } from '../preferences'

type ImageZoomLightboxProps = {
  src: string
  alt?: string
  onClose: () => void
}

/**
 * 可复用的单图鉴赏灯箱（用于笔记阅读页插图等），
 * 支持滚轮缩放 1x–4x、双击复原/放大、拖拽平移与模糊环境光。
 */
export function ImageZoomLightbox({ src, alt = '图片预览', onClose }: ImageZoomLightboxProps) {
  const { reduceMotion } = usePreferences()
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)

  function resetTransform() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  function adjustZoom(delta: number) {
    setZoom((current) => {
      const next = Math.max(1, Math.min(4, Number((current + delta).toFixed(2))))
      if (next <= 1.01) setPan({ x: 0, y: 0 })
      return next
    })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose() }
      else if (event.key === '+' || event.key === '=') { event.preventDefault(); adjustZoom(0.35) }
      else if (event.key === '-') { event.preventDefault(); adjustZoom(-0.35) }
      else if (event.key === '0') { event.preventDefault(); resetTransform() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault()
    adjustZoom(event.deltaY < 0 ? 0.25 : -0.25)
  }

  function beginPan(event: ReactPointerEvent<HTMLImageElement>) {
    if (zoom <= 1.01 || event.button !== 0) return
    event.preventDefault()
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: pan.x, originY: pan.y }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  function movePan(event: ReactPointerEvent<HTMLImageElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    setPan({ x: drag.originX + (event.clientX - drag.startX), y: drag.originY + (event.clientY - drag.startY) })
  }

  function endPan(event: ReactPointerEvent<HTMLImageElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <OverlayPortal lockScroll>
      <div
        className="screenshot-lightbox v2-cg-lightbox v3-reader-lightbox"
        role="dialog"
        aria-modal="true"
        aria-label={alt || '图片鉴赏'}
        onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
      >
        <div className="v2-lightbox-ambient" style={{ backgroundImage: `url(${src})` }} aria-hidden="true" />
        <header className="v2-lightbox-topbar">
          <div className="v2-lightbox-counter">
            <strong>{alt || '笔记插图'}</strong>
            <span>滚轮缩放 · 双击复原 · Esc 关闭</span>
          </div>
          <div className="v2-lightbox-tools">
            <button type="button" className="v2-lightbox-btn" onClick={() => adjustZoom(-0.35)} disabled={zoom <= 1} aria-label="缩小">
              <ZoomOut size={16} />
            </button>
            <span className="v2-lightbox-zoom-pill">{Math.round(zoom * 100)}%</span>
            <button type="button" className="v2-lightbox-btn" onClick={() => adjustZoom(0.35)} disabled={zoom >= 4} aria-label="放大">
              <ZoomIn size={16} />
            </button>
            {zoom > 1 && (
              <button type="button" className="v2-lightbox-btn" onClick={resetTransform} aria-label="重置缩放">
                <RotateCcw size={15} />
              </button>
            )}
            <button type="button" className="v2-lightbox-btn close" onClick={onClose} aria-label="关闭预览">
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="v2-lightbox-main single" onWheel={handleWheel}>
          <motion.figure
            className="v2-lightbox-stage"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.2 }}
            onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
          >
            <img
              src={src}
              alt={alt}
              className={zoom > 1 ? (dragging ? 'dragging' : 'zoomed') : ''}
              draggable={false}
              style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
              onDoubleClick={() => {
                if (zoom > 1.05) resetTransform()
                else setZoom(2)
              }}
              onPointerDown={beginPan}
              onPointerMove={movePan}
              onPointerUp={endPan}
              onPointerCancel={endPan}
            />
          </motion.figure>
        </div>
      </div>
    </OverlayPortal>
  )
}
