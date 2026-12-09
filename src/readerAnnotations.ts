import type { ReaderAnnotationPoint } from "./types";

export function normalizeReaderText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

export function readerTextHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function readerBlockAnchor(tagName: string, text: string, occurrence: number) {
  return `${tagName.toLowerCase()}-${readerTextHash(normalizeReaderText(text).slice(0, 480))}-${occurrence}`;
}

export function readerAnnotationPath(
  points: ReaderAnnotationPoint[],
  rect: { left: number; top: number; width: number; height: number },
) {
  if (!points.length) return "";
  return points
    .map((point, index) => {
      const x = rect.left + point.x * rect.width;
      const y = rect.top + point.y * rect.height;
      return `${index ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
}

export const readerAnnotationBrowserKey = (noteId: string) =>
  `pretend-reader-annotations:${noteId}`;
