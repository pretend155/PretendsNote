import { describe, expect, it } from "vitest";
import { nextBackTopVisibility } from "./readerScroll";

describe("阅读页返回顶部按钮", () => {
  it("开始有效向下阅读后显示", () => {
    expect(nextBackTopVisibility(120, 140, false)).toBe(true);
  });

  it("向上翻阅时立即隐藏", () => {
    expect(nextBackTopVisibility(520, 500, true)).toBe(false);
  });

  it("顶部附近始终隐藏且微小抖动不改变状态", () => {
    expect(nextBackTopVisibility(100, 115, true)).toBe(false);
    expect(nextBackTopVisibility(500, 502, true)).toBe(true);
  });
});
