import { describe, expect, it } from "vitest";
import { buildNoteTimeline } from "./noteTimeline";
import type { NoteSummary } from "./types";

function note(
  id: string,
  createdAt: number,
  archivedAt: number | null,
): NoteSummary {
  return {
    id,
    title: id,
    excerpt: "",
    notebook: "默认笔记本",
    category: "未分类",
    tags: [],
    relativePath: `notes/${id}/note.md`,
    createdAt,
    updatedAt: createdAt,
    coverPath: null,
    coverFocusX: 50,
    coverFocusY: 50,
    coverZoom: 1,
    hasManualCover: false,
    isFavorite: false,
    pinnedAt: null,
    archivedAt,
  };
}

describe("buildNoteTimeline", () => {
  it("按创建时间自动分组并保留旧版手动归档笔记", () => {
    const timeline = buildNoteTimeline([
      note("january", new Date(2025, 0, 12).getTime(), null),
      note("august-old", new Date(2026, 7, 2).getTime(), Date.now()),
      note("august-new", new Date(2026, 7, 11).getTime(), null),
    ]);
    expect(timeline.map((item) => item.year)).toEqual([2026, 2025]);
    expect(timeline[0].months[0].items.map((item) => item.id)).toEqual([
      "august-new",
      "august-old",
    ]);
  });
});
