import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Move, RotateCcw, X } from 'lucide-react'

export type CropValues = { focusX: number; focusY: number; zoom: number }

type Props = {
  freeComposition?: boolean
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
    transform: `scale(${Math.abs(value.zoom)})`,
    transformOrigin: `${value.focusX}% ${value.focusY}%`,
  }
}

export function CroppedImage({ src, alt, value, loading }: { loading?: "lazy" | "eager"; src: string; alt: string; value: CropValues }) {
  return <img loading={loading} decoding="async" className="cropped-image-foreground" data-image-fit={value.zoom < 0 ? "contain" : undefined} src={src} alt={alt} draggable={false} style={cropImageStyle(value)} />
}

function LegacyCropDialog({ image, title, description, aspectRatio, value, onCancel, onConfirm }: Props) {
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

  return createPortal(<div className="image-crop-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onCancel() }}>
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
  </div>, document.body)
}

export function ImageCropDialog(props: Props) {
  return props.freeComposition ? <FreeCropDialog {...props} /> : <LegacyCropDialog {...props} />
}

function FreeCropDialog({ image, title, description, aspectRatio, value, onCancel, onConfirm }: Props) {
  const [draft, setDraft] = useState(value)
  const [natural, setNatural] = useState({ width: 0, height: 0 })
  const frame = useRef<HTMLDivElement>(null)
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const contain = draft.zoom < 0
  const minZoom = contain ? .25 : 1
  const maxZoom = contain ? 1 : 6
  const [ratioWidth, ratioHeight = 1] = aspectRatio.split('/').map(Number)

  useEffect(() => {
    const target = frame.current
    if (!target) return
    const observer = new ResizeObserver(([entry]) => setFrameSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(target)
    return () => observer.disconnect()
  }, [])

  const imageScale = natural.width && natural.height
    ? (contain ? Math.min : Math.max)(frameSize.width / natural.width, frameSize.height / natural.height) * Math.abs(draft.zoom)
    : 0
  const imageWidth = natural.width * imageScale
  const imageHeight = natural.height * imageScale

  function geometry(crop: CropValues) {
    const rect = frame.current?.getBoundingClientRect()
    if (!rect || !natural.width || !natural.height) return
    const fit = crop.zoom < 0 ? Math.min : Math.max
    const scale = fit(rect.width / natural.width, rect.height / natural.height) * Math.abs(crop.zoom)
    return { rect, dx: rect.width - natural.width * scale, dy: rect.height - natural.height * scale }
  }

  function pan(x: number, y: number) {
    setDraft(current => {
      const sizes = geometry(current)
      if (!sizes) return current
      const move = (focus: number, span: number, delta: number) =>
        Math.abs(span) < .001 ? focus : clamp(focus + delta * 100 / span, 0, 100)
      return { ...current, focusX: move(current.focusX, sizes.dx, x), focusY: move(current.focusY, sizes.dy, y) }
    })
  }

  function zoomTo(scale: number, clientX?: number, clientY?: number, relative = false) {
    setDraft(current => {
      const direction = current.zoom < 0 ? -1 : 1
      const zoom = direction * clamp(relative ? Math.abs(current.zoom) * scale : scale, minZoom, maxZoom)
      if (zoom === current.zoom) return current
      const next = { ...current, zoom }
      const old = geometry(current)
      const sizes = geometry(next)
      if (!old || !sizes) return next
      const ratio = zoom / current.zoom
      const anchored = (position: number, focus: number, before: number, after: number) =>
        Math.abs(after) < .001 ? focus : clamp(100 * (position - (position - before * focus / 100) * ratio) / after, 0, 100)
      return {
        ...next,
        focusX: anchored((clientX ?? old.rect.left + old.rect.width / 2) - old.rect.left, current.focusX, old.dx, sizes.dx),
        focusY: anchored((clientY ?? old.rect.top + old.rect.height / 2) - old.rect.top, current.focusY, old.dy, sizes.dy),
      }
    })
  }

  useEffect(() => {
    const target = frame.current
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      zoomTo(Math.exp(-clamp(event.deltaY * (event.deltaMode ? 16 : 1), -160, 160) * .003), event.clientX, event.clientY, true)
    }
    target?.addEventListener('wheel', wheel, { passive: false })
    return () => target?.removeEventListener('wheel', wheel)
  })

  function movePointer(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    pan(event.clientX - drag.current.x, event.clientY - drag.current.y)
    drag.current = { x: event.clientX, y: event.clientY }
  }

  return createPortal(<div className="image-crop-backdrop">
    <section className="image-crop-dialog free-crop-dialog" role="dialog" aria-modal="true" aria-label={title}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onCancel() } }}>
      <header><div><h2>{title}</h2><span>{description}</span></div><button className="crop-close" onClick={onCancel} aria-label="关闭裁切面板"><X size={19} /></button></header>
      <div className="free-crop-surround">
        <div ref={frame} className="free-crop-frame" style={{ aspectRatio, "--crop-ratio": ratioWidth / ratioHeight } as CSSProperties} tabIndex={0} autoFocus aria-label="裁剪取景框"
          onPointerDown={event => {
            if (event.button !== 0) return
            event.currentTarget.focus({ preventScroll: true })
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { x: event.clientX, y: event.clientY }
          }}
          onPointerMove={movePointer} onLostPointerCapture={() => { drag.current = null }}
          onKeyDown={event => {
            const step = event.shiftKey ? 15 : 3
            const direction = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
            if (!direction) return
            event.preventDefault()
            pan(direction[0], direction[1])
          }}>
          <img src={image} alt="裁剪预览" draggable={false} onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            style={{ width: imageWidth, height: imageHeight, left: (frameSize.width - imageWidth) * draft.focusX / 100, top: (frameSize.height - imageHeight) * draft.focusY / 100 }} />
          <div className="free-crop-mask" aria-hidden="true" />
        </div>
      </div>
      <div className="free-crop-tools">
        <div role="group" aria-label="图片填充方式">
          <button className="secondary-button compact" aria-pressed={!contain} onClick={() => setDraft({ focusX: 50, focusY: 50, zoom: 1 })}>铺满</button>
          <button className="secondary-button compact" aria-pressed={contain} onClick={() => setDraft({ focusX: 50, focusY: 50, zoom: -1 })}>完整显示</button>
        </div>
        <div role="group" aria-label="图片缩放">
          <button className="secondary-button compact" aria-label="缩小" disabled={Math.abs(draft.zoom) <= minZoom} onClick={() => zoomTo(1 / 1.15, undefined, undefined, true)}>−</button>
          <input aria-label="缩放比例" type="range" min={minZoom} max={maxZoom} step=".01" value={Math.abs(draft.zoom)} onChange={event => zoomTo(Number(event.target.value))} />
          <button className="secondary-button compact" aria-label="放大" disabled={Math.abs(draft.zoom) >= maxZoom} onClick={() => zoomTo(1.15, undefined, undefined, true)}>＋</button>
          <output>{Math.round(Math.abs(draft.zoom) * 100)}%</output>
        </div>
      </div>
      <p className="crop-keyboard-hint">拖动图片取景，用滚轮在鼠标位置缩放。方向键可微调。</p>
      <footer><button className="secondary-button" onClick={() => setDraft({ focusX: 50, focusY: 50, zoom: contain ? -1 : 1 })}><RotateCcw size={15} />重置构图</button><div><button className="secondary-button" onClick={onCancel}>取消</button><button className="primary-button" disabled={!natural.width} onClick={() => onConfirm(draft)}>应用裁剪</button></div></footer>
    </section>
  </div>, document.body)
}
