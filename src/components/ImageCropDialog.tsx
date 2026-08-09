import { useEffect, useRef, useState } from 'react'
import { Move, RotateCcw, X } from 'lucide-react'

export type CropValues = { focusX: number; focusY: number; zoom: number }

type Props = {
  image: string
  title: string
  description: string
  aspectRatio: string
  value: CropValues
  onCancel: () => void
  onConfirm: (value: CropValues) => void
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function cropImageStyle(value: CropValues) {
  return {
    objectPosition: `${value.focusX}% ${value.focusY}%`,
    transform: `scale(${value.zoom})`,
    transformOrigin: `${value.focusX}% ${value.focusY}%`,
  }
}

export function CroppedImage({ src, alt, value }: { src: string; alt: string; value: CropValues }) {
  return <img className="cropped-image-foreground" src={src} alt={alt} draggable={false} style={cropImageStyle(value)} />
}

export function ImageCropDialog({ image, title, description, aspectRatio, value, onCancel, onConfirm }: Props) {
  const [draft, setDraft] = useState(value)
  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ x: number; y: number; focusX: number; focusY: number } | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  function nudge(key: string, large: boolean) {
    const step = large ? 5 : 1
    setDraft(current => {
      if (key === 'ArrowLeft') return { ...current, focusX: clamp(current.focusX - step, 0, 100) }
      if (key === 'ArrowRight') return { ...current, focusX: clamp(current.focusX + step, 0, 100) }
      if (key === 'ArrowUp') return { ...current, focusY: clamp(current.focusY - step, 0, 100) }
      if (key === 'ArrowDown') return { ...current, focusY: clamp(current.focusY + step, 0, 100) }
      return current
    })
  }

  return <div className="image-crop-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onCancel() }}>
    <section className="image-crop-dialog" role="dialog" aria-modal="true" aria-label={title}>
      <header><div><p>Image composition</p><h2>{title}</h2><span>{description}</span></div><button className="crop-close" onClick={onCancel} aria-label="关闭裁切面板"><X size={19} /></button></header>
      <div
        ref={stageRef}
        className="image-crop-stage"
        style={{ aspectRatio, width: '100%' }}
        tabIndex={0}
        onKeyDown={event => {
          if (!event.key.startsWith('Arrow')) return
          event.preventDefault(); nudge(event.key, event.shiftKey)
        }}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId)
          dragRef.current = { x: event.clientX, y: event.clientY, focusX: draft.focusX, focusY: draft.focusY }
        }}
        onPointerMove={event => {
          const drag = dragRef.current
          const rect = stageRef.current?.getBoundingClientRect()
          if (!drag || !rect) return
          setDraft(current => ({
            ...current,
            focusX: clamp(drag.focusX - (event.clientX - drag.x) / rect.width * 100 / current.zoom, 0, 100),
            focusY: clamp(drag.focusY - (event.clientY - drag.y) / rect.height * 100 / current.zoom, 0, 100),
          }))
        }}
        onPointerUp={() => { dragRef.current = null }}
        onPointerCancel={() => { dragRef.current = null }}
      >
        <CroppedImage src={image} alt="裁切预览" value={draft} />
        <div className="crop-safe-area" aria-hidden="true" />
        <div className="crop-move-hint"><Move size={14} />拖动调整主体位置</div>
      </div>
      <label className="crop-zoom-control"><span>缩放</span><input type="range" min="1" max="2" step="0.01" value={draft.zoom} onChange={event => setDraft(current => ({ ...current, zoom: Number(event.target.value) }))} /><strong>{draft.zoom.toFixed(2)}×</strong></label>
      <p className="crop-keyboard-hint">聚焦预览框后可用方向键微调，按住 Shift 可快速移动。</p>
      <footer><button className="secondary-button" onClick={() => setDraft({ focusX: 50, focusY: 50, zoom: 1 })}><RotateCcw size={15} />重置位置</button><div><button className="secondary-button" onClick={onCancel}>取消</button><button className="primary-button" onClick={() => onConfirm(draft)}>应用裁切</button></div></footer>
    </section>
  </div>
}
