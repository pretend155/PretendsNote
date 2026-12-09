import type { Edge, Node, Viewport } from '@xyflow/react'

export type KnowledgeNodeMode = 'compact' | 'long'
export type KnowledgeColor = 'rose' | 'violet' | 'blue' | 'gold'

export type KnowledgeNodeData = {
  kind?: 'knowledge' | 'photo'
  title: string
  summary: string
  body: string
  displayMode: KnowledgeNodeMode
  color: KnowledgeColor
  noteIds: string[]
  collapsed: boolean
  contentScale?: number
  imagePath?: string
  imageAbsolutePath?: string
  imageFocusX?: number
  imageFocusY?: number
  imageZoom?: number
  caption?: string
  [key: string]: unknown
}

export type KnowledgeEdgeData = {
  label: string
  relationType: string
  direction: 'none' | 'forward' | 'both'
  lineStyle: 'solid' | 'dashed'
  [key: string]: unknown
}

export type KnowledgeGroup = {
  id: string
  title: string
  color: KnowledgeColor
  x: number
  y: number
  width: number
  height: number
  collapsed: boolean
}

export type KnowledgeMapState = {
  version: 1
  nodes: Node<KnowledgeNodeData>[]
  edges: Edge<KnowledgeEdgeData>[]
  groups: KnowledgeGroup[]
  viewport: Viewport
}

export type KnowledgeMapSummary = {
  id: string
  title: string
  description: string
  favorite: boolean
  nodeCount: number
  noteCount: number
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  coverPath: string | null
  coverFocusX: number
  coverFocusY: number
  coverZoom: number
}

export type KnowledgeMapDocument = KnowledgeMapSummary & { documentJson: string }

export const emptyKnowledgeMap = (): KnowledgeMapState => ({
  version: 1,
  nodes: [],
  edges: [],
  groups: [],
  viewport: { x: 0, y: 0, zoom: 1 },
})

export const demoKnowledgeMap = (): KnowledgeMapState => ({
  version: 1,
  nodes: [
    { id: 'reliable', type: 'knowledge', position: { x: 390, y: 240 }, data: { title: '消息可靠性', summary: '从生产到消费的完整保障链路', body: '', displayMode: 'compact', color: 'rose', noteIds: [], collapsed: false } },
    { id: 'publisher', type: 'knowledge', position: { x: 70, y: 90 }, data: { title: '生产者确认', summary: 'Publisher Confirm', body: '', displayMode: 'compact', color: 'violet', noteIds: [], collapsed: false } },
    { id: 'ack', type: 'knowledge', position: { x: 60, y: 370 }, data: { title: '消费者 ACK', summary: '手动确认与重新入队', body: '', displayMode: 'compact', color: 'rose', noteIds: [], collapsed: false } },
    { id: 'dlq', type: 'knowledge', position: { x: 720, y: 210 }, data: { title: '死信队列', summary: '失败消息的兜底路径', body: '', displayMode: 'compact', color: 'violet', noteIds: [], collapsed: false } },
    { id: 'compare', type: 'knowledge', position: { x: 690, y: 430 }, data: { title: 'Kafka 可靠性', summary: '副本、ISR 与 ACK', body: '## 对比结论\n\n从确认机制、持久化和消费语义三个角度进行比较。', displayMode: 'long', color: 'blue', noteIds: [], collapsed: false }, style: { width: 330, height: 205 } },
  ],
  edges: [
    { id: 'e1', source: 'publisher', target: 'reliable', type: 'knowledge', markerEnd: { type: 'arrowclosed' }, data: { label: '包含', relationType: '包含', direction: 'forward', lineStyle: 'solid' } },
    { id: 'e2', source: 'reliable', target: 'ack', type: 'knowledge', markerEnd: { type: 'arrowclosed' }, data: { label: '保障', relationType: '保障', direction: 'forward', lineStyle: 'solid' } },
    { id: 'e3', source: 'reliable', target: 'dlq', type: 'knowledge', markerEnd: { type: 'arrowclosed' }, data: { label: '', relationType: '延伸', direction: 'forward', lineStyle: 'solid' } },
    { id: 'e4', source: 'reliable', target: 'compare', type: 'knowledge', markerEnd: { type: 'arrowclosed' }, data: { label: '对比', relationType: '对比', direction: 'forward', lineStyle: 'dashed' } },
  ], groups: [], viewport: { x: 60, y: 80, zoom: .85 },
})

export function parseKnowledgeMap(value: string): KnowledgeMapState {
  try {
    return parseKnowledgeMapStrict(value)
  } catch {
    return emptyKnowledgeMap()
  }
}

export function parseKnowledgeMapStrict(value: string): KnowledgeMapState {
  const parsed = JSON.parse(value) as Partial<KnowledgeMapState>
  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) throw new Error('地图文件缺少节点或关系数据')
  if (parsed.nodes.some(node => !node || typeof node.id !== 'string' || !node.data || typeof node.position?.x !== 'number' || typeof node.position?.y !== 'number')) throw new Error('地图包含无效节点')
  if (parsed.edges.some(edge => !edge || typeof edge.id !== 'string' || typeof edge.source !== 'string' || typeof edge.target !== 'string')) throw new Error('地图包含无效关系')
  return {
    version: 1,
    nodes: parsed.nodes,
    edges: parsed.edges,
    groups: Array.isArray(parsed.groups) ? parsed.groups : [],
    viewport: parsed.viewport && Number.isFinite(parsed.viewport.zoom)
      ? parsed.viewport
      : { x: 0, y: 0, zoom: 1 },
  }
}

export function countLinkedNotes(nodes: Node<KnowledgeNodeData>[]) {
  return new Set(nodes.flatMap(node => node.data.noteIds || [])).size
}

export function knowledgeMapSearch(
  query: string,
  nodes: Node<KnowledgeNodeData>[],
  edges: Edge<KnowledgeEdgeData>[],
  noteTitles: Record<string, string>,
) {
  const needle = query.trim().toLocaleLowerCase('zh-CN')
  if (!needle) return []
  return nodes.filter(node => {
    const data = node.data
    const text = [data.title, data.summary, data.body, ...(data.noteIds || []).map(id => noteTitles[id] || '')].join('\n').toLocaleLowerCase('zh-CN')
    const connectedLabels = edges.filter(edge => edge.source === node.id || edge.target === node.id).map(edge => edge.data?.label || '').join('\n').toLocaleLowerCase('zh-CN')
    return text.includes(needle) || connectedLabels.includes(needle)
  })
}

export function selectionAsMarkdown(nodes: Node<KnowledgeNodeData>[]) {
  return nodes.map(node => {
    const body = node.data.body.trim()
    return `## ${node.data.title || '未命名知识'}\n\n${body || node.data.summary || ''}`.trim()
  }).join('\n\n')
}
