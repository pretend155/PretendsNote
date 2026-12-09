import {
  AlertTriangle,
  Archive,
  Brush,
  CheckCircle2,
  ChevronRight,
  FileInput,
  FolderInput,
  HardDrive,
  ImagePlus,
  Keyboard,
  LayoutTemplate,
  LoaderCircle,
  Music2,
  Sparkles,
  Cat,
  RotateCcw,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimeSelect } from "../components/AnimeSelect";
import { OverlayPortal } from "../components/OverlayPortal";
import { open } from "@tauri-apps/plugin-dialog";
import { useNavigate } from "react-router-dom";
import { usePreferences } from "../preferences";
import { useLibrary } from "../library";
import type {
  AssistantSettings,
  BackupInspection,
  BackupEstimate,
  BackupReport,
  AutoBackupRun,
  AutoBackupSettings,
  ImportPreview,
  ImportReport,
} from "../types";

type DataWorking =
  | "preview"
  | "import"
  | "backup"
  | "backup-estimate"
  | "restore-check"
  | "restore"
  | "switch"
  | null;

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function SettingsPage() {
  const navigate = useNavigate();
  const {
    reduceMotion,
    setReduceMotion,
    nickname,
    avatar,
    saveProfile,
    assistantSettings,
    assistantSettingsLoaded,
    saveAssistantSettings,
    previewAssistantSettings,
    musicEffects,
    setMusicEffects,
  } = usePreferences();
  const {
    libraryPath,
    desktop,
    organization,
    previewLocalImage,
    previewMarkdownImport,
    importMarkdown,
    estimateBackup,
    exportBackup,
    inspectBackup,
    restoreBackup,
    switchLibrary,
  } = useLibrary();
  const [dataWorking, setDataWorking] = useState<DataWorking>(null);
  const [dataError, setDataError] = useState("");
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [backupReport, setBackupReport] = useState<BackupReport | null>(null);
  const [backupEstimate, setBackupEstimate] = useState<BackupEstimate | null>(null);
  const [includeMusic, setIncludeMusic] = useState(false);
  const [restoreInspection, setRestoreInspection] =
    useState<BackupInspection | null>(null);
  const [restoreDestination, setRestoreDestination] = useState("");
  const [switchCandidate, setSwitchCandidate] = useState("");
  const [targetNotebook, setTargetNotebook] = useState("默认笔记本");
  const [targetCategory, setTargetCategory] = useState("未分类");
  const [profileOpen, setProfileOpen] = useState(false);
  const [draftName, setDraftName] = useState(nickname);
  const [avatarPreview, setAvatarPreview] = useState(avatar);
  const [avatarSource, setAvatarSource] = useState("");
  const [clearAvatar, setClearAvatar] = useState(false);
  const [profileWorking, setProfileWorking] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [autoBackup, setAutoBackup] = useState<AutoBackupSettings | null>(null);
  const [autoBackupWorking, setAutoBackupWorking] = useState(false);
  const [autoBackupMessage, setAutoBackupMessage] = useState("");
  const [assistantDraft, setAssistantDraft] = useState<AssistantSettings>(assistantSettings);
  const [assistantSaving, setAssistantSaving] = useState(false);
  const [assistantMessage, setAssistantMessage] = useState("");
  const assistantHydrated = useRef(false);
  const assistantSaveTimer = useRef<number | null>(null);

  useEffect(() => {
    if (assistantHydrated.current || !assistantSettingsLoaded) return;
    setAssistantDraft(assistantSettings);
    assistantHydrated.current = true;
  }, [assistantSettings, assistantSettingsLoaded]);

  useEffect(() => {
    if (!assistantHydrated.current) return;
    previewAssistantSettings(assistantDraft);
    setAssistantMessage("正在自动保存…");
    if (assistantSaveTimer.current !== null) window.clearTimeout(assistantSaveTimer.current);
    assistantSaveTimer.current = window.setTimeout(async () => {
      setAssistantSaving(true);
      try { await saveAssistantSettings(assistantDraft); setAssistantMessage("已自动保存"); }
      catch (reason) { setAssistantMessage(`自动保存失败：${String(reason)}`); }
      finally { setAssistantSaving(false); }
    }, 550);
    return () => { if (assistantSaveTimer.current !== null) window.clearTimeout(assistantSaveTimer.current); };
  }, [assistantDraft, previewAssistantSettings, saveAssistantSettings]);

  useEffect(() => {
    if (!desktop) return;
    void invoke<AutoBackupSettings>("get_auto_backup_settings").then(setAutoBackup).catch(reason => setAutoBackupMessage(String(reason)));
  }, [desktop]);

  async function chooseAutoBackupDestination() {
    const selected = await open({ multiple: false, directory: true, title: "选择自动备份保存位置" });
    if (typeof selected === "string") setAutoBackup(current => current ? { ...current, destinationPath: selected } : current);
  }

  async function saveAutoBackup() {
    if (!autoBackup || autoBackupWorking) return;
    setAutoBackupWorking(true); setAutoBackupMessage("");
    try { setAutoBackup(await invoke<AutoBackupSettings>("save_auto_backup_settings", { input: autoBackup })); setAutoBackupMessage("自动备份设置已保存"); }
    catch (reason) { setAutoBackupMessage(String(reason)); } finally { setAutoBackupWorking(false); }
  }

  async function runAutoBackupNow() {
    if (!autoBackup || autoBackupWorking) return;
    setAutoBackupWorking(true); setAutoBackupMessage("");
    try {
      const saved = await invoke<AutoBackupSettings>("save_auto_backup_settings", { input: autoBackup });
      const result = await invoke<AutoBackupRun>("run_auto_backup_now");
      setAutoBackup(result.settings || saved);
      setAutoBackupMessage(result.performed ? `备份完成；清理了 ${result.deletedOldBackups.length} 个旧自动备份` : result.reason);
    } catch (reason) { setAutoBackupMessage(String(reason)); } finally { setAutoBackupWorking(false); }
  }

  function openProfileEditor() {
    setDraftName(nickname);
    setAvatarPreview(avatar);
    setAvatarSource("");
    setClearAvatar(false);
    setProfileError("");
    setProfileOpen(true);
  }

  async function chooseAvatar() {
    const source = await open({
      multiple: false,
      directory: false,
      title: "选择个人头像",
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }],
    });
    if (typeof source !== "string") return;
    try {
      setAvatarPreview(await previewLocalImage(source));
      setAvatarSource(source);
      setClearAvatar(false);
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function submitProfile() {
    setProfileWorking(true);
    setProfileError("");
    try {
      await saveProfile(draftName, avatarSource || undefined, clearAvatar);
      setProfileOpen(false);
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setProfileWorking(false);
    }
  }

  async function chooseImportSource(folder: boolean) {
    if (!desktop || dataWorking) return;
    const source = await open({
      multiple: false,
      directory: folder,
      title: folder ? "选择包含 Markdown 的文件夹" : "选择 Markdown 文件",
      filters: folder ? undefined : [{ name: "Markdown", extensions: ["md"] }],
    });
    if (typeof source !== "string") return;
    setDataWorking("preview");
    setDataError("");
    setImportReport(null);
    try {
      const preview = await previewMarkdownImport(source);
      setImportPreview(preview);
      setTargetNotebook(preview.defaultNotebook);
      setTargetCategory("未分类");
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDataWorking(null);
    }
  }

  async function confirmImport() {
    if (!importPreview || dataWorking) return;
    setDataWorking("import");
    setDataError("");
    try {
      setImportReport(
        await importMarkdown(
          importPreview.sourcePath,
          targetNotebook,
          importPreview.sourceKind === "file" ? targetCategory : undefined,
        ),
      );
      setImportPreview(null);
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDataWorking(null);
    }
  }

  async function openBackupDialog() {
    if (!desktop || dataWorking) return;
    setDataWorking("backup-estimate");
    setDataError("");
    setBackupReport(null);
    setIncludeMusic(false);
    try {
      setBackupEstimate(await estimateBackup(false));
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDataWorking(null);
    }
  }

  async function changeBackupMusic(checked: boolean) {
    if (dataWorking) return;
    const previous = includeMusic;
    setIncludeMusic(checked);
    setDataWorking("backup-estimate");
    setDataError("");
    try {
      setBackupEstimate(await estimateBackup(checked));
    } catch (reason) {
      setIncludeMusic(previous);
      setDataError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDataWorking(null);
    }
  }

  async function chooseBackupDestination() {
    if (!desktop || dataWorking || !backupEstimate) return;
    const destination = await open({ multiple: false, directory: true, title: "选择 ZIP 备份保存位置" });
    if (typeof destination !== "string") return;
    setDataWorking("backup");
    setDataError("");
    setBackupReport(null);
    try {
      setBackupReport(await exportBackup(destination, includeMusic));
      setBackupEstimate(null);
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDataWorking(null);
    }
  }

  async function chooseRestoreBackup() {
    if (!desktop || dataWorking) return;
    const backup = await open({
      multiple: false,
      directory: false,
      title: "选择 Pretend's Note 完整备份",
      filters: [{ name: "ZIP 备份", extensions: ["zip"] }],
    });
    if (typeof backup !== "string") return;
    setDataWorking("restore-check");
    setDataError("");
    setRestoreDestination("");
    try {
      setRestoreInspection(await inspectBackup(backup));
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDataWorking(null);
    }
  }

  async function chooseRestoreDestination() {
    const destination = await open({ multiple: false, directory: true, title: "选择新资料库的父目录" });
    if (typeof destination === "string") setRestoreDestination(destination);
  }

  async function confirmRestore() {
    if (!restoreInspection || !restoreDestination || dataWorking) return;
    setDataWorking("restore");
    setDataError("");
    try {
      await restoreBackup(restoreInspection.path, restoreDestination);
      window.location.reload();
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : String(reason));
      setDataWorking(null);
    }
  }

  async function chooseExistingLibrary() {
    if (!desktop || dataWorking) return;
    const selected = await open({
      multiple: false,
      directory: true,
      title: "选择已有的 Pretend's Note 资料库",
    });
    if (typeof selected !== "string") return;
    setDataError("");
    setSwitchCandidate(selected);
  }

  async function confirmLibrarySwitch() {
    if (!switchCandidate || dataWorking) return;
    setDataWorking("switch");
    setDataError("");
    try {
      await switchLibrary(switchCandidate);
      window.location.reload();
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : String(reason));
      setDataWorking(null);
    }
  }

  const notebookOptions = Array.from(
    new Set([...organization.notebooks.map((item) => item.name), targetNotebook]),
  ).filter(Boolean);
  const categoryOptions = Array.from(
    new Set([
      "未分类",
      ...(organization.notebooks.find((item) => item.name === targetNotebook)?.categories.map((item) => item.name) || []),
      targetCategory,
    ]),
  ).filter(Boolean);

  return (
    <div className="settings-page settings-hub-page">
      <header className="page-heading settings-hub-heading"><div><p>Preferences</p><h1>设置</h1><span>整理这间私人书房的身份、光线与数据。</span></div></header>

      <section className="settings-entry-grid">
        <article className="profile-setting-card">
          <div className={`profile-setting-avatar ${avatar ? "has-image" : ""}`}>
            {avatar ? <img src={avatar} alt="当前头像" /> : nickname.slice(0, 1).toLocaleUpperCase()}
          </div>
          <div><p>Personal profile</p><h2>{nickname}</h2><span>私人书房</span></div>
          <button className="secondary-button" onClick={openProfileEditor}><UserRound size={15} />编辑资料</button>
        </article>
        <article className="diy-background-entry" onClick={() => navigate("/settings/backgrounds")}>
          <div className="diy-swatches"><i /><i /><i /><i /></div>
          <div><p>DIY Background</p><h2>外观与背景</h2><span>分别布置首页、打卡、Galgame 与书架。</span></div>
          <button aria-label="进入外观与背景"><Brush size={16} /><ChevronRight size={16} /></button>
        </article>
        <article className="shortcut-settings-entry" onClick={() => navigate("/settings/shortcuts")}>
          <div className="shortcut-entry-keys"><kbd>Ctrl</kbd><b>＋</b><kbd>P</kbd></div>
          <div><p>Keyboard atlas</p><h2>快捷键</h2><span>快速打开、命令面板与编辑器操作。</span></div>
          <button aria-label="进入快捷键设置"><Keyboard size={16} /><ChevronRight size={16} /></button>
        </article>
      </section>

      <section className={`music-effects-settings ${musicEffects.enabled ? "" : "is-off"}`}>
        <header><span className="music-effects-settings-icon"><Sparkles size={21} /></span><div><p className="setting-label">Local listening glow</p><h2>局部氛围动效</h2><span>只在唱片、播放键和当前歌词附近响应，不遮挡背景与内容。</span></div><label className="music-effects-master"><span>{musicEffects.enabled ? "已开启" : "已关闭"}</span><input type="checkbox" checked={musicEffects.enabled} onChange={(event) => setMusicEffects({ ...musicEffects, enabled: event.target.checked })} /></label></header>
        <div className="music-effects-control-grid">
          <label><div><strong>黑胶呼吸光</strong><span>只沿唱片边缘轻轻明灭，不再扩散到画面。</span></div><input type="checkbox" checked={musicEffects.vinylGlow} disabled={!musicEffects.enabled} onChange={(event) => setMusicEffects({ ...musicEffects, vinylGlow: event.target.checked })} /></label>
          <label><div><strong>歌词进度光</strong><span>用一条短流光提示当前歌词的播放进度。</span></div><input type="checkbox" checked={musicEffects.lyricGlow} disabled={!musicEffects.enabled} onChange={(event) => setMusicEffects({ ...musicEffects, lyricGlow: event.target.checked })} /></label>
          <label><div><strong>播放键心跳</strong><span>播放时让中央按钮保持低频、柔和的呼吸。</span></div><input type="checkbox" checked={musicEffects.playPulse} disabled={!musicEffects.enabled} onChange={(event) => setMusicEffects({ ...musicEffects, playPulse: event.target.checked })} /></label>
        </div>
        {reduceMotion && <p className="music-effects-motion-note">当前已开启“减少动态效果”，音乐室仅保留静态高光，不运行呼吸和唱片动画。</p>}
      </section>

      <section className="library-location"><HardDrive size={18} /><div><strong>当前资料库</strong><span>{desktop ? libraryPath : "浏览器视觉预览（未连接本地资料库）"}</span></div><button className="secondary-button compact" disabled={!desktop || Boolean(dataWorking)} onClick={() => void chooseExistingLibrary()}><FolderInput size={14} />切换已有资料库</button></section>

      {autoBackup && <section className="auto-backup-settings"><header><div><p className="setting-label">Automatic backup</p><h2>自动备份与滚动保留</h2><span>笔记、Galgame 完整档案与图片始终备份；音乐可单独选择。新备份校验成功后才清理旧自动备份。</span></div><label className="auto-backup-toggle"><span>{autoBackup.enabled ? "已启用" : "未启用"}</span><input type="checkbox" checked={autoBackup.enabled} onChange={event => setAutoBackup({ ...autoBackup, enabled: event.target.checked })} /></label></header><div className="auto-backup-grid"><label><span>备份频率</span><AnimeSelect value={autoBackup.frequency} onChange={event => setAutoBackup({ ...autoBackup, frequency: event.target.value as "daily" | "weekly" })}><option value="daily">每天检查一次</option><option value="weekly">每周检查一次</option></AnimeSelect></label><label><span>保留最近</span><AnimeSelect value={autoBackup.keepCount} onChange={event => setAutoBackup({ ...autoBackup, keepCount: Number(event.target.value) })}>{[3,5,7,10,20,50].map(count => <option value={count} key={count}>{count} 份</option>)}</AnimeSelect></label><label className="auto-backup-path"><span>保存位置</span><div><input readOnly value={autoBackup.destinationPath} placeholder="请选择资料库之外的文件夹" /><button className="secondary-button compact" onClick={() => void chooseAutoBackupDestination()}><FolderInput size={14} />选择</button></div></label><label className="auto-backup-music"><input type="checkbox" checked={autoBackup.includeMusic} onChange={event => setAutoBackup({ ...autoBackup, includeMusic: event.target.checked })} /><span><strong>包含本地音乐</strong><small>Galgame 无需勾选，始终完整包含</small></span></label></div><footer><div>{autoBackup.lastSuccessAt ? `上次成功：${new Date(autoBackup.lastSuccessAt).toLocaleString("zh-CN")}` : "还没有自动备份记录"}{autoBackupMessage && <small>{autoBackupMessage}</small>}</div><button className="secondary-button" disabled={autoBackupWorking || !autoBackup.destinationPath} onClick={() => void runAutoBackupNow()}>{autoBackupWorking && <LoaderCircle className="spin" size={14} />}立即备份</button><button className="primary-button" disabled={autoBackupWorking} onClick={() => void saveAutoBackup()}>保存设置</button></footer></section>}

      <section className="data-tools-settings">
        <header><p className="setting-label">数据与创作工具</p><h2>把旧纸页带进来，也为整间书房留一份副本</h2><span>导入先预检；恢复只创建新资料库，不覆盖当前资料。</span></header>
        <div className="data-tool-grid">
          <article><i><LayoutTemplate size={19} /></i><p>Templates</p><h3>笔记模板</h3><span>管理内置纸样和自定义 Markdown 模板。</span><button className="secondary-button compact" onClick={() => navigate("/templates")}><LayoutTemplate size={15} />管理模板</button></article>
          <article><i><FileInput size={19} /></i><p>Import</p><h3>导入 Markdown</h3><span>导入单篇笔记，或保留目录结构批量迁入。</span><footer><button className="secondary-button compact" disabled={!desktop || Boolean(dataWorking)} onClick={() => void chooseImportSource(false)}><FileInput size={14} />导入文件</button><button className="secondary-button compact" disabled={!desktop || Boolean(dataWorking)} onClick={() => void chooseImportSource(true)}><FolderInput size={14} />导入文件夹</button></footer></article>
          <article><i><Archive size={19} /></i><p>Backup & restore</p><h3>完整 ZIP 备份</h3><span>笔记与 Galgame 始终完整包含；也可明确带上本地音乐。</span><footer><button className="primary-button compact" disabled={!desktop || Boolean(dataWorking)} onClick={() => void openBackupDialog()}>{dataWorking === "backup-estimate" ? <LoaderCircle className="spin" size={14} /> : <Archive size={14} />}导出备份</button><button className="secondary-button compact" disabled={!desktop || Boolean(dataWorking)} onClick={() => void chooseRestoreBackup()}>{dataWorking === "restore-check" ? <LoaderCircle className="spin" size={14} /> : <RotateCcw size={14} />}从备份恢复</button></footer></article>
        </div>
        {!desktop && <p className="data-tool-notice">浏览器视觉预览不会读取、导入、备份或恢复本地文件。</p>}
        {dataError && !restoreInspection && !switchCandidate && <p className="data-tool-error"><AlertTriangle size={14} />{dataError}</p>}
        {backupReport && <div className="backup-success"><CheckCircle2 size={17} /><div><strong>完整备份已生成</strong><span>{backupReport.path}</span><small>{backupReport.fileCount} 个文件 · {formatBytes(backupReport.sizeBytes)} · {backupReport.musicIncluded ? "包含本地音乐" : "轻量备份，不含音乐"}</small></div></div>}
      </section>

      <section className="assistant-settings-panel">
        <header><div className="assistant-settings-icon"><Cat size={22} /></div><div><p className="setting-label">Live2D mascot</p><h2>看板娘设置</h2><span>调整 NOIR 的位置、台词与视线反馈；模型和配置完全保存在本地。</span></div><label className="assistant-master-toggle"><span>{assistantDraft.enabled ? "已启用" : "未启用"}</span><input type="checkbox" checked={assistantDraft.enabled} onChange={event => setAssistantDraft({ ...assistantDraft, enabled: event.target.checked })} /></label></header>
        <div className="assistant-setting-grid">
          <label><span>初始位置</span><AnimeSelect value={assistantDraft.side} onChange={event => setAssistantDraft({ ...assistantDraft, side: event.target.value as "left" | "right", placement: "docked", positionX: null, positionY: null })}><option value="left">左下角侧栏</option><option value="right">右下角</option></AnimeSelect></label>
          <label><span>摆放方式</span><AnimeSelect value={assistantDraft.mode} onChange={event => setAssistantDraft({ ...assistantDraft, mode: event.target.value as "fixed" | "draggable" })}><option value="draggable">直接拖动角色</option><option value="fixed">固定在初始位置</option></AnimeSelect></label>
          <label><span>角色尺寸</span><AnimeSelect value={assistantDraft.size} onChange={event => setAssistantDraft({ ...assistantDraft, size: event.target.value as "small" | "medium" | "large", placement: "docked", positionX: null, positionY: null })}><option value="small">小</option><option value="medium">中</option><option value="large">大</option></AnimeSelect></label>
          <label><span>气泡时长</span><AnimeSelect value={assistantDraft.bubbleDuration} onChange={event => setAssistantDraft({ ...assistantDraft, bubbleDuration: Number(event.target.value) })}><option value={3000}>3 秒</option><option value={4500}>4.5 秒</option><option value={6000}>6 秒</option><option value={8000}>8 秒</option></AnimeSelect></label>
        </div>
        <div className="assistant-tracking-grid">
          <label><span>眼球跟随强度<strong>{assistantDraft.eyeTrackingStrength}%</strong></span><input type="range" min="0" max="100" value={assistantDraft.eyeTrackingStrength} onChange={event => setAssistantDraft({ ...assistantDraft, eyeTrackingStrength: Number(event.target.value) })} /></label>
          <label><span>头部转动强度<strong>{assistantDraft.headTrackingStrength}%</strong></span><input type="range" min="0" max="100" value={assistantDraft.headTrackingStrength} onChange={event => setAssistantDraft({ ...assistantDraft, headTrackingStrength: Number(event.target.value) })} /></label>
          <label><span>跟随平滑度</span><AnimeSelect value={assistantDraft.trackingSmoothing} onChange={event => setAssistantDraft({ ...assistantDraft, trackingSmoothing: event.target.value as AssistantSettings["trackingSmoothing"] })}><option value="soft">柔和</option><option value="standard">标准</option><option value="responsive">灵敏</option></AnimeSelect></label>
        </div>
        <div className="assistant-switch-grid">
          <label><div><strong>鼠标视线跟随</strong><span>眼睛和头部轻微跟随指针。</span></div><input type="checkbox" checked={assistantDraft.eyeTracking} onChange={event => setAssistantDraft({ ...assistantDraft, eyeTracking: event.target.checked })} /></label>
          <label><div><strong>点击台词</strong><span>点击角色时随机回应并联动表情。</span></div><input type="checkbox" checked={assistantDraft.clickDialog} onChange={event => setAssistantDraft({ ...assistantDraft, clickDialog: event.target.checked })} /></label>
          <label><div><strong>启动台词</strong><span>每次打开软件随机问候一次。</span></div><input type="checkbox" checked={assistantDraft.launchDialog} onChange={event => setAssistantDraft({ ...assistantDraft, launchDialog: event.target.checked })} /></label>
          <label><div><strong>页面台词</strong><span>进入 Galgame 区域时主动问候。</span></div><input type="checkbox" checked={assistantDraft.pageDialog} onChange={event => setAssistantDraft({ ...assistantDraft, pageDialog: event.target.checked })} /></label>
          <label><div><strong>编辑与阅读时休息</strong><span>专注页面只在左边留下“陪读休息”标签。</span></div><input type="checkbox" checked={assistantDraft.autoCollapseInFocus} onChange={event => setAssistantDraft({ ...assistantDraft, autoCollapseInFocus: event.target.checked })} /></label>
          <label><div><strong>记住休息状态</strong><span>下次启动仍保持休息，点击标签再唤醒。</span></div><input type="checkbox" checked={assistantDraft.rememberSleep} onChange={event => setAssistantDraft({ ...assistantDraft, rememberSleep: event.target.checked })} /></label>
        </div>
        <div className="assistant-dialogue-grid">
          {([['launchLines','启动台词'],['touchLines','点击台词'],['galgameLines','Galgame 台词'],['wakeLines','唤醒台词']] as const).map(([key,label]) => <label key={key}><span>{label}<small>每行一条</small></span><textarea rows={4} value={assistantDraft[key].join('\n')} onChange={event => setAssistantDraft({ ...assistantDraft, [key]: event.target.value.split('\n') })} /></label>)}
        </div>
        <footer><div><button className="text-button" onClick={() => setAssistantDraft({ ...assistantDraft, side: "left", placement: "docked", positionX: null, positionY: null, collapsed: false })}>恢复左下角位置</button><a href="https://github.com/LyraVoid/Mizuki" target="_blank" rel="noreferrer">模型来源与许可</a></div><span>{assistantSaving && <LoaderCircle className="spin" size={13} />}{assistantMessage}</span><small className="assistant-live-hint">调整后即时预览</small></footer>
      </section>

      <section className="settings-list"><label><div><strong>减少动态效果</strong><span>关闭卡片位移、逐张淡入与鼠标跟随柔光。</span></div><input type="checkbox" checked={reduceMotion} onChange={(event) => setReduceMotion(event.target.checked)} /></label><label><div><strong>舒适布局</strong><span>使用更大的卡片间距，适合日常浏览。</span></div><input type="checkbox" defaultChecked /></label></section>

      {switchCandidate && <OverlayPortal lockScroll><div className="data-dialog-backdrop" role="presentation"><section className="import-dialog switch-library-dialog" role="dialog" aria-modal="true" aria-labelledby="switch-library-title"><button className="dialog-close" aria-label="关闭" disabled={dataWorking === "switch"} onClick={() => { setSwitchCandidate(""); setDataError(""); }}><X size={18} /></button><p>Library switch</p><header><div><h2 id="switch-library-title">切换已有资料库</h2><span>{switchCandidate}</span></div><div className="restore-format"><HardDrive size={20} /><span>只读校验</span></div></header><div className="library-switch-paths"><article><span>当前资料库</span><strong>{libraryPath}</strong></article><article><span>准备切换到</span><strong>{switchCandidate}</strong></article></div><div className="restore-safety-note"><CheckCircle2 size={16} /><div><strong>确认前不会改动所选文件夹</strong><span>软件会先只读检查资料库结构、SQLite 完整性、版本和核心表；普通文件夹、损坏数据库或更高版本资料库会被拒绝。</span></div></div>{dataError && <p className="data-tool-error"><AlertTriangle size={14} />{dataError}</p>}<footer><span>切换成功后应用会重新载入，新建内容将保存到新的资料库。</span><div><button className="secondary-button" disabled={dataWorking === "switch"} onClick={() => { setSwitchCandidate(""); setDataError(""); }}>取消</button><button className="primary-button" disabled={dataWorking === "switch"} onClick={() => void confirmLibrarySwitch()}>{dataWorking === "switch" && <LoaderCircle className="spin" size={15} />}校验并切换</button></div></footer></section></div></OverlayPortal>}

      {profileOpen && <OverlayPortal lockScroll><div className="confirm-backdrop"><section className="profile-dialog" role="dialog" aria-modal="true" aria-label="编辑个人资料"><button className="dialog-close" onClick={() => setProfileOpen(false)}><X size={17} /></button><p>Personal profile</p><h2>编辑头像和昵称</h2><div className="profile-avatar-editor"><div className="profile-avatar-preview">{avatarPreview ? <img src={avatarPreview} alt="头像预览" /> : (draftName.trim()[0] || "P").toLocaleUpperCase()}</div><div><button className="secondary-button compact" disabled={!desktop || profileWorking} onClick={() => void chooseAvatar()}><ImagePlus size={15} />选择头像</button><button className="secondary-button compact" disabled={!avatarPreview || profileWorking} onClick={() => { setAvatarPreview(""); setAvatarSource(""); setClearAvatar(true); }}><RotateCcw size={14} />恢复默认</button><small>图片会复制到当前资料库，原图不变。</small></div></div><label>昵称<input autoFocus maxLength={32} value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="输入昵称" /></label>{profileError && <p className="scene-error">{profileError}</p>}<footer><button className="secondary-button" onClick={() => setProfileOpen(false)} disabled={profileWorking}>取消</button><button className="primary-button" onClick={() => void submitProfile()} disabled={!desktop || profileWorking || !draftName.trim()}>{profileWorking && <LoaderCircle className="spin" size={15} />}保存资料</button></footer></section></div></OverlayPortal>}

      {importPreview && <OverlayPortal lockScroll><div className="data-dialog-backdrop" role="presentation"><section className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-dialog-title"><button className="dialog-close" aria-label="关闭" disabled={Boolean(dataWorking)} onClick={() => setImportPreview(null)}><X size={18} /></button><p>Import preview</p><header><div><h2 id="import-dialog-title">导入前检查</h2><span>{importPreview.sourcePath}</span></div><div className="import-totals"><strong>{importPreview.noteCount}</strong><span>篇笔记</span><strong>{importPreview.imageCount}</strong><span>张图片</span></div></header><div className="import-targets"><label>目标笔记本<input list="import-notebooks" value={targetNotebook} maxLength={48} onChange={(event) => setTargetNotebook(event.target.value)} /><datalist id="import-notebooks">{notebookOptions.map((item) => <option value={item} key={item} />)}</datalist></label>{importPreview.sourceKind === "file" && <label>目标分类<input list="import-categories" value={targetCategory} maxLength={48} onChange={(event) => setTargetCategory(event.target.value)} /><datalist id="import-categories">{categoryOptions.map((item) => <option value={item} key={item} />)}</datalist></label>}</div><div className="import-preview-list">{importPreview.items.map((item) => <article className={item.error ? "has-error" : ""} key={item.sourcePath}><div><strong>{item.title}</strong><span>{item.relativePath}</span></div><div><i>{importPreview.sourceKind === "file" ? targetCategory : item.category}</i><small>{item.imageCount} 张图片</small></div>{(item.error || item.warnings.length > 0) && <p><AlertTriangle size={13} />{item.error || item.warnings.join("；")}</p>}</article>)}{importPreview.items.length === 0 && <div className="import-empty">所选文件夹中没有找到 Markdown 文件。</div>}</div><footer><span>{importPreview.warningCount > 0 || importPreview.skippedCount > 0 ? `有 ${importPreview.warningCount} 条警告，${importPreview.skippedCount} 篇无法读取` : "检查完成，可以安全导入"}</span><div><button className="secondary-button" disabled={Boolean(dataWorking)} onClick={() => setImportPreview(null)}>取消</button><button className="primary-button" disabled={Boolean(dataWorking) || importPreview.noteCount === 0 || !targetNotebook.trim() || (importPreview.sourceKind === "file" && !targetCategory.trim())} onClick={() => void confirmImport()}>{dataWorking === "import" && <LoaderCircle className="spin" size={15} />}确认导入 {importPreview.noteCount} 篇</button></div></footer></section></div></OverlayPortal>}

      {importReport && <OverlayPortal lockScroll><div className="data-dialog-backdrop" role="presentation"><section className="import-dialog report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-dialog-title"><button className="dialog-close" aria-label="关闭" onClick={() => setImportReport(null)}><X size={18} /></button><p>Import report</p><header><div><h2 id="report-dialog-title">导入完成</h2><span>每一篇笔记的结果都记录在下面。</span></div></header><div className="report-summary"><span className="success">成功 <strong>{importReport.successCount}</strong></span><span>警告 <strong>{importReport.warningCount}</strong></span><span>跳过 <strong>{importReport.skippedCount}</strong></span><span className="failed">失败 <strong>{importReport.failureCount}</strong></span></div><div className="import-preview-list report-list">{importReport.entries.map((entry, index) => <article className={entry.status} key={`${entry.sourcePath}-${index}`}><div><strong>{entry.title}</strong><span>{entry.sourcePath}</span></div><p>{entry.status === "success" ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}{entry.message}</p></article>)}</div><footer><span>源 Markdown 和图片没有被移动或修改。</span><div><button className="secondary-button" onClick={() => setImportReport(null)}>关闭</button><button className="primary-button" disabled={importReport.successCount === 0} onClick={() => navigate("/notes")}>查看全部笔记</button></div></footer></section></div></OverlayPortal>}

      {backupEstimate && <OverlayPortal lockScroll><div className="data-dialog-backdrop" role="presentation"><section className="import-dialog backup-dialog" role="dialog" aria-modal="true" aria-labelledby="backup-dialog-title"><button className="dialog-close" aria-label="关闭" disabled={Boolean(dataWorking)} onClick={() => { setBackupEstimate(null); setDataError(""); }}><X size={18} /></button><p>Backup plan</p><header><div><h2 id="backup-dialog-title">确认完整备份内容</h2><span>先选择备份范围，确认后再选择 ZIP 保存位置。</span></div><div className="backup-plan-stamp"><Archive size={19} /><span>{includeMusic ? "FULL" : "LITE"}</span></div></header><div className="backup-estimate-summary"><article><span>预计文件</span><strong>{backupEstimate.fileCount}</strong><small>包含清单与数据库快照</small></article><article><span>预计体积</span><strong>{formatBytes(backupEstimate.sizeBytes)}</strong><small>ZIP 压缩前估算</small></article><article className={includeMusic ? "music-active" : ""}><span>本地音乐</span><strong>{backupEstimate.musicFileCount} 个文件</strong><small>{formatBytes(backupEstimate.musicSizeBytes)}</small></article></div><label className={`backup-music-option ${includeMusic ? "active" : ""}`}><span className="backup-music-icon"><Music2 size={20} /></span><span><strong>包含本地音乐</strong><small>同时备份歌曲、歌词、歌单和音乐回收区。音频较多时 ZIP 会明显变大。</small></span><input type="checkbox" checked={includeMusic} disabled={Boolean(dataWorking)} onChange={(event) => void changeBackupMusic(event.target.checked)} /></label><div className="restore-safety-note"><CheckCircle2 size={16} /><div><strong>{includeMusic ? "完整音乐资料会进入备份" : "当前为轻量备份"}</strong><span>{includeMusic ? "源歌曲不会被移动；恢复时歌曲与歌单会进入全新的资料库。" : "音乐文件与音乐索引都会排除，恢复后不会出现无法播放的空歌曲。"}</span></div></div>{dataError && <p className="data-tool-error"><AlertTriangle size={14} />{dataError}</p>}<footer><span>导出使用临时文件校验，完成后才生成正式 ZIP。</span><div><button className="secondary-button" disabled={Boolean(dataWorking)} onClick={() => setBackupEstimate(null)}>取消</button><button className="primary-button" disabled={Boolean(dataWorking)} onClick={() => void chooseBackupDestination()}>{dataWorking === "backup-estimate" ? <LoaderCircle className="spin" size={15} /> : <Archive size={15} />}选择位置并导出</button></div></footer></section></div></OverlayPortal>}

      {restoreInspection && <OverlayPortal lockScroll><div className="data-dialog-backdrop" role="presentation"><section className="import-dialog restore-dialog" role="dialog" aria-modal="true" aria-labelledby="restore-dialog-title"><button className="dialog-close" aria-label="关闭" disabled={dataWorking === "restore"} onClick={() => { setRestoreInspection(null); setDataError(""); }}><X size={18} /></button><p>Restore preview</p><header><div><h2 id="restore-dialog-title">恢复完整备份</h2><span>{restoreInspection.path}</span></div><div className="restore-format"><strong>v{restoreInspection.formatVersion}</strong><span>{restoreInspection.musicIncluded ? "包含音乐" : "不含音乐"}</span></div></header><div className="restore-summary"><div><span>创建时间</span><strong>{new Date(restoreInspection.createdAt).toLocaleString()}</strong></div><div><span>应用版本</span><strong>{restoreInspection.applicationVersion}</strong></div><div><span>文件</span><strong>{restoreInspection.fileCount} 个</strong></div><div><span>解压大小</span><strong>{(restoreInspection.uncompressedBytes / 1024 / 1024).toFixed(2)} MB</strong></div></div><div className="restore-areas">{Object.entries(restoreInspection.areaCounts).map(([name, count]) => <span key={name}>{name}<strong>{count}</strong></span>)}</div><div className="restore-safety-note"><CheckCircle2 size={16} /><div><strong>恢复到新资料库 · {restoreInspection.musicIncluded ? "包含本地音乐" : "轻量备份"}</strong><span>当前资料库不会被覆盖。完成后软件将切换到新目录并重新载入。</span></div></div><label className="restore-destination">新资料库的父目录<div><input readOnly value={restoreDestination} placeholder="尚未选择恢复位置" /><button className="secondary-button compact" disabled={dataWorking === "restore"} onClick={() => void chooseRestoreDestination()}><FolderInput size={14} />选择位置</button></div></label>{dataError && <p className="data-tool-error"><AlertTriangle size={14} />{dataError}</p>}<footer><span>ZIP 与当前资料库都不会被移动或修改。</span><div><button className="secondary-button" disabled={dataWorking === "restore"} onClick={() => setRestoreInspection(null)}>取消</button><button className="primary-button" disabled={!restoreDestination || dataWorking === "restore"} onClick={() => void confirmRestore()}>{dataWorking === "restore" && <LoaderCircle className="spin" size={15} />}恢复并切换</button></div></footer></section></div></OverlayPortal>}

      {(dataWorking === "backup" || dataWorking === "restore" || dataWorking === "switch") && <OverlayPortal lockScroll><div className="data-operation-backdrop"><LoaderCircle className="spin" size={26} /><strong>{dataWorking === "backup" ? "正在整理并校验完整备份…" : dataWorking === "restore" ? "正在恢复并检查新资料库…" : "正在校验并切换资料库…"}</strong><span>请不要关闭软件。</span></div></OverlayPortal>}
    </div>
  );
}
