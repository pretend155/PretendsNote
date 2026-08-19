import { describe, expect, it } from "vitest";
import {
  parseNoteRoute,
  shouldDismissNoteRecall,
  shouldOfferNoteRecall,
} from "./noteRecall";

describe("返回刚才笔记", () => {
  it("离开阅读页或编辑页进入其他路由时显示", () => {
    expect(shouldOfferNoteRecall("/note/abc", "/bookmarks")).toBe(true);
    expect(shouldOfferNoteRecall("/editor/abc", "/music")).toBe(true);
  });

  it("在笔记之间切换时不会保留旧笔记入口", () => {
    expect(shouldOfferNoteRecall("/note/a", "/note/b")).toBe(false);
    expect(shouldDismissNoteRecall("/editor/b")).toBe(true);
  });

  it("忽略新建编辑器占位路由", () => {
    expect(parseNoteRoute("/editor/new")).toBeNull();
  });
});
