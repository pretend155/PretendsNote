import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, Disc3, Eye, FileImage, FileText, Gamepad2, HeartPulse, History, LoaderCircle, Music2, Network, RotateCcw, ScanSearch, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLibrary } from "../library";
import { OverlayPortal } from "../components/OverlayPortal";
import { useMusicPlayer } from "../musicPlayer";
import type { LibraryHealthReport, ResourceCleanupReport, ResourceDeleteReport, ResourceScanReport, TrashedGalgame, TrashedMusicTrack, TrashedNote, UnusedResource } from "../types";
import type { KnowledgeMapSummary } from "../knowledgeMaps";

type Tab = "notes" | "maps" | "music" | "galgames" | "resources";
type DeleteTarget = { kind: "note"; item: TrashedNote } | { kind: "map"; item: KnowledgeMapSummary } | { kind: "music"; item: TrashedMusicTrack } | { kind: "galgame"; item: TrashedGalgame };
const deletedDate = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const formatBytes = (size: number) => size < 1024 ? `${size} B` : size < 1024 ** 2 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 ** 2).toFixed(2)} MB`;

export function TrashPage() {
  const { trashedNotes, desktop, refreshTrash, restoreNote, permanentlyDeleteNote, refreshGalgames } = useLibrary();
  const { refreshTracks } = useMusicPlayer();
  const [tab, setTab] = useState<Tab>("notes");
  const [trashedMusic, setTrashedMusic] = useState<TrashedMusicTrack[]>([]);
  const [trashedGalgames, setTrashedGalgames] = useState<TrashedGalgame[]>([]);
  const [trashedMaps, setTrashedMaps] = useState<KnowledgeMapSummary[]>([]);
  const [resources, setResources] = useState<ResourceScanReport | null>(null);
  const [health, setHealth] = useState<LibraryHealthReport | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [cleanup, setCleanup] = useState<ResourceCleanupReport | null>(null);
  const [quarantineBox, setQuarantineBox] = useState<ResourceScanReport | null>(null);
  const [quarantineSelected, setQuarantineSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ item: UnusedResource; location: "unused" | "quarantine"; image: string } | null>(null);
  const [deleteResourcesOpen, setDeleteResourcesOpen] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [error, setError] = useState("");

  const refreshOtherTrash = useCallback(async () => {
    if (!desktop) return;
    const [music, games, maps] = await Promise.all([invoke<TrashedMusicTrack[]>("list_trashed_music"), invoke<TrashedGalgame[]>("list_trashed_galgames"), invoke<KnowledgeMapSummary[]>("list_trashed_knowledge_maps")]);
    setTrashedMusic(music); setTrashedGalgames(games); setTrashedMaps(maps);
  }, [desktop]);
  const refreshQuarantine = useCallback(async () => {
    if (!desktop) return;
    const report = await invoke<ResourceScanReport>("list_quarantined_resources");
    setQuarantineBox(report); setQuarantineSelected(report.items.map(item => item.id));
  }, [desktop]);
  useEffect(() => { void Promise.all([refreshTrash(), refreshOtherTrash(), refreshQuarantine()]).catch(reason => setError(String(reason))); }, [refreshOtherTrash, refreshQuarantine, refreshTrash]);

  async function restore(kind: "note" | "map" | "music" | "galgame", id: string) {
    if (workingId) return; setWorkingId(id); setError("");
    try {
      if (kind === "note") await restoreNote(id);
      if (kind === "map") await invoke("restore_knowledge_map", { id });
      if (kind === "music") { await invoke("restore_music", { trackId: id }); await refreshTracks(); }
      if (kind === "galgame") { await invoke("restore_galgame", { id }); await refreshGalgames(); }
      await refreshOtherTrash();
    } catch (reason) { setError(String(reason)); } finally { setWorkingId(""); }
  }
  async function permanentlyDelete() {
    if (!deleteTarget || workingId) return; const { kind, item } = deleteTarget; setWorkingId(item.id); setError("");
    try {
      if (kind === "note") await permanentlyDeleteNote(item.id);
      if (kind === "map") await invoke("permanently_delete_knowledge_map", { id: item.id });
      if (kind === "music") await invoke("permanently_delete_music", { trackId: item.id });
      if (kind === "galgame") await invoke("permanently_delete_galgame", { id: item.id });
      await refreshOtherTrash(); setDeleteTarget(null);
    } catch (reason) { setError(String(reason)); } finally { setWorkingId(""); }
  }
  async function scanResources() {
    if (!desktop || workingId) return; setWorkingId("scan"); setError(""); setCleanup(null);
    try { const report = await invoke<ResourceScanReport>("scan_unused_resources"); setResources(report); setSelected(report.items.map(item => item.id)); }
    catch (reason) { setError(String(reason)); } finally { setWorkingId(""); }
  }
  async function checkHealth() {
    if (!desktop || workingId) return; setWorkingId("health"); setError("");
    try { setHealth(await invoke<LibraryHealthReport>("inspect_library_health")); }
    catch (reason) { setError(String(reason)); } finally { setWorkingId(""); }
  }
  async function quarantine() {
    if (!selected.length || workingId) return; setWorkingId("cleanup"); setError("");
    try { setCleanup(await invoke<ResourceCleanupReport>("quarantine_unused_resources", { ids: selected })); setResources(null); setSelected([]); await refreshQuarantine(); }
    catch (reason) { setError(String(reason)); } finally { setWorkingId(""); }
  }
  async function openPreview(item: UnusedResource, location: "unused" | "quarantine") {
    if (workingId) return; setWorkingId(`preview-${item.id}`); setError("");
    try { setPreview({ item, location, image: await invoke<string>("preview_managed_resource", { id: item.id, location }) }); }
    catch (reason) { setError(String(reason)); } finally { setWorkingId(""); }
  }
  async function deleteQuarantined() {
    if (!quarantineSelected.length || workingId) return; setWorkingId("delete-resources"); setError("");
    try {
      const report = await invoke<ResourceDeleteReport>("permanently_delete_quarantined_resources", { ids: quarantineSelected });
      setCleanup({ movedCount: report.deletedCount, movedSizeBytes: report.deletedSizeBytes, quarantinePath: "已从资源隔离箱永久删除" });
      setDeleteResourcesOpen(false); setPreview(null); await refreshQuarantine();
    } catch (reason) { setError(String(reason)); } finally { setWorkingId(""); }
  }

  const total = trashedNotes.length + trashedMaps.length + trashedMusic.length + trashedGalgames.length;
  const currentItems = tab === "notes" ? trashedNotes : tab === "music" ? trashedMusic : tab === "galgames" ? trashedGalgames : [];
  const selectedSize = useMemo(() => resources?.items.filter(item => selected.includes(item.id)).reduce((sum, item) => sum + item.sizeBytes, 0) || 0, [resources, selected]);
  const quarantineSelectedSize = useMemo(() => quarantineBox?.items.filter(item => quarantineSelected.includes(item.id)).reduce((sum, item) => sum + item.sizeBytes, 0) || 0, [quarantineBox, quarantineSelected]);

  return <div className="trash-page">
    {!desktop && <div className="preview-banner">浏览器视觉预览 · 不展示真实资料库内容</div>}
    <header className="page-heading trash-heading"><div><p>Recovery & care</p><h1>回收站与资源整理 <span>{total} 项</span></h1></div><div className="retention-note"><History size={16} /><span>回收内容保留 30 天；资源清理先移入隔离区</span></div></header>
    <nav className="trash-kind-tabs" aria-label="回收站内容类型">
      <button className={tab === "notes" ? "active" : ""} onClick={() => setTab("notes")}><FileText size={16} /><span>笔记</span><small>{trashedNotes.length}</small></button>
      <button className={tab === "maps" ? "active" : ""} onClick={() => setTab("maps")}><Network size={16} /><span>知识地图</span><small>{trashedMaps.length}</small></button>
      <button className={tab === "music" ? "active" : ""} onClick={() => setTab("music")}><Music2 size={16} /><span>音乐</span><small>{trashedMusic.length}</small></button>
      <button className={tab === "galgames" ? "active" : ""} onClick={() => setTab("galgames")}><Gamepad2 size={16} /><span>Galgame</span><small>{trashedGalgames.length}</small></button>
      <button className={tab === "resources" ? "active" : ""} onClick={() => setTab("resources")}><ScanSearch size={16} /><span>资源整理</span><small>{resources?.items.length || 0}</small></button>
    </nav>
    {error && <div className="trash-error"><AlertTriangle size={16} />{error}</div>}
    {tab === "maps" && Boolean(trashedMaps.length) && <section className="trash-list">{trashedMaps.map(item => { const daysRemaining = Math.max(0, 30 - Math.floor((Date.now() - (item.deletedAt || Date.now())) / 86_400_000)); return <article key={item.id}><div className="trash-note-mark map-mark"><Network size={20} /></div><div className="trash-note-copy"><h2>{item.title}</h2><p>{item.nodeCount} 个节点 · {item.noteCount} 篇关联笔记</p></div><div className="trash-note-time"><span>删除于</span><strong>{deletedDate.format(new Date(item.deletedAt || Date.now()))}</strong></div><span className="remaining-days">剩余 {daysRemaining} 天</span><div className="trash-actions"><button className="secondary-button compact" onClick={() => void restore("map", item.id)} disabled={Boolean(workingId)}>{workingId === item.id ? <LoaderCircle className="spin" size={15} /> : <RotateCcw size={15} />}恢复</button><button className="danger-button compact" onClick={() => setDeleteTarget({ kind: "map", item })} disabled={Boolean(workingId)}><Trash2 size={14} />永久删除</button></div></article> })}</section>}
    {tab !== "resources" && tab !== "maps" && Boolean(currentItems.length) && <section className="trash-list">{currentItems.map(item => {
      const kind = tab === "notes" ? "note" : tab === "music" ? "music" : "galgame";
      const title = "title" in item ? item.title : "name" in item ? item.name : "未命名";
      const detail = "notebook" in item ? `${item.notebook} / ${item.category}` : "artist" in item ? item.artist || "未知歌手" : "完整档案与图片";
      return <article key={item.id}><div className={`trash-note-mark ${kind}-mark`}>{kind === "music" ? <Disc3 size={20} /> : kind === "galgame" ? <Gamepad2 size={20} /> : <span>{title.slice(0,1)}</span>}</div><div className="trash-note-copy"><h2>{title}</h2><p>{detail}</p></div><div className="trash-note-time"><span>删除于</span><strong>{deletedDate.format(new Date(item.deletedAt))}</strong></div><span className="remaining-days">剩余 {item.daysRemaining} 天</span><div className="trash-actions"><button className="secondary-button compact" onClick={() => void restore(kind, item.id)} disabled={Boolean(workingId)}>{workingId === item.id ? <LoaderCircle className="spin" size={15} /> : <RotateCcw size={15} />}恢复</button><button className="danger-button compact" onClick={() => setDeleteTarget({ kind, item } as DeleteTarget)} disabled={Boolean(workingId)}><Trash2 size={14} />永久删除</button></div></article>;
    })}</section>}
    {tab !== "resources" && (tab === "maps" ? !trashedMaps.length : !currentItems.length) && <section className="trash-empty"><div>{tab === "maps" ? <Network size={28} /> : tab === "galgames" ? <Gamepad2 size={28} /> : tab === "music" ? <Disc3 size={28} /> : <FileText size={27} />}</div><p>这里没有待恢复内容</p><span>移除的内容会在这里安全保留 30 天。</span></section>}
    {tab === "resources" && <section className="resource-center">
      <div className="resource-actions"><article><HeartPulse size={22} /><div><strong>资料库健康检查</strong><span>检查 SQLite、核心目录、文件规模和未引用资源。</span></div><button className="secondary-button" onClick={() => void checkHealth()} disabled={Boolean(workingId)}>{workingId === "health" && <LoaderCircle className="spin" size={14} />}开始检查</button></article><article><ScanSearch size={22} /><div><strong>扫描未引用资源</strong><span>当前扫描笔记附件、角色图片和游戏截图，不会自动删除。</span></div><button className="primary-button" onClick={() => void scanResources()} disabled={Boolean(workingId)}>{workingId === "scan" && <LoaderCircle className="spin" size={14} />}扫描资源</button></article></div>
      {health && <div className="health-report"><h2>{health.databaseOk && !health.missingCoreDirectories.length ? "资料库结构正常" : "资料库需要关注"}</h2><div><span>文件 {health.totalFileCount} 个</span><span>占用 {formatBytes(health.totalSizeBytes)}</span><span>未引用 {health.unusedResourceCount} 个</span></div>{health.warnings.map(item => <p key={item}><AlertTriangle size={14} />{item}</p>)}</div>}
      {resources && <><div className="resource-summary"><div><strong>{resources.items.length} 个候选资源</strong><span>共 {formatBytes(resources.totalSizeBytes)}。点击文件行先预览，复选框只控制是否整理。</span></div><button className="danger-button" disabled={!selected.length || Boolean(workingId)} onClick={() => void quarantine()}>{workingId === "cleanup" ? <LoaderCircle className="spin" size={15} /> : <Trash2 size={15} />}移入资源隔离区（{selected.length} · {formatBytes(selectedSize)}）</button></div><div className="resource-list">{resources.items.map(item => <div className="resource-row" key={item.id}><input aria-label={`选择 ${item.relativePath}`} type="checkbox" checked={selected.includes(item.id)} onChange={event => setSelected(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} /><button className="resource-preview-trigger" onClick={() => void openPreview(item, "unused")} disabled={Boolean(workingId)}><FileImage size={17} /><span><strong>{item.area}</strong><small>{item.relativePath}</small></span><em>{formatBytes(item.sizeBytes)}</em><Eye size={16} /></button></div>)}</div>{!resources.items.length && <div className="trash-empty"><ScanSearch size={28} /><p>没有发现未引用资源</p><span>资料库当前很整洁。</span></div>}</>}
      {quarantineBox && Boolean(quarantineBox.items.length) && <section className="quarantine-box"><header><div><p>Resource quarantine</p><h2>资源隔离箱</h2><span>{quarantineBox.items.length} 个文件 · {formatBytes(quarantineBox.totalSizeBytes)}。可逐个预览，再选择永久删除。</span></div><button className="danger-button" disabled={!quarantineSelected.length || Boolean(workingId)} onClick={() => setDeleteResourcesOpen(true)}><Trash2 size={15} />永久删除（{quarantineSelected.length} · {formatBytes(quarantineSelectedSize)}）</button></header><div className="resource-list">{quarantineBox.items.map(item => <div className="resource-row" key={item.id}><input aria-label={`选择 ${item.relativePath}`} type="checkbox" checked={quarantineSelected.includes(item.id)} onChange={event => setQuarantineSelected(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} /><button className="resource-preview-trigger" onClick={() => void openPreview(item, "quarantine")} disabled={Boolean(workingId)}><FileImage size={17} /><span><strong>隔离资源</strong><small>{item.relativePath}</small></span><em>{formatBytes(item.sizeBytes)}</em><Eye size={16} /></button></div>)}</div></section>}
      {cleanup && <div className="backup-success"><RotateCcw size={17} /><div><strong>本次处理了 {cleanup.movedCount} 个资源</strong><span>{cleanup.quarantinePath}</span><small>{formatBytes(cleanup.movedSizeBytes)}</small></div></div>}
    </section>}
    {deleteTarget && <OverlayPortal lockScroll><div className="confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !workingId) setDeleteTarget(null) }}><section className="delete-confirm permanent" role="alertdialog" aria-modal="true"><span className="delete-confirm-icon"><AlertTriangle size={20} /></span><p>Permanent delete</p><h2>永久删除此内容？</h2><div className="delete-confirm-copy">资料库副本和索引都会删除，之后无法恢复。</div><footer><button className="secondary-button" onClick={() => setDeleteTarget(null)}>取消</button><button className="danger-button" onClick={() => void permanentlyDelete()}>{workingId ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}永久删除</button></footer></section></div></OverlayPortal>}
    {preview && <OverlayPortal lockScroll><div className="resource-preview-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPreview(null) }}><section className="resource-preview-dialog" role="dialog" aria-modal="true" aria-label="资源图片预览"><header><div><p>{preview.location === "unused" ? "待整理资源" : "资源隔离箱"}</p><h2>{preview.item.area}</h2></div><button className="icon-button" onClick={() => setPreview(null)} aria-label="关闭预览"><X size={18} /></button></header><div className="resource-preview-canvas"><img src={preview.image} alt={preview.item.relativePath} /></div><footer><div><strong>{preview.item.relativePath.split('/').pop()}</strong><span>{preview.item.relativePath}</span></div><em>{formatBytes(preview.item.sizeBytes)}</em></footer></section></div></OverlayPortal>}
    {deleteResourcesOpen && <OverlayPortal lockScroll><div className="confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !workingId) setDeleteResourcesOpen(false) }}><section className="delete-confirm permanent" role="alertdialog" aria-modal="true"><span className="delete-confirm-icon"><AlertTriangle size={20} /></span><p>Delete isolated files</p><h2>永久删除 {quarantineSelected.length} 个隔离资源？</h2><div className="delete-confirm-copy">将释放 {formatBytes(quarantineSelectedSize)}。这些文件会从磁盘直接删除，之后无法从 Pretend's Note 恢复。</div><footer><button className="secondary-button" onClick={() => setDeleteResourcesOpen(false)} disabled={Boolean(workingId)}>取消</button><button className="danger-button" onClick={() => void deleteQuarantined()} disabled={Boolean(workingId)}>{workingId === "delete-resources" ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}永久删除</button></footer></section></div></OverlayPortal>}
  </div>;
}
