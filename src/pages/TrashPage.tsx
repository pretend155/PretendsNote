import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  Disc3,
  FileText,
  History,
  LoaderCircle,
  Music2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLibrary } from "../library";
import { useMusicPlayer } from "../musicPlayer";
import type { TrashedMusicTrack, TrashedNote } from "../types";

type DeleteTarget =
  | { kind: "note"; item: TrashedNote }
  | { kind: "music"; item: TrashedMusicTrack };

const deletedDate = new Intl.DateTimeFormat("zh-CN", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function TrashPage() {
  const { trashedNotes, desktop, refreshTrash, restoreNote, permanentlyDeleteNote } = useLibrary();
  const { refreshTracks } = useMusicPlayer();
  const [tab, setTab] = useState<"notes" | "music">("notes");
  const [trashedMusic, setTrashedMusic] = useState<TrashedMusicTrack[]>([]);
  const [workingId, setWorkingId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [error, setError] = useState("");

  const refreshMusicTrash = useCallback(async () => {
    if (!desktop) return;
    setTrashedMusic(await invoke<TrashedMusicTrack[]>("list_trashed_music"));
  }, [desktop]);

  useEffect(() => {
    void Promise.all([refreshTrash(), refreshMusicTrash()]).catch((reason) => setError(String(reason)));
  }, [refreshMusicTrash, refreshTrash]);

  async function restore(note: TrashedNote) {
    if (workingId) return;
    setWorkingId(note.id);
    setError("");
    try {
      await restoreNote(note.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorkingId("");
    }
  }

  async function restoreMusic(track: TrashedMusicTrack) {
    if (workingId) return;
    setWorkingId(track.id);
    setError("");
    try {
      await invoke("restore_music", { trackId: track.id });
      await Promise.all([refreshMusicTrash(), refreshTracks()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorkingId("");
    }
  }

  async function permanentlyDelete() {
    if (!deleteTarget || workingId) return;
    const { kind, item } = deleteTarget;
    setWorkingId(item.id);
    setError("");
    try {
      if (kind === "note") await permanentlyDeleteNote(item.id);
      else {
        await invoke("permanently_delete_music", { trackId: item.id });
        setTrashedMusic((current) => current.filter((track) => track.id !== item.id));
      }
      setDeleteTarget(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorkingId("");
    }
  }

  const total = trashedNotes.length + trashedMusic.length;
  const empty = tab === "notes" ? !trashedNotes.length : !trashedMusic.length;

  return (
    <div className="trash-page">
      {!desktop && <div className="preview-banner">浏览器视觉预览 · 不展示真实回收站内容</div>}
      <header className="page-heading trash-heading">
        <div><p>Recently removed</p><h1>回收站 <span>{total} 项</span></h1></div>
        <div className="retention-note"><History size={16} /><span>笔记与音乐保留 30 天，到期后自动清理</span></div>
      </header>
      <nav className="trash-kind-tabs" aria-label="回收站内容类型">
        <button className={tab === "notes" ? "active" : ""} onClick={() => setTab("notes")}><FileText size={16} /><span>笔记</span><small>{trashedNotes.length}</small></button>
        <button className={tab === "music" ? "active" : ""} onClick={() => setTab("music")}><Music2 size={16} /><span>音乐</span><small>{trashedMusic.length}</small></button>
      </nav>
      {error && <div className="trash-error"><AlertTriangle size={16} />{error}</div>}

      {tab === "notes" && Boolean(trashedNotes.length) && <section className="trash-list">{trashedNotes.map((note) => <article key={note.id}><div className="trash-note-mark"><span>{note.title.slice(0, 1)}</span></div><div className="trash-note-copy"><h2>{note.title}</h2><p>{note.notebook} / {note.category}</p></div><div className="trash-note-time"><span>删除于</span><strong>{deletedDate.format(new Date(note.deletedAt))}</strong></div><span className="remaining-days">剩余 {note.daysRemaining} 天</span><div className="trash-actions"><button className="secondary-button compact" onClick={() => void restore(note)} disabled={Boolean(workingId)}>{workingId === note.id ? <LoaderCircle className="spin" size={15} /> : <RotateCcw size={15} />}恢复</button><button className="danger-button compact" onClick={() => setDeleteTarget({ kind: "note", item: note })} disabled={Boolean(workingId)}><Trash2 size={14} />永久删除</button></div></article>)}</section>}

      {tab === "music" && Boolean(trashedMusic.length) && <section className="trash-list music-trash-list">{trashedMusic.map((track) => <article key={track.id}><div className="trash-note-mark music-mark"><Disc3 size={20} /></div><div className="trash-note-copy"><h2>{track.title}</h2><p>{track.artist || "未知歌手"}{track.album ? ` · ${track.album}` : ""}</p></div><div className="trash-note-time"><span>删除于</span><strong>{deletedDate.format(new Date(track.deletedAt))}</strong></div><span className="remaining-days">剩余 {track.daysRemaining} 天</span><div className="trash-actions"><button className="secondary-button compact" onClick={() => void restoreMusic(track)} disabled={Boolean(workingId)}>{workingId === track.id ? <LoaderCircle className="spin" size={15} /> : <RotateCcw size={15} />}恢复</button><button className="danger-button compact" onClick={() => setDeleteTarget({ kind: "music", item: track })} disabled={Boolean(workingId)}><Trash2 size={14} />永久删除</button></div></article>)}</section>}

      {empty && <section className="trash-empty"><div>{tab === "notes" ? <FileText size={27} /> : <Disc3 size={28} />}</div><p>{tab === "notes" ? "没有待恢复的笔记" : "没有待恢复的音乐"}</p><span>{tab === "notes" ? "移除的笔记会在这里保留 30 天。" : "从曲库移除的歌曲、歌词和信息会在这里保留 30 天。"}</span></section>}

      {deleteTarget && <div className="confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !workingId) setDeleteTarget(null); }}><section className="delete-confirm permanent" role="alertdialog" aria-modal="true" aria-label={`确认永久删除${deleteTarget.kind === "note" ? "笔记" : "音乐"}`}><span className="delete-confirm-icon"><AlertTriangle size={20} /></span><p>Permanent delete</p><h2>永久删除《{deleteTarget.item.title}》？</h2><div className="delete-confirm-copy">{deleteTarget.kind === "note" ? "正文、附件和封面都会被删除，之后无法从 Pretend's Note 恢复。" : "资料库中的歌曲副本、歌词和索引都会被删除，之后无法从 Pretend's Note 恢复。原始导入文件不会受到影响。"}</div><footer><button className="secondary-button" onClick={() => setDeleteTarget(null)} disabled={Boolean(workingId)}>取消</button><button className="danger-button" onClick={() => void permanentlyDelete()} disabled={Boolean(workingId)}>{workingId ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={16} />}永久删除</button></footer></section></div>}
    </div>
  );
}
