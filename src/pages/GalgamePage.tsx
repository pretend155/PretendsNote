import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CalendarDays, Clock3, Edit3, Gamepad2, Image as ImageIcon, ImagePlus, LoaderCircle, Save, Share2, Star, Trash2, X } from 'lucide-react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open } from '@tauri-apps/plugin-dialog'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useLibrary } from '../library'
import { usePreferences } from '../preferences'
import type { GalgameDocument, SaveGalgameInput } from '../types'
import { CharacterPanel, ScreenshotPanel, type CharacterDraft, type ScreenshotDraft } from '../components/GalgameMedia'
import { CroppedImage, ImageCropDialog, type CropValues } from '../components/ImageCropDialog'
import { AnimeSelect } from '../components/AnimeSelect'
import { GalgameArtbook } from '../components/GalgameArtbook'
import { OverlayPortal } from '../components/OverlayPortal'
import { ShareCardDialog } from '../components/ShareCardDialog'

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

type RecoverableDraft = {
  recordId?: string
  fields: Draft
  coverSource: string
  backgroundSource: string
  crop: CropValues
  characters: CharacterDraft[]
  screenshots: ScreenshotDraft[]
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
  const { desktop, getGalgame, saveGalgame, refreshGalgames } = useLibrary()
  const { nickname } = usePreferences()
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
  const [leaveTarget, setLeaveTarget] = useState<'cancel' | 'close' | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [showRecovery, setShowRecovery] = useState(false)
  const [recovery, setRecovery] = useState<RecoverableDraft | null>(null)
  const [stagingCount, setStagingCount] = useState(0)
  const [draftProblem, setDraftProblem] = useState('')
  const [saveStatus, setSaveStatus] = useState('')
  const revision = useRef(0)
  const draftTimer = useRef<number | undefined>(undefined)
  const draftQueue = useRef(Promise.resolve())
  const saveLock = useRef(false)
  const bypass = useRef(false)
  const closing = useRef(false)
  const latest = useRef<RecoverableDraft | null>(null)
  const loadKey = useRef('')
  const usesCustomStatus = useMemo(() => !defaultStatuses.includes(draft.status), [draft.status])
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    editing && dirty && !bypass.current && currentLocation.pathname !== nextLocation.pathname)
  const asksToLeave = leaveTarget !== null || blocker.state === 'blocked'
  const pendingLeave = useRef({ leaveTarget, blocker })
  pendingLeave.current = { leaveTarget, blocker }

  function loadRecord(result: GalgameDocument | null) {
    setRecord(result)
    setDraft(result ? documentDraft(result) : blankDraft)
    setCharacters(result ? characterDrafts(result) : [])
    setScreenshots(result ? screenshotDrafts(result) : [])
    setCoverCrop(result ? { focusX: result.coverFocusX, focusY: result.coverFocusY, zoom: result.coverZoom } : { focusX: 50, focusY: 50, zoom: 1 })
    setCoverSourcePath(''); setBackgroundSourcePath(''); setCoverPreview(''); setBackgroundPreview('')
    setCoverCropTarget(null)
  }

  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setDraftProblem(''); setSaveStatus(''); setRecovery(null); setShowRecovery(false); setLeaveTarget(null)
    latest.current = null
    loadKey.current = ''
    if (!desktop && !isNew) {
      setError('浏览器预览不提供虚构 Galgame 详情，请在桌面测试版中打开档案。')
      setLoading(false)
      return
    }
    async function load() {
      let stored: RecoverableDraft | null = null
      try {
        if (desktop) stored = await invoke<RecoverableDraft | null>('read_galgame_draft', { key: id })
      } catch (reason) {
        if (active) setDraftProblem(`无法读取草稿：${String(reason)}`)
      }
      const savedId = isNew ? stored?.recordId : id
      const result = savedId ? await getGalgame(savedId) : null
      if (!active) return
      loadRecord(result)
      setRecovery(stored)
      setShowRecovery(Boolean(stored))
      setEditing(isNew && !result)
      setDirty(false)
      loadKey.current = id
    }
    void load().catch(reason => { if (active) setError(String(reason)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [desktop, getGalgame, id, isNew])

  function queueDraft(snapshot: RecoverableDraft) {
    const request = draftQueue.current.catch(() => undefined).then(() => invoke<void>('write_galgame_draft', { key: id, draft: snapshot }))
    draftQueue.current = request
    return request
  }

  useEffect(() => {
    if (!desktop || !editing || !dirty || loadKey.current !== id) return
    const snapshot: RecoverableDraft = {
      recordId: record?.id, fields: draft, coverSource: coverSourcePath, backgroundSource: backgroundSourcePath,
      crop: coverCrop, characters: characters.map(({ avatarPreview: _preview, ...item }) => item),
      screenshots: screenshots.map(item => ({ ...item, preview: '' })),
    }
    latest.current = snapshot
    draftTimer.current = window.setTimeout(() => {
      void queueDraft(snapshot).then(() => setDraftProblem(''), reason => setDraftProblem(`草稿暂存失败：${String(reason)}`))
    }, 250)
    return () => window.clearTimeout(draftTimer.current)
  }, [backgroundSourcePath, characters, coverCrop, coverSourcePath, desktop, dirty, draft, editing, id, record?.id, screenshots])

  useEffect(() => {
    if (!editing || !dirty) return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (closing.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    let cancelled = false
    let unlisten: (() => void) | undefined
    if (desktop) {
      void getCurrentWindow().onCloseRequested(event => {
        if (closing.current) return
        event.preventDefault()
        setLeaveTarget('close')
      }).then(stop => { if (cancelled) stop(); else unlisten = stop }).catch(() => undefined)
    }
    return () => { cancelled = true; unlisten?.(); window.removeEventListener('beforeunload', beforeUnload) }
  }, [desktop, dirty, editing])

  function markDirty() {
    revision.current += 1
    setDirty(true)
    setSaveStatus('')
  }

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [key]: value })); markDirty(); setError('')
  }

  function restoreDraft() {
    if (!recovery) return
    setDraft(recovery.fields)
    setCharacters(recovery.characters)
    setScreenshots(recovery.screenshots)
    setCoverCrop(recovery.crop)
    setCoverSourcePath(recovery.coverSource); setBackgroundSourcePath(recovery.backgroundSource)
    setCoverPreview(''); setBackgroundPreview('')
    setEditing(true); markDirty(); setRecovery(null); setShowRecovery(false)
  }

  function requestLeave(target: string) {
    navigate(target)
  }

  function dismissLeave() {
    setLeaveTarget(null)
    const current = pendingLeave.current.blocker
    if (current.state === 'blocked') current.reset()
  }

  function finishLeaving() {
    const { leaveTarget: action, blocker: current } = pendingLeave.current
    setLeaveTarget(null)
    if (action === 'close') {
      closing.current = true
      void getCurrentWindow().destroy().catch(reason => { closing.current = false; setError(String(reason)) })
    } else if (current.state === 'blocked') {
      current.proceed()
    } else if (action === 'cancel') {
      setEditing(false)
    }
  }

  function cancelEditing() {
    if (!record) { requestLeave('/galgames'); return }
    if (dirty) { setLeaveTarget('cancel'); return }
    loadRecord(record)
    setEditing(false)
  }

  async function clearDraft() {
    window.clearTimeout(draftTimer.current)
    await draftQueue.current.catch(() => undefined)
    await invoke<void>('clear_galgame_draft', { key: id })
    latest.current = null
  }

  async function confirmDiscard() {
    if (saveLock.current || stagingCount) return
    saveLock.current = true
    setSaving(true)
    try {
      await clearDraft()
      loadRecord(record)
      setDirty(false)
      finishLeaving()
    } catch (reason) {
      setError(`无法清除草稿：${String(reason)}`)
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }

  async function stageImage(source: string) {
    setStagingCount(count => count + 1)
    try {
      const staged = await invoke<string>('stage_galgame_draft_image', { key: id, source })
      return { source: staged, preview: convertFileSrc(staged) }
    } finally {
      setStagingCount(count => count - 1)
    }
  }

  async function chooseVisual(kind: 'cover' | 'background') {
    if (!desktop) return
    const source = await open({ multiple: false, directory: false, title: kind === 'cover' ? '选择 Galgame 封面' : '选择 Galgame 背景图', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    if (typeof source !== 'string') return
    setError('')
    try {
      const selected = await stageImage(source)
      const preview = selected.preview
      if (kind === 'cover') setCoverCropTarget({ image: preview, sourcePath: selected.source, value: { focusX: 50, focusY: 50, zoom: 1 } })
      else { setBackgroundSourcePath(selected.source); setBackgroundPreview(preview); markDirty() }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function save(leave = false) {
    if (!desktop || saveLock.current || stagingCount || !editing || showRecovery) return
    saveLock.current = true
    const submittedRevision = revision.current
    setSaving(true); setError(''); setSaveStatus('')
    const snapshot = latest.current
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
      if (snapshot) {
        await queueDraft(snapshot).catch(reason => setDraftProblem(`草稿暂存失败：${String(reason)}`))
      }
      const result = await saveGalgame(input)
      if (revision.current !== submittedRevision) {
        setRecord(result)
        const savedCharacters = new Map(characters.map((item, index) => [item.clientId, { submitted: item, saved: result.characters[index] }]))
        const submittedScreenshots = [...screenshots.filter(item => item.id), ...screenshots.filter(item => item.sourcePath)]
        const savedScreenshots = new Map(submittedScreenshots.map((item, index) => [item.clientId, result.screenshots[index]]))
        setCharacters(current => current.map(item => {
          const match = savedCharacters.get(item.clientId)
          if (!match?.saved) return item
          const keepSource = item.avatarSourcePath !== match.submitted.avatarSourcePath
          return {
            ...item, id: match.saved.id, avatarPath: match.saved.avatarPath || undefined,
            avatarSourcePath: keepSource ? item.avatarSourcePath : undefined,
            avatarPreview: keepSource ? item.avatarPreview : undefined,
          }
        }))
        setScreenshots(current => current.map(item => {
          const saved = savedScreenshots.get(item.clientId)
          return saved ? { ...item, id: saved.id, path: saved.path, sourcePath: undefined, preview: '' } : item
        }))
        setCoverSourcePath(current => current === input.coverSourcePath ? '' : current)
        setBackgroundSourcePath(current => current === input.backgroundSourcePath ? '' : current)
        setCoverPreview(current => current === coverPreview ? '' : current)
        setBackgroundPreview(current => current === backgroundPreview ? '' : current)
        dismissLeave()
        setSaveStatus('已保存先前内容，仍有未保存修改')
        return
      }
      loadRecord(result)
      setDirty(false)
      setEditing(false)
      setSaveStatus('已保存')
      try { await clearDraft(); setDraftProblem('') }
      catch (reason) { setDraftProblem(`档案已保存，但草稿清理失败：${String(reason)}`) }
      if (leave || pendingLeave.current.leaveTarget || pendingLeave.current.blocker.state === 'blocked') finishLeaving()
      else if (isNew) {
        bypass.current = true
        void navigate(`/galgame/${result.id}`, { replace: true })
        bypass.current = false
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      setSaveStatus('保存失败 · 可重试')
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!editing || !desktop) return
    function onSave(event: KeyboardEvent) {
      if (!event.ctrlKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== 's' || event.isComposing) return
      if (document.querySelector('.image-crop-dialog')) return
      event.preventDefault()
      void save(asksToLeave)
    }
    window.addEventListener('keydown', onSave)
    return () => window.removeEventListener('keydown', onSave)
  })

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

  const displayCover = coverPreview || (coverSourcePath ? convertFileSrc(coverSourcePath) : '') || (record?.coverPath ? convertFileSrc(record.coverPath) : '')
  const displayBackground = backgroundPreview || (backgroundSourcePath ? convertFileSrc(backgroundSourcePath) : '') || (record?.backgroundPath ? convertFileSrc(record.backgroundPath) : '')
  const view = record || { ...draft, id: '', coverPath: null, backgroundPath: null, coverFocusX: coverCrop.focusX, coverFocusY: coverCrop.focusY, coverZoom: coverCrop.zoom, startDate: draft.startDate || null, completionDate: draft.completionDate || null, playtimeHours: optionalNumber(draft.playtimeHours), score: optionalNumber(draft.score), review: draft.review }
  const tabs: { id: Tab; label: string }[] = [{ id: 'overview', label: '概览' }, { id: 'characters', label: `喜爱角色 ${characters.length || ''}`.trim() }, { id: 'screenshots', label: `游戏截图 ${screenshots.length || ''}`.trim() }, { id: 'review', label: '感想与长评' }]
  const shareExcerpt = (view.review || '').replace(/[#>*`~\[\]]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 180)

  return <div className={`galgame-page ${editing ? 'editing' : ''}`}>
    <div className="galgame-actions"><button data-back-game={editing ? undefined : id} className="icon-text-button" onClick={() => requestLeave('/galgames')}><ArrowLeft size={17} />返回档案列表</button><div>{(editing || saveStatus) && <span className="galgame-save-indicator" role="status">{saving ? '正在保存…' : saveStatus || (dirty ? '有未保存修改' : '')}</span>}{editing ? <><button className="secondary-button compact" onClick={cancelEditing} disabled={saving}><X size={15} />取消</button><button className="primary-button compact" onClick={() => void save()} disabled={saving || !desktop || stagingCount > 0 || showRecovery} title="Ctrl+S">{saving ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />}保存档案</button></> : <><button className="secondary-button compact" onClick={() => setShareOpen(true)}><Share2 size={14} />分享美图</button><button className="danger-outline-button compact" onClick={() => setDeleteOpen(true)} disabled={!desktop || saving}><Trash2 size={14} />移到回收站</button><button className="secondary-button compact" disabled={saving} onClick={() => { if (recovery) setShowRecovery(true); else { setEditing(true); setDirty(false) } }}><Edit3 size={15} />编辑档案</button></>}</div></div>
    {coverCropTarget && <ImageCropDialog image={coverCropTarget.image} title="调整游戏封面" description="16:9 构图会同步用于档案列表、首页与详情页" aspectRatio="16 / 9" value={coverCropTarget.value} onCancel={() => setCoverCropTarget(null)} onConfirm={value => { if (coverCropTarget.sourcePath) { setCoverSourcePath(coverCropTarget.sourcePath); setCoverPreview(coverCropTarget.image) } setCoverCrop(value); markDirty(); setCoverCropTarget(null) }} />}
    {!editing ? <GalgameArtbook name={view.name} originalName={view.originalName} publisher={view.publisher} status={view.status} score={view.score} playtimeHours={view.playtimeHours} completionDate={view.completionDate} cover={displayCover} background={displayBackground} crop={coverCrop} /> : <section className="galgame-hero" style={{ backgroundImage: displayBackground ? `linear-gradient(90deg, rgba(37,31,52,.93), rgba(51,41,66,.68) 58%, rgba(41,34,52,.36)), url(${displayBackground})` : undefined }}>
      <div className="game-cover-column"><button type="button" className={`game-cover ${displayCover ? 'has-image' : ''}`} onClick={() => editing && chooseVisual('cover')} disabled={!editing} aria-label={editing ? '选择游戏封面' : '游戏封面'}>{displayCover ? <CroppedImage src={displayCover} value={coverCrop} alt="游戏封面预览" /> : <><Gamepad2 size={28} /><span>{editing ? '选择封面' : view.name.slice(0, 2) || 'VN'}</span></>}{editing && <i><ImagePlus size={14} />更换封面</i>}</button>{editing && displayCover && <button className="cover-adjust-button" onClick={() => setCoverCropTarget({ image: displayCover, value: coverCrop })}>调整封面裁切</button>}</div>
      {editing ? <div className="galgame-form"><label className="wide"><span>游戏名称 *</span><input value={draft.name} onChange={event => change('name', event.target.value)} placeholder="例如：Summer Pockets" autoFocus /></label><label className="wide"><span>原名</span><input value={draft.originalName} onChange={event => change('originalName', event.target.value)} placeholder="作品原名或日文名" /></label><label className="wide"><span>出版社</span><input value={draft.publisher} onChange={event => change('publisher', event.target.value)} placeholder="例如：Key / Visual Arts" /></label><label><span>游玩状态</span><AnimeSelect value={usesCustomStatus ? '__custom__' : draft.status} onChange={event => event.target.value === '__custom__' ? change('status', usesCustomStatus ? draft.status : '') : change('status', event.target.value)}>{defaultStatuses.map(item => <option key={item} value={item}>{item}</option>)}<option value="__custom__">自定义状态…</option></AnimeSelect></label>{usesCustomStatus && <label><span>自定义状态</span><input value={draft.status} onChange={event => change('status', event.target.value)} placeholder="输入自定义游玩状态" /></label>}<label><span>评分（10 分制）</span><input type="number" min="0" max="10" step="0.1" value={draft.score} onChange={event => change('score', event.target.value)} placeholder="留空" /></label><label><span>游玩时长</span><input type="number" min="0" step="0.1" value={draft.playtimeHours} onChange={event => change('playtimeHours', event.target.value)} placeholder="小时" /></label><label><span>开始日期</span><input type="date" value={draft.startDate} onChange={event => change('startDate', event.target.value)} /></label><label><span>通关日期</span><input type="date" value={draft.completionDate} onChange={event => change('completionDate', event.target.value)} /></label><button type="button" className="galgame-background-button" onClick={() => chooseVisual('background')}><ImageIcon size={15} />{displayBackground ? '更换背景图' : '选择背景图'}</button></div> : <div className="game-heading"><p className="eyebrow light">Visual novel archive</p><h1>{view.name}</h1><p className="original-name">{view.originalName || '尚未填写原名'}</p>{view.publisher && <p className="game-publisher">{view.publisher}</p>}<div className="game-stats"><span className="bookmark-status">{view.status}</span><span><Star size={16} fill="currentColor" />{view.score ?? '—'} / 10</span><span><Clock3 size={16} />{view.playtimeHours ?? '—'} 小时</span><span><CalendarDays size={16} />{view.startDate || '尚未开始'}</span></div></div>}
    </section>}
    {error && <p className="galgame-error" role="alert">{error}</p>}
    {draftProblem && <p className="galgame-error" role="alert">{draftProblem}</p>}
    <nav className="detail-tabs" aria-label="档案内容">{tabs.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>)}</nav>
    <section className="galgame-content">
      {tab === 'overview' && <div className="overview-grid"><article><p>游玩状态</p><strong>{editing ? draft.status || '待填写' : view.status}</strong></article><article><p>出版社</p><strong>{editing ? draft.publisher || '—' : view.publisher || '—'}</strong></article><article><p>开始日期</p><strong>{editing ? draft.startDate || '—' : view.startDate || '—'}</strong></article><article><p>通关日期</p><strong>{editing ? draft.completionDate || '—' : view.completionDate || '—'}</strong></article><article><p>游玩时长</p><strong>{editing ? draft.playtimeHours || '—' : view.playtimeHours ?? '—'} 小时</strong></article><article className="overview-note"><p>档案位置</p><strong>{record?.relativePath || '首次保存后建立本地档案目录'}</strong></article></div>}
      {tab === 'characters' && <CharacterPanel characters={characters} onChange={setCharacters} editing={editing} stageImage={stageImage} onDirty={markDirty} onError={setError} />}
      {tab === 'screenshots' && <ScreenshotPanel galgameId={record?.id} screenshots={screenshots} onChange={setScreenshots} editing={editing} stageImage={stageImage} onDirty={markDirty} onError={setError} />}
      {tab === 'review' && (editing ? <div className="galgame-review-editor"><section><div className="pane-label">Markdown 长评</div><textarea value={draft.review} onChange={event => change('review', event.target.value)} placeholder="# 写下通关后的感想…" /></section><section><div className="pane-label">实时预览</div><article className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{draft.review || '*还没有填写感想与长评。*'}</ReactMarkdown></article></section></div> : <article className="review-paper markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{view.review || '*还没有填写感想与长评。*'}</ReactMarkdown></article>)}
    </section>
    {asksToLeave && <OverlayPortal lockScroll><div className="confirm-backdrop"><section className="location-confirm" role="alertdialog" aria-modal="true" aria-label="处理未保存的档案修改"><h2>还有未保存的修改</h2><p className="confirm-copy">保存后离开，或返回继续编辑。</p>{error && <p className="galgame-error" role="alert">{error}</p>}<footer><button className="secondary-button" onClick={dismissLeave}>继续编辑</button><button className="danger-outline-button" disabled={saving || stagingCount > 0} onClick={() => void confirmDiscard()}>放弃修改</button><button className="primary-button" disabled={saving || stagingCount > 0} onClick={() => void save(true)}>保存并离开</button></footer></section></div></OverlayPortal>}
    {showRecovery && recovery && <OverlayPortal lockScroll><div className="confirm-backdrop"><section className="location-confirm" role="alertdialog" aria-modal="true" aria-label="恢复档案草稿"><h2>发现未提交的档案草稿</h2><p className="confirm-copy">可以接着上次的编辑，也可以先查看已保存版本。</p><footer><button className="secondary-button" onClick={() => { setShowRecovery(false); setEditing(false); if (isNew) navigate('/galgames', { replace: true }) }}>暂不恢复</button><button className="primary-button" onClick={restoreDraft}>恢复草稿</button></footer></section></div></OverlayPortal>}
    {deleteOpen && <OverlayPortal lockScroll><div className="confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setDeleteOpen(false) }}><section className="delete-confirm" role="alertdialog" aria-modal="true"><span className="delete-confirm-icon"><Trash2 size={20} /></span><p>Move archive</p><h2>将《{record?.name}》移到回收站？</h2><div className="delete-confirm-copy">档案记录、角色图片、封面、背景和截图会一起保留 30 天，期间可以完整恢复。</div><footer><button className="secondary-button" onClick={() => setDeleteOpen(false)} disabled={saving}>取消</button><button className="danger-button" onClick={() => void moveToTrash()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}移到回收站</button></footer></section></div></OverlayPortal>}
    {shareOpen && (
      <ShareCardDialog
        mode="galgame"
        title={view.name || '未命名作品'}
        subtitle={view.originalName || undefined}
        publisher={view.publisher || undefined}
        status={view.status}
        score={view.score}
        playtimeHours={view.playtimeHours}
        completionDate={view.completionDate}
        coverUrl={displayCover || displayBackground || undefined}
        initialExcerpt={shareExcerpt}
        nickname={nickname}
        onClose={() => setShareOpen(false)}
      />
    )}
  </div>
}
