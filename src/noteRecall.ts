export type NoteRoute = {
  kind: "reader" | "editor";
  id: string;
};

export function parseNoteRoute(pathname: string): NoteRoute | null {
  const match = pathname.match(/^\/(note|editor)\/([^/?#]+)$/);
  if (!match || match[2] === "new") return null;
  return {
    kind: match[1] === "editor" ? "editor" : "reader",
    id: decodeURIComponent(match[2]),
  };
}

export function shouldOfferNoteRecall(previousPath: string, currentPath: string) {
  return Boolean(parseNoteRoute(previousPath) && !parseNoteRoute(currentPath));
}

export function shouldDismissNoteRecall(currentPath: string) {
  return Boolean(parseNoteRoute(currentPath));
}
