import { useEffect, useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent, type SetStateAction, type WheelEvent as ReactWheelEvent } from 'react'
import { ChevronLeft, ChevronRight, Heart, Image as ImageIcon, ImagePlus, Pause, Play, Plus, RotateCcw, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { convertFileSrc } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { motion } from 'motion/react'
import { useLibrary } from '../library'
import { usePreferences } from '../preferences'
import type { GalgameCharacter } from '../types'
import { CroppedImage, ImageCropDialog, type CropValues } from './ImageCropDialog'
import { AnimeSelect } from './AnimeSelect'
import { OverlayPortal } from './OverlayPortal'

export type CharacterDraft = {
  clientId: string
  id?: string
  name: string
  level: GalgameCharacter['level']
  comment: string
  avatarPath?: string
  avatarSourcePath?: string
  avatarPreview?: string
  avatarFocusX: number
  avatarFocusY: number
  avatarZoom: number
}

export type ScreenshotDraft = {
  clientId: string
  id?: string
  path?: string
  sourcePath?: string
  preview: string
  favorite: boolean
}

type SharedProps = {
  editing: boolean
  stageImage?: (source: string) => Promise<{ source: string; preview: string }>
  onDirty: () => void
  onError: (message: string) => void
}

const levels: GalgameCharacter['level'][] = ['本命', '非常喜欢', '喜欢', '一般']
const newClientId = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`

export function resolveScreenshotSrc(screenshot: ScreenshotDraft) {
  if (screenshot.preview) return screenshot.preview
  const local = screenshot.sourcePath || screenshot.path || ''
  return local ? convertFileSrc(local) : ''
}

function resolveCharacterAvatarSrc(character: CharacterDraft) {
  if (character.avatarPreview) return character.avatarPreview
  const local = character.avatarSourcePath || character.avatarPath || ''
  return local ? convertFileSrc(local) : ''
}

export function CharacterPanel({ characters, onChange, editing, stageImage, onDirty, onError }: SharedProps & { characters: CharacterDraft[]; onChange: Dispatch<SetStateAction<CharacterDraft[]>> }) {
  const { desktop, previewLocalImage } = useLibrary()
  const { reduceMotion } = usePreferences()
  const [cropTarget, setCropTarget] = useState<{ clientId: string; image: string; sourcePath?: string; value: CropValues } | null>(null)
  const [portraitTarget, setPortraitTarget] = useState<CharacterDraft | null>(null)

  useEffect(() => {
    if (!portraitTarget) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPortraitTarget(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [portraitTarget])

  function update(clientId: string, patch: Partial<CharacterDraft>) {
    onChange(current => current.map(item => item.clientId === clientId ? { ...item, ...patch } : item))
    onDirty()
  }

  async function chooseAvatar(character: CharacterDraft) {
    if (!desktop) return
    const source = await open({ multiple: false, directory: false, title: '选择角色头像', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    if (typeof source !== 'string') return
    try {
      const selected = stageImage ? await stageImage(source) : { source, preview: await previewLocalImage(source) }
      setCropTarget({ clientId: character.clientId, image: selected.preview, sourcePath: selected.source, value: { focusX: 50, focusY: 50, zoom: 1 } })
    } catch (reason) { onError(reason instanceof Error ? reason.message : String(reason)) }
  }

  function adjustAvatar(character: CharacterDraft, image: string) {
    setCropTarget({ clientId: character.clientId, image, value: { focusX: character.avatarFocusX, focusY: character.avatarFocusY, zoom: character.avatarZoom } })
  }

  function addCharacter() {
    onChange(current => [...current, { clientId: newClientId(), name: '', level: '喜欢', comment: '', avatarFocusX: 50, avatarFocusY: 50, avatarZoom: 1 }])
    onDirty()
  }

  if (!editing && characters.length === 0) return <section className="galgame-feature-empty"><Heart size={28} /><h2>还没有喜爱角色</h2><p>编辑档案后，可以记录角色头像、喜爱程度和个人评价。</p></section>

  const portraitSrc = portraitTarget ? resolveCharacterAvatarSrc(portraitTarget) : ''

  return <>
    <header className="content-heading">
      <div><p>Favorite characters</p><h2>喜爱角色 <small>{characters.length}</small></h2></div>
      {editing && <button className="secondary-button compact" onClick={addCharacter}><Plus size={15} />添加角色</button>}
    </header>
    <div className={`character-grid ${editing ? 'character-edit-grid' : ''}`}>
      {characters.map((character, index) => {
        const avatar = resolveCharacterAvatarSrc(character)
        const crop = { focusX: character.avatarFocusX, focusY: character.avatarFocusY, zoom: character.avatarZoom }
        return editing ? (
          <article className="character-edit-card" key={character.clientId}>
            <div className="character-avatar-actions">
              <button className={`character-avatar-picker ${avatar ? 'has-image' : ''}`} onClick={() => chooseAvatar(character)}>
                {avatar ? <CroppedImage src={avatar} value={crop} alt={`${character.name || '角色'}头像预览`} /> : <><ImagePlus size={20} /><span>选择头像</span></>}
              </button>
              {avatar && <button className="avatar-crop-button" onClick={() => adjustAvatar(character, avatar)}>调整裁切</button>}
            </div>
            <div className="character-edit-fields">
              <label><span>角色名称 *</span><input value={character.name} onChange={event => update(character.clientId, { name: event.target.value })} placeholder="输入角色名称" /></label>
              <label><span>喜爱程度</span><AnimeSelect aria-label={`${character.name || '角色'}的喜爱程度`} value={character.level} onChange={event => update(character.clientId, { level: event.target.value as GalgameCharacter['level'] })}>{levels.map(level => <option key={level} value={level}>{level}</option>)}</AnimeSelect></label>
              <label className="wide"><span>个人评价</span><textarea value={character.comment} onChange={event => update(character.clientId, { comment: event.target.value })} placeholder="写下喜欢这个角色的原因…" /></label>
            </div>
            <button className="character-remove" title="只取消引用，本地头像文件会保留" onClick={() => { onChange(current => current.filter(item => item.clientId !== character.clientId)); onDirty() }}><Trash2 size={14} />移除</button>
          </article>
        ) : (
          <article className="character-card" key={character.clientId}>
            <button
              type="button"
              className={`character-portrait ${avatar ? 'can-preview' : ''}`}
              disabled={!avatar}
              onClick={() => avatar && setPortraitTarget(character)}
              aria-label={avatar ? `放大查看 ${character.name} 图片` : `${character.name} 暂无头像`}
            >
              {avatar ? <CroppedImage src={avatar} value={crop} alt={`${character.name}头像`} /> : <span>{character.name.slice(0, 1)}</span>}
            </button>
            <div className="character-copy">
              <span className={`favorite-level level-${index % 3}`}>{character.level}</span>
              <h3>{character.name}</h3>
              <p>{character.comment || '还没有填写角色评价。'}</p>
            </div>
          </article>
        )
      })}
    </div>
    {cropTarget && (
      <ImageCropDialog
        freeComposition
        image={cropTarget.image}
        title="调整角色图片"
        description="使用与笔记封面一致的 16:9 构图"
        aspectRatio="16 / 9"
        value={cropTarget.value}
        onCancel={() => setCropTarget(null)}
        onConfirm={value => {
          update(cropTarget.clientId, {
            avatarSourcePath: cropTarget.sourcePath || characters.find(item => item.clientId === cropTarget.clientId)?.avatarSourcePath,
            avatarPreview: cropTarget.sourcePath ? cropTarget.image : characters.find(item => item.clientId === cropTarget.clientId)?.avatarPreview,
            avatarFocusX: value.focusX,
            avatarFocusY: value.focusY,
            avatarZoom: value.zoom,
          })
          setCropTarget(null)
        }}
      />
    )}
    {portraitTarget && portraitSrc && (
      <OverlayPortal lockScroll>
        <div
          className="screenshot-lightbox v2-cg-lightbox character-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${portraitTarget.name} 角色画像`}
          onMouseDown={event => { if (event.target === event.currentTarget) setPortraitTarget(null) }}
        >
          <div className="v2-lightbox-ambient" style={{ backgroundImage: `url(${portraitSrc})` }} aria-hidden="true" />
          <header className="v2-lightbox-topbar">
            <div className="v2-lightbox-counter">
              <strong>{portraitTarget.name}</strong>
              <span>{portraitTarget.level}</span>
            </div>
            <div className="v2-lightbox-tools">
              <button type="button" className="v2-lightbox-btn" onClick={() => setPortraitTarget(null)} aria-label="关闭角色画像"><X size={18} /></button>
            </div>
          </header>
          <motion.div
            className="v2-character-modal-stage"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.2 }}
          >
            <img src={portraitSrc} alt={portraitTarget.name} />
            {portraitTarget.comment && <p className="v2-character-modal-note">{portraitTarget.comment}</p>}
          </motion.div>
        </div>
      </OverlayPortal>
    )}
  </>
}

export function ScreenshotPanel({ galgameId, screenshots, onChange, editing, stageImage, onDirty, onError }: SharedProps & { galgameId?: string; screenshots: ScreenshotDraft[]; onChange: Dispatch<SetStateAction<ScreenshotDraft[]>> }) {
  const { desktop, previewLocalImage, setGalgameScreenshotFavorite } = useLibrary()
  const { reduceMotion } = usePreferences()
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [slideshow, setSlideshow] = useState(false)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([])

  const activeShot = lightbox !== null ? screenshots[lightbox] : null
  const activeSrc = activeShot ? resolveScreenshotSrc(activeShot) : ''

  function resetTransform() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  function stepTo(nextIndex: number) {
    if (!screenshots.length) return
    const normalized = (nextIndex + screenshots.length) % screenshots.length
    setLightbox(normalized)
    resetTransform()
  }

  function adjustZoom(delta: number) {
    setZoom(current => {
      const next = Math.max(1, Math.min(4, Number((current + delta).toFixed(2))))
      if (next <= 1.01) setPan({ x: 0, y: 0 })
      return next
    })
  }

  useEffect(() => {
    if (lightbox === null) {
      setSlideshow(false)
      resetTransform()
      return
    }
    const activeThumb = thumbRefs.current[lightbox]
    activeThumb?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', inline: 'center', block: 'nearest' })
  }, [lightbox, reduceMotion])

  useEffect(() => {
    if (lightbox === null || !slideshow || screenshots.length < 2) return
    const timer = window.setInterval(() => {
      setLightbox(current => current === null ? null : (current + 1) % screenshots.length)
      setZoom(1)
      setPan({ x: 0, y: 0 })
    }, 4500)
    return () => window.clearInterval(timer)
  }, [lightbox, screenshots.length, slideshow])

  useEffect(() => {
    if (lightbox === null) return
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setLightbox(null) }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); stepTo(lightbox - 1) }
      else if (event.key === 'ArrowRight') { event.preventDefault(); stepTo(lightbox + 1) }
      else if (event.key === '+' || event.key === '=') { event.preventDefault(); adjustZoom(0.35) }
      else if (event.key === '-') { event.preventDefault(); adjustZoom(-0.35) }
      else if (event.key === '0') { event.preventDefault(); resetTransform() }
      else if (event.key === ' ') { event.preventDefault(); if (screenshots.length > 1) setSlideshow(v => !v) }
      else if (event.key.toLowerCase() === 'f' && activeShot?.id) { event.preventDefault(); void toggleFavorite(activeShot) }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })

  async function addScreenshots() {
    if (!desktop) return
    const selected = await open({ multiple: true, directory: false, title: '选择游戏截图', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    const paths = Array.isArray(selected) ? selected : typeof selected === 'string' ? [selected] : []
    if (!paths.length) return
    try {
      const staged = await Promise.all(paths.map(async source => stageImage ? stageImage(source) : { source, preview: await previewLocalImage(source) }))
      onChange(current => [...current, ...staged.map(({ source, preview }) => ({ clientId: newClientId(), sourcePath: source, preview, favorite: false }))])
      onDirty()
    } catch (reason) { onError(reason instanceof Error ? reason.message : String(reason)) }
  }

  async function toggleFavorite(screenshot: ScreenshotDraft) {
    if (!galgameId || !screenshot.id) return
    try {
      const next = !screenshot.favorite
      await setGalgameScreenshotFavorite(galgameId, screenshot.id, next)
      onChange(current => current.map(item => item.clientId === screenshot.clientId ? { ...item, favorite: next } : item))
    } catch (reason) { onError(reason instanceof Error ? reason.message : String(reason)) }
  }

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

  if (!editing && screenshots.length === 0) return <section className="galgame-feature-empty"><ImageIcon size={28} /><h2>还没有游戏截图</h2><p>编辑档案后，可以一次选择多张截图加入收藏。</p></section>

  return <>
    <header className="content-heading">
      <div><p>Gallery</p><h2>游戏截图 <small>{screenshots.length}</small></h2></div>
      {editing && <button className="secondary-button compact" onClick={addScreenshots}><Plus size={15} />添加截图</button>}
    </header>
    <div className="screenshot-grid">
      {screenshots.map((screenshot, index) => (
        <div className="screenshot-item" key={screenshot.clientId}>
          <button onClick={() => { if (!editing) { resetTransform(); setLightbox(index) } }} aria-label={editing ? `截图 ${index + 1}` : `查看截图 ${index + 1}`}>
            <img loading="lazy" decoding="async" src={resolveScreenshotSrc(screenshot)} alt={`游戏截图 ${index + 1}`} />
          </button>
          {!editing && screenshot.id && (
            <button
              className={`screenshot-favorite ${screenshot.favorite ? 'active' : ''}`}
              onClick={() => void toggleFavorite(screenshot)}
              aria-label={screenshot.favorite ? '取消喜欢' : '喜欢'}
              title={screenshot.favorite ? '取消喜欢' : '喜欢'}
            >
              <Heart size={17} fill={screenshot.favorite ? 'currentColor' : 'none'} />
            </button>
          )}
          {editing && (
            <button
              className="screenshot-remove"
              title="只取消引用，本地截图文件会保留"
              onClick={() => { onChange(current => current.filter(item => item.clientId !== screenshot.clientId)); onDirty() }}
            >
              <Trash2 size={14} />移除
            </button>
          )}
        </div>
      ))}
    </div>
    {lightbox !== null && activeShot && (
      <OverlayPortal lockScroll>
        <div
          className="screenshot-lightbox v2-cg-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="游戏截图灯箱"
          onMouseDown={event => { if (event.target === event.currentTarget) setLightbox(null) }}
        >
          <div className="v2-lightbox-ambient" style={{ backgroundImage: `url(${activeSrc})` }} aria-hidden="true" />
          <header className="v2-lightbox-topbar">
            <div className="v2-lightbox-counter">
              <strong>{lightbox + 1} / {screenshots.length}</strong>
              <span>{activeShot.favorite ? '已加入首页轮播收藏' : 'CG 鉴赏模式 · 滚轮缩放 / 双击复原'}</span>
            </div>
            <div className="v2-lightbox-tools">
              <button type="button" className="v2-lightbox-btn" onClick={() => adjustZoom(-0.35)} disabled={zoom <= 1} aria-label="缩小" title="缩小 (-)">
                <ZoomOut size={16} />
              </button>
              <span className="v2-lightbox-zoom-pill">{Math.round(zoom * 100)}%</span>
              <button type="button" className="v2-lightbox-btn" onClick={() => adjustZoom(0.35)} disabled={zoom >= 4} aria-label="放大" title="放大 (+)">
                <ZoomIn size={16} />
              </button>
              {zoom > 1 && (
                <button type="button" className="v2-lightbox-btn" onClick={resetTransform} aria-label="重置缩放" title="重置缩放 (0)">
                  <RotateCcw size={15} />
                </button>
              )}
              {screenshots.length > 1 && (
                <button
                  type="button"
                  className={`v2-lightbox-btn ${slideshow ? 'active' : ''}`}
                  onClick={() => setSlideshow(v => !v)}
                  aria-label={slideshow ? '暂停幻灯片' : '播放幻灯片'}
                  title={slideshow ? '暂停幻灯片 (Space)' : '幻灯片轮播 (Space)'}
                >
                  {slideshow ? <Pause size={16} /> : <Play size={16} />}
                </button>
              )}
              {activeShot.id && (
                <button
                  type="button"
                  className={`v2-lightbox-btn favorite ${activeShot.favorite ? 'active' : ''}`}
                  onClick={() => void toggleFavorite(activeShot)}
                  aria-label={activeShot.favorite ? '取消喜欢' : '喜欢'}
                  title="收藏到首页欢迎轮播 (F)"
                >
                  <Heart size={16} fill={activeShot.favorite ? 'currentColor' : 'none'} />
                </button>
              )}
              <button type="button" className="v2-lightbox-btn close" onClick={() => setLightbox(null)} aria-label="关闭灯箱" title="关闭 (Esc)">
                <X size={18} />
              </button>
            </div>
          </header>

          <div className="v2-lightbox-main" onWheel={handleWheel}>
            {screenshots.length > 1 && (
              <button type="button" className="lightbox-arrow previous" onClick={() => stepTo(lightbox - 1)} aria-label="上一张">
                <ChevronLeft size={28} />
              </button>
            )}
            <motion.figure
              key={activeShot.clientId}
              className="v2-lightbox-stage"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.18 }}
              onMouseDown={event => { if (event.target === event.currentTarget) setLightbox(null) }}
            >
              <img
                src={activeSrc}
                alt={`游戏截图 ${lightbox + 1}`}
                className={zoom > 1 ? (dragging ? 'dragging' : 'zoomed') : ''}
                draggable={false}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                }}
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
            {screenshots.length > 1 && (
              <button type="button" className="lightbox-arrow next" onClick={() => stepTo(lightbox + 1)} aria-label="下一张">
                <ChevronRight size={28} />
              </button>
            )}
          </div>

          {screenshots.length > 1 && (
            <div className="v2-lightbox-filmstrip" aria-label="截图缩略图胶片">
              {screenshots.map((item, idx) => (
                <button
                  key={item.clientId}
                  ref={el => { thumbRefs.current[idx] = el }}
                  type="button"
                  className={`v2-lightbox-thumb ${idx === lightbox ? 'active' : ''}`}
                  onClick={() => stepTo(idx)}
                  aria-label={`跳转到第 ${idx + 1} 张截图`}
                >
                  <img src={resolveScreenshotSrc(item)} alt="" loading="lazy" />
                  {item.favorite && <Heart size={10} className="thumb-heart" fill="currentColor" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </OverlayPortal>
    )}
  </>
}
