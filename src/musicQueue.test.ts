import { describe, expect, it } from "vitest";
import { filterMusicTracks, nextQueueIndex, queueAfterTrackRemoval, sourceTracksFor, trackClickAction } from "./musicQueue";
import type { MusicTrack } from "./types";

function track(id: string, title: string): MusicTrack {
  return {
    id,
    title,
    artist: `歌手 ${id}`,
    album: "测试专辑",
    audioPath: `${id}.mp3`,
    lyrics: null,
    createdAt: 0,
    lastPlayedAt: null,
  };
}

const tracks = [track("a", "春日"), track("b", "夏夜"), track("c", "秋风")];

describe("音乐来源队列", () => {
  it("搜索只过滤展示，不改变全部歌曲来源队列", () => {
    const source = sourceTracksFor(tracks);
    const visible = filterMusicTracks(source, "夏夜");

    expect(visible.map((item) => item.id)).toEqual(["b"]);
    expect(source.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("歌单严格按照歌单顺序生成来源队列", () => {
    const source = sourceTracksFor(tracks, { trackIds: ["c", "a", "missing"] });

    expect(source.map((item) => item.id)).toEqual(["c", "a"]);
  });

  it("再次点击当前歌曲时切换播放状态而不是重复选歌", () => {
    expect(trackClickAction("b", "b")).toBe("toggle");
    expect(trackClickAction("c", "b")).toBe("select");
  });

  it("删除当前歌曲后选择队列中的下一首且不会自动重排", () => {
    const result = queueAfterTrackRemoval(tracks, "b");
    expect(result.remaining.map((item) => item.id)).toEqual(["a", "c"]);
    expect(result.next?.id).toBe("c");
  });
});

describe("播放模式", () => {
  it("顺序播放在队尾回到第一首并继续", () => {
    expect(nextQueueIndex({ length: 3, currentIndex: 2, direction: 1, mode: "sequence" })).toBe(0);
  });

  it("顺序播放在队首点击上一首会回到最后一首", () => {
    expect(nextQueueIndex({ length: 3, currentIndex: 0, direction: -1, mode: "sequence" })).toBe(2);
  });

  it("列表循环在队尾回到第一首", () => {
    expect(nextQueueIndex({ length: 3, currentIndex: 2, direction: 1, mode: "loop" })).toBe(0);
  });

  it("随机播放在多首歌曲时不会立即重复当前歌曲", () => {
    expect(nextQueueIndex({ length: 3, currentIndex: 1, direction: 1, mode: "shuffle", random: () => 0 })).toBe(2);
  });
});
