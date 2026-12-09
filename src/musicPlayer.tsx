import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLibrary } from "./library";
import { nextQueueIndex, queueAfterTrackRemoval, type PlayMode } from "./musicQueue";
import { describeMediaState, recordMusicDiagnostic } from "./musicDiagnostics";
import type { MusicTrack } from "./types";

export type { PlayMode } from "./musicQueue";

type MusicPlayerContextValue = {
  tracks: MusicTrack[];
  current: MusicTrack | null;
  currentId: string | null;
  playing: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  mode: PlayMode;
  queue: MusicTrack[];
  playbackError: string;
  miniPlayerEnabled: boolean;
  refreshTracks: () => Promise<MusicTrack[]>;
  selectTrack: (track: MusicTrack, shouldPlay?: boolean, queue?: MusicTrack[]) => Promise<void>;
  playQueue: (queue: MusicTrack[]) => void;
  adjacent: (direction: 1 | -1, queue?: MusicTrack[]) => void;
  togglePlay: () => void;
  seek: (position: number) => void;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean | ((value: boolean) => boolean)) => void;
  setMode: (mode: PlayMode) => void;
  setMiniPlayerEnabled: (enabled: boolean) => void;
  clearPlaybackError: () => void;
  forgetTrack: (trackId: string) => void;
};

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

function storedMode(): PlayMode {
  const value = localStorage.getItem("pretends-note-play-mode");
  return value === "loop" || value === "shuffle" ? value : "sequence";
}

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const { desktop } = useLibrary();
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(() => localStorage.getItem("pretends-note-last-track"));
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(() => Number(localStorage.getItem("pretends-note-music-volume") || 0.7));
  const [muted, setMuted] = useState(false);
  const [mode, setModeState] = useState<PlayMode>(storedMode);
  const [playbackError, setPlaybackError] = useState("");
  const [miniPlayerEnabled, setMiniPlayerEnabledState] = useState(
    () => localStorage.getItem("pretends-note-mini-player-enabled") !== "false",
  );
  const [queueIds, setQueueIds] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem("pretends-note-play-queue") || "[]");
      return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    } catch { return []; }
  });
  const audioRef = useRef<HTMLAudioElement>(null);
  const current = tracks.find((track) => track.id === currentId) || null;
  const queue = useMemo(() => {
    const selected = queueIds.map((id) => tracks.find((track) => track.id === id)).filter((track): track is MusicTrack => Boolean(track));
    return selected.length ? selected : tracks;
  }, [queueIds, tracks]);

  const refreshTracks = useCallback(async () => {
    if (!desktop) return [];
    const next = await invoke<MusicTrack[]>("list_music_tracks");
    setTracks(next);
    return next;
  }, [desktop]);

  useEffect(() => {
    void refreshTracks();
  }, [refreshTracks]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = Math.max(0, Math.min(1, volume));
    localStorage.setItem("pretends-note-music-volume", String(volume));
  }, [volume]);

  async function selectTrack(track: MusicTrack, shouldPlay = true, requestedQueue?: MusicTrack[]) {
    if (requestedQueue?.length) {
      const ids = requestedQueue.map((item) => item.id);
      setQueueIds(ids);
      localStorage.setItem("pretends-note-play-queue", JSON.stringify(ids));
    }
    const changed = currentId !== track.id;
    setPlaybackError("");
    setCurrentId(track.id);
    if (changed) {
      setPosition(0);
      setDuration(0);
    }
    localStorage.setItem("pretends-note-last-track", track.id);
    recordMusicDiagnostic("track-selected", { trackId: track.id, changed, shouldPlay });
    if (desktop) void invoke("mark_music_played", { id: track.id });
    if (!shouldPlay) return;
    window.setTimeout(() => {
      void audioRef.current?.play().catch(() => {
        setPlaying(false);
        setPlaybackError(`无法播放《${track.title}》。文件可能已移动、损坏或格式不受支持。`);
      });
    }, changed ? 60 : 0);
  }

  function playQueue(nextQueue: MusicTrack[]) {
    if (!nextQueue.length) return;
    void selectTrack(nextQueue[0], true, nextQueue);
  }

  function adjacent(direction: 1 | -1, requestedQueue?: MusicTrack[]) {
    const activeQueue = requestedQueue?.length ? requestedQueue : queue;
    if (!activeQueue.length) return;
    if (requestedQueue?.length) {
      const ids = requestedQueue.map((track) => track.id);
      setQueueIds(ids);
      localStorage.setItem("pretends-note-play-queue", JSON.stringify(ids));
    }
    const found = activeQueue.findIndex((track) => track.id === currentId);
    const index = nextQueueIndex({ length: activeQueue.length, currentIndex: found, direction, mode });
    if (index === null) return;
    void selectTrack(activeQueue[index]);
  }

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!current && tracks[0]) {
      void selectTrack(tracks[0]);
      return;
    }
    if (audio.paused) {
      setPlaybackError("");
      void audio.play().catch(() => {
        setPlaying(false);
        setPlaybackError(`无法播放《${current?.title || "当前歌曲"}》。请检查本地音频文件。`);
      });
    }
    else audio.pause();
  }

  function seek(nextPosition: number) {
    const value = Math.max(0, Math.min(nextPosition, duration || nextPosition));
    if (audioRef.current) audioRef.current.currentTime = value;
    setPosition(value);
  }

  function setVolume(nextVolume: number) {
    setVolumeState(Math.max(0, Math.min(1, nextVolume)));
  }

  function setMode(next: PlayMode) {
    setModeState(next);
    localStorage.setItem("pretends-note-play-mode", next);
  }

  function setMiniPlayerEnabled(enabled: boolean) {
    setMiniPlayerEnabledState(enabled);
    localStorage.setItem("pretends-note-mini-player-enabled", String(enabled));
  }

  function handleEnded() {
    adjacent(1);
  }

  function forgetTrack(trackId: string) {
    const { remaining: remainingQueue, next } = queueAfterTrackRemoval(queue, trackId);
    const remainingIds = queueIds.filter((id) => id !== trackId);
    setTracks((currentTracks) => currentTracks.filter((track) => track.id !== trackId));
    setQueueIds(remainingIds);
    localStorage.setItem("pretends-note-play-queue", JSON.stringify(remainingIds));
    if (currentId !== trackId) return;
    audioRef.current?.pause();
    setPlaying(false);
    setPosition(0);
    setDuration(0);
    setPlaybackError("");
    setCurrentId(next?.id || null);
    if (next) localStorage.setItem("pretends-note-last-track", next.id);
    else localStorage.removeItem("pretends-note-last-track");
  }

  const value = useMemo<MusicPlayerContextValue>(() => ({
    tracks,
    current,
    currentId,
    playing,
    position,
    duration,
    volume,
    muted,
    mode,
    queue,
    playbackError,
    miniPlayerEnabled,
    refreshTracks,
    selectTrack,
    playQueue,
    adjacent,
    togglePlay,
    seek,
    setVolume,
    setMuted,
    setMode,
    setMiniPlayerEnabled,
    clearPlaybackError: () => setPlaybackError(""),
    forgetTrack,
  }), [tracks, current, currentId, playing, position, duration, volume, muted, mode, queue, playbackError, miniPlayerEnabled, refreshTracks]);

  return (
    <MusicPlayerContext.Provider value={value}>
      <audio
        className="global-music-audio"
        ref={audioRef}
        src={current ? convertFileSrc(current.audioPath) : undefined}
        onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration || 0);
          setPlaybackError("");
        }}
        onPlay={(event) => {
          setPlaying(true);
          recordMusicDiagnostic("media-play", { trackId: currentId, ...describeMediaState(event.currentTarget) });
        }}
        onPause={(event) => {
          setPlaying(false);
          recordMusicDiagnostic("media-pause", { trackId: currentId, ...describeMediaState(event.currentTarget) });
        }}
        onEnded={(event) => {
          recordMusicDiagnostic("media-ended", { trackId: currentId, ...describeMediaState(event.currentTarget) });
          handleEnded();
        }}
        onError={(event) => {
          setPlaying(false);
          recordMusicDiagnostic("media-error", { trackId: currentId, ...describeMediaState(event.currentTarget) });
          if (current) setPlaybackError(`无法播放《${current.title}》。文件可能已移动、损坏或格式不受支持。`);
        }}
        muted={muted}
      />
      {children}
    </MusicPlayerContext.Provider>
  );
}

export function useMusicPlayer() {
  const value = useContext(MusicPlayerContext);
  if (!value) throw new Error("useMusicPlayer must be used inside MusicPlayerProvider");
  return value;
}
