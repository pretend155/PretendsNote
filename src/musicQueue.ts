import type { MusicPlaylist, MusicTrack } from "./types";

export type PlayMode = "sequence" | "loop" | "shuffle";

export function sourceTracksFor(
  tracks: MusicTrack[],
  playlist?: Pick<MusicPlaylist, "trackIds">,
) {
  if (!playlist) return tracks;
  return playlist.trackIds
    .map((id) => tracks.find((track) => track.id === id))
    .filter((track): track is MusicTrack => Boolean(track));
}

export function filterMusicTracks(tracks: MusicTrack[], search: string) {
  const keyword = search.trim().toLocaleLowerCase();
  if (!keyword) return tracks;
  return tracks.filter((track) =>
    `${track.title} ${track.artist} ${track.album}`.toLocaleLowerCase().includes(keyword),
  );
}

export function trackClickAction(clickedId: string, currentId: string | null) {
  return clickedId === currentId ? "toggle" : "select";
}

export function queueAfterTrackRemoval(tracks: MusicTrack[], removedId: string) {
  const removedIndex = tracks.findIndex((track) => track.id === removedId);
  const remaining = tracks.filter((track) => track.id !== removedId);
  const next = remaining[Math.min(Math.max(removedIndex, 0), remaining.length - 1)] || null;
  return { remaining, next };
}

type NextQueueIndexInput = {
  length: number;
  currentIndex: number;
  direction: 1 | -1;
  mode: PlayMode;
  random?: () => number;
};

export function nextQueueIndex({
  length,
  currentIndex,
  direction,
  mode,
  random = Math.random,
}: NextQueueIndexInput): number | null {
  if (length <= 0) return null;
  if (mode === "shuffle") {
    if (length === 1) return 0;
    const offset = 1 + Math.floor(random() * (length - 1));
    return ((Math.max(currentIndex, 0) + offset) % length + length) % length;
  }
  const nextIndex = currentIndex < 0 ? 0 : currentIndex + direction;
  if (mode === "sequence" && (nextIndex < 0 || nextIndex >= length)) return null;
  return (nextIndex + length) % length;
}
