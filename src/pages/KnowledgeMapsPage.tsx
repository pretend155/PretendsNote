import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, Boxes, Clock3, Crop, FileQuestion, GitCompareArrows, Heart, ImagePlus, LayoutTemplate, Network, Pencil, Plus, Search, Sparkles, Stethoscope, Trash2, X } from 'lucide-react'
import type { KnowledgeMapDocument, KnowledgeMapSummary } from '../knowledgeMaps'
import { useLibrary } from '../library'
import { sceneVariables } from '../appearance'
import { usePreferences } from '../preferences'
import { CroppedImage, ImageCropDialog, type CropValues } from '../components/ImageCropDialog'

const templates = [
  { id: 'blank', title: '空白地图', description: '从一个知识节点开始自由组织', icon: Sparkles },
  { id: 'course', title: '课程知识树', description: '按章节、概念和练习逐层展开', icon: BookOpen },
  { id: 'system', title: '技术系统架构', description: '梳理模块、依赖和数据流向', icon: Boxes },
  { id: 'troubleshoot', title: '故障排查流程', description: '从现象、检查路径走到验证结果', icon: Stethoscope },
  { id: 'compare', title: '对比分析', description: '并列比较两种方案的差异与取舍', icon: GitCompareArrows },
]

export function KnowledgeMapsPage() {
  const navigate = useNavigate()
  const { desktop, previewLocalImage } = useLibrary()
  const { knowledgeMapBackground, appearance } = usePreferences()
  const [maps, setMaps] = useState<KnowledgeMapSummary[]>([])
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [template, setTemplate] = useState('blank')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<KnowledgeMapSummary | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [coverCrop, setCoverCrop] = useState<{ sourcePath: string | null; preview: string; value: CropValues } | null>(null)

  const load = () => desktop ? invoke<KnowledgeMapSummary[]>('list_knowledge_maps').then(setMaps).catch(reason => setError(String(reason))) : Promise.resolve(setMaps([{ id: 'preview', title: 'RabbitMQ 消息可靠性', description: '生产、投递、消费与异常兜底的知识链路', favorite: true, nodeCount: 7, noteCount: 5, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null, coverPath: null, coverFocusX: 50, coverFocusY: 50, coverZoom: 1 }]))
  useEffect(() => { void load() }, [])

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('zh-CN')
    return needle ? maps.filter(map => `${map.title} ${map.description}`.toLocaleLowerCase('zh-CN').includes(needle)) : maps
  }, [maps, query])

  async function createMap() {
    if (!title.trim() || busy) return
    setBusy(true); setError('')
    try {
      const created = await invoke<KnowledgeMapDocument>('create_knowledge_map', { input: { title, description, template } })
      navigate(`/knowledge-map/${created.id}`)
    } catch (reason) { setError(String(reason)) } finally { setBusy(false) }
  }

  async function removeMap(id: string) {
    await invoke('move_knowledge_map_to_trash', { id })
    await load()
  }

  function beginEdit(map: KnowledgeMapSummary) {
    setEditing(map); setEditTitle(map.title); setEditDescription(map.description); setError('')
  }

  async function saveMetadata() {
    if (!editing || !editTitle.trim() || busy) return
    setBusy(true); setError('')
    try {
      await invoke('update_knowledge_map_metadata', { id: editing.id, title: editTitle, description: editDescription })
      setEditing(null); await load()
    } catch (reason) { setError(String(reason)) } finally { setBusy(false) }
  }

  async function chooseCover() {
    if (!editing || !desktop) return
    const source = await open({ multiple: false, directory: false, title: '选择知识地图封面', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    if (typeof source !== 'string') return
    try { setCoverCrop({ sourcePath: source, preview: await previewLocalImage(source), value: { focusX: 50, focusY: 50, zoom: 1 } }) }
    catch (reason) { setError(String(reason)) }
  }

  async function saveCover(value: CropValues) {
    if (!editing || !coverCrop) return
    setBusy(true)
    try {
      const command = coverCrop.sourcePath ? 'set_knowledge_map_cover' : 'update_knowledge_map_cover_crop'
      const updated = await invoke<KnowledgeMapDocument>(command, { id: editing.id, sourcePath: coverCrop.sourcePath, ...value })
      setEditing(updated); setCoverCrop(null); await load()
    } catch (reason) { setError(String(reason)) } finally { setBusy(false) }
  }

  async function clearCover() {
    if (!editing) return
    setBusy(true)
    try { const updated = await invoke<KnowledgeMapDocument>('clear_knowledge_map_cover', { id: editing.id }); setEditing(updated); await load() }
    catch (reason) { setError(String(reason)) } finally { setBusy(false) }
  }

  return <div className={`knowledge-home ${knowledgeMapBackground ? 'page-with-background tunable-scene-background' : ''}`} style={knowledgeMapBackground ? sceneVariables(knowledgeMapBackground, appearance.scenes.knowledgeMap) : undefined}>
    <header className="knowledge-home-hero">
      <div><p>Knowledge atlas</p><h1>知识地图</h1><span>把散落在笔记中的理解，连接成可以继续生长的结构。</span></div>
      <button className="knowledge-primary" onClick={() => setCreating(true)}><Plus size={17} />新建地图</button>
    </header>
    <section className="knowledge-home-toolbar">
      <label><Search size={17} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索地图名称或说明…" /></label>
      <span>{maps.length} 张地图 · {maps.reduce((sum, map) => sum + map.nodeCount, 0)} 个知识节点</span>
    </section>
    {error && <p className="knowledge-error">{error}</p>}
    {visible.length ? <section className="knowledge-card-grid">
      {visible.map(map => <article className="knowledge-map-card" key={map.id} onClick={() => navigate(`/knowledge-map/${map.id}`)}>
        <div className={`knowledge-card-preview ${map.coverPath ? 'has-cover' : ''}`} aria-hidden="true">{map.coverPath ? <CroppedImage src={convertFileSrc(map.coverPath)} alt="" value={{ focusX: map.coverFocusX, focusY: map.coverFocusY, zoom: map.coverZoom }} /> : <><i /><i /><i /><svg viewBox="0 0 260 110"><path d="M54 54 C95 54 86 28 126 28 M54 54 C100 54 100 82 151 82 M126 28 C163 28 162 55 205 55" /></svg></>}</div>
        <div className="knowledge-card-copy"><p>{map.favorite ? <><Heart size={12} fill="currentColor" /> FAVORITE ATLAS</> : 'KNOWLEDGE ATLAS'}</p><h2>{map.title}</h2><span>{map.description || '还没有添加地图说明。'}</span></div>
        <footer><span><Network size={14} />{map.nodeCount} 个节点</span><span><BookOpen size={14} />{map.noteCount} 篇笔记</span><span><Clock3 size={14} />{new Date(map.updatedAt).toLocaleDateString('zh-CN')}</span><button onClick={event => { event.stopPropagation(); beginEdit(map) }} title="编辑地图资料"><Pencil size={15} /></button><button onClick={event => { event.stopPropagation(); void removeMap(map.id) }} title="移入回收站"><Trash2 size={15} /></button><ArrowRight size={17} /></footer>
      </article>)}
    </section> : <section className="knowledge-empty"><FileQuestion size={34} /><h2>{query ? '没有符合条件的地图' : '第一张知识地图正等你展开'}</h2><p>{query ? '换一个关键词，或者清空搜索条件。' : '从空白画布开始，也可以使用结构模板。'}</p>{!query && <button className="knowledge-primary" onClick={() => setCreating(true)}><Plus size={16} />创建第一张地图</button>}</section>}

    {creating && createPortal(<div className="knowledge-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setCreating(false) }}><section className="knowledge-create-dialog" role="dialog" aria-modal="true" aria-labelledby="knowledge-create-title">
      <button className="knowledge-dialog-close" onClick={() => setCreating(false)}><X size={18} /></button>
      <p>New atlas</p><h2 id="knowledge-create-title">选择一张起始画布</h2><span>模板只提供结构，不会修改或自动关联你的笔记。</span>
      <div className="knowledge-template-grid">{templates.map(item => { const Icon = item.icon; return <button key={item.id} className={template === item.id ? 'active' : ''} onClick={() => setTemplate(item.id)}><Icon size={20} /><strong>{item.title}</strong><small>{item.description}</small>{template === item.id && <i>已选择</i>}</button> })}</div>
      <label className="knowledge-field"><span>地图名称</span><input autoFocus value={title} maxLength={80} onChange={event => setTitle(event.target.value)} placeholder="例如：RabbitMQ 消息可靠性" /></label>
      <label className="knowledge-field"><span>简短说明</span><textarea value={description} maxLength={240} onChange={event => setDescription(event.target.value)} placeholder="这张地图准备回答什么问题？" /></label>
      {error && <p className="knowledge-error">{error}</p>}
      <footer><button onClick={() => setCreating(false)}>取消</button><button className="knowledge-primary" disabled={!title.trim() || busy} onClick={() => void createMap()}>{busy ? '正在创建…' : <><LayoutTemplate size={16} />进入画布</>}</button></footer>
    </section></div>, document.body)}
    {editing && createPortal(<div className="knowledge-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setEditing(null) }}><section className="knowledge-create-dialog knowledge-edit-dialog" role="dialog" aria-modal="true">
      <button className="knowledge-dialog-close" onClick={() => setEditing(null)}><X size={18} /></button>
      <p>Edit atlas</p><h2>编辑地图资料</h2><span>名称、说明和封面都会显示在地图列表中。</span>
      <div className="knowledge-edit-layout">
        <section className="knowledge-edit-cover-column" aria-label="地图封面设置">
          <div className={`knowledge-edit-cover ${editing.coverPath ? 'has-cover' : ''}`}>{editing.coverPath ? <CroppedImage src={convertFileSrc(editing.coverPath)} alt="地图封面" value={{ focusX: editing.coverFocusX, focusY: editing.coverFocusY, zoom: editing.coverZoom }} /> : <Network size={34} />}</div>
          <div className="knowledge-cover-actions"><button onClick={() => void chooseCover()}><ImagePlus size={15} />{editing.coverPath ? '更换封面' : '设置封面'}</button>{editing.coverPath && <><button onClick={() => setCoverCrop({ sourcePath: null, preview: convertFileSrc(editing.coverPath!), value: { focusX: editing.coverFocusX, focusY: editing.coverFocusY, zoom: editing.coverZoom } })}><Crop size={15} />调整</button><button onClick={() => void clearCover()}><Trash2 size={15} />移除</button></>}</div>
          <small>封面将按照地图卡片的 16:9 比例展示。</small>
        </section>
        <div className="knowledge-edit-fields">
          <label className="knowledge-field"><span>地图名称</span><input value={editTitle} maxLength={80} onChange={event => setEditTitle(event.target.value)} /></label>
          <label className="knowledge-field"><span>简短说明</span><textarea value={editDescription} maxLength={240} onChange={event => setEditDescription(event.target.value)} /></label>
        </div>
      </div>
      {error && <p className="knowledge-error">{error}</p>}
      <footer><button onClick={() => setEditing(null)}>取消</button><button className="knowledge-primary" disabled={!editTitle.trim() || busy} onClick={() => void saveMetadata()}>{busy ? '正在保存…' : '保存资料'}</button></footer>
    </section></div>, document.body)}
    {coverCrop && <ImageCropDialog image={coverCrop.preview} title="裁剪知识地图封面" description="拖动主体并调整缩放，列表卡片会保持 16:9 展示。" aspectRatio="16 / 9" value={coverCrop.value} onCancel={() => setCoverCrop(null)} onConfirm={value => void saveCover(value)} />}
  </div>
}
