import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Keyboard, LoaderCircle, RotateCcw, Save } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useLibrary } from '../library'
import { chordFromEvent, DEFAULT_SHORTCUTS, SHORTCUT_DEFINITIONS, validateChord, type ShortcutAction, type ShortcutMap } from '../shortcuts'
import { usePreferences } from '../preferences'

export function ShortcutSettingsPage() {
  const navigate = useNavigate()
  const { desktop } = useLibrary()
  const { shortcuts, saveShortcuts } = usePreferences()
  const [draft, setDraft] = useState<ShortcutMap>(shortcuts)
  const [recording, setRecording] = useState<ShortcutAction | null>(null)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const touched = useRef(false)
  const dirty = useMemo(() => (Object.keys(DEFAULT_SHORTCUTS) as ShortcutAction[]).some(action => draft[action] !== shortcuts[action]), [draft, shortcuts])

  useEffect(() => { if (!touched.current) setDraft(shortcuts) }, [shortcuts])

  useEffect(() => {
    if (!recording) return
    const actionBeingRecorded = recording
    function capture(event: KeyboardEvent) {
      event.preventDefault(); event.stopPropagation()
      if (event.key === 'Escape') { setRecording(null); setError(''); return }
      const chord = chordFromEvent(event)
      if (!chord) return
      const problem = validateChord(chord)
      if (problem) { setError(problem); return }
      const conflict = (Object.entries(draft) as Array<[ShortcutAction, string]>).find(([action, value]) => action !== actionBeingRecorded && value.toLocaleLowerCase() === chord.toLocaleLowerCase())
      if (conflict) {
        const name = SHORTCUT_DEFINITIONS.find(item => item.action === conflict[0])?.name || conflict[0]
        setError(`${chord} 已用于“${name}”，请换一组按键。`)
        return
      }
      touched.current = true
      setDraft(current => ({ ...current, [actionBeingRecorded]: chord }))
      setRecording(null); setError('')
    }
    window.addEventListener('keydown', capture, true)
    return () => window.removeEventListener('keydown', capture, true)
  }, [draft, recording])

  async function submit(next = draft) {
    setWorking(true); setError('')
    try { await saveShortcuts(next); touched.current = false }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setWorking(false) }
  }

  return <div className="shortcut-settings-page">
    <button className="back-link" onClick={() => navigate('/settings')}><ArrowLeft size={16} />返回设置</button>
    <header className="shortcut-settings-heading"><div><p>Keyboard atlas</p><h1>快捷键</h1><span>只在 Pretend's Note 窗口内生效，不占用系统级热键。</span></div><button className="secondary-button" disabled={working || recording !== null} onClick={() => { touched.current = true; setDraft(DEFAULT_SHORTCUTS); setError('') }}><RotateCcw size={15} />恢复全部默认</button></header>
    {!desktop && <div className="shortcut-preview-note"><Keyboard size={16} />浏览器预览只在当前会话中演示按键，不会写入资料库。</div>}
    {(['全局', '编辑器'] as const).map(scope => <section className="shortcut-group" key={scope}><header><span>{scope === '全局' ? 'Global' : 'Editor'}</span><h2>{scope}</h2></header><div>{SHORTCUT_DEFINITIONS.filter(item => item.scope === scope).map(item => <article className={recording === item.action ? 'recording' : ''} key={item.action}><i><Keyboard size={16} /></i><span><strong>{item.name}</strong><small>{item.description}</small></span><button onClick={() => { setRecording(item.action); setError('') }} disabled={working}>{recording === item.action ? '请按下组合键…' : draft[item.action]}</button></article>)}</div></section>)}
    {error && <p className="shortcut-error"><AlertTriangle size={14} />{error}</p>}
    <footer className="shortcut-savebar"><span>{dirty ? '快捷键有尚未保存的修改' : '快捷键已与资料库同步'}</span><button className="primary-button" disabled={!dirty || working || recording !== null} onClick={() => void submit()}>{working ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />}保存快捷键</button></footer>
  </div>
}
