import type { CSSProperties } from "react";
import type { ReaderSettings } from "./types";

export type ReaderHeading = {
  id: string;
  depth: 2 | 3 | 4;
  text: string;
};

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontSize: 16,
  lineHeight: 1.9,
  contentWidth: 780,
  paperTone: "white",
};

export const PAPER_TONES = [
  { value: "white", label: "素白", color: "#FFFDFC" },
  { value: "blush", label: "柔粉", color: "#FFF7FA" },
  { value: "warm", label: "暖纸", color: "#FBF5E9" },
] as const;

function plainHeading(value: string) {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_~`]/g, "")
    .replace(/\s+#+\s*$/, "")
    .trim();
}

export function parseReaderHeadings(markdown: string): ReaderHeading[] {
  const headings: ReaderHeading[] = [];
  let fenced = false;
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const match = /^\s{0,3}(#{2,4})\s+(.+?)\s*$/.exec(line);
    const setext = line.trim() && /^\s*-{2,}\s*$/.test(lines[lineIndex + 1] || "") ? line : "";
    if (!match && !setext) continue;
    const text = plainHeading(match?.[2] || setext);
    if (!text) continue;
    headings.push({
      id: `reader-section-${headings.length + 1}`,
      depth: (match ? match[1].length : 2) as 2 | 3 | 4,
      text,
    });
    if (setext) lineIndex += 1;
  }
  return headings;
}

export function remarkReaderHeadingIds() {
  return (tree: { type?: string; depth?: number; data?: { hProperties?: Record<string, unknown> }; children?: unknown[] }) => {
    let index = 0;
    tree.children?.forEach((child) => {
      const node = child as typeof tree;
      if (node.type === "heading" && node.depth && node.depth >= 2 && node.depth <= 4) {
        index += 1;
        node.data = node.data || {};
        node.data.hProperties = { ...(node.data.hProperties || {}), id: `reader-section-${index}` };
      }
    });
  };
}

export function readerVariables(settings: ReaderSettings): CSSProperties {
  const paper = PAPER_TONES.find((tone) => tone.value === settings.paperTone)?.color || PAPER_TONES[0].color;
  return {
    "--reader-font-size": `${settings.fontSize}px`,
    "--reader-line-height": String(settings.lineHeight),
    "--reader-content-width": `${settings.contentWidth}px`,
    "--reader-paper": paper,
  } as CSSProperties;
}
