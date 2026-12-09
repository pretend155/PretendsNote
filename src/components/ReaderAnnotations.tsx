import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  Highlighter,
  ListChecks,
  MessageSquareText,
  PenLine,
  Redo2,
  Save,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  normalizeReaderText,
  readerAnnotationBrowserKey,
  readerAnnotationPath,
  readerBlockAnchor,
} from "../readerAnnotations";
import type {
  ReaderAnnotation,
  ReaderAnnotationDocument,
  ReaderAnnotationPoint,
  ReaderTextAnchor,
} from "../types";

type AnnotationTool = "hand" | "pen" | "marker" | "text" | "eraser";

type ReaderAnnotationsProps = {
  noteId: string;
  desktop: boolean;
  active: boolean;
  visible: boolean;
  reduceMotion: boolean;
  markdownRef: RefObject<HTMLDivElement | null>;
  onActiveChange: (value: boolean) => void;
  onVisibleChange: (value: boolean) => void;
  onCountChange: (value: number) => void;
  hasChapters: boolean;
};

type SelectionDraft = {
  anchor: string;
  anchorQuote: string;
  textAnchor: ReaderTextAnchor;
  left: number;
  top: number;
};

type BlockGeometry = { left: number; top: number; width: number; height: number };
type RenderedAnnotation = {
  annotation: ReaderAnnotation;
  path?: string;
  rects?: Array<{ x: number; y: number; width: number; height: number }>;
  orphaned: boolean;
};

const BLOCK_SELECTOR = "p,h1,h2,h3,h4,h5,h6,li,pre,blockquote,table,img";
const PAGE_ANCHOR = "__reader_page__";
const COLORS = ["#d85b8c", "#9b7bb8", "#63aeba", "#e3ad48"];
const WIDTH_LABELS = ["细", "中", "粗"];

function newAnnotationId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (token) => {
    const value = Math.floor(Math.random() * 16);
    return (token === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
}

function annotatableBlocks(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).filter((element) =>
    Boolean(normalizeReaderText(element.textContent || element.getAttribute("alt") || "")),
  );
}

function assignBlockAnchors(root: HTMLElement) {
  const occurrences = new Map<string, number>();
  for (const element of annotatableBlocks(root)) {
    const text = normalizeReaderText(element.textContent || element.getAttribute("alt") || "");
    const signature = `${element.tagName.toLowerCase()}:${text.slice(0, 480)}`;
    const occurrence = occurrences.get(signature) || 0;
    occurrences.set(signature, occurrence + 1);
    element.dataset.readerAnnotationAnchor = readerBlockAnchor(element.tagName, text, occurrence);
    element.dataset.readerAnnotationQuote = text.slice(0, 240);
  }
}

function blockForNode(root: HTMLElement, node: Node | null) {
  const element = node instanceof Element ? node : node?.parentElement;
  const block = element?.closest<HTMLElement>("[data-reader-annotation-anchor]") || null;
  return block && root.contains(block) ? block : null;
}

function commonSelectionBlock(root: HTMLElement, range: Range) {
  const common = range.commonAncestorContainer instanceof Element
    ? range.commonAncestorContainer
    : range.commonAncestorContainer.parentElement;
  const block = common?.closest<HTMLElement>("[data-reader-annotation-anchor]") || null;
  return block && root.contains(block) ? block : null;
}

function resolveBlock(root: HTMLElement, anchor: string, quote: string) {
  const exact = Array.from(root.querySelectorAll<HTMLElement>("[data-reader-annotation-anchor]"))
    .find((element) => element.dataset.readerAnnotationAnchor === anchor);
  if (exact) return exact;
  const normalizedQuote = normalizeReaderText(quote);
  if (!normalizedQuote) return null;
  return annotatableBlocks(root).find((element) =>
    normalizeReaderText(element.textContent || element.getAttribute("alt") || "").includes(normalizedQuote),
  ) || null;
}

function textOffset(block: HTMLElement, node: Node, offset: number) {
  const range = document.createRange();
  range.selectNodeContents(block);
  try {
    range.setEnd(node, offset);
    return range.toString().length;
  } catch {
    return 0;
  }
}

function pointAtTextOffset(block: HTMLElement, requested: number) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, requested);
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent?.length || 0;
    if (remaining <= length) return { node, offset: remaining };
    remaining -= length;
    node = walker.nextNode();
  }
  return { node: block as Node, offset: block.childNodes.length };
}

function rangeForTextAnchor(block: HTMLElement, anchor: ReaderTextAnchor) {
  const text = block.textContent || "";
  let start = anchor.start;
  let end = anchor.end;
  if (text.slice(start, end) !== anchor.exact) {
    const match = text.indexOf(anchor.exact);
    if (match < 0) return null;
    start = match;
    end = match + anchor.exact.length;
  }
  const startPoint = pointAtTextOffset(block, start);
  const endPoint = pointAtTextOffset(block, end);
  const range = document.createRange();
  try {
    range.setStart(startPoint.node, startPoint.offset);
    range.setEnd(endPoint.node, endPoint.offset);
    return range;
  } catch {
    return null;
  }
}

function annotationSummary(annotation: ReaderAnnotation) {
  if (annotation.comment) return annotation.comment;
  if (annotation.textAnchor?.exact) return annotation.textAnchor.exact;
  return annotation.anchorQuote || (annotation.kind === "marker" ? "荧光笔标记" : "自由画笔");
}

export function ReaderAnnotations({
  noteId,
  desktop,
  active,
  visible,
  reduceMotion,
  markdownRef,
  onActiveChange,
  onVisibleChange,
  onCountChange,
  hasChapters,
}: ReaderAnnotationsProps) {
  const [annotations, setAnnotations] = useState<ReaderAnnotation[]>([]);
  const [tool, setTool] = useState<AnnotationTool>("hand");
  const [color, setColor] = useState(COLORS[0]);
  const [widthLevel, setWidthLevel] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState("");
  const [layoutTick, setLayoutTick] = useState(0);
  const [dimensions, setDimensions] = useState({ width: 1, height: 1 });
  const [draftStroke, setDraftStroke] = useState<ReaderAnnotation | null>(null);
  const [selectionDraft, setSelectionDraft] = useState<SelectionDraft | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingComment, setEditingComment] = useState("");
  const [openCommentId, setOpenCommentId] = useState<string | null>(null);
  const [spacePanning, setSpacePanning] = useState(false);
  const undoStack = useRef<ReaderAnnotation[][]>([]);
  const redoStack = useRef<ReaderAnnotation[][]>([]);
  const drawingBlock = useRef<HTMLElement | null>(null);
  const saveChain = useRef(Promise.resolve());
  const savedTimer = useRef<number | null>(null);

  const persist = useCallback((next: ReaderAnnotation[]) => {
    setSaveState("saving");
    setError("");
    const operation = async () => {
      if (desktop) {
        await invoke<ReaderAnnotationDocument>("save_note_annotations", {
          input: { noteId, annotations: next },
        });
      } else {
        localStorage.setItem(
          readerAnnotationBrowserKey(noteId),
          JSON.stringify({ version: 1, noteId, annotations: next }),
        );
      }
    };
    saveChain.current = saveChain.current
      .catch(() => undefined)
      .then(operation)
      .then(() => {
        setSaveState("saved");
        if (savedTimer.current) window.clearTimeout(savedTimer.current);
        savedTimer.current = window.setTimeout(() => setSaveState("idle"), 1500);
      })
      .catch((reason) => {
        setSaveState("error");
        setError(reason instanceof Error ? reason.message : String(reason));
      });
  }, [desktop, noteId]);

  const commit = useCallback((next: ReaderAnnotation[], recordHistory = true) => {
    setAnnotations((current) => {
      if (recordHistory) {
        undoStack.current = [...undoStack.current.slice(-39), current];
        redoStack.current = [];
      }
      return next;
    });
    persist(next);
  }, [persist]);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setError("");
    setSelectionDraft(null);
    setDraftStroke(null);
    setOpenCommentId(null);
    undoStack.current = [];
    redoStack.current = [];
    const load = desktop
      ? invoke<ReaderAnnotationDocument>("get_note_annotations", { noteId })
      : Promise.resolve(JSON.parse(localStorage.getItem(readerAnnotationBrowserKey(noteId)) || "null") as ReaderAnnotationDocument | null);
    void load.then((document) => {
      if (cancelled) return;
      setAnnotations(document?.annotations || []);
      setLoaded(true);
    }).catch((reason) => {
      if (cancelled) return;
      setError(reason instanceof Error ? reason.message : String(reason));
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, [desktop, noteId]);

  useEffect(() => onCountChange(annotations.length), [annotations.length, onCountChange]);

  useLayoutEffect(() => {
    const root = markdownRef.current;
    if (!root) return;
    const update = () => {
      assignBlockAnchors(root);
      setDimensions({ width: Math.max(1, root.scrollWidth), height: Math.max(1, root.scrollHeight) });
      setLayoutTick((value) => value + 1);
    };
    const frame = requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    observer.observe(root);
    root.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [markdownRef, noteId]);

  useEffect(() => {
    if (!active) {
      setSelectionDraft(null);
      setCommentOpen(false);
      setDraftStroke(null);
      drawingBlock.current = null;
      setTool("hand");
    }
  }, [active]);

  useEffect(() => {
    if (!active || tool !== "text") return;
    const root = markdownRef.current;
    if (!root) return;
    const captureSelection = () => {
      requestAnimationFrame(() => {
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
          setSelectionDraft(null);
          return;
        }
        const range = selection.getRangeAt(0);
        const startBlock = blockForNode(root, range.startContainer);
        const endBlock = blockForNode(root, range.endContainer);
        const sharedBlock = startBlock === endBlock ? startBlock : commonSelectionBlock(root, range);
        if (!sharedBlock) {
          setError("文字批注需要在同一段落、标题或表格单元内选择。请缩小选择范围。");
          setSelectionDraft(null);
          return;
        }
        const exact = range.toString();
        if (!exact.trim()) return;
        const start = textOffset(sharedBlock, range.startContainer, range.startOffset);
        const end = textOffset(sharedBlock, range.endContainer, range.endOffset);
        const blockText = sharedBlock.textContent || "";
        const rect = range.getBoundingClientRect();
        setSelectionDraft({
          anchor: sharedBlock.dataset.readerAnnotationAnchor || "",
          anchorQuote: sharedBlock.dataset.readerAnnotationQuote || "",
          textAnchor: {
            exact,
            prefix: blockText.slice(Math.max(0, start - 32), start),
            suffix: blockText.slice(end, end + 32),
            start,
            end,
          },
          left: Math.max(16, Math.min(window.innerWidth - 250, rect.left + rect.width / 2 - 110)),
          top: Math.max(70, Math.min(window.innerHeight - 190, rect.bottom + 10)),
        });
        setError("");
      });
    };
    root.addEventListener("pointerup", captureSelection);
    return () => root.removeEventListener("pointerup", captureSelection);
  }, [active, markdownRef, tool]);

  const geometries = useMemo<RenderedAnnotation[]>(() => {
    void layoutTick;
    const root = markdownRef.current;
    if (!root) return [];
    const rootRect = root.getBoundingClientRect();
    return annotations.map((annotation) => {
      if (annotation.anchor === PAGE_ANCHOR && annotation.kind !== "text") {
        return {
          annotation,
          path: readerAnnotationPath(annotation.points, {
            left: 0,
            top: 0,
            width: dimensions.width,
            height: dimensions.height,
          }),
          orphaned: false,
        };
      }
      const block = resolveBlock(root, annotation.anchor, annotation.anchorQuote);
      if (!block) return { annotation, orphaned: true };
      const blockRect = block.getBoundingClientRect();
      const geometry: BlockGeometry = {
        left: blockRect.left - rootRect.left,
        top: blockRect.top - rootRect.top,
        width: Math.max(1, blockRect.width),
        height: Math.max(1, blockRect.height),
      };
      if (annotation.kind !== "text") {
        return { annotation, path: readerAnnotationPath(annotation.points, geometry), orphaned: false };
      }
      const range = annotation.textAnchor ? rangeForTextAnchor(block, annotation.textAnchor) : null;
      if (!range) return { annotation, orphaned: true };
      const rects = Array.from(range.getClientRects()).map((rect) => ({
        x: rect.left - rootRect.left,
        y: rect.top - rootRect.top + rect.height * 0.13,
        width: rect.width,
        height: rect.height * 0.82,
      }));
      return { annotation, rects, orphaned: rects.length === 0 };
    });
  }, [annotations, dimensions.height, dimensions.width, layoutTick, markdownRef]);

  const commentPins = useMemo(() => geometries
    .filter((item) => !item.orphaned && Boolean(item.annotation.comment) && Boolean(item.rects?.length))
    .map((item) => ({
      annotation: item.annotation,
      rect: item.rects![item.rects!.length - 1],
    }))
    .sort((left, right) => left.rect.y - right.rect.y || left.rect.x - right.rect.x)
    .map((item, index) => ({ ...item, number: index + 1 })), [geometries]);

  const commentNumberById = useMemo(
    () => new Map(commentPins.map((item) => [item.annotation.id, item.number])),
    [commentPins],
  );

  const draftGeometry = useMemo(() => {
    void layoutTick;
    const root = markdownRef.current;
    const block = drawingBlock.current;
    if (!root || !draftStroke) return "";
    if (draftStroke.anchor === PAGE_ANCHOR) {
      return readerAnnotationPath(draftStroke.points, {
        left: 0,
        top: 0,
        width: dimensions.width,
        height: dimensions.height,
      });
    }
    if (!block) return "";
    const rootRect = root.getBoundingClientRect();
    const blockRect = block.getBoundingClientRect();
    return readerAnnotationPath(draftStroke.points, {
      left: blockRect.left - rootRect.left,
      top: blockRect.top - rootRect.top,
      width: blockRect.width,
      height: blockRect.height,
    });
  }, [dimensions.height, dimensions.width, draftStroke, layoutTick, markdownRef]);

  function currentWidth(nextTool = tool) {
    const widths = nextTool === "marker" ? [12, 20, 30] : [2, 4, 7];
    return widths[widthLevel];
  }

  function pointForPage(event: ReactPointerEvent<SVGSVGElement>): ReaderAnnotationPoint {
    const root = markdownRef.current;
    if (!root) return { x: 0, y: 0 };
    const rect = root.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, dimensions.width))),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, dimensions.height))),
    };
  }

  function beginStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (spacePanning) return;
    if (tool === "eraser") {
      const target = (event.target as Element).closest<SVGElement>("[data-annotation-id]");
      const targetId = target?.dataset.annotationId;
      if (targetId) commit(annotations.filter((annotation) => annotation.id !== targetId));
      return;
    }
    if (tool !== "pen" && tool !== "marker") return;
    if (!markdownRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingBlock.current = null;
    const timestamp = Date.now();
    setDraftStroke({
      id: newAnnotationId(),
      kind: tool,
      anchor: PAGE_ANCHOR,
      anchorQuote: "整页自由批注",
      color,
      width: currentWidth(tool),
      points: [pointForPage(event)],
      textAnchor: null,
      comment: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }

  function extendStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (!draftStroke || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.preventDefault();
    const point = pointForPage(event);
    const previous = draftStroke.points[draftStroke.points.length - 1];
    if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) < 0.004) return;
    setDraftStroke({ ...draftStroke, points: [...draftStroke.points, point] });
  }

  function finishStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (draftStroke && draftStroke.points.length > 1) commit([...annotations, draftStroke]);
    setDraftStroke(null);
    drawingBlock.current = null;
  }

  function addTextAnnotation(comment: string | null) {
    if (!selectionDraft) return;
    const timestamp = Date.now();
    const next: ReaderAnnotation = {
      id: newAnnotationId(),
      kind: "text",
      anchor: selectionDraft.anchor,
      anchorQuote: selectionDraft.anchorQuote,
      color,
      width: 1,
      points: [],
      textAnchor: selectionDraft.textAnchor,
      comment: comment?.trim() || null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    commit([...annotations, next]);
    window.getSelection()?.removeAllRanges();
    setSelectionDraft(null);
    setCommentOpen(false);
    setCommentDraft("");
  }

  function removeAnnotation(id: string) {
    commit(annotations.filter((annotation) => annotation.id !== id));
    if (openCommentId === id) setOpenCommentId(null);
    if (editingCommentId === id) {
      setEditingCommentId(null);
      setEditingComment("");
    }
  }

  function undo() {
    const previous = undoStack.current.at(-1);
    if (!previous) return;
    undoStack.current = undoStack.current.slice(0, -1);
    redoStack.current = [...redoStack.current.slice(-39), annotations];
    commit(previous, false);
  }

  function redo() {
    const next = redoStack.current.at(-1);
    if (!next) return;
    redoStack.current = redoStack.current.slice(0, -1);
    undoStack.current = [...undoStack.current.slice(-39), annotations];
    commit(next, false);
  }

  function jumpTo(annotation: ReaderAnnotation) {
    const root = markdownRef.current;
    const block = root ? resolveBlock(root, annotation.anchor, annotation.anchorQuote) : null;
    block?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  }

  function saveEditedComment() {
    if (!editingCommentId) return;
    const timestamp = Date.now();
    commit(annotations.map((annotation) => annotation.id === editingCommentId
      ? { ...annotation, comment: editingComment.trim() || null, updatedAt: timestamp }
      : annotation));
    setEditingCommentId(null);
    setEditingComment("");
  }

  useEffect(() => {
    if (!openCommentId) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest(".reader-annotation-pin,.reader-annotation-comment-card")) return;
      setOpenCommentId(null);
      setEditingCommentId(null);
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenCommentId(null);
        setEditingCommentId(null);
      }
    };
    window.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("keydown", closeWithEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("keydown", closeWithEscape);
    };
  }, [openCommentId]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing = target?.matches("input,textarea,[contenteditable='true']");
      if (event.key === "Escape" && !editing) {
        setSelectionDraft(null);
        setCommentOpen(false);
        onActiveChange(false);
      } else if (event.code === "Space" && !editing && ["pen", "marker", "eraser"].includes(tool)) {
        event.preventDefault();
        setSpacePanning(true);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !editing) {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpacePanning(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [active, annotations, onActiveChange, tool]);

  const overlay = markdownRef.current && visible ? createPortal(
    <svg
      className={`reader-annotation-layer ${active && !spacePanning && ["pen", "marker", "eraser"].includes(tool) ? "drawing" : ""} tool-${tool}`}
      width={dimensions.width}
      height={dimensions.height}
      viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
      aria-hidden="true"
      onPointerDown={beginStroke}
      onPointerMove={extendStroke}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
    >
      {geometries.map(({ annotation, path, rects, orphaned }) => orphaned ? null : annotation.kind === "text" ? (
        <g key={annotation.id} data-annotation-id={annotation.id}>
          {rects?.map((rect, index) => <rect key={index} x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx={3} fill={annotation.color} opacity={annotation.comment ? .3 : .24} />)}
        </g>
      ) : (
        <path
          key={annotation.id}
          data-annotation-id={annotation.id}
          d={path}
          fill="none"
          stroke={annotation.color}
          strokeWidth={annotation.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={annotation.kind === "marker" ? .3 : .88}
        />
      ))}
      {draftStroke && draftGeometry && <path d={draftGeometry} fill="none" stroke={draftStroke.color} strokeWidth={draftStroke.width} strokeLinecap="round" strokeLinejoin="round" opacity={draftStroke.kind === "marker" ? .3 : .88} />}
    </svg>,
    markdownRef.current,
  ) : null;

  const openCommentPin = commentPins.find((item) => item.annotation.id === openCommentId) || null;
  const commentPinLayer = markdownRef.current && visible ? createPortal(<>
    {commentPins.map((item) => <button
      key={item.annotation.id}
      type="button"
      className={`reader-annotation-pin ${openCommentId === item.annotation.id ? "active" : ""}`}
      style={{ left: item.rect.x + item.rect.width + 3, top: item.rect.y }}
      onClick={() => setOpenCommentId((current) => current === item.annotation.id ? null : item.annotation.id)}
      aria-label={`查看旁注 ${item.number}`}
      aria-expanded={openCommentId === item.annotation.id}
    >{item.number}</button>)}
    {openCommentPin && <section
      className="reader-annotation-comment-card"
      style={{
        left: Math.max(8, Math.min(dimensions.width - 292, openCommentPin.rect.x + openCommentPin.rect.width + 18)),
        top: openCommentPin.rect.y + openCommentPin.rect.height + 14,
      }}
      aria-label={`旁注 ${openCommentPin.number}`}
    >
      <header><span>旁注 {String(openCommentPin.number).padStart(2, "0")}</span><button onClick={() => setOpenCommentId(null)} aria-label="关闭旁注"><X size={13} /></button></header>
      <blockquote>{openCommentPin.annotation.textAnchor?.exact}</blockquote>
      {editingCommentId === openCommentPin.annotation.id ? <div className="annotation-pin-edit">
        <textarea autoFocus value={editingComment} onChange={(event) => setEditingComment(event.target.value)} />
        <footer><button onClick={() => setEditingCommentId(null)}>取消</button><button onClick={saveEditedComment}><Check size={12} />保存</button></footer>
      </div> : <p>{openCommentPin.annotation.comment}</p>}
      {editingCommentId !== openCommentPin.annotation.id && <footer>
        <button onClick={() => { setEditingCommentId(openCommentPin.annotation.id); setEditingComment(openCommentPin.annotation.comment || ""); }}>编辑</button>
        <button className="danger" onClick={() => removeAnnotation(openCommentPin.annotation.id)}>删除</button>
      </footer>}
    </section>}
  </>, markdownRef.current) : null;

  return <>
    {overlay}
    {commentPinLayer}
    {createPortal(<button
      type="button"
      className={`reader-annotation-fab ${active ? "active" : ""}`}
      onClick={() => onActiveChange(!active)}
      aria-label={active ? "收起批注笔袋" : "展开批注笔袋"}
      aria-expanded={active}
      title={active ? "收起批注笔袋" : "展开批注笔袋"}
    ><PenLine size={18} />{annotations.length > 0 && <b>{annotations.length}</b>}</button>, document.body)}
    {active && createPortal(<aside className={`reader-annotation-tools ${hasChapters ? "has-chapters" : ""}`} aria-label="阅读批注工具">
      <header><span><PenLine size={15} />批注笔袋</span><button onClick={() => onActiveChange(false)} aria-label="完成批注"><Check size={15} /></button></header>
      <div className="annotation-tool-row">
        <button className={tool === "hand" ? "active" : ""} onClick={() => setTool("hand")} title="手掌：滚动与点击"><Hand size={17} /><small>浏览</small></button>
        <button className={tool === "pen" ? "active" : ""} onClick={() => setTool("pen")} title="自由画笔"><PenLine size={17} /><small>画笔</small></button>
        <button className={tool === "marker" ? "active" : ""} onClick={() => setTool("marker")} title="荧光笔"><Highlighter size={17} /><small>涂抹</small></button>
        <button className={tool === "text" ? "active" : ""} onClick={() => setTool("text")} title="选择文字添加高亮或旁注"><MessageSquareText size={17} /><small>旁注</small></button>
        <button className={tool === "eraser" ? "active" : ""} onClick={() => setTool("eraser")} title="点击笔迹删除"><Eraser size={17} /><small>橡皮</small></button>
      </div>
      <div className="annotation-palette" aria-label="批注颜色">
        {COLORS.map((item) => <button key={item} className={color === item ? "active" : ""} style={{ "--annotation-color": item } as CSSProperties} onClick={() => setColor(item)} aria-label={`选择颜色 ${item}`} />)}
      </div>
      <div className="annotation-tool-actions">
        <button onClick={() => setWidthLevel((value) => (value + 1) % 3)} disabled={tool === "hand" || tool === "text" || tool === "eraser"} title="切换画笔粗细"><i style={{ height: `${Math.max(2, currentWidth() / 3)}px` }} />{WIDTH_LABELS[widthLevel]}</button>
        <button onClick={undo} disabled={!undoStack.current.length} title="撤销"><Undo2 size={15} /></button>
        <button onClick={redo} disabled={!redoStack.current.length} title="重做"><Redo2 size={15} /></button>
        <button onClick={() => onVisibleChange(!visible)} title={visible ? "隐藏全部批注" : "显示全部批注"}>{visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
        <button className={listOpen ? "active" : ""} onClick={() => setListOpen((value) => !value)} title="批注目录"><ListChecks size={15} /><b>{annotations.length}</b></button>
      </div>
      <footer className={`annotation-save-state ${saveState}`}><Save size={12} />{!loaded ? "载入批注…" : saveState === "saving" ? "正在保存…" : saveState === "error" ? "保存失败" : saveState === "saved" ? "已自动保存" : "修改后自动保存"}</footer>
      {error && <p className="annotation-error">{error}</p>}
    </aside>, document.body)}

    {active && selectionDraft && createPortal(<section className="reader-selection-tools" style={{ left: selectionDraft.left, top: selectionDraft.top }}>
      {!commentOpen ? <>
        <button onPointerDown={(event) => event.preventDefault()} onClick={() => addTextAnnotation(null)}><Highlighter size={14} />标记</button>
        <button onPointerDown={(event) => event.preventDefault()} onClick={() => setCommentOpen(true)}><MessageSquareText size={14} />添加旁注</button>
        <button onPointerDown={(event) => event.preventDefault()} onClick={() => setSelectionDraft(null)} aria-label="取消"><X size={14} /></button>
      </> : <div className="reader-comment-compose">
        <span>写在“{selectionDraft.textAnchor.exact.slice(0, 24)}{selectionDraft.textAnchor.exact.length > 24 ? "…" : ""}”旁边</span>
        <textarea autoFocus value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} maxLength={20000} placeholder="写下理解、疑问或联想…" />
        <footer><button onClick={() => setCommentOpen(false)}>返回</button><button className="primary-button compact" onClick={() => addTextAnnotation(commentDraft)} disabled={!commentDraft.trim()}>保存旁注</button></footer>
      </div>}
    </section>, document.body)}

    {active && listOpen && createPortal(<aside className={`reader-annotation-list ${hasChapters ? "has-chapters" : ""}`} aria-label="批注目录">
      <header><div><p>Annotation index</p><h2>批注目录</h2></div><button onClick={() => setListOpen(false)} aria-label="关闭批注目录"><X size={15} /></button></header>
      <div>{!annotations.length && <p className="annotation-empty">还没有批注。用画笔圈出重点，或选择文字添加旁注。</p>}
        {annotations.map((annotation, index) => {
          const orphaned = geometries.find((item) => item.annotation.id === annotation.id)?.orphaned;
          return <article key={annotation.id} className={orphaned ? "orphaned" : ""}>
            <button className="annotation-index-main" onClick={() => jumpTo(annotation)}><i style={{ background: annotation.color }} /><span><small>{String(commentNumberById.get(annotation.id) ?? index + 1).padStart(2, "0")} · {annotation.kind === "pen" ? "画笔" : annotation.kind === "marker" ? "涂抹" : annotation.comment ? "文字旁注" : "文字标记"}</small><strong>{annotationSummary(annotation)}</strong>{orphaned && <em>原文已变化，暂时无法定位</em>}</span></button>
            {annotation.comment && (editingCommentId === annotation.id ? <div className="annotation-comment-edit"><textarea value={editingComment} onChange={(event) => setEditingComment(event.target.value)} /><button onClick={saveEditedComment}><Check size={13} />保存</button></div> : <button className="annotation-edit-comment" onClick={() => { setEditingCommentId(annotation.id); setEditingComment(annotation.comment || ""); }}>编辑旁注</button>)}
            <button className="annotation-delete" onClick={() => removeAnnotation(annotation.id)} aria-label="删除批注"><Trash2 size={14} /></button>
          </article>;
        })}
      </div>
    </aside>, document.body)}
  </>;
}
