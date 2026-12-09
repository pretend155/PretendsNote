import { describe, expect, it } from "vitest";
import { normalizeReaderText, readerAnnotationPath, readerBlockAnchor } from "./readerAnnotations";

describe("reader annotations", () => {
  it("builds stable block anchors from normalized text", () => {
    expect(readerBlockAnchor("P", "  一段   文字 ", 0)).toBe(readerBlockAnchor("p", "一段 文字", 0));
    expect(readerBlockAnchor("p", "一段文字", 1)).not.toBe(readerBlockAnchor("p", "一段文字", 0));
  });

  it("maps normalized stroke points into a resized block", () => {
    expect(readerAnnotationPath([{ x: 0, y: 0 }, { x: 1, y: 0.5 }], { left: 10, top: 20, width: 200, height: 100 }))
      .toBe("M10.00 20.00 L210.00 70.00");
  });

  it("collapses whitespace without changing readable content", () => {
    expect(normalizeReaderText("A\n\tB   C")).toBe("A B C");
  });
});
