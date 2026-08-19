import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CalendarDays, Check, Clock3, Edit3, Gamepad2, Image as ImageIcon, ImagePlus, LoaderCircle, Save, Star, Trash2, X } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useLibrary } from '../library'
import type { GalgameDocument, SaveGalgameInput } from '../types'
import { CharacterPanel, ScreenshotPanel, type CharacterDraft, type ScreenshotDraft } from '../components/GalgameMedia'
import { CroppedImage, ImageCropDialog, type CropValues } from '../components/ImageCropDialog'

type Tab = 'overview' | 'characters' | 'screenshots' | 'review'
type Draft = {
  name: string
  originalName: string
  publisher: string
  status: string
  startDate: string
  completionDate: string
  playtimeHours: string
  score: string
  review: string
}

const defaultStatuses = ['想玩', '游玩中', '已通关', '已搁置', '已弃坑']
const blankDraft: Draft = { name: '', originalName: '', publisher: '', status: '想玩', startDate: '', completionDate: '', playtimeHours: '', score: '', review: '' }

function documentDraft(document: GalgameDocument): Draft {
  return {
    name: document.name,
    originalName: document.originalName,
    publisher: document.publisher,
    status: document.status,
    startDate: document.startDate || '',
    completionDate: document.completionDate || '',
    playtimeHours: document.playtimeHours?.toString() || '',
    score: document.score?.toString() || '',
    review: document.review,
  }
}

function optionalNumber(value: string) {
  return value.trim() === '' ? null : Number(value)
}

function characterDrafts(document: GalgameDocument): CharacterDraft[] {
  return document.characters.map(character => ({ clientId: character.id, id: character.id, name: character.name, level: character.level, comment: character.comment, avatarPath: character.avatarPath || undefined, avatarFocusX: character.avatarFocusX, avatarFocusY: character.avatarFocusY, avatarZoom: character.avatarZoom }))
}

function screenshotDrafts(document: GalgameDocument): ScreenshotDraft[] {
  return document.screenshots.map(screenshot => ({ clientId: screenshot.id, id: screenshot.id, path: screenshot.path, preview: '', favorite: screenshot.favorite }))
}

export function GalgamePage() {
  const { id = 'new' } = useParams()
  const navigate = useNavigate()
  const { desktop, getGalgame, saveGalgame, previewLocalImage, refreshGalgames } = useLibrary()
  const isNew = id === 'new'
  const [record, setRecord] = useState<GalgameDocument | null>(null)
  const [draft, setDraft] = useState<Draft>(blankDraft)
  const [tab, setTab] = useState<Tab>('overview')
  const [editing, setEditing] = useState(isNew)
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [coverSourcePath, setCoverSourcePath] = useState('')
  const [backgroundSourcePath, setBackgroundSourcePath] = useState('')
  const [coverPreview, setCoverPreview] = useState('')
  const [backgroundPreview, setBackgroundPreview] = useState('')
  const [coverCrop, setCoverCrop] = useState<CropValues>({ focusX: 50, focusY: 50, zoom: 1 })
  const [coverCropTarget, setCoverCropTarget] = useState<{ image: string; sourcePath?: string; value: CropValues } | null>(null)
  const [characters, setCharacters] = useState<CharacterDraft[]>([])
  const [screenshots, setScreenshots] = useState<ScreenshotDraft[]>([])
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const usesCustomStatus = useMemo(() => !defaultStatuses.includes(draft.status), [draft.status])

  useEffect(() => {
    if (isNew) {
      setRecord(null); setDraft(blankDraft); setCharacters([]); setScreenshots([]); setCoverCrop({ focusX: 50, focusY: 50, zoom: 1 }); setEditing(true); setDirty(false); setLoading(false); setError('')
      return
    }
    if (!desktop) {
      setError('浏览器预览不提供虚构 Galgame 详情，请在桌面测试版中新建真实档案。'); setLoading(false)
      return
    }
    let active = true
    setLoading(true); setError('')
    void getGalgame(id).then(result => {
      if (!active) return
      setRecord(result); setDraft(documentDraft(result)); setCharacters(characterDrafts(result)); setScreenshots(screenshotDrafts(result)); setCoverCrop({ focusX: result.coverFocusX, focusY: result.coverFocusY, zoom: result.coverZoom }); setEditing(false); setDirty(false); setLoading(false)
    }).catch(reason => { if (active) { setError(String(reason)); setLoading(false) } })
    return () => { active = false }
  }, [desktop, getGalgame, id, isNew])

  useEffect(() => {
    if (!editing || !dirty) return
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const interceptLink = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href^="#/"]') as HTMLAnchorElement | null : null
      const href = anchor?.getAttribute('href')
      if (!href) return
      event.preventDefault(); event.stopPropagation(); setLeaveTarget(href.slice(1))
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', interceptLink, true)
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', interceptLink, true) }
  }, [dirty, editing])

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [key]: value })); setDirty(true); setError('')
  }

  function requestLeave(target: string) {
    if (editing && dirty) setLeaveTarget(target)
    else navigate(target)
  }

  function confirmLeave() {
    const target = leaveTarget || '/galgames'
    setDirty(false); setLeaveTarget(null); navigate(target)
  }

  function cancelEditing() {
    if (isNew) { requestLeave('/galgames'); return }
    if (dirty) { setLeaveTarget('__cancel_edit__'); return }
    if (record) { setDraft(documentDraft(record)); setCharacters(characterDrafts(record)); setScreenshots(screenshotDrafts(record)); setEditing(false) }
  }

  function confirmDiscard() {
    if (leaveTarget === '__cancel_edit__' && record) {
      setDraft(documentDraft(record)); setCharacters(characterDrafts(record)); setScreenshots(screenshotDrafts(record)); setCoverSourcePath(''); setBackgroundSourcePath(''); setCoverPreview(''); setBackgroundPreview(''); setCoverCrop({ focusX: record.coverFocusX, focusY: record.coverFocusY, zoom: record.coverZoom }); setDirty(false); setEditing(false); setLeaveTarget(null)
      return
    }
    confirmLeave()
  }

  async function chooseVisual(kind: 'cover' | 'background') {
    if (!desktop) return
    const source = await open({ multiple: false, directory: false, title: kind === 'cover' ? '选择 Galgame 封面' : '选择 Galgame 背景图', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    if (typeof source !== 'string') return
    setError('')
    try {
      const preview = await previewLocalImage(source)
      if (kind === 'cover') setCoverCropTarget({ image: preview, sourcePath: source, value: { focusX: 50, focusY: 50, zoom: 1 } })
      else { setBackgroundSourcePath(source); setBackgroundPreview(preview); setDirty(true) }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function save() {
    if (!desktop || saving) return
    setSaving(true); setError('')
    const input: SaveGalgameInput = {
      id: record?.id,
      name: draft.name,
      originalName: draft.originalName,
      publisher: draft.publisher,
      status: draft.status,
      startDate: draft.startDate || null,
      completionDate: draft.completionDate || null,
      playtimeHours: optionalNumber(draft.playtimeHours),
      score: optionalNumber(draft.score),
      review: draft.review,
      coverSourcePath: coverSourcePath || undefined,
      backgroundSourcePath: backgroundSourcePath || undefined,
      coverFocusX: coverCrop.focusX,
      coverFocusY: coverCrop.focusY,
      coverZoom: coverCrop.zoom,
      characters: characters.map(character => ({ id: character.id, name: character.name, level: character.level, comment: character.comment, avatarSourcePath: character.avatarSourcePath, avatarFocusX: character.avatarFocusX, avatarFocusY: character.avatarFocusY, avatarZoom: character.avatarZoom })),
      screenshotIds: screenshots.flatMap(screenshot => screenshot.id ? [screenshot.id] : []),
      newScreenshotSourcePaths: screenshots.flatMap(screenshot => screenshot.sourcePath ? [screenshot.sourcePath] : []),
    }
    try {
      const result = await saveGalgame(input)
      setRecord(result); setDraft(documentDraft(result)); setCharacters(characterDrafts(result)); setScreenshots(screenshotDrafts(result)); setCoverCrop({ focusX: result.coverFocusX, focusY: result.coverFocusY, zoom: result.coverZoom }); setCoverSourcePath(''); setBackgroundSourcePath(''); setCoverPreview(''); setBackgroundPreview(''); setDirty(false); setEditing(false)
      if (isNew) navigate(`/galgame/${result.id}`, { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setSaving(false)
    }
  }

  async function moveToTrash() {
    if (!record || saving) return
    setSaving(true); setError('')
    try {
      await invoke('move_galgame_to_trash', { id: record.id })
      await refreshGalgames()
      navigate('/galgames', { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason)); setSaving(false); setDeleteOpen(false)
    }
  }

  if (loading) return <div className="galgame-loading"><LoaderCircle className="spin" size={22} />正在打开游戏档案…</div>
  if (error && !record && !isNew) return <div className="galgame-loading error"><p>{error}</p><button className="secondary-button" onClick={() => navigate('/galgames')}>返回档案列表</button></div>

  const displayCover = coverPreview || (record?.coverPath ? convertFileSrc(record.coverPath) : '')
  const displayBackground = backgroundPreview || (record?.backgroundPath ? convertFileSrc(record.backgroundPath) : '')
  const view = record || { ...draft, id: '', coverPath: null, backgroundPath: null, coverFocusX: coverCrop.focusX, coverFocusY: coverCrop.focusY, coverZoom: coverCrop.zoom, startDate: draft.startDate || null, completionDate: draft.completionDate || null, playtimeHours: optionalNumber(draft.playtimeHours), score: optionalNumber(draft.score), review: draft.review }
  const tabs: { id: Tab; label: string }[] = [{ id: 'overview', label: '概览' }, { id: 'characters', label: `喜爱角色 ${characters.length || ''}`.trim() }, { id: 'screenshots', label: `游戏截图 ${screenshots.length || ''}`.trim() }, { id: 'review', label: '感想与长评' }]

  return <div className={`galgame-page ${editing ? 'editing' : ''}`}>
    <div className="galgame-actions"><button className="icon-text-button" onClick={() => requestLeave('/galgames')}><ArrowLeft size={17} />返回档案列表</button><div>{editing ? <><button className="secondary-button compact" onClick={cancelEditing} disabled={saving}><X size={15} />取消</button><button className="primary-button compact" onClick={save} disabled={saving || !desktop}>{saving ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />}保存档案</button></> : <><button className="danger-outline-button compact" onClick={() => setDeleteOpen(true)} disabled={!desktop}><Trash2 size={14} />移到回收站</button><button className="secondary-button compact" onClick={() => { setEditing(true); setDirty(false) }}><Edit3 size={15} />编辑档案</button></>}</div></div>
    {coverCropTarget && <ImageCropDialog image={coverCropTarget.image} title="调整游戏封面" description="16:9 构图会同步用于档案列表、首页与详情页" aspectRatio="16 / 9" value={coverCropTarget.value} onCancel={() => setCoverCropTarget(null)} onConfirm={value => { if (coverCropTarget.sourcePath) { setCoverSourcePath(coverCropTarget.sourcePath); setCoverPreview(coverCropTarget.image) } setCoverCrop(value); setDirty(true); setCoverCropTarget(null) }} />}
    <section className="galgame-hero" style={{ backgroundImage: displayBackground ? `linear-gradient(90deg, rgba(37,31,52,.93), rgba(51,41,66,.68) 58%, rgba(41,34,52,.36)), url(${displayBackground})` : undefined }}>
      <div className="game-cover-column"><button type="button" className={`game-cover ${displayCover ? 'has-image' : ''}`} onClick={() => editing && chooseVisual('cover')} disabled={!editing} aria-label={editing ? '选择游戏封面' : '游戏封面'}>{displayCover ? <CroppedImage src={displayCover} value={coverCrop} alt="游戏封面预览" /> : <><Gamepad2 size={28} /><span>{editing ? '选择封面' : view.name.slice(0, 2) || 'VN'}</span></>}{editing && <i><ImagePlus size={14} />更换封面</i>}</button>{editing && displayCover && <button className="cover-adjust-button" onClick={() => setCoverCropTarget({ image: displayCover, value: coverCrop })}>调整封面裁切</button>}</div>
      {editing ? <div className="galgame-form"><label className="wide"><span>游戏名称 *</span><input value={draft.name} onChange={event => change('name', event.target.value)} placeholder="例如：Summer Pockets" autoFocus /></label><label className="wide"><span>原名</span><input value={draft.originalName} onChange={event => change('originalName', event.target.value)} placeholder="作品原名或日文名" /></label><label className="wide"><span>出版社</span><input value={draft.publisher} onChange={event => change('publisher', event.target.value)} placeholder="例如：Key / Visual Arts" /></label><label><span>游玩状态</span><select value={usesCustomStatus ? '__custom__' : draft.status} onChange={event => event.target.value === '__custom__' ? change('status', usesCustomStatus ? draft.status : '') : change('status', event.target.value)}>{defaultStatuses.map(item => <option key={item} value={item}>{item}</option>)}<option value="__custom__">自定义状态…</option></select></label>{usesCustomStatus && <label><span>自定义状态</span><input value={draft.status} onChange={event => change('status', event.target.value)} placeholder="输入自定义游玩状态" /></label>}<label><span>评分（10 分制）</span><input type="number" min="0" max="10" step="0.1" value={draft.score} onChange={event => change('score', event.target.value)} placeholder="留空" /></label><label><span>游玩时长</span><input type="number" min="0" step="0.1" value={draft.playtimeHours} onChange={event => change('playtimeHours', event.target.value)} placeholder="小时" /></label><label><span>开始日期</span><input type="date" value={draft.startDate} onChange={event => change('startDate', event.target.value)} /></label><label><span>通关日期</span><input type="date" value={draft.completionDate} onChange={event => change('completionDate', event.target.value)} /></label><button type="button" className="galgame-background-button" onClick={() => chooseVisual('background')}><ImageIcon size={15} />{displayBackground ? '更换背景图' : '选择背景图'}</button></div> : <div className="game-heading"><p className="eyebrow light">Visual novel archive</p><h1>{view.name}</h1><p className="original-name">{view.originalName || '尚未填写原名'}</p>{view.publisher && <p className="game-publisher">{view.publisher}</p>}<div className="game-stats"><span className="bookmark-status">{view.status}</span><span><Star size={16} fill="currentColor" />{view.score ?? '—'} / 10</span><span><Clock3 size={16} />{view.playtimeHours ?? '—'} 小时</span><span><CalendarDays size={16} />{view.startDate || '尚未开始'}</span></div></div>}
    </section>
    {error && <p className="galgame-error">{error}</p>}
    <nav className="detail-tabs" aria-label="档案内容">{tabs.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>)}</nav>
    <section className="galgame-content">
      {tab === 'overview' && <div className="overview-grid"><article><p>游玩状态</p><strong>{editing ? draft.status || '待填写' : view.status}</strong></article><article><p>出版社</p><strong>{editing ? draft.publisher || '—' : view.publisher || '—'}</strong></article><article><p>开始日期</p><strong>{editing ? draft.startDate || '—' : view.startDate || '—'}</strong></article><article><p>通关日期</p><strong>{editing ? draft.completionDate || '—' : view.completionDate || '—'}</strong></article><article><p>游玩时长</p><strong>{editing ? draft.playtimeHours || '—' : view.playtimeHours ?? '—'} 小时</strong></article><article className="overview-note"><p>档案位置</p><strong>{record?.relativePath || '首次保存后建立本地档案目录'}</strong></article></div>}
      {tab === 'characters' && <CharacterPanel characters={characters} onChange={setCharacters} editing={editing} onDirty={() => setDirty(true)} onError={setError} />}
      {tab === 'screenshots' && <ScreenshotPanel galgameId={record?.id} screenshots={screenshots} onChange={setScreenshots} editing={editing} onDirty={() => setDirty(true)} onError={setError} />}
      {tab === 'review' && (editing ? <div className="galgame-review-editor"><section><div className="pane-label">Markdown 长评</div><textarea value={draft.review} onChange={event => change('review', event.target.value)} placeholder="# 写下通关后的感想…" /></section><section><div className="pane-label">实时预览</div><article className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{draft.review || '*还没有填写感想与长评。*'}</ReactMarkdown></article></section></div> : <article className="review-paper markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{view.review || '*还没有填写感想与长评。*'}</ReactMarkdown></article>)}
    </section>
    {leaveTarget && <div className="confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setLeaveTarget(null) }}><section className="location-confirm" role="alertdialog" aria-modal="true" aria-label="放弃未保存的档案修改"><p>Unsaved archive</p><h2>放弃尚未保存的修改？</h2><p className="confirm-copy">当前字段、长评或新选择的图片还没有写入本地档案。离开后这些修改无法恢复。</p><footer><button className="secondary-button" onClick={() => setLeaveTarget(null)}>继续编辑</button><button className="danger-button" onClick={confirmDiscard}><Check size={15} />放弃修改</button></footer></section></div>}
    {deleteOpen && <div className="confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setDeleteOpen(false) }}><section className="delete-confirm" role="alertdialog" aria-modal="true"><span className="delete-confirm-icon"><Trash2 size={20} /></span><p>Move archive</p><h2>将《{record?.name}》移到回收站？</h2><div className="delete-confirm-copy">档案记录、角色图片、封面、背景和截图会一起保留 30 天，期间可以完整恢复。</div><footer><button className="secondary-button" onClick={() => setDeleteOpen(false)} disabled={saving}>取消</button><button className="danger-button" onClick={() => void moveToTrash()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}移到回收站</button></footer></section></div>}
  </div>
}
