import { describe, expect, it } from 'vitest'
import { countLinkedNotes, knowledgeMapSearch, parseKnowledgeMap, parseKnowledgeMapStrict, selectionAsMarkdown, type KnowledgeNodeData } from './knowledgeMaps'
import type { Node } from '@xyflow/react'

const node = (id: string, title: string, noteIds: string[] = []): Node<KnowledgeNodeData> => ({
  id, type: 'knowledge', position: { x: 0, y: 0 }, data: { title, summary: '摘要', body: '', displayMode: 'compact', color: 'rose', noteIds, collapsed: false },
})

describe('knowledge maps', () => {
  it('recovers safely from invalid persisted data', () => {
    expect(parseKnowledgeMap('broken').nodes).toEqual([])
    expect(() => parseKnowledgeMapStrict('broken')).toThrow()
    expect(() => parseKnowledgeMapStrict('{"nodes":{}}')).toThrow('缺少节点或关系数据')
  })
  it('counts each linked note once', () => {
    expect(countLinkedNotes([node('a', 'A', ['1', '2']), node('b', 'B', ['2'])])).toBe(2)
  })
  it('searches node and linked whole-note titles', () => {
    expect(knowledgeMapSearch('RabbitMQ', [node('a', '可靠性', ['n'])], [], { n: 'RabbitMQ 面试' }).map(item => item.id)).toEqual(['a'])
  })
  it('copies selected knowledge as a markdown outline', () => {
    expect(selectionAsMarkdown([node('a', '消息可靠性')])).toContain('## 消息可靠性')
  })
})
