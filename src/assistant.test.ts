import { describe, expect, it } from "vitest";
import { ASSISTANT_LAUNCH_LINES, ASSISTANT_TOUCH_LINES, DEFAULT_ASSISTANT_SETTINGS, assistantPageMode, randomDifferent } from "./assistant";

describe("看板娘", () => {
  it("编辑与阅读页面进入专注收起状态", () => {
    expect(assistantPageMode("/editor/abc", true)).toBe("focus");
    expect(assistantPageMode("/note/abc", true)).toBe("focus");
    expect(assistantPageMode("/galgames", true)).toBe("normal");
    expect(assistantPageMode("/editor/abc", false)).toBe("normal");
  });

  it("启动和点击台词池保持约定内容", () => {
    expect(ASSISTANT_LAUNCH_LINES).toHaveLength(4);
    expect(ASSISTANT_LAUNCH_LINES).toContain("Ciallo～ (∠・ω< )⌒★");
    expect(ASSISTANT_TOUCH_LINES.map((item) => item.text)).toEqual([
      "Ciallo～ (∠・ω< )⌒★",
      "HENTAI!",
      "喵呼呼~",
      "uu（呜…）",
    ]);
  });

  it("随机选择会避开上一句", () => {
    const previous = ASSISTANT_LAUNCH_LINES[0];
    for (let index = 0; index < 30; index += 1) {
      expect(randomDifferent(ASSISTANT_LAUNCH_LINES, previous)).not.toBe(previous);
    }
  });

  it("默认位于左下角并提供可调视线和台词", () => {
    expect(DEFAULT_ASSISTANT_SETTINGS.side).toBe("left");
    expect(DEFAULT_ASSISTANT_SETTINGS.eyeTrackingStrength).toBeGreaterThan(0);
    expect(DEFAULT_ASSISTANT_SETTINGS.headTrackingStrength).toBeGreaterThan(0);
    expect(DEFAULT_ASSISTANT_SETTINGS.launchLines.length).toBeGreaterThan(0);
    expect(DEFAULT_ASSISTANT_SETTINGS.wakeLines.length).toBeGreaterThan(0);
  });
});
