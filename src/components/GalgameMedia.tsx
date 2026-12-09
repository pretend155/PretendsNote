import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { ChevronLeft, ChevronRight, Heart, Image as ImageIcon, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { convertFileSrc } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { useLibrary } from '../library'
import type { GalgameCharacter } from '../types'
import { CroppedImage, ImageCropDialog, type CropValues } from './ImageCropDialog'
import { AnimeSelect } from './AnimeSelect'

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

export function CharacterPanel({ characters, onChange, editing, stageImage, onDirty, onError }: SharedProps & { characters: CharacterDraft[]; onChange: Dispatch<SetStateAction<CharacterDraft[]>> }) {
  const { desktop, previewLocalImage } = useLibrary()
  const [cropTarget, setCropTarget] = useState<{ clientId: string; image: string; sourcePath?: string; value: CropValues } | null>(null)

  function update(clientId: string, patch: Partial<CharacterDraft>) {
    onChange(current => current.map(item => item.clientId === clientId ? { ...item, ...patch } : item)); onDirty()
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
    onChange(current => [...current, { clientId: newClientId(), name: '', level: '喜欢', comment: '', avatarFocusX: 50, avatarFocusY: 50, avatarZoom: 1 }]); onDirty()
  }

  if (!editing && characters.length === 0) return <section className="galgame-feature-empty"><Heart size={28} /><h2>还没有喜爱角色</h2><p>编辑档案后，可以记录角色头像、喜爱程度和个人评价。</p></section>

  return <><header className="content-heading"><div><p>Favorite characters</p><h2>喜爱角色 <small>{characters.length}</small></h2></div>{editing && <button className="secondary-button compact" onClick={addCharacter}><Plus size={15} />添加角色</button>}</header><div className={`character-grid ${editing ? 'character-edit-grid' : ''}`}>{characters.map((character, index) => {
    const avatar = character.avatarPreview || (character.avatarSourcePath || character.avatarPath ? convertFileSrc(character.avatarSourcePath || character.avatarPath || '') : '')
    const crop = { focusX: character.avatarFocusX, focusY: character.avatarFocusY, zoom: character.avatarZoom }
    return editing ? <article className="character-edit-card" key={character.clientId}><div className="character-avatar-actions"><button className={`character-avatar-picker ${avatar ? 'has-image' : ''}`} onClick={() => chooseAvatar(character)}>{avatar ? <CroppedImage src={avatar} value={crop} alt={`${character.name || '角色'}头像预览`} /> : <><ImagePlus size={20} /><span>选择头像</span></>}</button>{avatar && <button className="avatar-crop-button" onClick={() => adjustAvatar(character, avatar)}>调整裁切</button>}</div><div className="character-edit-fields"><label><span>角色名称 *</span><input value={character.name} onChange={event => update(character.clientId, { name: event.target.value })} placeholder="输入角色名称" /></label><label><span>喜爱程度</span><AnimeSelect aria-label={`${character.name || '角色'}的喜爱程度`} value={character.level} onChange={event => update(character.clientId, { level: event.target.value as GalgameCharacter['level'] })}>{levels.map(level => <option key={level} value={level}>{level}</option>)}</AnimeSelect></label><label className="wide"><span>个人评价</span><textarea value={character.comment} onChange={event => update(character.clientId, { comment: event.target.value })} placeholder="写下喜欢这个角色的原因…" /></label></div><button className="character-remove" title="只取消引用，本地头像文件会保留" onClick={() => { onChange(current => current.filter(item => item.clientId !== character.clientId)); onDirty() }}><Trash2 size={14} />移除</button></article> : <article className="character-card" key={character.clientId}><div className="character-portrait">{avatar ? <CroppedImage src={avatar} value={crop} alt={`${character.name}头像`} /> : <span>{character.name.slice(0, 1)}</span>}</div><div className="character-copy"><span className={`favorite-level level-${index % 3}`}>{character.level}</span><h3>{character.name}</h3><p>{character.comment || '还没有填写角色评价。'}</p></div></article>
  })}</div>{cropTarget && <ImageCropDialog freeComposition image={cropTarget.image} title="调整角色图片" description="使用与笔记封面一致的 16:9 构图" aspectRatio="16 / 9" value={cropTarget.value} onCancel={() => setCropTarget(null)} onConfirm={value => { update(cropTarget.clientId, { avatarSourcePath: cropTarget.sourcePath || characters.find(item => item.clientId === cropTarget.clientId)?.avatarSourcePath, avatarPreview: cropTarget.sourcePath ? cropTarget.image : characters.find(item => item.clientId === cropTarget.clientId)?.avatarPreview, avatarFocusX: value.focusX, avatarFocusY: value.focusY, avatarZoom: value.zoom }); setCropTarget(null) }} />}</>
}

export function ScreenshotPanel({ galgameId, screenshots, onChange, editing, stageImage, onDirty, onError }: SharedProps & { galgameId?: string; screenshots: ScreenshotDraft[]; onChange: Dispatch<SetStateAction<ScreenshotDraft[]>> }) {
  const { desktop, previewLocalImage, setGalgameScreenshotFavorite } = useLibrary()
  const [lightbox, setLightbox] = useState<number | null>(null)

  useEffect(() => {
    if (lightbox === null) return
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null)
      if (event.key === 'ArrowLeft') setLightbox(current => current === null ? null : (current - 1 + screenshots.length) % screenshots.length)
      if (event.key === 'ArrowRight') setLightbox(current => current === null ? null : (current + 1) % screenshots.length)
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [lightbox, screenshots.length])

  async function addScreenshots() {
    if (!desktop) return
    const selected = await open({ multiple: true, directory: false, title: '选择游戏截图', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    const paths = Array.isArray(selected) ? selected : typeof selected === 'string' ? [selected] : []
    if (!paths.length) return
    try {
      const selected = await Promise.all(paths.map(async source => stageImage ? stageImage(source) : { source, preview: await previewLocalImage(source) }))
      onChange(current => [...current, ...selected.map(({ source, preview }) => ({ clientId: newClientId(), sourcePath: source, preview, favorite: false }))]); onDirty()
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

  if (!editing && screenshots.length === 0) return <section className="galgame-feature-empty"><ImageIcon size={28} /><h2>还没有游戏截图</h2><p>编辑档案后，可以一次选择多张截图加入收藏。</p></section>

  return <><header className="content-heading"><div><p>Gallery</p><h2>游戏截图 <small>{screenshots.length}</small></h2></div>{editing && <button className="secondary-button compact" onClick={addScreenshots}><Plus size={15} />添加截图</button>}</header><div className="screenshot-grid">{screenshots.map((screenshot, index) => <div className="screenshot-item" key={screenshot.clientId}><button onClick={() => !editing && setLightbox(index)} aria-label={editing ? `截图 ${index + 1}` : `查看截图 ${index + 1}`}><img src={screenshot.preview || (screenshot.sourcePath || screenshot.path ? convertFileSrc(screenshot.sourcePath || screenshot.path || '') : '')} alt={`游戏截图 ${index + 1}`} /></button>{!editing && screenshot.id && <button className={`screenshot-favorite ${screenshot.favorite ? 'active' : ''}`} onClick={() => void toggleFavorite(screenshot)} aria-label={screenshot.favorite ? '取消喜欢' : '喜欢'} title={screenshot.favorite ? '取消喜欢' : '喜欢'}><Heart size={17} fill={screenshot.favorite ? 'currentColor' : 'none'} /></button>}{editing && <button className="screenshot-remove" title="只取消引用，本地截图文件会保留" onClick={() => { onChange(current => current.filter(item => item.clientId !== screenshot.clientId)); onDirty() }}><Trash2 size={14} />移除</button>}</div>)}</div>{lightbox !== null && screenshots[lightbox] && <div className="screenshot-lightbox" role="dialog" aria-modal="true" aria-label="游戏截图灯箱" onMouseDown={event => { if (event.target === event.currentTarget) setLightbox(null) }}><button className="lightbox-close" onClick={() => setLightbox(null)} aria-label="关闭灯箱"><X size={21} /></button><button className={`lightbox-favorite ${screenshots[lightbox].favorite ? 'active' : ''}`} onClick={() => void toggleFavorite(screenshots[lightbox])} aria-label={screenshots[lightbox].favorite ? '取消喜欢' : '喜欢'}><Heart size={20} fill={screenshots[lightbox].favorite ? 'currentColor' : 'none'} /></button><button className="lightbox-arrow previous" onClick={() => setLightbox((lightbox - 1 + screenshots.length) % screenshots.length)} aria-label="上一张"><ChevronLeft size={28} /></button><figure><img src={screenshots[lightbox].preview || convertFileSrc(screenshots[lightbox].path || '')} alt={`游戏截图 ${lightbox + 1}`} /></figure><button className="lightbox-arrow next" onClick={() => setLightbox((lightbox + 1) % screenshots.length)} aria-label="下一张"><ChevronRight size={28} /></button></div>}</>
}
