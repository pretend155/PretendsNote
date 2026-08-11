import { BookOpen } from 'lucide-react'
import { useParams } from 'react-router-dom'

const labels: Record<string, string> = { notebooks: '笔记本', tags: '标签', 'check-in': '学习打卡', trash: '回收站' }
export function PlaceholderPage() {
  const { section = '' } = useParams()
  return <div className="placeholder-page"><BookOpen size={32} /><p>First milestone</p><h1>{labels[section] || '页面'}</h1><span>应用框架已经就绪，这个模块将在核心笔记闭环稳定后接入真实数据。</span></div>
}
