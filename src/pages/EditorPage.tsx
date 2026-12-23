import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent as ReactClipboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Bold, CaseSensitive, Check, Code2, Copy, Eye, FileWarning, Heading1, Heading2, Heading3, Image, ImagePlus, Italic, Link, List, ListChecks, ListOrdered, LoaderCircle, Maximize2, MoreHorizontal, PanelLeft, Quote, RotateCcw, Save, Search, Strikethrough, Table2, Trash2, X } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useLibrary } from '../library'
import { open } from '@tauri-apps/plugin-dialog'
import { convertFileSrc } from '@tauri-apps/api/core'
import type { NoteDiskSnapshot, NoteDocument } from '../types'
import { insertMarkdownBlock, prefixMarkdownLines, wrapMarkdown, type EditorSelection } from '../editorFormatting'
import { AnimeSelect } from '../components/AnimeSelect'
import { OverlayPortal } from '../components/OverlayPortal'
import { releaseTextInteraction } from '../interaction'

type EditorMode = 'edit' | 'split' | 'preview'
type SaveState = 'saved' | 'editing' | 'saving' | 'error' | 'preview' | 'external' | 'disk-error'

export function EditorPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo || '/notes'
  const { createNote, getNote, getNoteDiskSnapshot, acceptExternalNote, saveNote, moveNote, attachImage, attachClipboardImage, setCover, updateCoverCrop, clearCover, moveNoteToTrash, notes, organization, desktop } = useLibrary()
  const [documentId, setDocumentId] = useState('')
  const [relativePath, setRelativePath] = useState('')
  const [assetBasePath, setAssetBasePath] = useState('')
  const [title, setTitle] = useState('')
  const [notebook, setNotebook] = useState('默认笔记本')
  const [category, setCategory] = useState('未分类')
  const [locationNotebook, setLocationNotebook] = useState('默认笔记本')
  const [locationCategory, setLocationCategory] = useState('未分类')
  const [newNotebook, setNewNotebook] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [locationConfirmOpen, setLocationConfirmOpen] = useState(false)
  const [locationWorking, setLocationWorking] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [imageError, setImageError] = useState('')
  const [attachingImage, setAttachingImage] = useState(false)
  const [formatMenuOpen, setFormatMenuOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)
  const [coverPath, setCoverPath] = useState<string | null>(null)
  const [hasManualCover, setHasManualCover] = useState(false)
  const [coverFocusX, setCoverFocusX] = useState(50)
  const [coverFocusY, setCoverFocusY] = useState(50)
  const [coverZoom, setCoverZoom] = useState(1)
  const [coverWorking, setCoverWorking] = useState(false)
  const [coverError, setCoverError] = useState('')
  const [mode, setMode] = useState<EditorMode>('split')
  const [splitPercent, setSplitPercent] = useState(() => {
    const saved = Number(localStorage.getItem('pretends-note-split-percent'))
    return Number.isFinite(saved) && saved >= 25 && saved <= 75 ? saved : 50
  })
  const [focus, setFocus] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>(desktop ? 'saved' : 'preview')
  const [editVersion, setEditVersion] = useState(0)
  const [externalConflict, setExternalConflict] = useState<NoteDiskSnapshot | null>(null)
  const [conflictWorking, setConflictWorking] = useState(false)
  const [conflictError, setConflictError] = useState('')
  const [diskIssue, setDiskIssue] = useState('')
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findCaseSensitive, setFindCaseSensitive] = useState(false)
  const [findIndex, setFindIndex] = useState(0)
  const [floatingBar, setFloatingBar] = useState<{ top: number; left: number } | null>(null)
  const sourcePaneRef = useRef<HTMLElement>(null)
  const currentVersion = useRef(0)
  const lastSavedVersion = useRef(0)
  const lastSavedContent = useRef('')
  const currentContent = useRef('')
  const baselineRevision = useRef('')
  const internalSave = useRef(false)
  const pollingDisk = useRef(false)
  const conflictActive = useRef(false)
  const diskBlocked = useRef(false)
  const creating = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const findInputRef = useRef<HTMLInputElement>(null)
  const previewArticleRef = useRef<HTMLElement>(null)
  const previewPaneRef = useRef<HTMLElement>(null)
  const editorSelection = useRef<EditorSelection>({ start: 0, end: 0 })
  const dragStart = useRef<{ x: number; y: number; focusX: number; focusY: number } | null>(null)
  const coverSnapshot = useRef<{ focusX: number; focusY: number; zoom: number } | null>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)

  function syncFloatingBar(pointer?: { clientX: number; clientY: number }) {
    const area = textareaRef.current
    const pane = sourcePaneRef.current
    if (!area || !pane || area.selectionStart === area.selectionEnd) {
      setFloatingBar(null)
      return
    }
    const rect = pane.getBoundingClientRect()
    const barHalfWidth = 112
    const rawLeft = pointer ? pointer.clientX - rect.left : Math.min(rect.width * 0.45, 220)
    const rawTop = pointer ? pointer.clientY - rect.top - 48 : 38
    setFloatingBar({
      left: Math.max(barHalfWidth + 8, Math.min(rect.width - barHalfWidth - 8, rawLeft)),
      top: Math.max(34, Math.min(rect.height - 46, rawTop)),
    })
  }

  function applyFloatingFormat(action: () => void) {
    action()
    setFloatingBar(null)
  }

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError('')
    if (id === 'new') {
      if (creating.current) return
      creating.current = true
      void createNote({ title: '未命名笔记', content: '# 未命名笔记\n\n从这里开始记录……' }).then(note => {
        navigate(`/editor/${note.id}`, { replace: true, state: { returnTo } })
      }).catch(reason => { setLoadError(String(reason)); setLoading(false); creating.current = false })
      return () => { active = false }
    }
    void getNote(id).then(async note => {
      if (!active) return
      setDocumentId(note.id); setRelativePath(note.relativePath); setAssetBasePath(note.assetBasePath); setTitle(note.title); setNotebook(note.notebook); setCategory(note.category); setLocationNotebook(note.notebook); setLocationCategory(note.category); setNewNotebook(''); setNewCategory(''); setTags(note.tags); setContent(note.content); setCoverPath(note.coverPath); setHasManualCover(note.hasManualCover); setCoverFocusX(note.coverFocusX); setCoverFocusY(note.coverFocusY); setCoverZoom(note.coverZoom); currentVersion.current = 0; lastSavedVersion.current = 0; setEditVersion(0)
      currentContent.current = note.content; lastSavedContent.current = note.content; baselineRevision.current = ''; conflictActive.current = false; diskBlocked.current = false; setExternalConflict(null); setConflictError(''); setDiskIssue('')
      if (desktop) {
        try {
          const snapshot = await getNoteDiskSnapshot(note.id)
          if (!active) return
          baselineRevision.current = snapshot.revision
        } catch (reason) {
          if (!active) return
          const problem = reason instanceof Error ? reason.message : String(reason)
          diskBlocked.current = true; setDiskIssue(problem); setSaveState('disk-error')
        }
      }
      if (!diskBlocked.current) setSaveState(desktop ? 'saved' : 'preview')
      setLoading(false)
    }).catch(reason => { if (active) { setLoadError(String(reason)); setLoading(false) } })
    return () => { active = false }
  }, [createNote, desktop, getNote, getNoteDiskSnapshot, id, navigate])

  useEffect(() => { currentContent.current = content }, [content])

  const applyExternalDocument = useCallback((note: NoteDocument, snapshot: NoteDiskSnapshot) => {
    setRelativePath(note.relativePath); setAssetBasePath(note.assetBasePath); setTitle(note.title); setNotebook(note.notebook); setCategory(note.category); setLocationNotebook(note.notebook); setLocationCategory(note.category); setTags(note.tags); setContent(note.content); setCoverPath(note.coverPath); setHasManualCover(note.hasManualCover); setCoverFocusX(note.coverFocusX); setCoverFocusY(note.coverFocusY); setCoverZoom(note.coverZoom)
    currentContent.current = note.content; lastSavedContent.current = note.content; baselineRevision.current = snapshot.revision; currentVersion.current = 0; lastSavedVersion.current = 0; setEditVersion(0); conflictActive.current = false; diskBlocked.current = false; setExternalConflict(null); setConflictError(''); setDiskIssue('')
  }, [])

  const persist = useCallback(async (version: number, force = false) => {
    if (!desktop || !documentId || (!force && (conflictActive.current || diskBlocked.current))) return
    internalSave.current = true
    setSaveState('saving')
    try {
      const saved = await saveNote(documentId, title.trim() || '未命名笔记', content, tags)
      const snapshot = await getNoteDiskSnapshot(documentId)
      if (snapshot.content !== saved.content) {
        const stillCurrent = currentVersion.current === version
        if (stillCurrent) {
          const result = await acceptExternalNote(documentId)
          applyExternalDocument(result.note, result.snapshot)
          setSaveState('external')
        } else {
          conflictActive.current = true; setConflictError(''); setExternalConflict(snapshot); setSaveState('editing')
        }
        return
      }
      baselineRevision.current = snapshot.revision
      lastSavedContent.current = saved.content
      setRelativePath(saved.relativePath)
      setAssetBasePath(saved.assetBasePath)
      if (currentVersion.current === version) {
        lastSavedVersion.current = version
        setTags(saved.tags)
        setSaveState('saved')
      } else {
        setSaveState('editing')
      }
    } catch {
      setSaveState('error')
    } finally {
      internalSave.current = false
    }
  }, [acceptExternalNote, applyExternalDocument, content, desktop, documentId, getNoteDiskSnapshot, saveNote, tags, title])

  useEffect(() => {
    if (!desktop || diskIssue || externalConflict || editVersion === 0 || editVersion <= lastSavedVersion.current || !documentId) return
    const version = editVersion
    const timer = window.setTimeout(() => void persist(version), 800)
    return () => window.clearTimeout(timer)
  }, [desktop, diskIssue, documentId, editVersion, externalConflict, persist])

  useEffect(() => {
    if (!desktop || !documentId || !baselineRevision.current) return
    let active = true
    const inspect = async () => {
      if (!active || pollingDisk.current || internalSave.current || conflictActive.current) return
      pollingDisk.current = true
      try {
        const snapshot = await getNoteDiskSnapshot(documentId)
        if (!active) return
        if (snapshot.revision === baselineRevision.current) {
          if (diskBlocked.current) {
            diskBlocked.current = false; setDiskIssue('')
            setSaveState(currentVersion.current > lastSavedVersion.current ? 'editing' : 'saved')
          }
          return
        }
        diskBlocked.current = false; setDiskIssue('')
        const hasDraft = currentVersion.current > lastSavedVersion.current || currentContent.current !== lastSavedContent.current
        if (hasDraft) {
          conflictActive.current = true
          setConflictError('')
          setExternalConflict(snapshot)
          setSaveState('editing')
          return
        }
        const result = await acceptExternalNote(documentId)
        if (!active) return
        applyExternalDocument(result.note, result.snapshot)
        setSaveState('external')
        window.setTimeout(() => { if (active && !conflictActive.current && !diskBlocked.current) setSaveState('saved') }, 2200)
      } catch (reason) {
        if (!active) return
        const problem = reason instanceof Error ? reason.message : String(reason)
        diskBlocked.current = true; setDiskIssue(problem); setSaveState('disk-error')
      } finally {
        pollingDisk.current = false
      }
    }
    const timer = window.setInterval(() => void inspect(), 1800)
    return () => { active = false; window.clearInterval(timer) }
  }, [acceptExternalNote, applyExternalDocument, desktop, documentId, getNoteDiskSnapshot])

  useEffect(() => {
    function editorCommand(event: Event) {
      const command = (event as CustomEvent<{ command?: string }>).detail?.command
      if (command === 'save') void persist(currentVersion.current)
      else if (command === 'find') { setFindOpen(true); requestAnimationFrame(() => findInputRef.current?.select()) }
      else if (command === 'bold') formatWrap('**')
      else if (command === 'italic') formatWrap('*')
      else if (command === 'strikethrough') formatWrap('~~')
      else if (command === 'inlineCode') formatWrap('`')
      else if (command === 'link') formatWrap('[', '](https://)', '链接文字')
      else if (command === 'heading1') formatPrefix('# ')
      else if (command === 'heading2') formatPrefix('## ')
      else if (command === 'heading3') formatPrefix('### ')
      else if (command === 'quote') formatPrefix('> ')
      else if (command === 'bulletList') formatPrefix('- ')
      else if (command === 'orderedList') formatPrefix('1. ')
      else if (command === 'taskList') formatPrefix('- [ ] ')
      else if (command === 'codeBlock') formatBlock('```\n代码\n```')
      else if (command === 'horizontalRule') formatBlock('---')
      else if (command === 'table') formatBlock('| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |')
      else if (command === 'mode-edit') setMode('edit')
      else if (command === 'mode-split') setMode('split')
      else if (command === 'mode-preview') setMode('preview')
      else if (command === 'cover') openCoverPanel()
    }
    window.addEventListener('pretend:editor-command', editorCommand)
    return () => window.removeEventListener('pretend:editor-command', editorCommand)
  }, [persist, content, coverFocusX, coverFocusY, coverZoom])

  useEffect(() => {
    localStorage.setItem('pretends-note-split-percent', String(splitPercent))
  }, [splitPercent])

  function markEdited() { currentVersion.current += 1; setEditVersion(currentVersion.current); setSaveState(desktop ? (diskBlocked.current ? 'disk-error' : 'editing') : 'preview') }
  function updateContent(value: string) { setContent(value); markEdited() }
  function rememberSelection() {
    const input = textareaRef.current
    if (input) editorSelection.current = { start: input.selectionStart, end: input.selectionEnd }
  }

  function applyFormat(result: { value: string; selection: EditorSelection }) {
    const input = textareaRef.current
    const scrollTop = input?.scrollTop || 0
    updateContent(result.value)
    editorSelection.current = result.selection
    requestAnimationFrame(() => {
      input?.focus({ preventScroll: true })
      input?.setSelectionRange(result.selection.start, result.selection.end)
      if (input) input.scrollTop = scrollTop
    })
  }

  function formatWrap(before: string, after = before, placeholder = '文字') {
    applyFormat(wrapMarkdown(currentContent.current, editorSelection.current, before, after, placeholder))
  }

  function formatPrefix(prefix: string) {
    applyFormat(prefixMarkdownLines(currentContent.current, editorSelection.current, prefix))
  }

  function formatBlock(block: string) {
    applyFormat(insertMarkdownBlock(currentContent.current, editorSelection.current, block))
  }

  function formatButton(action: () => void) {
    return { onMouseDown: (event: React.MouseEvent<HTMLButtonElement>) => { event.preventDefault(); rememberSelection(); action() } }
  }

  async function copyText(value: string) {
    await navigator.clipboard.writeText(value)
    setMoreOpen(false)
  }

  async function duplicateNote() {
    if (!documentId) return
    const copyTitle = `${title.trim() || '未命名笔记'}（副本）`
    const copy = await createNote({ title: copyTitle, notebook, category, content: '' })
    let copyContent = content
    const paths = Array.from(new Set(Array.from(content.matchAll(/assets\/[^\s)]+/g), match => match[0])))
    for (const path of paths) {
      const source = `${assetBasePath}\\${path.slice('assets/'.length).replaceAll('/', '\\')}`
      const attachment = await attachImage(copy.id, source)
      copyContent = copyContent.replaceAll(path, attachment.markdownPath)
    }
    await saveNote(copy.id, copyTitle, copyContent, tags)
    setMoreOpen(false)
    navigate(`/editor/${copy.id}`, { state: { returnTo } })
  }

  useEffect(() => {
    if (mode !== 'split' || !editVersion) return
    const input = textareaRef.current
    const pane = previewPaneRef.current
    const article = previewArticleRef.current
    if (!input || !pane || !article) return
    const position = input.selectionStart
    const ratio = content.length ? position / content.length : 0
    const maximum = Math.max(0, pane.scrollHeight - pane.clientHeight)
    pane.scrollTo({ top: maximum * ratio, behavior: 'smooth' })
  }, [content, editVersion, mode])

  useEffect(() => {
    function closeMenus(event: MouseEvent) {
      const target = event.target as HTMLElement
      if (!target.closest('.format-more')) setFormatMenuOpen(false)
      if (!target.closest('.editor-more')) setMoreOpen(false)
    }
    function escapeMenus(event: KeyboardEvent) {
      if (event.key === 'Escape') { setFormatMenuOpen(false); setMoreOpen(false) }
    }
    window.addEventListener('mousedown', closeMenus)
    window.addEventListener('keydown', escapeMenus)
    return () => { window.removeEventListener('mousedown', closeMenus); window.removeEventListener('keydown', escapeMenus) }
  }, [])

  function insertText(value: string) {
    const input = textareaRef.current
    const start = input?.selectionStart ?? content.length
    const end = input?.selectionEnd ?? content.length
    updateContent(`${content.slice(0, start)}${value}${content.slice(end)}`)
    requestAnimationFrame(() => input?.focus())
  }

  function insertTextAt(value: string, start: number, end: number) {
    const source = currentContent.current
    updateContent(`${source.slice(0, start)}${value}${source.slice(end)}`)
    requestAnimationFrame(() => {
      const input = textareaRef.current
      input?.focus()
      input?.setSelectionRange(start + value.length, start + value.length)
    })
  }

  async function pasteImage(event: ReactClipboardEvent<HTMLTextAreaElement>) {
    if (!desktop || !documentId || attachingImage) return
    const image = Array.from(event.clipboardData.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
    if (!image) return
    event.preventDefault()
    const start = event.currentTarget.selectionStart
    const end = event.currentTarget.selectionEnd
    setAttachingImage(true)
    setImageError('')
    try {
      const bytes = Array.from(new Uint8Array(await image.arrayBuffer()))
      const attachment = await attachClipboardImage(documentId, bytes, image.type)
      insertTextAt(`![截图](${attachment.markdownPath})`, start, end)
    } catch (reason) {
      setImageError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setAttachingImage(false)
    }
  }

  function addTag() {
    const value = newTag.trim().replace(/^#/, '').slice(0, 32)
    if (!value || tags.includes(value)) { setNewTag(''); return }
    setTags(current => [...current, value])
    setNewTag('')
    markEdited()
  }

  function removeTag(value: string) {
    setTags(current => current.filter(tag => tag !== value))
    markEdited()
  }

  const findMatches = useMemo(() => {
    if (!findQuery) return [] as number[]
    const source = findCaseSensitive ? content : content.toLocaleLowerCase()
    const query = findCaseSensitive ? findQuery : findQuery.toLocaleLowerCase()
    const result: number[] = []
    let offset = 0
    while (offset <= source.length - query.length) {
      const found = source.indexOf(query, offset)
      if (found < 0) break
      result.push(found)
      offset = found + Math.max(query.length, 1)
    }
    return result
  }, [content, findCaseSensitive, findQuery])

  useEffect(() => { setFindIndex(0) }, [findCaseSensitive, findQuery])

  useEffect(() => {
    if (!findOpen || !findQuery) return
    if (mode !== 'preview' && textareaRef.current && findMatches.length) {
      const start = findMatches[Math.min(findIndex, findMatches.length - 1)]
      textareaRef.current.setSelectionRange(start, start + findQuery.length)
      return
    }
    const article = previewArticleRef.current
    const cssHighlights = (CSS as unknown as { highlights?: { set: (name: string, value: unknown) => void; delete: (name: string) => void } }).highlights
    const HighlightConstructor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight
    if (!article || !cssHighlights || !HighlightConstructor) return
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT)
    const ranges: Range[] = []
    const expected = findCaseSensitive ? findQuery : findQuery.toLocaleLowerCase()
    let node = walker.nextNode()
    while (node) {
      const value = findCaseSensitive ? (node.textContent || '') : (node.textContent || '').toLocaleLowerCase()
      let offset = value.indexOf(expected)
      while (offset >= 0) {
        const range = document.createRange(); range.setStart(node, offset); range.setEnd(node, offset + findQuery.length); ranges.push(range)
        offset = value.indexOf(expected, offset + Math.max(findQuery.length, 1))
      }
      node = walker.nextNode()
    }
    if (ranges.length) {
      cssHighlights.set('pretend-note-find', new HighlightConstructor(...ranges))
      const active = ranges[findIndex % ranges.length]
      active.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    } else cssHighlights.delete('pretend-note-find')
    return () => cssHighlights.delete('pretend-note-find')
  }, [findCaseSensitive, findIndex, findMatches, findOpen, findQuery, mode])

  function stepFind(direction: 1 | -1) {
    if (!findMatches.length) return
    setFindIndex(current => (current + direction + findMatches.length) % findMatches.length)
  }

  const notebookOptions = useMemo(() => Array.from(new Set([notebook, ...organization.notebooks.map(item => item.name), ...notes.map(note => note.notebook)])).sort((a, b) => a.localeCompare(b, 'zh-CN')), [notebook, notes, organization.notebooks])
  const targetNotebook = locationNotebook === '__new__' ? newNotebook.trim() : locationNotebook
  const categoryOptions = useMemo(() => Array.from(new Set(['未分类', category, ...(organization.notebooks.find(item => item.name === targetNotebook)?.categories.map(item => item.name) || []), ...notes.filter(note => note.notebook === targetNotebook).map(note => note.category)])).sort((a, b) => a.localeCompare(b, 'zh-CN')), [category, notes, organization.notebooks, targetNotebook])
  const targetCategory = locationCategory === '__new__' ? newCategory.trim() : locationCategory
  const locationChanged = Boolean(targetNotebook && targetCategory && (targetNotebook !== notebook || targetCategory !== category))

  function changeLocationNotebook(value: string) {
    setLocationNotebook(value)
    setLocationError('')
    if (value === '__new__') {
      setLocationCategory('未分类')
      return
    }
    const available = Array.from(new Set([...(organization.notebooks.find(item => item.name === value)?.categories.map(item => item.name) || []), ...notes.filter(note => note.notebook === value).map(note => note.category)]))
    setLocationCategory(available.includes(category) ? category : (available[0] || '未分类'))
  }

  async function confirmLocationMove() {
    if (!documentId || !locationChanged) return
    setLocationWorking(true); setLocationError('')
    try {
      const moved = await moveNote(documentId, targetNotebook, targetCategory)
      setNotebook(moved.notebook); setCategory(moved.category); setLocationNotebook(moved.notebook); setLocationCategory(moved.category); setNewNotebook(''); setNewCategory(''); setRelativePath(moved.relativePath); setAssetBasePath(moved.assetBasePath); setCoverPath(moved.coverPath)
      setLocationConfirmOpen(false)
    } catch (reason) {
      setLocationError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setLocationWorking(false)
    }
  }

  function cancelLocationChange() {
    setLocationNotebook(notebook)
    setLocationCategory(category)
    setNewNotebook('')
    setNewCategory('')
    setLocationError('')
    setLocationConfirmOpen(false)
  }

  function dragSplit(event: ReactPointerEvent<HTMLDivElement>) {
    const workspace = workspaceRef.current
    if (!workspace) return
    const rect = workspace.getBoundingClientRect()
    if (rect.width < 640) {
      setSplitPercent(50)
      return
    }
    const minimum = Math.max(25, 320 / rect.width * 100)
    const maximum = Math.min(75, 100 - 320 / rect.width * 100)
    setSplitPercent(Math.max(minimum, Math.min(maximum, (event.clientX - rect.left) / rect.width * 100)))
  }

  async function chooseImage() {
    if (!desktop || !documentId || attachingImage) return
    const source = await open({
      multiple: false,
      directory: false,
      title: '选择要插入笔记的图片',
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
    })
    if (typeof source !== 'string') return
    setAttachingImage(true)
    setImageError('')
    try {
      const attachment = await attachImage(documentId, source)
      const alt = attachment.fileName.replace(/\.[^.]+$/, '') || '图片'
      insertText(`![${alt}](${attachment.markdownPath})`)
    } catch (reason) {
      setImageError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setAttachingImage(false)
    }
  }

  function imageSource(source?: string) {
    if (!source || !desktop || !assetBasePath || !source.startsWith('assets/')) return source
    const child = source.slice('assets/'.length).replaceAll('/', '\\')
    return convertFileSrc(`${assetBasePath}\\${child}`)
  }

  function applyCoverDocument(note: Awaited<ReturnType<typeof setCover>>) {
    setCoverPath(note.coverPath)
    setHasManualCover(note.hasManualCover)
    setCoverFocusX(note.coverFocusX)
    setCoverFocusY(note.coverFocusY)
    setCoverZoom(note.coverZoom)
    coverSnapshot.current = { focusX: note.coverFocusX, focusY: note.coverFocusY, zoom: note.coverZoom }
  }

  function openCoverPanel() {
    coverSnapshot.current = { focusX: coverFocusX, focusY: coverFocusY, zoom: coverZoom }
    setCoverError('')
    setCoverOpen(true)
  }

  function closeCoverPanel(revert = true) {
    if (revert && coverSnapshot.current) {
      setCoverFocusX(coverSnapshot.current.focusX)
      setCoverFocusY(coverSnapshot.current.focusY)
      setCoverZoom(coverSnapshot.current.zoom)
    }
    dragStart.current = null
    setCoverOpen(false)
  }

  async function chooseCover() {
    if (!desktop || !documentId) return
    const source = await open({ multiple: false, directory: false, title: '选择笔记封面', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    if (typeof source !== 'string') return
    setCoverWorking(true); setCoverError('')
    try { applyCoverDocument(await setCover(documentId, source)) }
    catch (reason) { setCoverError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setCoverWorking(false) }
  }

  function dragCover(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStart.current || !hasManualCover) return
    const rect = event.currentTarget.getBoundingClientRect()
    const deltaX = (event.clientX - dragStart.current.x) / rect.width * 100 / coverZoom
    const deltaY = (event.clientY - dragStart.current.y) / rect.height * 100 / coverZoom
    setCoverFocusX(Math.max(0, Math.min(100, dragStart.current.focusX - deltaX)))
    setCoverFocusY(Math.max(0, Math.min(100, dragStart.current.focusY - deltaY)))
  }

  async function saveCoverCrop() {
    if (!documentId || !hasManualCover) return
    setCoverWorking(true); setCoverError('')
    try { applyCoverDocument(await updateCoverCrop(documentId, coverFocusX, coverFocusY, coverZoom)); closeCoverPanel(false) }
    catch (reason) { setCoverError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setCoverWorking(false) }
  }

  async function removeCover() {
    if (!documentId || !hasManualCover) return
    setCoverWorking(true); setCoverError('')
    try { applyCoverDocument(await clearCover(documentId)) }
    catch (reason) { setCoverError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setCoverWorking(false) }
  }

  async function confirmDelete() {
    if (!documentId || deleting) return
    setDeleting(true); setDeleteError('')
    try {
      if (currentVersion.current > lastSavedVersion.current) await saveNote(documentId, title.trim() || '未命名笔记', content, tags)
      await moveNoteToTrash(documentId)
      navigate(returnTo, { replace: true })
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : String(reason))
      setDeleting(false)
    }
  }

  async function resolveExternalConflict(action: 'keep' | 'load' | 'copy') {
    if (!documentId || conflictWorking) return
    setConflictWorking(true); setConflictError(''); internalSave.current = true
    try {
      if (action === 'keep') {
        const saved = await saveNote(documentId, title.trim() || '未命名笔记', content, tags)
        const snapshot = await getNoteDiskSnapshot(documentId)
        if (snapshot.content !== saved.content) {
          setExternalConflict(snapshot)
          throw new Error('保存后文件又被外部程序修改，请重新选择处理方式')
        }
        baselineRevision.current = snapshot.revision; lastSavedContent.current = saved.content; lastSavedVersion.current = currentVersion.current
        setRelativePath(saved.relativePath); setAssetBasePath(saved.assetBasePath); conflictActive.current = false; setExternalConflict(null); setSaveState('saved')
      } else {
        if (action === 'copy') {
          const copyTitle = `${title.trim() || '未命名笔记'}（冲突副本）`
          const copy = await createNote({ title: copyTitle, notebook, category, content })
          await saveNote(copy.id, copyTitle, content, tags)
        }
        const result = await acceptExternalNote(documentId)
        applyExternalDocument(result.note, result.snapshot)
        setSaveState(action === 'copy' ? 'external' : 'saved')
        if (action === 'copy') window.setTimeout(() => { if (!conflictActive.current && !diskBlocked.current) setSaveState('saved') }, 2200)
      }
    } catch (reason) {
      setConflictError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      internalSave.current = false; setConflictWorking(false)
    }
  }

  if (loading) return <div className="editor-loading"><LoaderCircle className="spin" size={22} />正在打开笔记…</div>
  if (loadError) return <div className="editor-loading error"><p>无法打开笔记：{loadError}</p><button className="secondary-button" onPointerDown={releaseTextInteraction} onClick={() => navigate(returnTo)}>返回笔记列表</button></div>
  const saveText = { saved: '已保存', editing: '等待保存', saving: '正在保存…', error: '保存失败', preview: '预览模式·不保存', external: '已载入外部修改', 'disk-error': '外部文件不可读取' }[saveState]

  return <div className={`editor-page ${focus ? 'focus-mode' : ''} ${findOpen ? 'has-find' : ''}`} onPointerDownCapture={event => { if ((event.target as Element).closest('.icon-text-button')) releaseTextInteraction() }}>
    <button className="editor-trash-action" type="button" onClick={() => { setDeleteError(''); setDeleteOpen(true) }} disabled={!desktop} title="移到回收站"><Trash2 size={15} />删除笔记</button>
    {deleteOpen && <OverlayPortal lockScroll><div className="confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !deleting) setDeleteOpen(false) }}><section className="delete-confirm" role="alertdialog" aria-modal="true" aria-label="确认将笔记移到回收站"><span className="delete-confirm-icon"><Trash2 size={20} /></span><p>Move to trash</p><h2>将《{title || '未命名笔记'}》移到回收站？</h2><div className="delete-confirm-copy">尚未保存的正文会先保存，然后正文、附件和封面一起移动。30 天内可以恢复。</div>{deleteError && <p className="scene-error">{deleteError}</p>}<footer><button className="secondary-button" onClick={() => setDeleteOpen(false)} disabled={deleting}>取消</button><button className="danger-button" onClick={confirmDelete} disabled={deleting}>{deleting ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}移到回收站</button></footer></section></div></OverlayPortal>}
    <header className="editor-header"><button className="icon-text-button" onClick={() => navigate(returnTo)}><ArrowLeft size={17} />返回</button><div className="document-title"><label className="title-field"><span># 标题</span><input value={title} onChange={event => { setTitle(event.target.value); markEdited() }} placeholder="输入笔记标题" aria-label="笔记标题" /></label><div className="document-meta"><div className="location-selectors"><AnimeSelect value={locationNotebook} onChange={event => changeLocationNotebook(event.target.value)} aria-label="选择笔记本">{notebookOptions.map(item => <option key={item} value={item}>{item}</option>)}<option value="__new__">＋ 新建笔记本…</option></AnimeSelect>{locationNotebook === '__new__' && <input value={newNotebook} onChange={event => setNewNotebook(event.target.value)} placeholder="新笔记本名称" aria-label="新笔记本名称" />}<span>/</span><AnimeSelect value={locationCategory} onChange={event => { setLocationCategory(event.target.value); setLocationError('') }} aria-label="选择分类">{categoryOptions.map(item => <option key={item} value={item}>{item}</option>)}<option value="__new__">＋ 新建分类…</option></AnimeSelect>{locationCategory === '__new__' && <input value={newCategory} onChange={event => setNewCategory(event.target.value)} placeholder="新分类名称" aria-label="新分类名称" />}<button className="location-apply" disabled={!locationChanged || locationWorking} onClick={() => setLocationConfirmOpen(true)}><Check size={12} />应用位置</button></div>{tags.map(tag => <button type="button" className="editable-tag" key={tag} onClick={() => removeTag(tag)} title="点击移除标签">#{tag} ×</button>)}<input className="tag-input" value={newTag} onChange={event => setNewTag(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addTag() } }} onBlur={addTag} placeholder="+ 标签" aria-label="添加标签" /><small>{diskIssue || (desktop ? '正文、标题与标签自动保存' : '浏览器预览不会保存')}</small></div></div><div className="editor-head-actions"><span className={`save-state ${saveState}`} title={diskIssue || undefined}>{saveState === 'disk-error' ? <FileWarning size={14} /> : <Save size={14} />}{saveText}</span><button className="secondary-button compact" onClick={openCoverPanel} disabled={!desktop}>封面</button><div className="editor-more"><button className="icon-button" aria-label="更多" aria-expanded={moreOpen} onClick={() => setMoreOpen(value => !value)}><MoreHorizontal size={18} /></button>{moreOpen && <div className="editor-more-menu"><button onClick={() => void persist(currentVersion.current)}><Save size={14} />立即保存</button><button onClick={() => void copyText(content)}><Copy size={14} />复制 Markdown 正文</button><button onClick={() => void copyText(relativePath)}><Link size={14} />复制笔记路径</button><button onClick={() => void duplicateNote()}><Copy size={14} />创建笔记副本</button><button className="danger" onClick={() => { setMoreOpen(false); setDeleteOpen(true) }}><Trash2 size={14} />移到回收站</button></div>}</div></div></header>
    <div className="editor-toolbar"><div className="format-tools">
      <button {...formatButton(() => formatWrap('**'))} title="粗体 Ctrl+B" aria-label="粗体"><Bold size={16} /></button>
      <button {...formatButton(() => formatWrap('*'))} title="斜体 Ctrl+I" aria-label="斜体"><Italic size={16} /></button>
      <button {...formatButton(() => formatWrap('~~'))} title="删除线 Ctrl+Shift+X" aria-label="删除线"><Strikethrough size={16} /></button><span className="tool-divider" />
      <button {...formatButton(() => formatPrefix('## '))} title="二级标题 Ctrl+Alt+2"><Heading2 size={16} /></button>
      <button {...formatButton(() => formatPrefix('> '))} title="引用 Ctrl+Shift+." aria-label="引用"><Quote size={16} /></button>
      <button {...formatButton(() => formatWrap('`'))} title="行内代码 Ctrl+Alt+C" aria-label="行内代码"><Code2 size={16} /></button>
      <button {...formatButton(() => formatWrap('[', '](https://)', '链接文字'))} title="链接 Ctrl+K" aria-label="链接"><Link size={16} /></button>
      <button onClick={chooseImage} disabled={!desktop || attachingImage} title="插入本地图片" aria-label="插入本地图片">{attachingImage ? <LoaderCircle className="spin" size={16} /> : <Image size={16} />}</button>
      <div className="format-more"><button onMouseDown={event => { event.preventDefault(); rememberSelection(); setFormatMenuOpen(value => !value) }} aria-expanded={formatMenuOpen} title="更多 Markdown 格式"><MoreHorizontal size={16} /></button>{formatMenuOpen && <div className="format-menu">
        <button {...formatButton(() => formatPrefix('# '))}><Heading1 size={14} />一级标题</button><button {...formatButton(() => formatPrefix('### '))}><Heading3 size={14} />三级标题</button>
        <button {...formatButton(() => formatPrefix('- '))}><List size={14} />无序列表</button><button {...formatButton(() => formatPrefix('1. '))}><ListOrdered size={14} />有序列表</button><button {...formatButton(() => formatPrefix('- [ ] '))}><ListChecks size={14} />任务列表</button>
        <button {...formatButton(() => formatBlock('```\n代码\n```'))}><Code2 size={14} />代码块</button><button {...formatButton(() => formatBlock('---'))}>— 分隔线</button><button {...formatButton(() => formatBlock('| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |'))}><Table2 size={14} />表格</button>
      </div>}</div>{imageError && <span className="toolbar-error" title={imageError}>图片插入失败</span>}
    </div><div className="editor-view-tools"><div className="segmented"><button className={mode === 'edit' ? 'active' : ''} onClick={() => setMode('edit')}><PanelLeft size={15} />编辑</button><button className={mode === 'split' ? 'active' : ''} onClick={() => setMode('split')}>分栏</button><button className={mode === 'preview' ? 'active' : ''} onClick={() => setMode('preview')}><Eye size={15} />预览</button></div><button className={`icon-button ${focus ? 'active' : ''}`} onClick={() => setFocus(value => !value)} aria-label="专注模式"><Maximize2 size={16} /></button></div></div>
    {findOpen && <div className="editor-findbar"><Search size={15} /><input ref={findInputRef} value={findQuery} onChange={event => setFindQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); stepFind(event.shiftKey ? -1 : 1) } if (event.key === 'Escape') { event.preventDefault(); setFindOpen(false) } }} placeholder="查找当前笔记…" aria-label="查找当前笔记" /><span>{findMatches.length ? `${Math.min(findIndex + 1, findMatches.length)} / ${findMatches.length}` : '0 / 0'}</span><button className={findCaseSensitive ? 'active' : ''} onClick={() => setFindCaseSensitive(value => !value)} title="区分大小写" aria-label="区分大小写"><CaseSensitive size={17} /></button><button onClick={() => stepFind(-1)} disabled={!findMatches.length} aria-label="上一个匹配"><ArrowUp size={16} /></button><button onClick={() => stepFind(1)} disabled={!findMatches.length} aria-label="下一个匹配"><ArrowDown size={16} /></button><button onClick={() => setFindOpen(false)} aria-label="关闭查找"><X size={16} /></button></div>}
    <div ref={workspaceRef} className={`editor-workspace mode-${mode}`} style={mode === 'split' ? { gridTemplateColumns: `${splitPercent}% 6px minmax(0, 1fr)` } : undefined}>{mode !== 'preview' && <section ref={sourcePaneRef} className="source-pane"><div className="pane-label">Markdown</div>{floatingBar && <div className="v3-editor-selection-bar" role="toolbar" aria-label="快捷排版" style={{ top: floatingBar.top, left: floatingBar.left }}><button {...formatButton(() => applyFloatingFormat(() => formatWrap('**')))} title="粗体"><Bold size={14} /></button><button {...formatButton(() => applyFloatingFormat(() => formatWrap('*')))} title="斜体"><Italic size={14} /></button><button {...formatButton(() => applyFloatingFormat(() => formatWrap('~~')))} title="删除线"><Strikethrough size={14} /></button><button {...formatButton(() => applyFloatingFormat(() => formatWrap('`')))} title="行内代码"><Code2 size={14} /></button><button {...formatButton(() => applyFloatingFormat(() => formatPrefix('> ')))} title="引用"><Quote size={14} /></button><button {...formatButton(() => applyFloatingFormat(() => formatWrap('[', '](https://)', '链接文字')))} title="链接"><Link size={14} /></button></div>}<textarea ref={textareaRef} value={content} onChange={event => { editorSelection.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; updateContent(event.target.value); setFloatingBar(null) }} onSelect={rememberSelection} onMouseUp={event => { rememberSelection(); syncFloatingBar({ clientX: event.clientX, clientY: event.clientY }) }} onKeyUp={event => { rememberSelection(); if (event.key === 'Escape') { setFloatingBar(null); return } if (event.shiftKey) syncFloatingBar() }} onKeyDown={event => { if (event.key === 'Escape') setFloatingBar(null) }} onScroll={() => setFloatingBar(null)} onBlur={() => window.setTimeout(() => setFloatingBar(null), 120)} onClick={event => { rememberSelection(); const area = event.currentTarget; if (area.selectionStart === area.selectionEnd) setFloatingBar(null) }} onPaste={pasteImage} spellCheck={false} /></section>}{mode === 'split' && <div className="editor-resizer" role="separator" aria-label="调整编辑与预览宽度" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(splitPercent)} tabIndex={0} onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) dragSplit(event) }} onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }} onPointerCancel={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); setSplitPercent(current => Math.max(25, Math.min(75, current + (event.key === 'ArrowLeft' ? -2 : 2)))) } }}><i /></div>}{mode !== 'edit' && <section ref={previewPaneRef} className="preview-pane"><div className="pane-label">实时预览</div><article ref={previewArticleRef} className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ img: ({ src, alt }) => <img src={imageSource(src)} alt={alt || ''} /> }}>{content}</ReactMarkdown></article></section>}</div>
    <footer className="editor-status"><span>{relativePath}</span><div><span>UTF-8</span><span>Markdown</span><span>{content.length} 字符</span></div></footer>
    {externalConflict && <OverlayPortal lockScroll><div className="external-conflict-backdrop"><section className="external-conflict-modal" role="alertdialog" aria-modal="true" aria-label="外部修改冲突"><span className="external-conflict-icon"><FileWarning size={23} /></span><p>External edit conflict</p><h2>检测到外部修改</h2><div className="external-conflict-copy">这篇笔记的 <code>note.md</code> 已被其他程序修改，而 Pretend's Note 中还有尚未保存的内容。选择处理方式前，自动保存已暂停。</div><div className="external-conflict-time">外部文件修改时间：{new Date(externalConflict.modifiedAt).toLocaleString('zh-CN')}</div>{conflictError && <p className="scene-error">{conflictError}</p>}<footer><button className="primary-button" onClick={() => void resolveExternalConflict('keep')} disabled={conflictWorking}>{conflictWorking ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}保留当前版本</button><button className="danger-outline-button" onClick={() => void resolveExternalConflict('load')} disabled={conflictWorking}><RotateCcw size={16} />载入外部版本</button><button className="secondary-button recommended-copy" onClick={() => void resolveExternalConflict('copy')} disabled={conflictWorking}><Copy size={16} /><span>当前内容另存副本<small>保存在同一笔记本与分类</small></span></button></footer></section></div></OverlayPortal>}
    {coverOpen && <OverlayPortal lockScroll><div className="cover-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !coverWorking) closeCoverPanel() }}><section className="cover-modal" role="dialog" aria-modal="true" aria-label="调整笔记封面"><header><div><p>Cover crop</p><h2>调整笔记封面</h2></div><button className="icon-button" onClick={() => closeCoverPanel()} aria-label="关闭" disabled={coverWorking}><X size={17} /></button></header>{coverPath ? <div className={`cover-crop-stage ${hasManualCover ? 'draggable' : ''}`} onPointerDown={event => { if (!hasManualCover) return; dragStart.current = { x: event.clientX, y: event.clientY, focusX: coverFocusX, focusY: coverFocusY }; event.currentTarget.setPointerCapture(event.pointerId) }} onPointerMove={dragCover} onPointerUp={event => { dragStart.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }} onPointerCancel={event => { dragStart.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}><img src={convertFileSrc(coverPath)} alt="封面裁切预览" style={{ objectPosition: `${coverFocusX}% ${coverFocusY}%`, transform: `scale(${coverZoom})`, transformOrigin: `${coverFocusX}% ${coverFocusY}%` }} /><span>{hasManualCover ? '拖动图片调整焦点' : '当前为 Markdown 首图自动封面'}</span></div> : <div className="cover-empty"><ImagePlus size={30} /><p>还没有可用封面</p></div>}<div className="cover-controls"><label><span>缩放 {coverZoom.toFixed(2)}×</span><input type="range" min="1" max="2" step="0.01" value={coverZoom} disabled={!hasManualCover} onChange={event => setCoverZoom(Number(event.target.value))} /></label><div className="cover-position"><span>焦点 X {Math.round(coverFocusX)}%</span><span>Y {Math.round(coverFocusY)}%</span></div></div>{coverError && <p className="cover-error">{coverError}</p>}<footer><button className="secondary-button" onClick={chooseCover} disabled={coverWorking}><ImagePlus size={16} />{hasManualCover ? '更换图片' : '选择本地封面'}</button>{hasManualCover && <><button className="secondary-button" onClick={() => { setCoverFocusX(50); setCoverFocusY(50); setCoverZoom(1) }} disabled={coverWorking}><RotateCcw size={15} />重置位置</button><button className="danger-button" onClick={removeCover} disabled={coverWorking}><Trash2 size={15} />移除手动封面</button><button className="primary-button" onClick={saveCoverCrop} disabled={coverWorking}>{coverWorking ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}保存裁切</button></>}</footer></section></div></OverlayPortal>}
    {locationConfirmOpen && <OverlayPortal lockScroll><div className="confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !locationWorking) cancelLocationChange() }}><section className="location-confirm" role="alertdialog" aria-modal="true" aria-label="确认移动笔记目录"><p>Move note</p><h2>确认修改笔记位置？</h2><div className="location-change"><span>{notebook} / {category}</span><strong>→</strong><span>{targetNotebook} / {targetCategory}</span></div><p className="confirm-copy">确认后会把整篇笔记目录与附件移动到新位置。Markdown 内的相对图片不会受影响，但外部工具保存的旧绝对路径可能失效。</p>{locationError && <p className="cover-error">{locationError}</p>}<footer><button className="secondary-button" onClick={cancelLocationChange} disabled={locationWorking}>取消</button><button className="primary-button" onClick={confirmLocationMove} disabled={locationWorking}>{locationWorking ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}确认移动</button></footer></section></div></OverlayPortal>}
  </div>
}
