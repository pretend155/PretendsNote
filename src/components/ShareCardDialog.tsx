import { useRef, useState } from 'react'
import { Check, Download, Gamepad2, LoaderCircle, Sparkles, Star, X, BookOpen } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import { save as saveDialog } from '@tauri-apps/plugin-dialog'
import { toPng } from 'html-to-image'
import { OverlayPortal } from './OverlayPortal'
import { useLibrary } from '../library'

type CardTheme = 'paper' | 'night' | 'aurora'

export type ShareCardProps =
  | {
      mode: 'galgame'
      title: string
      subtitle?: string
      publisher?: string
      status?: string
      score?: number | null
      playtimeHours?: number | null
      completionDate?: string | null
      coverUrl?: string
      initialExcerpt: string
      nickname: string
      onClose: () => void
    }
  | {
      mode: 'note'
      title: string
      subtitle?: string
      tags?: string[]
      dateText?: string
      coverUrl?: string
      initialExcerpt: string
      nickname: string
      onClose: () => void
    }

const CARD_THEMES: Array<{ id: CardTheme; label: string }> = [
  { id: 'paper', label: '画册浅光' },
  { id: 'night', label: '深夜流光' },
  { id: 'aurora', label: '极光琉璃' },
]

function sanitizeFileName(raw: string) {
  return (raw.trim() || 'share-card').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)
}

export function ShareCardDialog(props: ShareCardProps) {
  const { desktop } = useLibrary()
  const cardRef = useRef<HTMLDivElement>(null)
  const [cardTheme, setCardTheme] = useState<CardTheme>('paper')
  const [excerpt, setExcerpt] = useState(() => props.initialExcerpt.trim())
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [savedPath, setSavedPath] = useState('')

  async function handleExport() {
    if (!cardRef.current || exporting) return
    setExporting(true)
    setError('')
    setSavedPath('')
    try {
      const dataUrl = await toPng(cardRef.current, {
        pixelRatio: 2,
        cacheBust: true,
      })
      const baseName = `${sanitizeFileName(props.title)}-${props.mode === 'galgame' ? '评鉴卡' : '书摘卡'}.png`
      if (desktop) {
        const destination = await saveDialog({
          defaultPath: baseName,
          filters: [{ name: 'PNG 图片', extensions: ['png'] }],
        })
        if (!destination) {
          setExporting(false)
          return
        }
        const saved = await invoke<string>('export_knowledge_map_png', {
          destinationPath: destination,
          dataUrl,
        })
        setSavedPath(saved)
      } else {
        const link = document.createElement('a')
        link.href = dataUrl
        link.download = baseName
        link.click()
        setSavedPath(baseName)
      }
    } catch (reason) {
      setError(`导出失败：${reason instanceof Error ? reason.message : String(reason)}`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <OverlayPortal lockScroll>
      <div
        className="confirm-backdrop v2-share-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !exporting) props.onClose()
        }}
      >
        <section className="v2-share-dialog" role="dialog" aria-modal="true" aria-label="生成精美分享卡片">
          <header className="v2-share-header">
            <div>
              <p>Artbook Share Card</p>
              <h2>{props.mode === 'galgame' ? '导出 Galgame 评鉴卡片' : '导出笔记书摘卡片'}</h2>
            </div>
            <button type="button" className="icon-button" onClick={props.onClose} disabled={exporting} aria-label="关闭">
              <X size={17} />
            </button>
          </header>

          <div className="v2-share-workspace">
            <div className="v2-share-preview-stage">
              <div ref={cardRef} className={`v2-export-card theme-${cardTheme}`}>
                <div className="v2-export-card-glow" aria-hidden="true" />
                {props.coverUrl && (
                  <div className="v2-export-cover">
                    <img src={props.coverUrl} alt="" />
                    <span className="v2-export-cover-fade" />
                  </div>
                )}
                <div className="v2-export-body">
                  <div className="v2-export-kicker">
                    {props.mode === 'galgame' ? <Gamepad2 size={14} /> : <BookOpen size={14} />}
                    <span>{props.mode === 'galgame' ? 'VISUAL NOVEL ARCHIVE' : 'PRIVATE STUDY EXCERPT'}</span>
                  </div>
                  <h3>{props.title}</h3>
                  {props.subtitle && <p className="v2-export-subtitle">{props.subtitle}</p>}

                  {props.mode === 'galgame' ? (
                    <div className="v2-export-badges">
                      {props.status && <span>{props.status}</span>}
                      {props.publisher && <span>{props.publisher}</span>}
                      {props.score !== null && props.score !== undefined && (
                        <span className="score"><Star size={12} fill="currentColor" /> {props.score.toFixed(1)} / 10</span>
                      )}
                      {props.playtimeHours !== null && props.playtimeHours !== undefined && (
                        <span>{props.playtimeHours} 小时</span>
                      )}
                    </div>
                  ) : (
                    <div className="v2-export-badges">
                      {props.dateText && <span>{props.dateText}</span>}
                      {props.tags?.slice(0, 3).map((tag) => (
                        <span key={tag}>#{tag}</span>
                      ))}
                    </div>
                  )}

                  <blockquote className="v2-export-quote">
                    {excerpt || (props.mode === 'galgame' ? '每一次相遇，都值得被写进私人书房。' : '在文字里留下此刻的思考与微光。')}
                  </blockquote>

                  <footer className="v2-export-footer">
                    <span><Sparkles size={12} /> {props.nickname} · Pretend's Note</span>
                    {props.mode === 'galgame' && props.completionDate && <time>通关 {props.completionDate}</time>}
                  </footer>
                </div>
              </div>
            </div>

            <aside className="v2-share-controls">
              <div className="v2-share-control-group">
                <label>卡片风格</label>
                <div className="v2-share-theme-pills">
                  {CARD_THEMES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cardTheme === item.id ? 'active' : ''}
                      onClick={() => setCardTheme(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="v2-share-control-group">
                <label htmlFor="v2-share-excerpt">卡片摘录文字（可自由编辑）</label>
                <textarea
                  id="v2-share-excerpt"
                  rows={6}
                  maxLength={320}
                  value={excerpt}
                  onChange={(event) => setExcerpt(event.target.value)}
                  placeholder="写下想展示在卡片上的一段感想或金句…"
                />
                <small>{excerpt.length} / 320</small>
              </div>

              {error && <p className="scene-error">{error}</p>}
              {savedPath && (
                <p className="v2-share-success">
                  <Check size={14} /> 已保存：{savedPath}
                </p>
              )}

              <div className="v2-share-actions">
                <button type="button" className="secondary-button" onClick={props.onClose} disabled={exporting}>
                  关闭
                </button>
                <button type="button" className="primary-button" onClick={() => void handleExport()} disabled={exporting}>
                  {exporting ? <LoaderCircle className="spin" size={15} /> : <Download size={15} />}
                  {exporting ? '正在渲染高清图…' : '导出高清 PNG'}
                </button>
              </div>
            </aside>
          </div>
        </section>
      </div>
    </OverlayPortal>
  )
}
