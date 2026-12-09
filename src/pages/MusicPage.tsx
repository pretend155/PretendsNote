import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Check,
  Disc3,
  FileAudio,
  FolderPlus,
  ListMusic,
  LoaderCircle,
  Music2,
  MoreHorizontal,
  PictureInPicture2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { sceneVariables } from "../appearance";
import { useLibrary } from "../library";
import { usePreferences } from "../preferences";
import type { MusicImportReport, MusicPlaylist, MusicTrack, MusicVisualSettings } from "../types";
import { CroppedImage } from "../components/ImageCropDialog";
import { OverlayPortal } from "../components/OverlayPortal";
import { useMusicPlayer } from "../musicPlayer";
import { filterMusicTracks, sourceTracksFor, trackClickAction } from "../musicQueue";

type LyricLine = { time: number; text: string };
type PendingMusicImport = { audioPaths: string[]; lyricPaths: string[] };

function fileName(path: string) {
  return path.split(/[\\/]/).pop() || path;
}

function fileStem(path: string) {
  return fileName(path).replace(/\.[^.]+$/, "").toLocaleLowerCase();
}

function parseLyrics(source: string | null): { timed: LyricLine[]; plain: string[]; offset: number } {
  if (!source) return { timed: [], plain: [], offset: 0 };
  const timed: LyricLine[] = [];
  const plain: string[] = [];
  let offset = 0;
  const timestamp = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  for (const raw of source.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const offsetMatch = raw.match(/^\[offset:([+-]?\d+)\]$/i);
    if (offsetMatch) {
      offset = Number(offsetMatch[1]) || 0;
      continue;
    }
    if (/^\[(ar|ti|al|by|re|ve):/i.test(raw)) continue;
    const matches = [...raw.matchAll(timestamp)];
    const text = raw.replace(timestamp, "").trim();
    if (matches.length) {
      for (const match of matches) {
        const fraction = (match[3] || "0").padEnd(3, "0").slice(0, 3);
        timed.push({ time: Number(match[1]) * 60_000 + Number(match[2]) * 1000 + Number(fraction), text: text || "♪" });
      }
    } else if (raw.trim()) {
      plain.push(raw.trim());
    }
  }
  timed.sort((left, right) => left.time - right.time);
  return { timed, plain, offset };
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function MusicPage() {
  const { desktop } = useLibrary();
  const { appearance, musicBackground, musicEffects, reduceMotion } = usePreferences();
  const {
    tracks, current, currentId, playing, position, duration, volume, muted, mode, playbackError, miniPlayerEnabled,
    refreshTracks, selectTrack, playQueue, adjacent, togglePlay, seek, setVolume, setMuted, setMode,
    clearPlaybackError,
    setMiniPlayerEnabled,
    forgetTrack,
  } = useMusicPlayer();
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [activeList, setActiveList] = useState("all");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<MusicImportReport | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingMusicImport | null>(null);
  const [newPlaylist, setNewPlaylist] = useState("");
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [editingPlaylistName, setEditingPlaylistName] = useState("");
  const [playlistToDelete, setPlaylistToDelete] = useState<MusicPlaylist | null>(null);
  const [trackMenuId, setTrackMenuId] = useState<string | null>(null);
  const [playlistMenuTrackId, setPlaylistMenuTrackId] = useState<string | null>(null);
  const [editingTrack, setEditingTrack] = useState<MusicTrack | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editArtist, setEditArtist] = useState("");
  const [editAlbum, setEditAlbum] = useState("");
  const [trackToDelete, setTrackToDelete] = useState<MusicTrack | null>(null);
  const [musicVisual, setMusicVisual] = useState<MusicVisualSettings>({ discPath: null, discFocusX: 50, discFocusY: 50, discZoom: 1 });
  const [followLyrics, setFollowLyrics] = useState(true);
  const lyricScrollRef = useRef<HTMLDivElement>(null);
  const lyricRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const resumeFollowTimer = useRef<number | null>(null);
  const controlsIdleTimer = useRef<number | null>(null);
  const [controlsIdle, setControlsIdle] = useState(false);

  useEffect(() => {
    if (!playlistMenuTrackId) return;
    const closePlaylistMenu = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest(".track-playlist-wrap")) setPlaylistMenuTrackId(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPlaylistMenuTrackId(null);
    };
    document.addEventListener("pointerdown", closePlaylistMenu, true);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closePlaylistMenu, true);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [playlistMenuTrackId]);

  const wakeControls = useCallback(() => {
    setControlsIdle(false);
    if (controlsIdleTimer.current) window.clearTimeout(controlsIdleTimer.current);
    controlsIdleTimer.current = window.setTimeout(() => setControlsIdle(true), 3200);
  }, []);

  useEffect(() => {
    wakeControls();
    return () => {
      if (controlsIdleTimer.current) window.clearTimeout(controlsIdleTimer.current);
    };
  }, [wakeControls]);

  const refresh = useCallback(async () => {
    if (!desktop) return;
    const [, nextPlaylists] = await Promise.all([
      refreshTracks(),
      invoke<MusicPlaylist[]>("list_music_playlists"),
    ]);
    setPlaylists(nextPlaylists);
    setMusicVisual(await invoke<MusicVisualSettings>("get_music_visual_settings"));
  }, [desktop, refreshTracks]);

  useEffect(() => {
    void refresh().catch((reason) => setError(String(reason)));
  }, [refresh]);

  const activePlaylist = playlists.find((playlist) => playlist.id === activeList);
  const sourceTracks = useMemo(() => sourceTracksFor(tracks, activePlaylist), [activePlaylist, tracks]);
  const visibleTracks = useMemo(() => filterMusicTracks(sourceTracks, search), [search, sourceTracks]);

  const lyricData = useMemo(() => parseLyrics(current?.lyrics || null), [current?.lyrics]);
  const lyricTime = position * 1000 - lyricData.offset;
  const activeLyric = lyricData.timed.reduce((found, line, index) => (line.time <= lyricTime ? index : found), -1);
  const activeLyricProgress = useMemo(() => {
    if (activeLyric < 0) return 0;
    const start = lyricData.timed[activeLyric]?.time || 0;
    const end = lyricData.timed[activeLyric + 1]?.time || Math.max(start + 2800, duration * 1000);
    return Math.max(0, Math.min(1, (lyricTime - start) / Math.max(400, end - start)));
  }, [activeLyric, duration, lyricData.timed, lyricTime]);
  useEffect(() => {
    if (!followLyrics || activeLyric < 0) return;
    const container = lyricScrollRef.current;
    const target = lyricRefs.current[activeLyric];
    if (!container || !target) return;
    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const nextTop = container.scrollTop
      + targetRect.top
      - containerRect.top
      - container.clientHeight / 2
      + targetRect.height / 2;
    container.scrollTo({ top: Math.max(0, nextTop), behavior: reduceMotion ? "auto" : "smooth" });
  }, [activeLyric, followLyrics, reduceMotion]);

  async function chooseMusic() {
    if (!desktop || busy) return;
    const selection = await open({
      multiple: true,
      directory: false,
      title: "批量选择歌曲和同名 LRC 歌词",
      filters: [
        { name: "歌曲与歌词", extensions: ["mp3", "flac", "m4a", "ogg", "wav", "lrc"] },
        { name: "MP3 与 LRC", extensions: ["mp3", "lrc"] },
      ],
    });
    const paths = typeof selection === "string" ? [selection] : selection || [];
    if (!paths.length) return;
    const audioPaths = paths.filter((path) => /\.(mp3|flac|m4a|ogg|wav)$/i.test(path));
    const lyricPaths = paths.filter((path) => /\.lrc$/i.test(path));
    if (!audioPaths.length) {
      setError("这一批文件中没有歌曲。请选择 MP3，并可同时选择对应的同名 LRC。");
      return;
    }
    setError("");
    setPendingImport({ audioPaths, lyricPaths });
  }

  async function confirmImport() {
    if (!pendingImport || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await invoke<MusicImportReport>("import_music", { input: pendingImport });
      setReport(result);
      setPendingImport(null);
      await refresh();
      if (!currentId && result.imported[0]) await selectTrack(result.imported[0], false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function chooseLyricsFor(track: MusicTrack) {
    if (!desktop || busy) return;
    const selection = await open({ multiple: false, directory: false, title: `为《${track.title}》选择 LRC`, filters: [{ name: "LRC 歌词", extensions: ["lrc"] }] });
    if (typeof selection !== "string") return;
    setBusy(true);
    try {
      const updated = await invoke<MusicTrack>("replace_music_lyrics", { trackId: track.id, sourcePath: selection });
      await refreshTracks();
      if (editingTrack?.id === track.id) setEditingTrack(updated);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function chooseLyrics() {
    if (current) await chooseLyricsFor(current);
  }

  function beginEditTrack(track: MusicTrack) {
    setEditingTrack(track);
    setEditTitle(track.title);
    setEditArtist(track.artist);
    setEditAlbum(track.album);
    setTrackMenuId(null);
  }

  async function saveTrackMetadata() {
    if (!editingTrack || !editTitle.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await invoke<MusicTrack>("update_music_metadata", {
        input: { id: editingTrack.id, title: editTitle, artist: editArtist, album: editAlbum },
      });
      await refreshTracks();
      setEditingTrack(null);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function clearTrackLyrics() {
    if (!editingTrack || busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await invoke<MusicTrack>("clear_music_lyrics", { trackId: editingTrack.id });
      await refreshTracks();
      setEditingTrack(updated);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function moveTrackToTrash() {
    if (!trackToDelete || busy) return;
    const trackId = trackToDelete.id;
    setBusy(true);
    setError("");
    try {
      await invoke("move_music_to_trash", { trackId });
      forgetTrack(trackId);
      setTrackToDelete(null);
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function createPlaylist() {
    if (!newPlaylist.trim()) return;
    try {
      setPlaylists(await invoke<MusicPlaylist[]>("create_music_playlist", { name: newPlaylist }));
      setNewPlaylist("");
      setCreatingPlaylist(false);
    } catch (reason) { setError(String(reason)); }
  }

  function beginRenamePlaylist(playlist: MusicPlaylist) {
    setEditingPlaylistId(playlist.id);
    setEditingPlaylistName(playlist.name);
  }

  async function savePlaylistName(playlist: MusicPlaylist) {
    const name = editingPlaylistName.trim();
    if (!name) return;
    if (name === playlist.name) {
      setEditingPlaylistId(null);
      return;
    }
    try {
      setPlaylists(await invoke<MusicPlaylist[]>("rename_music_playlist", { id: playlist.id, name }));
      setEditingPlaylistId(null);
      setEditingPlaylistName("");
    }
    catch (reason) { setError(String(reason)); }
  }

  async function confirmDeletePlaylist() {
    if (!playlistToDelete) return;
    try {
      setPlaylists(await invoke<MusicPlaylist[]>("delete_music_playlist", { id: playlistToDelete.id }));
      if (activeList === playlistToDelete.id) setActiveList("all");
      setPlaylistToDelete(null);
    } catch (reason) { setError(String(reason)); }
  }

  async function setPlaylistTrack(playlistId: string, trackId: string, included: boolean) {
    try { setPlaylists(await invoke<MusicPlaylist[]>("set_music_playlist_track", { playlistId, trackId, included })); }
    catch (reason) { setError(String(reason)); }
  }

  function playPlaylist(playlist: MusicPlaylist) {
    const nextQueue = playlist.trackIds.map((id) => tracks.find((track) => track.id === id)).filter((track): track is MusicTrack => Boolean(track));
    if (!nextQueue.length) return;
    setActiveList(playlist.id);
    setPlaylistPickerOpen(false);
    setLibraryOpen(false);
    playQueue(nextQueue);
  }

  function cyclePlaybackMode() {
    setMode(mode === "sequence" ? "loop" : mode === "loop" ? "shuffle" : "sequence");
  }

  function pauseLyricFollowing() {
    setFollowLyrics(false);
    if (resumeFollowTimer.current) window.clearTimeout(resumeFollowTimer.current);
    resumeFollowTimer.current = window.setTimeout(() => setFollowLyrics(true), 3500);
  }

  return (
    <div className={`music-page tunable-scene-background music-effects-${musicEffects.enabled ? "on" : "off"}`} style={sceneVariables(musicBackground, appearance.scenes.music)} onPointerMove={wakeControls} onKeyDown={wakeControls}>
      <header className="music-heading">
        <div><p>Local record room</p><h1>私人音乐室</h1><span>把自己的歌曲、歌词与歌单留在本地。</span></div>
        <div className="music-heading-actions"><button className={`music-mini-toggle ${miniPlayerEnabled ? "active" : ""}`} onClick={() => setMiniPlayerEnabled(!miniPlayerEnabled)} title={miniPlayerEnabled ? "进入其他页面时显示迷你播放器" : "迷你播放器已关闭"}><PictureInPicture2 size={17} />{miniPlayerEnabled ? "关闭迷你播放器" : "开启迷你播放器"}</button><button className="music-library-toggle" onClick={() => setLibraryOpen((value) => !value)}><ListMusic size={17} />{libraryOpen ? "收起曲库" : "打开曲库"}</button><button className="primary-button" onClick={() => void chooseMusic()} disabled={!desktop || busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Upload size={17} />}批量导入歌曲与歌词</button></div>
      </header>
      {error && <div className="music-message error">{error}<button onClick={() => setError("")}>关闭</button></div>}
      {playbackError && <div className="music-message playback-error" role="status"><span>{playbackError}</span><div><button onClick={() => adjacent(1)}>播放下一首</button><button onClick={clearPlaybackError}>关闭</button></div></div>}
      {pendingImport && <OverlayPortal lockScroll><div className="music-import-backdrop"><section className="music-import-preview" role="dialog" aria-modal="true" aria-label="确认导入歌曲与歌词"><header><div><p>Import pairing</p><h2>确认歌曲与同名歌词</h2></div><span>{pendingImport.audioPaths.length} 首歌曲 · {pendingImport.lyricPaths.length} 个 LRC</span></header><div className="music-pair-list">{pendingImport.audioPaths.map((audioPath) => { const matches = pendingImport.lyricPaths.filter((lyricPath) => fileStem(lyricPath) === fileStem(audioPath)); return <div className={matches.length === 1 ? "paired" : "warning"} key={audioPath}><FileAudio size={16} /><span><strong>{fileName(audioPath)}</strong><small>{matches.length === 1 ? `↔ ${fileName(matches[0])}` : matches.length > 1 ? "发现多个同名 LRC，将不会自动选择" : "没有同名 LRC，将以缺少歌词状态导入"}</small></span></div>; })}{pendingImport.lyricPaths.filter((lyricPath) => !pendingImport.audioPaths.some((audioPath) => fileStem(audioPath) === fileStem(lyricPath))).map((lyricPath) => <div className="warning" key={lyricPath}><Music2 size={16} /><span><strong>{fileName(lyricPath)}</strong><small>没有匹配到同名音频</small></span></div>)}</div><footer><button className="secondary-button" onClick={() => setPendingImport(null)} disabled={busy}>取消</button><button className="primary-button" onClick={() => void confirmImport()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={15} /> : <Upload size={15} />}确认导入 {pendingImport.audioPaths.length} 首</button></footer></section></div></OverlayPortal>}
      {report && <div className="music-import-report"><strong>导入完成：{report.imported.length} 首</strong><span>跳过 {report.skipped.length} · 提醒 {report.warnings.length}</span>{[...report.skipped, ...report.warnings].map((item, index) => <p key={`${index}-${item}`}>· {item}</p>)}<button onClick={() => setReport(null)}>收起报告</button></div>}
      {playlistToDelete && <OverlayPortal lockScroll><div className="music-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPlaylistToDelete(null); }}><section className="music-confirm-dialog" role="alertdialog" aria-modal="true" aria-label="确认删除歌单"><div className="music-confirm-mark"><Trash2 size={20} /></div><p>Playlist archive</p><h2>移除“{playlistToDelete.name}”？</h2><span>只删除歌单，不会删除其中的本地歌曲文件。</span><footer><button className="secondary-button" onClick={() => setPlaylistToDelete(null)}>保留歌单</button><button className="music-danger-button" onClick={() => void confirmDeletePlaylist()}><Trash2 size={15} />确认移除</button></footer></section></div></OverlayPortal>}
      {trackToDelete && <OverlayPortal lockScroll><div className="music-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setTrackToDelete(null); }}><section className="music-confirm-dialog track-trash-confirm" role="alertdialog" aria-modal="true" aria-label="确认将歌曲移入回收站"><div className="music-confirm-mark"><Trash2 size={20} /></div><p>Music recycle</p><h2>将《{trackToDelete.title}》移入回收站？</h2><span>歌曲、歌词和本地副本会保留 30 天，并从所有歌单中移除。期间可以在统一回收站恢复。</span><footer><button className="secondary-button" onClick={() => setTrackToDelete(null)} disabled={busy}>取消</button><button className="music-danger-button" onClick={() => void moveTrackToTrash()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={15} /> : <Trash2 size={15} />}移入回收站</button></footer></section></div></OverlayPortal>}
      {editingTrack && <OverlayPortal lockScroll><div className="music-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setEditingTrack(null); }}><section className="music-track-edit-dialog" role="dialog" aria-modal="true" aria-label="编辑歌曲信息"><header><div><p>Track details</p><h2>编辑歌曲信息</h2></div><button onClick={() => setEditingTrack(null)} aria-label="关闭编辑歌曲信息"><X size={18} /></button></header><div className="music-track-fields"><label><span>歌曲名称</span><input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} maxLength={160} autoFocus /></label><label><span>歌手</span><input value={editArtist} onChange={(event) => setEditArtist(event.target.value)} maxLength={160} placeholder="未知歌手" /></label><label><span>专辑</span><input value={editAlbum} onChange={(event) => setEditAlbum(event.target.value)} maxLength={160} placeholder="未填写专辑" /></label></div><div className="music-lyrics-actions"><div><strong>LRC 歌词</strong><span>{editingTrack.lyrics ? "已关联本地歌词" : "当前没有歌词"}</span></div><button className="secondary-button compact" onClick={() => void chooseLyricsFor(editingTrack)} disabled={busy}>{editingTrack.lyrics ? "更换 LRC" : "导入 LRC"}</button>{editingTrack.lyrics && <button className="track-lyrics-remove" onClick={() => void clearTrackLyrics()} disabled={busy}>移除歌词</button>}</div><footer><button className="secondary-button" onClick={() => setEditingTrack(null)} disabled={busy}>取消</button><button className="primary-button" onClick={() => void saveTrackMetadata()} disabled={busy || !editTitle.trim()}>{busy ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}保存信息</button></footer></section></div></OverlayPortal>}

      <div className="music-room-grid">
        {libraryOpen && <button className="music-library-scrim" aria-label="关闭曲库" onClick={() => setLibraryOpen(false)} />}
        <section className={`music-collection ${libraryOpen ? "open" : ""}`} aria-label="歌单与曲库" aria-hidden={!libraryOpen}>
          <button className="music-drawer-close" onClick={() => setLibraryOpen(false)} aria-label="关闭曲库"><X size={18} /></button>
          <header className="music-collection-header">
            <div className="music-collection-title"><p>Local record archive</p><h2>我的曲库</h2></div>
            <label className="music-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索歌曲、歌手或专辑" /></label>
            <span className="music-collection-total"><strong>{visibleTracks.length}</strong><small>{search ? ` / ${sourceTracks.length} 首` : " 首歌曲"}</small></span>
          </header>
          <aside className="music-library-panel">
            <div className="music-system-lists">
              <button className={activeList === "all" ? "active" : ""} onClick={() => setActiveList("all")}><Music2 size={15} />全部歌曲 <span>{tracks.length}</span></button>
              <button className={playlistPickerOpen ? "active" : ""} onClick={() => setPlaylistPickerOpen((value) => !value)}><ListMusic size={15} />播放歌单</button>
            </div>
            {playlistPickerOpen && <div className="playlist-play-picker"><strong>选择要播放的歌单</strong>{playlists.map((playlist) => <button key={playlist.id} onClick={() => playPlaylist(playlist)} disabled={!playlist.trackIds.length}><FolderPlus size={14} /><span>{playlist.name}</span><small>{playlist.trackIds.length} 首</small><Play size={13} /></button>)}{!playlists.length && <p>先创建歌单并加入歌曲</p>}</div>}
            <div className="playlist-heading"><span>我的歌单</span><button className="playlist-add-trigger" onClick={() => { setCreatingPlaylist(true); setEditingPlaylistId(null); }} aria-label="新增歌单"><Plus size={15} /></button></div>
            {creatingPlaylist && <div className="playlist-inline-edit playlist-create"><input autoFocus value={newPlaylist} onChange={(event) => setNewPlaylist(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void createPlaylist(); if (event.key === "Escape") { setCreatingPlaylist(false); setNewPlaylist(""); } }} placeholder="输入歌单名称" /><button onClick={() => void createPlaylist()} disabled={!newPlaylist.trim()} aria-label="确认新建歌单"><Check size={14} /></button><button onClick={() => { setCreatingPlaylist(false); setNewPlaylist(""); }} aria-label="取消新建歌单"><X size={14} /></button></div>}
            <div className="playlist-list">
              {playlists.map((playlist) => editingPlaylistId === playlist.id ? <div className="playlist-inline-edit playlist-rename" key={playlist.id}><input autoFocus value={editingPlaylistName} onChange={(event) => setEditingPlaylistName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void savePlaylistName(playlist); if (event.key === "Escape") { setEditingPlaylistId(null); setEditingPlaylistName(""); } }} aria-label={`编辑${playlist.name}名称`} /><button onClick={() => void savePlaylistName(playlist)} disabled={!editingPlaylistName.trim()} aria-label="保存歌单名称"><Check size={14} /></button><button onClick={() => { setEditingPlaylistId(null); setEditingPlaylistName(""); }} aria-label="取消修改"><X size={14} /></button></div> : <div className={activeList === playlist.id ? "playlist-row active" : "playlist-row"} key={playlist.id}><button onClick={() => setActiveList(playlist.id)}><FolderPlus size={14} /><span>{playlist.name}</span><small>{playlist.trackIds.length}</small></button><button onClick={() => beginRenamePlaylist(playlist)} aria-label={`重命名${playlist.name}`}><Pencil size={13} /></button><button onClick={() => setPlaylistToDelete(playlist)} aria-label={`删除${playlist.name}`}><Trash2 size={13} /></button></div>)}
            </div>
          </aside>
          <div className="music-track-drawer">
            <header><div><p>Now browsing</p><h2>{activeList === "all" ? "全部歌曲" : activePlaylist?.name || "我的歌单"}</h2></div><span>{activeList === "all" ? "所有本地收藏" : `${activePlaylist?.trackIds.length || 0} 首歌`}</span></header>
            <div className="track-list">
              {visibleTracks.map((track, index) => (
                <article className={currentId === track.id ? "music-track active" : "music-track"} key={track.id}>
                  <button className="track-main" title={`${track.title} · ${track.artist}`} onClick={() => { if (trackClickAction(track.id, currentId) === "toggle") togglePlay(); else void selectTrack(track, true, sourceTracks); }}><span className="track-number">{currentId === track.id && playing ? <i className="track-playing-mark" aria-label="正在播放"><b /><b /><b /></i> : String(index + 1).padStart(2, "0")}</span><span><strong>{track.title}</strong><small>{track.artist}{track.album ? ` · ${track.album}` : ""}</small></span><span className="track-play-state">{currentId === track.id && playing ? <Pause size={14} /> : <Play size={14} />}</span></button>
                  {playlists.length > 0 && <div className="track-playlist-wrap"><button className="track-playlist-trigger" onClick={() => { setTrackMenuId(null); setPlaylistMenuTrackId((value) => value === track.id ? null : track.id); }} aria-label={`将${track.title}加入歌单`} aria-expanded={playlistMenuTrackId === track.id}><Plus size={15} /></button>{playlistMenuTrackId === track.id && <div className="track-playlist-menu" role="menu"><header><span>加入歌单</span><small>{track.title}</small></header>{playlists.filter((playlist) => !playlist.trackIds.includes(track.id)).map((playlist) => <button role="menuitem" key={playlist.id} onClick={() => { void setPlaylistTrack(playlist.id, track.id, true); setPlaylistMenuTrackId(null); }}><FolderPlus size={14} /><span>{playlist.name}</span><small>{playlist.trackIds.length} 首</small></button>)}{playlists.every((playlist) => playlist.trackIds.includes(track.id)) && <p>已经加入全部歌单</p>}</div>}</div>}
                  {activePlaylist?.trackIds.includes(track.id) && <button className="track-remove" onClick={() => void setPlaylistTrack(activePlaylist.id, track.id, false)} aria-label={`将${track.title}移出当前歌单`} title="移出当前歌单"><X size={14} /></button>}
                  <div className="track-more-wrap"><button className="track-more" onClick={() => setTrackMenuId((value) => value === track.id ? null : track.id)} aria-label={`${track.title}更多操作`} aria-expanded={trackMenuId === track.id}><MoreHorizontal size={16} /></button>{trackMenuId === track.id && <div className="track-action-menu"><button onClick={() => beginEditTrack(track)}><Pencil size={14} />编辑信息与歌词</button><button className="danger" onClick={() => { setTrackToDelete(track); setTrackMenuId(null); }}><Trash2 size={14} />移入回收站</button></div>}</div>
                </article>
              ))}
              {!visibleTracks.length && <div className="music-empty"><FileAudio size={28} /><p>{tracks.length ? "当前歌单还没有歌曲" : "还没有导入本地歌曲"}</p><span>批量选择 MP3 与同名 LRC，软件会逐一配对。</span></div>}
            </div>
          </div>
        </section>

        <section className={`music-listening-stage ${playing ? "is-playing" : "is-paused"}`} aria-label="当前播放与歌词">
          <main className="record-player-panel">
            <div className="record-deck-art">
              <div className="record-visual" key={currentId || "empty-track"}>
                <div className="record-sleeve" aria-hidden="true">
                  {musicVisual.discPath ? <CroppedImage src={convertFileSrc(musicVisual.discPath)} alt="" value={{ focusX: musicVisual.discFocusX, focusY: musicVisual.discFocusY, zoom: musicVisual.discZoom }} /> : <div className="record-sleeve-default"><Music2 size={42} /><strong>Pretend</strong><span>Private record</span></div>}
                  <i>PRIVATE LISTENING</i>
                </div>
                <div className={`vinyl-record ${playing ? "playing" : ""} ${musicEffects.enabled && musicEffects.vinylGlow ? "vinyl-glow-enabled" : ""} ${musicVisual.discPath ? "custom-disc" : "default-disc"}`} aria-label={musicVisual.discPath ? "DIY 圆形封面" : "Pretend 默认唱片"}>
                  {musicVisual.discPath ? <div className="vinyl-photo"><CroppedImage src={convertFileSrc(musicVisual.discPath)} alt="DIY 唱片图" value={{ focusX: musicVisual.discFocusX, focusY: musicVisual.discFocusY, zoom: musicVisual.discZoom }} /></div> : <div className="vinyl-label default-disc-label"><span className="disc-mascot"><Music2 size={26} /></span><strong>Pretend</strong><small>private press</small></div>}
                  <span className="disc-spindle" aria-hidden="true" />
                </div>
                <span className={`turntable-needle ${playing ? "is-lowered" : ""}`} aria-hidden="true"><i /><b /></span>
              </div>
            </div>
            <div className="player-console">
              <div className="now-playing" key={`info-${currentId || "empty"}`}><p><span />Now playing</p><h2>{current?.title || "等待第一首歌"}</h2><span>{current ? `${current.artist}${current.album ? ` · ${current.album}` : ""}` : "从曲库选择歌曲，让房间响起来"}</span></div>
            </div>
          </main>

          <section className={`lyrics-panel ${musicEffects.enabled && musicEffects.lyricGlow && !reduceMotion ? "lyric-glow-enabled" : ""}`}>
            <header><div><p>Synced lyrics</p><h2>歌词</h2></div><button className="secondary-button compact" onClick={() => void chooseLyrics()} disabled={!current || busy}>{current?.lyrics ? "更换 LRC" : "导入 LRC"}</button></header>
            <div ref={lyricScrollRef} className={`lyrics-scroll ${!current?.lyrics ? "empty" : ""}`} onWheel={pauseLyricFollowing} onTouchMove={pauseLyricFollowing}>
              {lyricData.timed.map((line, index) => <button ref={(node) => { lyricRefs.current[index] = node; }} className={index === activeLyric ? "active" : ""} style={index === activeLyric ? { "--lyric-progress": `${activeLyricProgress * 100}%` } as CSSProperties : undefined} key={`${line.time}-${index}`} onClick={() => { seek(Math.max(0, (line.time + lyricData.offset) / 1000)); setFollowLyrics(true); }}><time>{formatTime(line.time / 1000)}</time><span>{line.text}</span>{index === activeLyric && <i className="lyric-wave" aria-hidden="true">{Array.from({ length: 20 }, (_, bar) => <b key={bar} />)}</i>}</button>)}
              {!lyricData.timed.length && lyricData.plain.map((line, index) => <p key={`${line}-${index}`}>{line}</p>)}
              {!current?.lyrics && <div className="lyrics-empty"><Music2 size={28} /><strong>这首歌还没有歌词</strong><span>选择与歌曲同名的 UTF-8 LRC 文件即可逐行滚动。</span><button onClick={() => void chooseLyrics()} disabled={!current}>导入歌词</button></div>}
            </div>
            {!followLyrics && <button className="resume-lyrics" onClick={() => setFollowLyrics(true)}>已暂停跟随 · 点击恢复</button>}
          </section>
        </section>

        <footer className={`player-dock ${playing ? "is-playing" : ""} ${musicEffects.enabled && musicEffects.playPulse ? "play-pulse-enabled" : ""} ${controlsIdle ? "is-idle" : ""}`} aria-label="播放控制" onPointerEnter={wakeControls} onFocusCapture={wakeControls} style={{ "--music-progress": `${duration > 0 ? Math.min(100, position / duration * 100) : 0}%` } as CSSProperties}>
          <div className="dock-current"><span className="dock-cover">{musicVisual.discPath ? <CroppedImage src={convertFileSrc(musicVisual.discPath)} alt="播放封面" value={{ focusX: musicVisual.discFocusX, focusY: musicVisual.discFocusY, zoom: musicVisual.discZoom }} /> : <Disc3 size={18} />}</span><span><strong>{current?.title || "尚未选择歌曲"}</strong><small>{current?.artist || "本地音乐"}</small></span></div>
          <div className="player-controls">
            <button className="play-mode-cycle" onClick={cyclePlaybackMode} aria-label={`当前${mode === "shuffle" ? "随机播放" : mode === "loop" ? "列表循环" : "顺序播放"}，点击切换`}>{mode === "shuffle" ? <Shuffle size={15} /> : mode === "loop" ? <Repeat size={15} /> : <ListMusic size={15} />}<span>{mode === "shuffle" ? "随机" : mode === "loop" ? "循环" : "顺序"}</span></button>
            <button onClick={() => adjacent(-1)} aria-label="上一首"><SkipBack size={20} /></button>
            <button className="play-main" onClick={togglePlay} aria-label={playing ? "暂停" : "播放"}>{playing ? <Pause size={21} /> : <Play size={21} />}</button>
            <button onClick={() => adjacent(1)} aria-label="下一首"><SkipForward size={20} /></button>
          </div>
          <div className="player-progress"><span>{formatTime(position)}</span><input type="range" min={0} max={Math.max(duration, 1)} step={0.1} value={Math.min(position, duration || 0)} onChange={(event) => seek(Number(event.target.value))} disabled={!current} /><span>{formatTime(duration)}</span></div>
          <label className="volume-slider"><button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? "取消静音" : "静音"}>{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button><input type="range" min={0} max={1} step={0.01} value={volume} onChange={(event) => setVolume(Number(event.target.value))} /></label>
        </footer>
      </div>
    </div>
  );
}
