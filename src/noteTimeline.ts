import type { NoteSummary } from "./types";

export type NoteTimelineYear = {
  year: number;
  months: Array<{ month: number; items: NoteSummary[] }>;
};

export function buildNoteTimeline(notes: NoteSummary[]): NoteTimelineYear[] {
  const years = new Map<number, Map<number, NoteSummary[]>>();
  [...notes]
    .sort((left, right) => right.createdAt - left.createdAt)
    .forEach((note) => {
      const date = new Date(note.createdAt);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      if (!years.has(year)) years.set(year, new Map());
      const months = years.get(year)!;
      if (!months.has(month)) months.set(month, []);
      months.get(month)!.push(note);
    });
  return Array.from(years, ([year, months]) => ({
    year,
    months: Array.from(months, ([month, items]) => ({ month, items })),
  }));
}
