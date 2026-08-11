import { open } from '@tauri-apps/plugin-dialog'
import { BookHeart, Check, FolderOpen, HardDrive, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useLibrary } from '../library'

export function OnboardingPage() {
  const { initializeLibrary } = useLibrary()
  const [selectedPath, setSelectedPath] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  async function chooseFolder() {
    const selected = await open({ directory: true, multiple: false, title: '选择 Pretend\'s Note 资料库保存位置' })
    if (typeof selected === 'string') setSelectedPath(selected)
  }

  async function start() {
    if (!selectedPath) return
    setWorking(true)
    setError('')
    try {
      await initializeLibrary(selectedPath)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      setWorking(false)
    }
  }

  return <main className="onboarding-page">
    <section className="onboarding-card">
      <div className="onboarding-brand"><BookHeart size={22} /> Pretend's Note</div>
      <p className="eyebrow">Welcome to your private library</p>
      <h1>先为笔记找一个家</h1>
      <p className="onboarding-intro">选择一个本地文件夹，我们会在里面创建 <code>PretendsNoteLibrary</code>。Markdown 正文、图片和数据库都留在你选择的位置。</p>
      <div className="onboarding-benefits">
        <span><Check size={15} /> 正文是可直接打开的 Markdown 文件</span>
        <span><Check size={15} /> 支持中文路径与中文标题</span>
        <span><Check size={15} /> 当前阶段不会上传到云端</span>
      </div>
      <button className="folder-picker" onClick={chooseFolder}><FolderOpen size={20} /><span>{selectedPath || '选择资料库的父文件夹'}</span></button>
      <button className="primary-button onboarding-start" disabled={!selectedPath || working} onClick={start}>{working ? <LoaderCircle className="spin" size={17} /> : <HardDrive size={17} />}{working ? '正在初始化…' : '创建资料库并开始'}</button>
      {error && <p className="onboarding-error">初始化失败：{error}</p>}
      <small>应用配置目录只记录这个资料库的位置，不保存笔记正文。</small>
    </section>
  </main>
}
