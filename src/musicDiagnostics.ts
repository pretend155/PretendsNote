export type MusicDiagnosticEvent =
  | "track-selected"
  | "media-play"
  | "media-pause"
  | "media-ended"
  | "media-error"
  | "window-error"
  | "unhandled-rejection";

export type MusicDiagnosticEntry = {
  event: MusicDiagnosticEvent;
  at: string;
  detail?: Record<string, string | number | boolean | null>;
};

const STORAGE_KEY = "pretends-note-music-diagnostics";
const MAX_ENTRIES = 60;

export function recordMusicDiagnostic(
  event: MusicDiagnosticEvent,
  detail?: MusicDiagnosticEntry["detail"],
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
) {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "[]");
    const entries: MusicDiagnosticEntry[] = Array.isArray(parsed) ? parsed : [];
    entries.push({ event, at: new Date().toISOString(), detail });
    storage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    // Diagnostics must never interfere with playback.
  }
}

export function describeMediaState(audio: HTMLAudioElement) {
  return {
    currentTime: Number(audio.currentTime.toFixed(2)),
    duration: Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(2)) : 0,
    ended: audio.ended,
    readyState: audio.readyState,
    networkState: audio.networkState,
  };
}
