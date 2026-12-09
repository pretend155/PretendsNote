import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { open, save as saveDialog } from '@tauri-apps/plugin-dialog'
import { toPng } from 'html-to-image'
import { useNavigate, useParams } from 'react-router-dom'
import {
  addEdge,
  Background,
  BackgroundVariant,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath, getNodesBounds, getViewportForBounds,
  Handle,
  MarkerType,
  MiniMap,
  NodeResizer,
  NodeToolbar,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type Viewport,
} from '@xyflow/react'
import dagre from '@dagrejs/dagre'
import {
  AlignHorizontalDistributeCenter, ArrowLeft, BookOpen, Boxes, Check, Copy, Download, FileText, Focus, Heart, History, ImagePlus, LayoutGrid,
  EyeOff, Link2, ListTree, LoaderCircle, Maximize2, Minimize2, Network, PanelRightClose, PanelRightOpen, Plus, Redo2, Search, Sparkles, Trash2, Undo2, Unlink, X,
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useLibrary } from '../library'
import {
  countLinkedNotes, demoKnowledgeMap, knowledgeMapSearch, parseKnowledgeMapStrict, selectionAsMarkdown,
  type KnowledgeColor, type KnowledgeEdgeData, type KnowledgeMapDocument, type KnowledgeMapState, type KnowledgeNodeData,
} from '../knowledgeMaps'
import { CroppedImage, ImageCropDialog, type CropValues } from '../components/ImageCropDialog'

type EditorNodeData = KnowledgeNodeData & { group?: boolean }
type InspectorTab = 'content' | 'relations' | 'style'
type SnapshotSummary = { id: string; reason: string; createdAt: number }

const colorLabels: Record<KnowledgeColor, string> = { rose: '樱桃粉', violet: '淡藤紫', blue: '冷雾蓝', gold: '蜂蜜金' }
const relationOptions = ['包含', '前置', '因果', '依赖', '对比', '延伸', '保障', '自定义']

const nodeImageSource = (data: EditorNodeData) => {
  const value = data.imageAbsolutePath || data.imagePath || ''
  return !value || value.startsWith('data:') || value.startsWith('http') || value.startsWith('blob:') || value.startsWith('/') ? value : convertFileSrc(value)
}

const KnowledgeNode = memo(function KnowledgeNode({ id, data, selected }: NodeProps<Node<EditorNodeData>>) {
  const flow = useReactFlow<Node<EditorNodeData>, Edge<KnowledgeEdgeData>>()
  const expanded = data.displayMode === 'long'
  function setExpanded(next: boolean) {
    const current = flow.getNode(id)
    flow.updateNode(id, {
      style: next
        ? { ...current?.style, width: Math.max(Number(current?.measured?.width) || Number(current?.style?.width) || 230, 390), height: Math.max(Number(current?.measured?.height) || Number(current?.style?.height) || 118, 320) }
        : { ...current?.style, width: 230, height: undefined },
      data: { ...data, displayMode: next ? 'long' : 'compact' },
    })
  }
  return <article className={`atlas-node atlas-node-${data.color} ${data.displayMode === 'long' ? 'is-long' : ''} ${selected ? 'selected' : ''}`}>
    <NodeToolbar className="atlas-node-toolbar" isVisible={selected} position={Position.Top} offset={10}>
      <span>已选择</span><span>拖动四周连接点建立关系</span>
    </NodeToolbar>
    <NodeResizer isVisible={selected && data.displayMode === 'long'} minWidth={280} minHeight={180} />
    <Handle type="target" position={Position.Left} />
    <Handle type="source" position={Position.Right} />
    <p>{expanded ? 'EXPANDED KNOWLEDGE' : 'KNOWLEDGE'}<span>{data.noteIds.length > 0 && <><BookOpen size={11} />{data.noteIds.length}</>}<button className="atlas-node-expand nodrag" title={expanded ? '收起正文' : '展开正文'} onClick={event => { event.stopPropagation(); setExpanded(!expanded) }}>{expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}</button></span></p>
    <h3>{data.title || '未命名知识'}</h3>
    {expanded ? <><div className="atlas-node-reading-tools nodrag"><button onClick={() => flow.updateNodeData(id, { contentScale: Math.max(80, (data.contentScale || 100) - 10) })}>A−</button><span>{data.contentScale || 100}%</span><button onClick={() => flow.updateNodeData(id, { contentScale: Math.min(160, (data.contentScale || 100) + 10) })}>A＋</button></div><div className="atlas-node-markdown nowheel nodrag" style={{ fontSize: `${(data.contentScale || 100) / 10}px` }}><ReactMarkdown remarkPlugins={[remarkGfm]}>{data.body || data.summary || '请在右侧写下详细内容。'}</ReactMarkdown></div></> : <span className="atlas-node-summary">{data.summary || '添加一句简短摘要。'}</span>}
  </article>
})

const PhotoNode = memo(function PhotoNode({ data, selected }: NodeProps<Node<EditorNodeData>>) {
  const source = nodeImageSource(data)
  return <figure className={`atlas-photo-node atlas-node-${data.color} ${selected ? 'selected' : ''}`}>
    <NodeResizer isVisible={selected} minWidth={220} minHeight={170} keepAspectRatio />
    <Handle type="target" position={Position.Left} /><Handle type="source" position={Position.Right} />
    <div>{source ? <CroppedImage src={source} alt={data.title || '照片节点'} value={{ focusX: data.imageFocusX ?? 50, focusY: data.imageFocusY ?? 50, zoom: data.imageZoom ?? 1 }} /> : <ImagePlus size={30} />}</div>
    <figcaption><strong>{data.title || '照片记录'}</strong>{(data.caption || data.summary) && <span>{data.caption || data.summary}</span>}</figcaption>
  </figure>
})

const GroupNode = memo(function GroupNode({ data, selected }: NodeProps<Node<EditorNodeData>>) {
  return <section className={`atlas-group atlas-group-${data.color} ${selected ? 'selected' : ''}`}>
    <NodeResizer isVisible={selected} minWidth={320} minHeight={220} />
    <header><Boxes size={14} /><strong>{data.title || '知识分组'}</strong><span>拖入节点以整理章节</span></header>
  </section>
})

function KnowledgeEdge(props: EdgeProps<Edge<KnowledgeEdgeData>>) {
  const [path, labelX, labelY] = getBezierPath(props)
  const dashed = props.data?.lineStyle === 'dashed'
  return <>
    <BaseEdge id={props.id} path={path} markerStart={props.data?.direction === 'both' ? props.markerStart : undefined} markerEnd={props.data?.direction === 'none' ? undefined : props.markerEnd} style={{ strokeDasharray: dashed ? '7 6' : undefined, strokeWidth: props.selected ? 2.5 : 1.8 }} />
    {props.data?.label && <EdgeLabelRenderer><span className="atlas-edge-label" style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }}>{props.data.label}</span></EdgeLabelRenderer>}
  </>
}

const nodeTypes = { knowledge: KnowledgeNode, photo: PhotoNode, knowledgeGroup: GroupNode }
const edgeTypes = { knowledge: KnowledgeEdge }

function MapEditor() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { notes, desktop, previewLocalImage } = useLibrary()
  const flow = useReactFlow<Node<EditorNodeData>, Edge<KnowledgeEdgeData>>()
  const [document, setDocument] = useState<KnowledgeMapDocument | null>(null)
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<EditorNodeData>>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge<KnowledgeEdgeData>>([])
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 })
  const [saveState, setSaveState] = useState<'loading' | 'saved' | 'saving' | 'error'>('loading')
  const [error, setError] = useState('')
  const [tab, setTab] = useState<InspectorTab>('content')
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [notePicker, setNotePicker] = useState(false)
  const [noteSearch, setNoteSearch] = useState('')
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [exportOpen, setExportOpen] = useState(false)
  const [photoCrop, setPhotoCrop] = useState<{ nodeId: string | null; sourcePath: string; preview: string; value: CropValues } | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [versions, setVersions] = useState<SnapshotSummary[]>([])
  const [versionsBusy, setVersionsBusy] = useState(false)
  const initialized = useRef(false)
  const saveTimer = useRef<number | null>(null)
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve())
  const saveRevision = useRef(0)
  const dirty = useRef(false)
  const skipNextAutosave = useRef(true)
  const sessionSnapshotCreated = useRef(false)
  const flushRef = useRef<() => Promise<void>>(async () => undefined)
  const history = useRef<{ nodes: Node<EditorNodeData>[]; edges: Edge<KnowledgeEdgeData>[] }[]>([])
  const future = useRef<{ nodes: Node<EditorNodeData>[]; edges: Edge<KnowledgeEdgeData>[] }[]>([])

  useEffect(() => {
    initialized.current = false
    skipNextAutosave.current = true
    sessionSnapshotCreated.current = false
    dirty.current = false
    history.current = []
    future.current = []
    setSaveState('loading')
    setError('')
    if (!desktop) {
      const parsed = demoKnowledgeMap()
      const now = Date.now()
      setDocument({ id: 'preview', title: 'RabbitMQ 消息可靠性', description: '生产、投递、消费与异常兜底的知识链路', favorite: true, nodeCount: parsed.nodes.length, noteCount: 0, createdAt: now, updatedAt: now, deletedAt: null, coverPath: null, coverFocusX: 50, coverFocusY: 50, coverZoom: 1, documentJson: JSON.stringify(parsed) })
      setNodes(parsed.nodes.map(node => ({ ...node, style: { ...node.style, width: 230, height: undefined }, data: { ...node.data, displayMode: 'compact' as const } })) as Node<EditorNodeData>[]); setEdges(parsed.edges); setViewport(parsed.viewport); initialized.current = true; setSaveState('saved')
      return
    }
    invoke<KnowledgeMapDocument>('get_knowledge_map', { id }).then(value => {
      const parsed = parseKnowledgeMapStrict(value.documentJson)
      setDocument(value)
      setNodes(parsed.nodes.map(node => ({ ...node, style: node.data.displayMode === 'long' ? { ...node.style, width: 230, height: undefined } : node.style, data: { ...node.data, displayMode: 'compact' as const } })) as Node<EditorNodeData>[])
      setEdges(parsed.edges)
      setViewport(parsed.viewport)
      initialized.current = true
      setSaveState('saved')
    }).catch(reason => { setError(String(reason)); setSaveState('error') })
  }, [desktop, id, setEdges, setNodes])

  const snapshot = useCallback(() => {
    history.current.push({ nodes: structuredClone(nodes), edges: structuredClone(edges) })
    if (history.current.length > 50) history.current.shift()
    future.current = []
  }, [edges, nodes])

  const persist = useCallback(async () => {
    if (!document || !initialized.current) return
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    if (!desktop) { dirty.current = false; setSaveState('saved'); return }
    const revision = saveRevision.current
    setSaveState('saving')
    const cleanNodeData = (data: EditorNodeData) => {
      const { imageAbsolutePath: _imageAbsolutePath, ...stored } = data
      return stored
    }
    try {
      const cleanNodes = nodes.map(({ selected: _selected, dragging: _dragging, ...node }) => node.data.group
        ? { ...node, data: cleanNodeData(node.data) }
        : ({ ...node, style: node.data.displayMode === 'long' ? { ...node.style, width: 230, height: undefined } : node.style, data: { ...cleanNodeData(node.data), displayMode: 'compact' as const } }))
      const cleanEdges = edges.map(({ selected: _selected, ...edge }) => edge)
      const state: KnowledgeMapState = { version: 1, nodes: cleanNodes as Node<KnowledgeNodeData>[], edges: cleanEdges, groups: [], viewport }
      const noteCount = countLinkedNotes(cleanNodes.filter(node => !node.data.group) as Node<KnowledgeNodeData>[])
      const request = () => invoke<KnowledgeMapDocument>('save_knowledge_map', { input: {
        id: document.id, title: document.title, description: document.description, favorite: document.favorite,
        nodeCount: cleanNodes.filter(node => !node.data.group).length, noteCount, documentJson: JSON.stringify(state),
      } })
      const queued = saveQueue.current.catch(() => undefined).then(request)
      saveQueue.current = queued
      await queued
      if (revision === saveRevision.current) { dirty.current = false; setSaveState('saved') }
    } catch (reason) { setError(String(reason)); setSaveState('error') }
  }, [desktop, document, edges, nodes, viewport])

  useEffect(() => { flushRef.current = persist }, [persist])

  useEffect(() => {
    if (!initialized.current || !document) return
    if (skipNextAutosave.current) { skipNextAutosave.current = false; return }
    dirty.current = true
    saveRevision.current += 1
    setSaveState('saving')
    if (desktop && !sessionSnapshotCreated.current) {
      sessionSnapshotCreated.current = true
      void invoke('snapshot_knowledge_map', { id: document.id, reason: '本次编辑前自动备份' }).catch(() => undefined)
    }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => void persist(), 650)
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [nodes, edges, viewport, document?.title, document?.description, document?.favorite, persist])

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (dirty.current && initialized.current) void flushRef.current()
  }, [])

  const selectedNodes = useMemo(() => nodes.filter(node => node.selected), [nodes])
  const selected = selectedNodes.length === 1 ? selectedNodes[0] : null
  const selectedEdge = edges.find(edge => edge.selected) || null
  const noteTitleById = useMemo(() => Object.fromEntries(notes.map(note => [note.id, note.title])), [notes])
  const results = useMemo(() => knowledgeMapSearch(search, nodes.filter(node => !node.data.group) as Node<KnowledgeNodeData>[], edges, noteTitleById), [edges, nodes, noteTitleById, search])

  const updateSelected = useCallback((patch: Partial<EditorNodeData>) => {
    if (!selected) return
    setNodes(items => items.map(node => node.id === selected.id ? { ...node, data: { ...node.data, ...patch } } : node))
  }, [selected, setNodes])

  function setSelectedMode(mode: 'compact' | 'long') {
    if (!selected) return
    snapshot()
    setNodes(items => items.map(node => node.id === selected.id ? {
      ...node,
      style: mode === 'long' ? { ...node.style, width: Math.max(Number(node.measured?.width) || Number(node.style?.width) || 230, 390), height: Math.max(Number(node.measured?.height) || Number(node.style?.height) || 118, 320) } : { ...node.style, width: 230, height: undefined },
      data: { ...node.data, displayMode: mode },
    } : node))
  }

  function addKnowledge(mode: 'compact' | 'long') {
    snapshot()
    const point = flow.screenToFlowPosition({ x: window.innerWidth * .53, y: window.innerHeight * .48 })
    const node: Node<EditorNodeData> = {
      id: crypto.randomUUID(), type: 'knowledge', position: point,
      style: mode === 'long' ? { width: 350, height: 230 } : undefined,
      data: { title: mode === 'long' ? '长正文知识' : '新知识', summary: '', body: '', displayMode: mode, color: mode === 'long' ? 'violet' : 'rose', noteIds: [], collapsed: false },
    }
    setNodes(items => [...items.map(item => ({ ...item, selected: false })), { ...node, selected: true }])
  }

  function addRelativeKnowledge(kind: 'child' | 'sibling') {
    if (!selected || selected.data.group) return
    snapshot()
    const id = crypto.randomUUID()
    const incoming = edges.find(edge => edge.target === selected.id)
    const source = kind === 'child' ? selected.id : incoming?.source
    const node: Node<EditorNodeData> = {
      id, type: 'knowledge', parentId: selected.parentId, expandParent: selected.parentId ? true : undefined,
      position: kind === 'child' ? { x: selected.position.x + 300, y: selected.position.y } : { x: selected.position.x, y: selected.position.y + 160 },
      data: { kind: 'knowledge', title: kind === 'child' ? '子知识点' : '同级知识点', summary: '', body: '', displayMode: 'compact', color: selected.data.color, noteIds: [], collapsed: false }, selected: true,
    }
    setNodes(items => [...items.map(item => ({ ...item, selected: false })), node])
    if (source) setEdges(items => addEdge({ id: crypto.randomUUID(), source, target: id, type: 'knowledge', markerEnd: { type: MarkerType.ArrowClosed }, data: { label: '', relationType: '自定义', direction: 'forward', lineStyle: 'solid' } }, items))
  }

  async function choosePhoto(nodeId: string | null = null) {
    if (!desktop) return
    const source = await open({ multiple: false, directory: false, title: nodeId ? '更换照片节点图片' : '创建照片节点', filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] })
    if (typeof source !== 'string') return
    try {
      setPhotoCrop({ nodeId, sourcePath: source, preview: await previewLocalImage(source), value: { focusX: 50, focusY: 50, zoom: 1 } })
    } catch (reason) { setError(`无法读取图片：${String(reason)}`) }
  }

  async function savePhoto(value: CropValues) {
    if (!photoCrop || !document) return
    setError('')
    try {
      const nodeId = photoCrop.nodeId || crypto.randomUUID()
      const image = await invoke<{ relativePath: string; absolutePath: string }>('import_knowledge_map_node_image', { mapId: document.id, nodeId, sourcePath: photoCrop.sourcePath })
      snapshot()
      if (photoCrop.nodeId) {
        setNodes(items => items.map(node => node.id === nodeId ? { ...node, data: { ...node.data, imagePath: image.relativePath, imageAbsolutePath: image.absolutePath, imageFocusX: value.focusX, imageFocusY: value.focusY, imageZoom: value.zoom } } : node))
      } else {
        const point = flow.screenToFlowPosition({ x: window.innerWidth * .53, y: window.innerHeight * .48 })
        setNodes(items => [...items.map(item => ({ ...item, selected: false })), {
          id: nodeId, type: 'photo', position: point, selected: true, style: { width: 300, height: 270 },
          data: { kind: 'photo', title: '照片记录', summary: '', caption: '', body: '', displayMode: 'compact', color: 'rose', noteIds: [], collapsed: false, imagePath: image.relativePath, imageAbsolutePath: image.absolutePath, imageFocusX: value.focusX, imageFocusY: value.focusY, imageZoom: value.zoom },
        }])
      }
      setPhotoCrop(null)
    } catch (reason) { setError(`照片节点创建失败：${String(reason)}`) }
  }

  function addGroup() {
    snapshot()
    const groupId = crypto.randomUUID()
    const candidates = selectedNodes.filter(node => !node.data.group && !node.parentId)
    if (candidates.length) {
      const minX = Math.min(...candidates.map(node => node.position.x))
      const minY = Math.min(...candidates.map(node => node.position.y))
      const maxX = Math.max(...candidates.map(node => node.position.x + (node.measured?.width || Number(node.style?.width) || 230)))
      const maxY = Math.max(...candidates.map(node => node.position.y + (node.measured?.height || Number(node.style?.height) || 125)))
      const group = { id: groupId, type: 'knowledgeGroup', position: { x: minX - 34, y: minY - 58 }, style: { width: Math.max(360, maxX - minX + 68), height: Math.max(250, maxY - minY + 92), zIndex: -1 }, data: { title: '新知识分组', summary: '', body: '', displayMode: 'compact' as const, color: 'violet' as const, noteIds: [], collapsed: false, group: true } }
      setNodes(items => [group, ...items.map(node => candidates.some(item => item.id === node.id) ? { ...node, parentId: groupId, extent: undefined, expandParent: true, position: { x: node.position.x - minX + 34, y: node.position.y - minY + 58 } } : node)] as Node<EditorNodeData>[])
    } else {
      const point = flow.screenToFlowPosition({ x: window.innerWidth * .47, y: window.innerHeight * .4 })
      setNodes(items => [{ id: groupId, type: 'knowledgeGroup', position: point, style: { width: 480, height: 330, zIndex: -1 }, data: { title: '新知识分组', summary: '', body: '', displayMode: 'compact', color: 'violet', noteIds: [], collapsed: false, group: true } }, ...items])
    }
  }

  function finishNodeDrag(dragged: Node<EditorNodeData>) {
    if (dragged.data.group) return
    setNodes(items => {
      const live = items.find(item => item.id === dragged.id)
      if (!live) return items
      const absolute = flow.getInternalNode(dragged.id)?.internals.positionAbsolute || dragged.position
      const width = dragged.measured?.width || Number(dragged.style?.width) || 230
      const height = dragged.measured?.height || Number(dragged.style?.height) || 118
      const target = items.filter(item => item.data.group && item.id !== dragged.id).find(group => {
        const groupAbsolute = flow.getInternalNode(group.id)?.internals.positionAbsolute || group.position
        const groupWidth = group.measured?.width || Number(group.style?.width) || 480
        const groupHeight = group.measured?.height || Number(group.style?.height) || 330
        const centerX = absolute.x + width / 2, centerY = absolute.y + height / 2
        return centerX > groupAbsolute.x && centerX < groupAbsolute.x + groupWidth && centerY > groupAbsolute.y + 34 && centerY < groupAbsolute.y + groupHeight
      })
      if (target) {
        const groupAbsolute = flow.getInternalNode(target.id)?.internals.positionAbsolute || target.position
        return items.map(item => item.id === dragged.id ? { ...item, parentId: target.id, extent: undefined, expandParent: true, position: { x: absolute.x - groupAbsolute.x, y: absolute.y - groupAbsolute.y } } : item)
      }
      if (live.parentId) return items.map(item => item.id === dragged.id ? { ...item, parentId: undefined, extent: undefined, expandParent: undefined, position: absolute } : item)
      return items
    })
  }

  const connect = useCallback((connection: Connection) => {
    snapshot()
    setEdges(items => addEdge({ ...connection, id: crypto.randomUUID(), type: 'knowledge', markerEnd: { type: MarkerType.ArrowClosed }, data: { label: '', relationType: '自定义', direction: 'forward', lineStyle: 'solid' } }, items))
  }, [setEdges, snapshot])

  function deleteSelection() {
    if (!selectedNodes.length && !selectedEdge) return
    snapshot()
    const ids = new Set(selectedNodes.map(node => node.id))
    setNodes(items => {
      const groupPositions = new Map(items.filter(node => ids.has(node.id) && node.data.group).map(node => [node.id, node.position]))
      return items.filter(node => !ids.has(node.id)).map(node => {
        const groupPosition = node.parentId ? groupPositions.get(node.parentId) : undefined
        if (!groupPosition) return node
        const { parentId: _parentId, extent: _extent, expandParent: _expandParent, ...rest } = node
        return { ...rest, position: { x: node.position.x + groupPosition.x, y: node.position.y + groupPosition.y } }
      })
    })
    setEdges(items => items.filter(edge => edge.id !== selectedEdge?.id && !ids.has(edge.source) && !ids.has(edge.target)))
  }

  function toggleBranch() {
    if (!selected || selected.data.group) return
    snapshot()
    const nextCollapsed = !selected.data.collapsed
    const nextNodes = nodes.map(node => node.id === selected.id ? { ...node, data: { ...node.data, collapsed: nextCollapsed } } : node)
    const hidden = new Set<string>()
    for (const root of nextNodes.filter(node => node.data.collapsed && !node.data.group)) {
      let frontier = [root.id]
      const visited = new Set(frontier)
      while (frontier.length) {
        const following = edges.filter(edge => frontier.includes(edge.source)).map(edge => edge.target).filter(target => !visited.has(target))
        following.forEach(target => { visited.add(target); hidden.add(target) }); frontier = following
      }
    }
    setNodes(nextNodes.map(node => ({ ...node, hidden: hidden.has(node.id) })))
    setEdges(items => items.map(edge => ({ ...edge, hidden: hidden.has(edge.source) || hidden.has(edge.target) })))
  }

  function setEdgeDirection(direction: 'none' | 'forward' | 'both') {
    if (!selectedEdge) return
    snapshot()
    setEdges(items => items.map(edge => edge.id === selectedEdge.id ? {
      ...edge, data: { ...edge.data!, direction },
      markerStart: direction === 'both' ? { type: MarkerType.ArrowClosed } : undefined,
      markerEnd: direction === 'none' ? undefined : { type: MarkerType.ArrowClosed },
    } : edge))
  }

  function undo() {
    const previous = history.current.pop(); if (!previous) return
    future.current.push({ nodes: structuredClone(nodes), edges: structuredClone(edges) })
    setNodes(previous.nodes); setEdges(previous.edges)
  }
  function redo() {
    const next = future.current.pop(); if (!next) return
    history.current.push({ nodes: structuredClone(nodes), edges: structuredClone(edges) })
    setNodes(next.nodes); setEdges(next.edges)
  }

  async function autoLayout(direction: 'LR' | 'TB' = 'LR') {
    snapshot()
    await invoke('snapshot_knowledge_map', { id, reason: '自动整理布局前' }).catch(() => undefined)
    const graph = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}))
    graph.setGraph({ rankdir: direction, ranksep: 100, nodesep: 55, marginx: 50, marginy: 50 })
    const candidates = (selectedNodes.length > 1 ? selectedNodes : nodes.filter(node => !node.data.group)).filter(node => !node.parentId)
    const ids = new Set(candidates.map(node => node.id))
    candidates.forEach(node => graph.setNode(node.id, { width: node.measured?.width || Number(node.style?.width) || (node.data.displayMode === 'long' ? 350 : 230), height: node.measured?.height || Number(node.style?.height) || (node.data.displayMode === 'long' ? 230 : 122) }))
    edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)).forEach(edge => graph.setEdge(edge.source, edge.target))
    dagre.layout(graph)
    setNodes(items => items.map(node => { if (!ids.has(node.id)) return node; const pos = graph.node(node.id); return { ...node, position: { x: pos.x - pos.width / 2, y: pos.y - pos.height / 2 } } }))
    requestAnimationFrame(() => flow.fitView({ nodes: candidates, padding: .25, duration: 450 }))
  }

  async function exportMap(format: 'json' | 'png') {
    if (!document) return
    setExportOpen(false); setError('')
    const extension = format
    const destination = await saveDialog({ defaultPath: `${document.title}.${extension}`, filters: [{ name: format === 'png' ? 'PNG 图片' : '知识地图 JSON', extensions: [extension] }] })
    if (!destination) return
    try {
      if (format === 'json') {
        await persist()
        await invoke('export_knowledge_map_json', { id: document.id, destinationPath: destination })
      } else {
        const canvas = window.document.querySelector<HTMLElement>('.knowledge-canvas .react-flow__viewport')
        const exportNodes = nodes.filter(node => !node.hidden)
        if (!canvas || !exportNodes.length) throw new Error('画布中还没有可导出的节点')
        const bounds = getNodesBounds(exportNodes)
        const width = Math.max(800, Math.ceil(bounds.width + 160))
        const height = Math.max(560, Math.ceil(bounds.height + 160))
        const exportViewport = getViewportForBounds(bounds, width, height, .1, 2, .12)
        const dataUrl = await toPng(canvas, { width, height, backgroundColor: '#fffafd', pixelRatio: 2, cacheBust: true, style: { width: `${width}px`, height: `${height}px`, transform: `translate(${exportViewport.x}px, ${exportViewport.y}px) scale(${exportViewport.zoom})` } })
        await invoke('export_knowledge_map_png', { destinationPath: destination, dataUrl })
      }
    } catch (reason) { setError(`导出失败：${String(reason)}`) }
  }

  async function openHistory() {
    if (!document || !desktop) return
    setVersionsBusy(true); setError('')
    try {
      await persist()
      setVersions(await invoke<SnapshotSummary[]>('list_knowledge_map_snapshots', { id: document.id }))
      setHistoryOpen(true)
    } catch (reason) { setError(`无法读取历史版本：${String(reason)}`) }
    finally { setVersionsBusy(false) }
  }

  async function restoreSnapshot(snapshotId: string) {
    if (!document || !desktop) return
    setVersionsBusy(true); setError('')
    try {
      initialized.current = false
      const value = await invoke<KnowledgeMapDocument>('restore_knowledge_map_snapshot', { mapId: document.id, snapshotId })
      const parsed = parseKnowledgeMapStrict(value.documentJson)
      setDocument(value)
      setNodes(parsed.nodes.map(node => ({ ...node, style: node.data.displayMode === 'long' ? { ...node.style, width: 230, height: undefined } : node.style, data: { ...node.data, displayMode: 'compact' as const } })) as Node<EditorNodeData>[])
      setEdges(parsed.edges)
      setViewport(parsed.viewport)
      history.current = []; future.current = []
      skipNextAutosave.current = true
      sessionSnapshotCreated.current = false
      dirty.current = false
      initialized.current = true
      setSaveState('saved'); setHistoryOpen(false)
      requestAnimationFrame(() => void flow.fitView({ padding: .2, duration: 350 }))
    } catch (reason) {
      initialized.current = true
      setError(`恢复失败：${String(reason)}`); setSaveState('error')
    } finally { setVersionsBusy(false) }
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input,textarea,[contenteditable=true]')) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); return }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return }
      if ((event.ctrlKey || event.metaKey) && event.key === '0') { event.preventDefault(); void flow.fitView({ padding: .2, duration: 350 }); return }
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteSelection(); return }
      if (event.key === 'Tab' && selected && !selected.data.group) { event.preventDefault(); addRelativeKnowledge('child'); return }
      if (event.key === 'Enter' && selected && !selected.data.group) { event.preventDefault(); addRelativeKnowledge('sibling') }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  function focusNode(node: Node<KnowledgeNodeData>) {
    const live = flow.getNode(node.id)
    const position = flow.getInternalNode(node.id)?.internals.positionAbsolute || live?.position || node.position
    flow.setCenter(position.x + 110, position.y + 70, { zoom: 1.15, duration: 420 })
    setNodes(items => items.map(item => ({ ...item, selected: item.id === node.id })))
    setSearchOpen(false); setSearch('')
  }

  const filteredNotes = notes.filter(note => `${note.title} ${note.notebook} ${note.category}`.toLocaleLowerCase('zh-CN').includes(noteSearch.toLocaleLowerCase('zh-CN')))

  if (saveState === 'loading') return <div className="knowledge-loading"><LoaderCircle className="spin" /><span>正在展开知识地图…</span></div>
  if (!document) return <div className="knowledge-loading knowledge-failed"><Network /><span>{error || '地图无法打开'}</span><button onClick={() => navigate('/knowledge-maps')}>返回地图列表</button></div>

  return <div className={`knowledge-editor ${outlineOpen ? '' : 'outline-closed'} ${inspectorOpen ? '' : 'inspector-closed'}`}>
    <header className="knowledge-editor-header">
      <button className="knowledge-back" onClick={() => void persist().then(() => navigate('/knowledge-maps'))}><ArrowLeft size={17} />地图列表</button>
      <div className="knowledge-title-edit"><input value={document.title} maxLength={80} onChange={event => setDocument({ ...document, title: event.target.value })} /><span>{nodes.filter(node => !node.data.group).length} 个知识节点 · {countLinkedNotes(nodes.filter(node => !node.data.group) as Node<KnowledgeNodeData>[])} 篇关联笔记</span></div>
      <button type="button" className={`knowledge-save-state ${saveState}`} disabled={saveState !== 'error'} title={saveState === 'error' ? `${error || '保存失败'}，点击重试` : undefined} onClick={() => void persist()}><i />{saveState === 'saving' ? '正在保存' : saveState === 'error' ? '保存失败 · 重试' : '已自动保存'}</button>
      <button className={document.favorite ? 'active' : ''} title="收藏地图" onClick={() => setDocument({ ...document, favorite: !document.favorite })}><Heart size={17} fill={document.favorite ? 'currentColor' : 'none'} /></button>
      <button onClick={() => setSearchOpen(true)}><Search size={16} />搜索地图</button>
      <button onClick={() => void autoLayout('LR')}><AlignHorizontalDistributeCenter size={16} />整理布局</button>
      <button onClick={() => void openHistory()} disabled={versionsBusy || !desktop}><History size={16} />历史版本</button>
      <div className="knowledge-export"><button onClick={() => setExportOpen(value => !value)}><Download size={16} />导出</button>{exportOpen && <div><button onClick={() => void exportMap('png')}>导出 PNG 图片</button><button onClick={() => void exportMap('json')}>导出完整 JSON</button></div>}</div>
      <button className="knowledge-primary" onClick={() => addKnowledge('compact')}><Plus size={16} />新建节点</button>
    </header>

    <aside className="knowledge-outline">
      <header><div><p>My atlas</p><h2>地图大纲</h2></div><button onClick={() => setOutlineOpen(false)}><PanelRightClose size={16} /></button></header>
      <label><Search size={14} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索节点…" /></label>
      <div>{nodes.filter(node => !node.data.group && (!search || `${node.data.title} ${node.data.summary}`.toLocaleLowerCase('zh-CN').includes(search.toLocaleLowerCase('zh-CN')))).map((node, index) => <button key={node.id} className={node.selected ? 'active' : ''} onClick={() => focusNode(node as Node<KnowledgeNodeData>)}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{node.data.title}</strong><small>{node.data.summary || '暂无摘要'}</small></div>{node.data.noteIds.length > 0 && <i>{node.data.noteIds.length}</i>}</button>)}</div>
      <footer><span>双击画布创建节点</span><span>拖动端点建立关系</span></footer>
    </aside>
    {!outlineOpen && <button className="knowledge-outline-open" onClick={() => setOutlineOpen(true)}><ListTree size={17} /></button>}
    {!inspectorOpen && <button className="knowledge-inspector-open" onClick={() => setInspectorOpen(true)} title="展开属性面板"><PanelRightOpen size={17} /></button>}

    <section className="knowledge-canvas">
      <div className="knowledge-floating-tools" role="toolbar">
        <button className="active"><Sparkles size={15} />选择</button><button onClick={() => addKnowledge('compact')}><Plus size={15} />节点</button><button onClick={() => addKnowledge('long')}><FileText size={15} />长正文</button><button onClick={() => void choosePhoto()}><ImagePlus size={15} />照片</button><button onClick={addGroup}><Boxes size={15} />分组</button><button onClick={() => void autoLayout('LR')}><LayoutGrid size={15} />整理</button><button onClick={() => setSearchOpen(true)}><Search size={15} />搜索</button>
      </div>
      <ReactFlow
        nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connect}
        onNodeDragStart={() => snapshot()} onNodeDragStop={(_event, node) => finishNodeDrag(node)}
        nodeTypes={nodeTypes} edgeTypes={edgeTypes} defaultViewport={viewport} onMoveEnd={(_event, next) => setViewport(next)}
        onDoubleClick={event => { if ((event.target as HTMLElement).classList.contains('react-flow__pane')) addKnowledge('compact') }}
        fitView={!nodes.length} minZoom={.2} maxZoom={2.2} deleteKeyCode={null} multiSelectionKeyCode="Shift" selectionOnDrag panOnScroll
      >
        <Background variant={BackgroundVariant.Dots} gap={23} size={1.25} color="rgba(184,122,154,.28)" />
        <MiniMap className="knowledge-minimap" nodeColor={node => node.data.group ? '#eadfea' : node.data.color === 'blue' ? '#afd5dc' : node.data.color === 'violet' ? '#cbb7db' : '#dd7da3'} maskColor="rgba(255,250,253,.68)" pannable zoomable />
      </ReactFlow>
    </section>

    <aside className="knowledge-inspector">
      <div className="knowledge-inspector-top"><span>节点属性</span><button onClick={() => setInspectorOpen(false)} title="收起属性面板"><PanelRightClose size={16} /></button></div>
      <nav>{(['content','relations','style'] as InspectorTab[]).map(value => <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>{value === 'content' ? '内容' : value === 'relations' ? '关系' : '样式'}</button>)}</nav>
      {selected && !selected.data.group ? <>
        <p>Selected knowledge</p><h2>{selected.data.title || '未命名知识'}</h2>
        {tab === 'content' && <div className="knowledge-inspector-content">
          <label><span>标题</span><input value={selected.data.title} maxLength={80} onFocus={snapshot} onChange={event => updateSelected({ title: event.target.value })} /></label>
          {selected.data.kind === 'photo' ? <>
            <label><span>照片说明</span><textarea value={selected.data.caption || ''} maxLength={180} onFocus={snapshot} onChange={event => updateSelected({ caption: event.target.value, summary: event.target.value })} placeholder="记录照片所表达的知识或来源" /></label>
            <button className="knowledge-photo-replace" onClick={() => void choosePhoto(selected.id)}><ImagePlus size={15} />更换照片并重新裁剪</button>
          </> : <>
            <label><span>简短摘要</span><textarea value={selected.data.summary} maxLength={160} onFocus={snapshot} onChange={event => updateSelected({ summary: event.target.value })} placeholder="用一句话说明这个知识点" /></label>
            <div className="knowledge-mode-switch"><span>节点展示方式</span><div><button className={selected.data.displayMode === 'compact' ? 'active' : ''} onClick={() => setSelectedMode('compact')}>标题＋摘要</button><button className={selected.data.displayMode === 'long' ? 'active' : ''} onClick={() => setSelectedMode('long')}>展开正文</button></div></div>
            {selected.data.displayMode === 'long' && <label><span>Markdown 长正文</span><textarea className="knowledge-long-editor" value={selected.data.body} onFocus={snapshot} onChange={event => updateSelected({ body: event.target.value })} placeholder="记录完整解释、清单或代码思路…" /></label>}
          </>}
          <section className="knowledge-linked-notes"><header><strong>关联整篇笔记</strong><button onClick={() => { snapshot(); setNotePicker(true) }}>管理</button></header>{selected.data.noteIds.length ? selected.data.noteIds.map(noteId => { const note = notes.find(item => item.id === noteId); return <article key={noteId}><BookOpen size={15} /><div><strong>{note?.title || '原笔记已不存在'}</strong><small>{note ? `${note.notebook} · ${note.category}` : '失效关联，可以移除或重新关联'}</small></div>{note && <button onClick={() => void persist().then(() => navigate(`/note/${note.id}`, { state: { returnTo: `/knowledge-map/${id}` } }))}>打开原文</button>}<button title="移除关联" onClick={() => { snapshot(); updateSelected({ noteIds: selected.data.noteIds.filter(value => value !== noteId) }) }}><X size={14} /></button></article> }) : <button className="knowledge-link-empty" onClick={() => { snapshot(); setNotePicker(true) }}><Link2 size={15} />链接一篇笔记</button>}</section>
        </div>}
        {tab === 'relations' && <div className="knowledge-relations-list"><header><span>与当前节点相连</span><div><button onClick={toggleBranch}><EyeOff size={14} />{selected.data.collapsed ? '展开分支' : '折叠分支'}</button><button onClick={() => addKnowledge('compact')}><Plus size={14} />新节点</button></div></header>{edges.filter(edge => edge.source === selected.id || edge.target === selected.id).map(edge => { const otherId = edge.source === selected.id ? edge.target : edge.source; const other = nodes.find(node => node.id === otherId); return <article key={edge.id}><Network size={15} /><div><strong>{other?.data.title || '未知节点'}</strong><input value={edge.data?.label || ''} placeholder="关系名可留空" onFocus={snapshot} onChange={event => setEdges(items => items.map(item => item.id === edge.id ? { ...item, data: { ...item.data!, label: event.target.value } } : item))} /></div><button title="删除关系" onClick={() => { snapshot(); setEdges(items => items.filter(item => item.id !== edge.id)) }}><Unlink size={15} /></button></article> })}{!edges.some(edge => edge.source === selected.id || edge.target === selected.id) && <div className="knowledge-inspector-empty"><Network size={24} /><span>从节点边缘的连接点拖向另一个节点。</span></div>}</div>}
        {tab === 'style' && <div className="knowledge-style-panel"><span>节点颜色</span><div>{(Object.keys(colorLabels) as KnowledgeColor[]).map(color => <button className={`${color} ${selected.data.color === color ? 'active' : ''}`} key={color} onClick={() => { snapshot(); updateSelected({ color }) }}><i />{colorLabels[color]}{selected.data.color === color && <Check size={13} />}</button>)}</div></div>}
        <footer className="knowledge-inspector-actions"><button onClick={() => navigator.clipboard.writeText(selectionAsMarkdown(selectedNodes.filter(node => !node.data.group) as Node<KnowledgeNodeData>[]))}><Copy size={15} />复制为 Markdown</button><button className="danger" onClick={deleteSelection}><Trash2 size={15} />删除节点</button></footer>
      </> : selected?.data.group ? <><p>Selected group</p><h2>{selected.data.title}</h2><label className="knowledge-group-title"><span>分组名称</span><input value={selected.data.title} onFocus={snapshot} onChange={event => updateSelected({ title: event.target.value })} /></label><p className="knowledge-group-help">把节点拖入或拖出分组即可调整归属；删除分组会保留其中节点。</p><footer className="knowledge-inspector-actions"><button className="danger" onClick={deleteSelection}><Trash2 size={15} />删除分组</button></footer></> : selectedEdge ? <>
        <p>Selected relation</p><h2>编辑知识关系</h2><label className="knowledge-group-title"><span>关系名称（可留空）</span><input value={selectedEdge.data?.label || ''} onFocus={snapshot} onChange={event => setEdges(items => items.map(edge => edge.id === selectedEdge.id ? { ...edge, data: { ...edge.data!, label: event.target.value } } : edge))} /></label>
        <label className="knowledge-group-title"><span>关系类型</span><select value={selectedEdge.data?.relationType || '自定义'} onFocus={snapshot} onChange={event => setEdges(items => items.map(edge => edge.id === selectedEdge.id ? { ...edge, data: { ...edge.data!, relationType: event.target.value, label: edge.data?.label || (event.target.value === '自定义' ? '' : event.target.value) } } : edge))}>{relationOptions.map(option => <option key={option}>{option}</option>)}</select></label>
        <div className="knowledge-mode-switch"><span>线条样式</span><div><button className={selectedEdge.data?.lineStyle !== 'dashed' ? 'active' : ''} onClick={() => { snapshot(); setEdges(items => items.map(edge => edge.id === selectedEdge.id ? { ...edge, data: { ...edge.data!, lineStyle: 'solid' } } : edge)) }}>实线</button><button className={selectedEdge.data?.lineStyle === 'dashed' ? 'active' : ''} onClick={() => { snapshot(); setEdges(items => items.map(edge => edge.id === selectedEdge.id ? { ...edge, data: { ...edge.data!, lineStyle: 'dashed' } } : edge)) }}>虚线</button></div></div>
        <div className="knowledge-mode-switch"><span>方向</span><div className="three"><button className={selectedEdge.data?.direction === 'none' ? 'active' : ''} onClick={() => setEdgeDirection('none')}>无方向</button><button className={selectedEdge.data?.direction === 'forward' ? 'active' : ''} onClick={() => setEdgeDirection('forward')}>单向</button><button className={selectedEdge.data?.direction === 'both' ? 'active' : ''} onClick={() => setEdgeDirection('both')}>双向</button></div></div>
        <footer className="knowledge-inspector-actions"><button className="danger" onClick={deleteSelection}><Trash2 size={15} />删除关系</button></footer>
      </> : <div className="knowledge-inspector-empty large"><Focus size={30} /><h2>选择一个知识节点</h2><span>右侧会显示内容、整篇笔记关联、关系和样式。</span><small>提示：双击画布也能快速创建节点。</small></div>}
    </aside>

    <div className="knowledge-history-tools"><button disabled={!history.current.length} onClick={undo} title="撤销 Ctrl+Z"><Undo2 size={15} /></button><button disabled={!future.current.length} onClick={redo} title="重做 Ctrl+Y"><Redo2 size={15} /></button><button onClick={() => void flow.fitView({ padding: .2, duration: 350 })} title="适应视图 Ctrl+0"><Maximize2 size={15} /></button></div>

    {searchOpen && <div className="knowledge-search-popover"><header><Search size={17} /><input autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索节点、正文、笔记标题或关系…" /><button onClick={() => { setSearchOpen(false); setSearch('') }}><X size={16} /></button></header><div>{search ? results.map(node => <button key={node.id} onClick={() => focusNode(node)}><Sparkles size={14} /><div><strong>{node.data.title}</strong><span>{node.data.summary || '长正文知识节点'}</span></div><Focus size={14} /></button>) : <p>输入关键词后，会同时搜索节点内容、关联笔记标题和关系名称。</p>}{search && !results.length && <p>没有找到相关知识。</p>}</div></div>}

    {notePicker && selected && createPortal(<div className="knowledge-dialog-backdrop"><section className="knowledge-note-picker"><header><div><p>Link whole notes</p><h2>关联整篇笔记</h2></div><button onClick={() => { setNotePicker(false); setNoteSearch('') }}><X size={17} /></button></header><label><Search size={16} /><input autoFocus value={noteSearch} onChange={event => setNoteSearch(event.target.value)} placeholder="搜索标题、笔记本或分类…" /></label><div>{filteredNotes.map(note => { const checked = selected.data.noteIds.includes(note.id); return <button key={note.id} className={checked ? 'active' : ''} onClick={() => updateSelected({ noteIds: checked ? selected.data.noteIds.filter(value => value !== note.id) : [...selected.data.noteIds, note.id] })}><span className="knowledge-note-check">{checked && <Check size={14} />}</span><div><strong>{note.title}</strong><small>{note.notebook} · {note.category}</small></div><BookOpen size={15} /></button> })}</div><footer><span>已关联 {selected.data.noteIds.length} 篇</span><button className="knowledge-primary" onClick={() => { setNotePicker(false); setNoteSearch('') }}><Check size={15} />完成</button></footer></section></div>, window.document.body)}
    {photoCrop && <ImageCropDialog image={photoCrop.preview} title={photoCrop.nodeId ? '重新裁剪照片节点' : '创建照片节点'} description="拖动主体并调整缩放，照片会复制到当前笔记库中。" aspectRatio="4 / 3" value={photoCrop.value} onCancel={() => setPhotoCrop(null)} onConfirm={value => void savePhoto(value)} />}
    {historyOpen && createPortal(<div className="knowledge-dialog-backdrop"><section className="knowledge-version-dialog"><header><div><p>Recovery history</p><h2>历史版本</h2><span>恢复前会自动保留当前版本，最多保存 20 份。</span></div><button onClick={() => setHistoryOpen(false)}><X size={17} /></button></header><div>{versions.length ? versions.map(version => <article key={version.id}><History size={17} /><div><strong>{version.reason}</strong><span>{new Date(version.createdAt).toLocaleString('zh-CN')}</span></div><button disabled={versionsBusy} onClick={() => void restoreSnapshot(version.id)}>恢复此版本</button></article>) : <div className="knowledge-version-empty"><History size={28} /><span>还没有可恢复的历史版本。</span></div>}</div><footer><button onClick={() => setHistoryOpen(false)}>关闭</button></footer></section></div>, window.document.body)}
  </div>
}

export function KnowledgeMapEditorPage() {
  return <ReactFlowProvider><MapEditor /></ReactFlowProvider>
}
