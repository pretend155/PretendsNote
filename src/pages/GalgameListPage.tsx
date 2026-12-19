import { motion } from 'motion/react'
import { useMemo, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowUpRight, Building2, CalendarCheck2, Clock3, Gamepad2, Plus, Search, Star } from 'lucide-react'
import { convertFileSrc } from '@tauri-apps/api/core'
import { useNavigate } from 'react-router-dom'
import { useLibrary } from '../library'
import { CroppedImage } from '../components/ImageCropDialog'
import { usePreferences } from '../preferences'
import { sceneVariables } from '../appearance'
import { AnimeSelect } from '../components/AnimeSelect'
import { CollectionFoil } from '../components/CollectionFoil'
import type { GalgameSummary } from '../types'

const defaultStatuses = ['想玩', '游玩中', '已通关', '已搁置', '已弃坑']

function valueText(value: number | null, suffix: string) {
  return value === null ? '—' : `${Number.isInteger(value) ? value : value.toFixed(1)}${suffix}`
}

function GalgameArchiveCard({ game, index, onOpen }: { game: GalgameSummary; index: number; onOpen: () => void }) {
  const { ambientEffects, reduceMotion } = usePreferences()
  function trackPointer(event: PointerEvent<HTMLButtonElement>) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width - 0.5
    const y = (event.clientY - rect.top) / rect.height - 0.5
    event.currentTarget.style.setProperty('--galgame-shift-x', `${(x * 5).toFixed(2)}px`)
    event.currentTarget.style.setProperty('--galgame-shift-y', `${(y * 4).toFixed(2)}px`)
    event.currentTarget.style.setProperty('--galgame-glow-x', `${((x + 0.5) * 100).toFixed(1)}%`)
    event.currentTarget.style.setProperty('--galgame-glow-y', `${((y + 0.5) * 100).toFixed(1)}%`)
  }

  function resetPointer(event: PointerEvent<HTMLButtonElement>) {
    event.currentTarget.style.removeProperty('--galgame-shift-x')
    event.currentTarget.style.removeProperty('--galgame-shift-y')
    event.currentTarget.style.removeProperty('--galgame-glow-x')
    event.currentTarget.style.removeProperty('--galgame-glow-y')
  }

  return (
    <motion.button
      layout={ambientEffects.enabled && ambientEffects.transitions && !reduceMotion ? "position" : false}
      transition={{ layout: { duration: .25 } }}
      data-game-id={game.id}
      className="galgame-library-card"
      style={{ '--card-order': index } as CSSProperties}
      onClick={onOpen}
      onPointerMove={trackPointer}
      onPointerLeave={resetPointer}
    >
      <div className="galgame-poster">
        <span className="galgame-poster-media">
          {game.coverPath ? (
            <CroppedImage
              loading="lazy"
              src={convertFileSrc(game.coverPath)}
              value={{ focusX: game.coverFocusX, focusY: game.coverFocusY, zoom: game.coverZoom }}
              alt={`${game.name}封面`}
            />
          ) : (
            <span className="galgame-poster-fallback"><Gamepad2 size={28} /><strong>{game.name.slice(0, 2).toUpperCase()}</strong></span>
          )}
        </span>
        <span className="bookmark-status">{game.status}</span>
        <span className="galgame-poster-shade" aria-hidden="true" />
        <span className="galgame-hover-title"><small>Visual archive</small><strong>{game.name}</strong></span>
      </div>
      <div className="galgame-ticket">
        <h2>{game.name}</h2>
        <p>{game.originalName || '尚未填写原名'}</p>
        {game.publisher && <p className="galgame-publisher-line"><Building2 size={12} />{game.publisher}</p>}
        <div className="galgame-stat-stamps">
          <CollectionFoil className="collection-score"><Star size={13} />{valueText(game.score, ' / 10')}</CollectionFoil>
          <span><Clock3 size={13} />{valueText(game.playtimeHours, ' 小时')}</span>
          {game.completionDate && <span><CalendarCheck2 size={13} />{game.completionDate}</span>}
        </div>
        <span className="galgame-open-cue">进入档案 <ArrowUpRight size={14} /></span>
      </div>
    </motion.button>
  )
}

export function GalgameListPage() {
  const navigate = useNavigate()
  const { galgames, desktop } = useLibrary()
  const { galgameBackground, appearance } = usePreferences()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('全部状态')
  const [publisher, setPublisher] = useState('全部出版社')
  const [sortBy, setSortBy] = useState<'updated' | 'completion' | 'start' | 'score'>(() => {
    const saved = localStorage.getItem('pretends-note-galgame-sort')
    return saved === 'completion' || saved === 'start' || saved === 'score' ? saved : 'updated'
  })
  const [sortDirection, setSortDirection] = useState<'desc' | 'asc'>(() => localStorage.getItem('pretends-note-galgame-direction') === 'asc' ? 'asc' : 'desc')
  const statuses = useMemo(() => Array.from(new Set([...defaultStatuses, ...galgames.map(item => item.status)])), [galgames])
  const publishers = useMemo(() => Array.from(new Set(galgames.map(item => item.publisher).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-CN')), [galgames])
  const visible = useMemo(() => galgames.filter(item => {
    const keyword = query.trim().toLocaleLowerCase()
    const matchesName = !keyword || item.name.toLocaleLowerCase().includes(keyword) || item.originalName.toLocaleLowerCase().includes(keyword) || item.publisher.toLocaleLowerCase().includes(keyword)
    return matchesName && (status === '全部状态' || item.status === status) && (publisher === '全部出版社' || item.publisher === publisher)
  }).sort((a, b) => {
    if (sortBy === 'completion') {
      if (!a.completionDate && !b.completionDate) return b.updatedAt - a.updatedAt
      if (!a.completionDate) return 1
      if (!b.completionDate) return -1
      const result = a.completionDate.localeCompare(b.completionDate)
      return result === 0 ? b.updatedAt - a.updatedAt : sortDirection === 'asc' ? result : -result
    }
    if (sortBy === 'start') {
      if (!a.startDate && !b.startDate) return b.updatedAt - a.updatedAt
      if (!a.startDate) return 1
      if (!b.startDate) return -1
      const result = a.startDate.localeCompare(b.startDate)
      return result === 0 ? b.updatedAt - a.updatedAt : sortDirection === 'asc' ? result : -result
    }
    if (sortBy === 'score') {
      if (a.score === null && b.score === null) return b.updatedAt - a.updatedAt
      if (a.score === null) return 1
      if (b.score === null) return -1
      const result = a.score - b.score
      return result === 0 ? b.updatedAt - a.updatedAt : sortDirection === 'asc' ? result : -result
    }
    const result = a.updatedAt - b.updatedAt
    return sortDirection === 'asc' ? result : -result
  }), [galgames, publisher, query, sortBy, sortDirection, status])

  function changeSort(value: 'updated' | 'completion' | 'start' | 'score') {
    setSortBy(value); localStorage.setItem('pretends-note-galgame-sort', value)
  }

  function changeDirection(value: 'desc' | 'asc') {
    setSortDirection(value); localStorage.setItem('pretends-note-galgame-direction', value)
  }

  return <div className={`galgame-library-page ${galgameBackground ? 'scene-background tunable-scene-background' : ''}`} style={galgameBackground ? sceneVariables(galgameBackground, appearance.scenes.galgame) : undefined}>
    {!desktop && <div className="preview-banner">浏览器视觉预览 · 不展示虚构游戏档案</div>}
    <header className="page-heading galgame-library-heading"><div><p>Visual novel archive</p><h1>Galgame 档案 <small>{galgames.length} 部</small></h1></div><button className="primary-button" onClick={() => navigate('/galgame/new')} disabled={!desktop}><Plus size={17} />新建档案</button></header>
    <section className="galgame-filter-panel"><label><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索名称、原名或出版社…" /></label><AnimeSelect value={status} onChange={event => setStatus(event.target.value)} aria-label="按状态筛选"><option>全部状态</option>{statuses.map(item => <option key={item}>{item}</option>)}</AnimeSelect><AnimeSelect value={publisher} onChange={event => setPublisher(event.target.value)} aria-label="按出版社筛选"><option>全部出版社</option>{publishers.map(item => <option key={item}>{item}</option>)}</AnimeSelect><AnimeSelect value={sortBy} onChange={event => changeSort(event.target.value as 'updated' | 'completion' | 'start' | 'score')} aria-label="排序字段"><option value="updated">最近修改</option><option value="completion">通关时间</option><option value="start">开始时间</option><option value="score">评分</option></AnimeSelect><AnimeSelect value={sortDirection} onChange={event => changeDirection(event.target.value as 'desc' | 'asc')} aria-label="排序方向"><option value="desc">降序</option><option value="asc">升序</option></AnimeSelect></section>
    {visible.length ? <section className="galgame-card-grid">{visible.map((game, index) => <GalgameArchiveCard game={game} index={index} key={game.id} onOpen={() => navigate(`/galgame/${game.id}`)} />)}</section> : <section className="galgame-empty"><div className="empty-shelf-mark"><Gamepad2 size={34} /></div><p>{galgames.length ? '没有符合当前筛选的游戏档案' : '这里还没有游戏档案'}</p><span>{galgames.length ? '换一个搜索词或筛选条件试试。' : '从第一部让你想留下记录的作品开始。'}</span>{galgames.length ? <button className="secondary-button" onClick={() => { setQuery(''); setStatus('全部状态'); setPublisher('全部出版社') }}>清除筛选</button> : <button className="primary-button" onClick={() => navigate('/galgame/new')} disabled={!desktop}><Plus size={16} />新建第一份档案</button>}</section>}
  </div>
}
