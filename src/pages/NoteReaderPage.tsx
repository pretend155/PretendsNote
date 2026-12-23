import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  Focus,
  ListTree,
  Pencil,
  Settings2,
  Share2,
  X,
  Heart,
  Pin,
  ChevronsUp,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useLibrary } from "../library";
import { usePreferences } from "../preferences";
import {
  PAPER_TONES,
  parseReaderHeadings,
  readerVariables,
  remarkReaderHeadingIds,
} from "../reader";
import type { NoteDocument, ReaderSettings, ReadingProgress } from "../types";
import { nextBackTopVisibility } from "../readerScroll";
import { releaseTextInteraction } from "../interaction";
import { ReaderAnnotations } from "../components/ReaderAnnotations";
import { ShareCardDialog } from "../components/ShareCardDialog";
import { ImageZoomLightbox } from "../components/ImageZoomLightbox";

const browserProgressKey = (id: string) => `pretend-reader-progress:${id}`;

export function NoteReaderPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as {
    returnTo?: string;
    restoreReadingPosition?: boolean;
  } | null;
  const returnTo = routeState?.returnTo || "/notes";
  const { desktop, getNote, notes, setNoteState } = useLibrary();
  const { readerSettings, saveReaderSettings, reduceMotion, nickname } = usePreferences();
  const [note, setNote] = useState<NoteDocument | null>(null);
  const [error, setError] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressReady, setProgressReady] = useState(false);
  const [resumeProgress, setResumeProgress] = useState<number | null>(null);
  const [activeHeading, setActiveHeading] = useState("");
  const [readerDraft, setReaderDraft] =
    useState<ReaderSettings>(readerSettings);
  const [settingsError, setSettingsError] = useState("");
  const [stateError, setStateError] = useState("");
  const [showBackTop, setShowBackTop] = useState(false);
  const [annotationMode, setAnnotationMode] = useState(false);
  const [annotationsVisible, setAnnotationsVisible] = useState(true);
  const [annotationCount, setAnnotationCount] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareInitialExcerpt, setShareInitialExcerpt] = useState("");
  const [zoomImage, setZoomImage] = useState<{ src: string; alt: string } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const markdownRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const progressSaveTimer = useRef<number | null>(null);
  const readerSaveTimer = useRef<number | null>(null);
  const focusModeRef = useRef(false);
  const lastScrollTopRef = useRef(0);

  const headings = useMemo(
    () => parseReaderHeadings(note?.content || ""),
    [note?.content],
  );

  useEffect(() => {
    let active = true;
    setNote(null);
    setError("");
    setFocusMode(false);
    setAnnotationMode(false);
    setAnnotationsVisible(true);
    focusModeRef.current = false;
    setProgress(0);
    setProgressReady(false);
    setResumeProgress(null);
    void getNote(id)
      .then((result) => {
        if (active) setNote(result);
      })
      .catch((reason) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, [getNote, id]);

  useEffect(() => setReaderDraft(readerSettings), [readerSettings]);

  useEffect(() => {
    if (!note) return;
    let active = true;
    const load = desktop
      ? invoke<ReadingProgress | null>("get_reading_progress", {
          noteId: note.id,
        })
      : Promise.resolve(
          JSON.parse(
            localStorage.getItem(browserProgressKey(note.id)) || "null",
          ) as ReadingProgress | null,
        );
    void load
      .then((saved) => {
        if (!active) return;
        const ratio = saved?.ratio || 0;
        if (routeState?.restoreReadingPosition && ratio > 0) {
          setResumeProgress(null);
          requestAnimationFrame(() =>
            requestAnimationFrame(() => scrollToRatio(ratio)),
          );
        } else if (ratio > 0.08 && ratio < 0.92) {
          setResumeProgress(ratio);
        }
        setProgressReady(true);
      })
      .catch(() => {
        if (active) setProgressReady(true);
      });
    return () => {
      active = false;
    };
  }, [desktop, note, routeState?.restoreReadingPosition]);

  useEffect(() => {
    if (!note) return;
    const frame = requestAnimationFrame(() => {
      rootRef.current?.closest<HTMLElement>(".page")?.scrollTo({ top: 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [note]);

  const getScroller = useCallback(() => {
    if (focusModeRef.current) return rootRef.current;
    return rootRef.current?.closest<HTMLElement>(".page") || null;
  }, []);

  useEffect(() => {
    const scroller = getScroller();
    if (!scroller) return;
    lastScrollTopRef.current = scroller.scrollTop;
    setShowBackTop(false);
    const update = () => {
      const currentTop = scroller.scrollTop;
      setShowBackTop((visible) =>
        nextBackTopVisibility(lastScrollTopRef.current, currentTop, visible),
      );
      lastScrollTopRef.current = currentTop;
    };
    const updateFromWheel = (event: WheelEvent) => {
      const reader = rootRef.current;
      if (!reader || !(event.target instanceof Node) || !reader.contains(event.target)) return;
      if (event.deltaY < 0) setShowBackTop(false);
      else if (event.deltaY > 0 && scroller.scrollTop + event.deltaY > 120) {
        setShowBackTop(true);
      }
    };
    scroller.addEventListener("scroll", update, { passive: true });
    document.addEventListener("wheel", updateFromWheel, { capture: true, passive: true });
    return () => {
      scroller.removeEventListener("scroll", update);
      document.removeEventListener("wheel", updateFromWheel, { capture: true });
    };
  }, [focusMode, getScroller, note?.id]);

  const calculateProgress = useCallback(() => {
    const scroller = getScroller();
    const markdown = markdownRef.current;
    if (!scroller || !markdown) return 0;
    const scrollerRect = scroller.getBoundingClientRect();
    const markdownRect = markdown.getBoundingClientRect();
    const start = scroller.scrollTop + markdownRect.top - scrollerRect.top;
    const distance = Math.max(
      1,
      markdown.scrollHeight - scroller.clientHeight * 0.55,
    );
    return Math.max(0, Math.min(1, (scroller.scrollTop - start) / distance));
  }, [getScroller]);

  const persistProgressNow = useCallback(
    (ratio: number) => {
      if (!note) return;
      if (desktop) {
        void invoke("save_reading_progress", { noteId: note.id, ratio }).catch(
          () => undefined,
        );
      } else {
        localStorage.setItem(
          browserProgressKey(note.id),
          JSON.stringify({ ratio, updatedAt: Date.now() }),
        );
      }
    },
    [desktop, note],
  );

  useLayoutEffect(() => {
    return () => {
      if (progressSaveTimer.current) {
        window.clearTimeout(progressSaveTimer.current);
      }
      if (progressReady && resumeProgress === null) {
        persistProgressNow(progressRef.current);
      }
    };
  }, [persistProgressNow, progressReady, resumeProgress]);

  const saveProgress = useCallback(
    (ratio: number) => {
      if (!note || !progressReady || resumeProgress !== null) return;
      if (progressSaveTimer.current)
        window.clearTimeout(progressSaveTimer.current);
      progressSaveTimer.current = window.setTimeout(
        () => persistProgressNow(ratio),
        700,
      );
    },
    [note, persistProgressNow, progressReady, resumeProgress],
  );

  useEffect(() => {
    const scroller = getScroller();
    if (!scroller || !note) return;
    const update = () => {
      const ratio = calculateProgress();
      progressRef.current = ratio;
      setProgress(ratio);
      saveProgress(ratio);
      const boundary =
        scroller.getBoundingClientRect().top +
        Math.min(190, scroller.clientHeight * 0.28);
      let current = "";
      for (const heading of headings) {
        const element = document.getElementById(heading.id);
        if (element && element.getBoundingClientRect().top <= boundary)
          current = heading.id;
      }
      setActiveHeading(current || headings[0]?.id || "");
    };
    scroller.addEventListener("scroll", update, { passive: true });
    const frame = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", update);
    };
  }, [calculateProgress, getScroller, headings, note, saveProgress]);

  useEffect(() => {
    if (!focusMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (settingsOpen) setSettingsOpen(false);
      else if (tocOpen) setTocOpen(false);
      else {
        const ratio = progressRef.current;
        focusModeRef.current = false;
        setFocusMode(false);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => scrollToRatio(ratio)),
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode, settingsOpen, tocOpen]);

  function imageSource(source?: string) {
    if (
      !source ||
      !desktop ||
      !note?.assetBasePath ||
      !source.startsWith("assets/")
    )
      return source;
    return convertFileSrc(
      `${note.assetBasePath}\\${source.slice(7).replaceAll("/", "\\")}`,
    );
  }

  function scrollToRatio(ratio: number) {
    const scroller = getScroller();
    const markdown = markdownRef.current;
    if (!scroller || !markdown) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const markdownRect = markdown.getBoundingClientRect();
    const start = scroller.scrollTop + markdownRect.top - scrollerRect.top;
    const distance = Math.max(
      1,
      markdown.scrollHeight - scroller.clientHeight * 0.55,
    );
    scroller.scrollTo({
      top: start + distance * ratio,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }

  function changeFocus(next: boolean) {
    const ratio = progressRef.current;
    setSettingsOpen(false);
    setTocOpen(false);
    focusModeRef.current = next;
    setFocusMode(next);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => scrollToRatio(ratio)),
    );
  }

  function goToHeading(headingId: string) {
    document
      .getElementById(headingId)
      ?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    setTocOpen(false);
  }

  function backToTop() {
    setShowBackTop(false);
    getScroller()?.scrollTo({
      top: 0,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }

  function updateReaderSettings(patch: Partial<ReaderSettings>) {
    const next = { ...readerDraft, ...patch };
    setReaderDraft(next);
    setSettingsError("");
    if (readerSaveTimer.current) window.clearTimeout(readerSaveTimer.current);
    readerSaveTimer.current = window.setTimeout(() => {
      void saveReaderSettings(next).catch((reason) =>
        setSettingsError(
          reason instanceof Error ? reason.message : String(reason),
        ),
      );
    }, 450);
  }

  function chooseResume(shouldResume: boolean) {
    const ratio = shouldResume ? resumeProgress || 0 : 0;
    setResumeProgress(null);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => scrollToRatio(ratio)),
    );
    persistProgressNow(ratio);
  }

  async function changeNoteState(action: "favorite" | "pin") {
    if (!note) return;
    setStateError("");
    try {
      const result = await setNoteState(
        note.id,
        action === "favorite"
          ? { favorite: !note.isFavorite }
          : { pinned: !note.pinnedAt },
      );
      setNote(result);
    } catch (reason) {
      setStateError(String(reason));
    }
  }

  if (error)
    return (
      <div className="empty-state">
        <BookOpen size={28} />
        <h2>无法打开笔记</h2>
        <p>{error}</p>
        <button onPointerDown={releaseTextInteraction} onClick={() => navigate("/notes")}>返回全部笔记</button>
      </div>
    );
  if (!note) return <div className="editor-loading">正在展开笔记纸页…</div>;

  return (
    <div
      ref={rootRef}
      className={`note-reader-page ${focusMode ? "reader-focus-mode" : ""} paper-${readerDraft.paperTone}`}
      style={readerVariables(readerDraft)}
    >
      <header className="reader-toolbar">
        <button
          className="reader-back" data-back-note={focusMode ? undefined : id}
          onPointerDown={releaseTextInteraction}
          onClick={() =>
            focusMode
              ? changeFocus(false)
              : navigate(returnTo)
          }
        >
          <ArrowLeft size={16} />
          {focusMode ? "退出专注" : note.notebook}
        </button>
        <div className="reader-toolbar-actions">
          {desktop && (
            <>
              <button
                className={note.isFavorite ? "active" : ""}
                onClick={() => changeNoteState("favorite")}
              >
                <Heart
                  size={15}
                  fill={note.isFavorite ? "currentColor" : "none"}
                />
                {note.isFavorite ? "已收藏" : "收藏"}
              </button>
              <button
                className={note.pinnedAt ? "active" : ""}
                onClick={() => changeNoteState("pin")}
              >
                <Pin size={15} />
                {note.pinnedAt ? "已置顶" : "置顶"}
              </button>
            </>
          )}
          {headings.length > 0 && (
            <button
              className="reader-toc-trigger"
              onClick={() => setTocOpen((value) => !value)}
            >
              <ListTree size={15} />
              章节
            </button>
          )}
          <button
            className={settingsOpen ? "active" : ""}
            onClick={() => setSettingsOpen((value) => !value)}
          >
            <Settings2 size={15} />
            阅读设置
          </button>
          <button onClick={() => changeFocus(!focusMode)}>
            <Focus size={15} />
            {focusMode ? "普通阅读" : "专注阅读"}
          </button>
          <button
            onClick={() => {
              const selectedText = window.getSelection()?.toString().trim() || "";
              const fallback = (note.content || "")
                .replace(/[#>*`~\[\]!()]+/g, "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 180);
              setShareInitialExcerpt(selectedText || fallback);
              setShareOpen(true);
            }}
          >
            <Share2 size={15} />
            导出美图
          </button>
          <button
            className="primary-button compact"
            onClick={() => navigate(`/editor/${note.id}`, { state: { returnTo } })}
          >
            <Pencil size={14} />
            编辑笔记
          </button>
        </div>
        {settingsOpen && (
          <section className="reader-settings-popover" aria-label="阅读设置">
            <header>
              <div>
                <p>Reading room</p>
                <h2>阅读设置</h2>
              </div>
              <button
                onClick={() => setSettingsOpen(false)}
                aria-label="关闭阅读设置"
              >
                <X size={15} />
              </button>
            </header>
            <label>
              <span>
                字号 <output>{readerDraft.fontSize}px</output>
              </span>
              <input
                type="range"
                min="14"
                max="22"
                step="1"
                value={readerDraft.fontSize}
                onChange={(event) =>
                  updateReaderSettings({ fontSize: Number(event.target.value) })
                }
              />
            </label>
            <label>
              <span>
                行距 <output>{readerDraft.lineHeight.toFixed(1)}</output>
              </span>
              <input
                type="range"
                min="1.5"
                max="2.2"
                step="0.1"
                value={readerDraft.lineHeight}
                onChange={(event) =>
                  updateReaderSettings({
                    lineHeight: Number(event.target.value),
                  })
                }
              />
            </label>
            <label>
              <span>
                正文宽度 <output>{readerDraft.contentWidth}px</output>
              </span>
              <input
                type="range"
                min="680"
                max="920"
                step="20"
                value={readerDraft.contentWidth}
                onChange={(event) =>
                  updateReaderSettings({
                    contentWidth: Number(event.target.value),
                  })
                }
              />
            </label>
            <div className="paper-tone-options">
              <span>纸张颜色</span>
              <div>
                {PAPER_TONES.map((tone) => (
                  <button
                    key={tone.value}
                    className={
                      readerDraft.paperTone === tone.value ? "active" : ""
                    }
                    onClick={() =>
                      updateReaderSettings({ paperTone: tone.value })
                    }
                  >
                    <i style={{ background: tone.color }} />
                    {tone.label}
                    {readerDraft.paperTone === tone.value && (
                      <Check size={12} />
                    )}
                  </button>
                ))}
              </div>
            </div>
            {settingsError && <p className="scene-error">{settingsError}</p>}
            <footer>设置会自动保存到当前资料库。</footer>
          </section>
        )}
      </header>
      {stateError && (
        <p className="scene-error reader-state-error">{stateError}</p>
      )}

      <div
        className="reader-progress-track"
        aria-label={`阅读进度 ${Math.round(progress * 100)}%`}
      >
        <i style={{ width: `${Math.round(progress * 100)}%` }} />
        <span>{Math.round(progress * 100)}%</span>
      </div>

      {resumeProgress !== null && (
        <section
          className="resume-reading-card"
          role="dialog"
          aria-label="继续上次阅读"
        >
          <span className="resume-mark">
            <BookOpen size={18} />
          </span>
          <div>
            <p>Continue reading</p>
            <h2>继续上次的位置？</h2>
            <span>上次读到约 {Math.round(resumeProgress * 100)}%</span>
          </div>
          <button
            className="secondary-button compact"
            onClick={() => chooseResume(false)}
          >
            从头阅读
          </button>
          <button
            className="primary-button compact"
            onClick={() => chooseResume(true)}
          >
            继续阅读
          </button>
        </section>
      )}

      <div className={`reader-layout ${headings.length ? "has-chapters" : ""}`}>
        <article className="reader-paper">
          <div className="reader-kicker">
            <span>{note.category}</span>
            <span>
              <CalendarDays size={13} />
              创建于{" "}
              {new Intl.DateTimeFormat("zh-CN", { dateStyle: "long" }).format(
                new Date(note.createdAt),
              )}
            </span>
          </div>
          <h1>{note.title}</h1>
          <div className="reader-tags">
            {note.tags.map((tag) => (
              <button
                key={tag}
                onClick={() =>
                  navigate(`/notes?tag=${encodeURIComponent(tag)}`)
                }
              >
                #{tag}
              </button>
            ))}
          </div>
          <div ref={markdownRef} className="markdown-preview reader-markdown">
            <ReactMarkdown
              remarkPlugins={[remarkGfm, remarkReaderHeadingIds]}
              components={{
                img: ({ src, alt }) => {
                  const resolved = imageSource(src);
                  return (
                    <img
                      src={resolved}
                      alt={alt || ""}
                      className="reader-zoomable-image"
                      title="点击放大查看"
                      onClick={() => resolved && setZoomImage({ src: resolved, alt: alt || "笔记插图" })}
                    />
                  );
                },
                table: ({ children }) => (
                  <div className="reader-table-scroll">
                    <table>{children}</table>
                  </div>
                ),
              }}
            >
              {note.content}
            </ReactMarkdown>
          </div>
          <footer className="reader-updated">
            最后修改：
            {new Intl.DateTimeFormat("zh-CN", {
              dateStyle: "long",
              timeStyle: "short",
            }).format(new Date(note.updatedAt))}
          </footer>
        </article>

        {headings.length > 0 ? (
          <aside
            className={`reader-chapter-ruler ${tocOpen ? "mobile-open" : ""}`}
            aria-label="章节目录"
          >
            <header>
              <span>Chapters</span>
              <strong>章节书签</strong>
              <button
                onClick={() => setTocOpen(false)}
                aria-label="关闭章节目录"
              >
                <X size={14} />
              </button>
            </header>
            <nav>
              {headings.map((heading) => (
                <button
                  key={heading.id}
                  className={`depth-${heading.depth} ${activeHeading === heading.id ? "active" : ""}`}
                  onClick={() => goToHeading(heading.id)}
                >
                  <i />
                  <span>{heading.text}</span>
                </button>
              ))}
            </nav>
          </aside>
        ) : null}
      </div>

      <nav className="reader-pagination">
        {(() => {
          const siblings = notes
            .filter((item) => item.notebook === note.notebook)
            .sort((a, b) => b.createdAt - a.createdAt);
          const position = siblings.findIndex((item) => item.id === id);
          const previous = position > 0 ? siblings[position - 1] : null;
          const next =
            position >= 0 && position < siblings.length - 1
              ? siblings[position + 1]
              : null;
          return (
            <>
              <button
                disabled={!previous}
                onPointerDown={releaseTextInteraction}
                onClick={() => previous && navigate(`/note/${previous.id}`, { state: { returnTo } })}
              >
                <ArrowLeft size={16} />
                <span>
                  <small>上一篇</small>
                  {previous?.title || "已经到开头"}
                </span>
              </button>
              <button
                disabled={!next}
                onPointerDown={releaseTextInteraction}
                onClick={() => next && navigate(`/note/${next.id}`, { state: { returnTo } })}
              >
                <span>
                  <small>下一篇</small>
                  {next?.title || "已经到结尾"}
                </span>
                <ArrowRight size={16} />
              </button>
            </>
          );
        })()}
      </nav>
      <ReaderAnnotations
        noteId={note.id}
        desktop={desktop}
        active={annotationMode}
        visible={annotationsVisible}
        reduceMotion={reduceMotion}
        markdownRef={markdownRef}
        onActiveChange={setAnnotationMode}
        onVisibleChange={setAnnotationsVisible}
        onCountChange={setAnnotationCount}
        hasChapters={headings.length > 0}
      />
      {showBackTop && createPortal(
        <button
          className="reader-back-top"
          onClick={backToTop}
          aria-label="返回顶部"
          title="返回顶部"
        >
          <ChevronsUp size={19} />
        </button>,
        document.body,
      )}
      {shareOpen && (
        <ShareCardDialog
          mode="note"
          title={note.title}
          subtitle={`${note.notebook} · ${note.category}`}
          tags={note.tags}
          dateText={new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(new Date(note.updatedAt))}
          coverUrl={note.coverPath ? convertFileSrc(note.coverPath) : undefined}
          initialExcerpt={shareInitialExcerpt}
          nickname={nickname}
          onClose={() => setShareOpen(false)}
        />
      )}
      {zoomImage && (
        <ImageZoomLightbox
          src={zoomImage.src}
          alt={zoomImage.alt}
          onClose={() => setZoomImage(null)}
        />
      )}
    </div>
  );
}
