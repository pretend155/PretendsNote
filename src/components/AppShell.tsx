import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookHeart,
  Bookmark,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Gamepad2,
  Home,
  GripHorizontal,
  Library,
  Music2,
  Network,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Maximize2,
  Minus,
  Settings,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { usePreferences } from "../preferences";
import { CommandCenter } from "./CommandCenter";
import { RouteErrorBoundary } from "./RouteErrorBoundary";
import { themeVariables } from "../appearance";
import { useMusicPlayer } from "../musicPlayer";
import { StudyAssistant } from "./StudyAssistant";
import { useLibrary } from "../library";
import {
  parseNoteRoute,
  shouldDismissNoteRecall,
  shouldOfferNoteRecall,
} from "../noteRecall";
import { releaseTextInteraction } from "../interaction";

const navItems = [
  { label: "首页", icon: Home, to: "/" },
  { label: "全部笔记", icon: FileText, to: "/notes" },
  { label: "笔记本", icon: Library, to: "/notebooks" },
  { label: "网址收藏", icon: Bookmark, to: "/bookmarks" },
  { label: "知识地图", icon: Network, to: "/knowledge-maps" },
  { label: "Galgame", icon: Gamepad2, to: "/galgames" },
  { label: "学习打卡", icon: CalendarCheck, to: "/check-in" },
  { label: "音乐室", icon: Music2, to: "/music" },
];
const titles: Record<string, string> = {
  "/": "首页",
  "/notes": "全部笔记",
  "/notebooks": "笔记本",
  "/bookmarks": "网址收藏",
  "/knowledge-maps": "知识地图",
  "/knowledge-map": "知识地图",
  "/note": "阅读笔记",
  "/editor": "Markdown 编辑器",
  "/templates": "模板管理",
  "/galgames": "Galgame 档案",
  "/galgame": "Galgame 档案",
  "/check-in": "学习打卡",
  "/music": "音乐室",
  "/settings/backgrounds": "外观与背景",
  "/settings/shortcuts": "快捷键",
  "/settings": "设置",
  "/trash": "回收站",
};

function TitleBar() {
  const location = useLocation();
  const title =
    Object.entries(titles).find(([key]) =>
      key === "/"
        ? location.pathname === "/"
        : location.pathname.startsWith(key),
    )?.[1] || "Pretend's Note";
  const desktopWindow =
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
      ? getCurrentWindow()
      : null;
  const startWindowDrag = (event: ReactMouseEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest(".window-controls")) return;
    void desktopWindow?.startDragging();
  };
  const toggleWindowMaximize = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest(".window-controls")) return;
    void desktopWindow?.toggleMaximize();
  };
  return (
    <header className="titlebar" onMouseDown={startWindowDrag} onDoubleClick={toggleWindowMaximize}>
      <div className="titlebar-brand">
        <BookHeart size={17} /> Pretend's Note
      </div>
      <div className="titlebar-page">
        {title}
      </div>
      <div className="window-controls" aria-label="窗口控制">
        <button
          type="button"
          aria-label="最小化"
          onClick={() => desktopWindow?.minimize()}
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          aria-label="最大化或还原"
          onClick={() => desktopWindow?.toggleMaximize()}
        >
          <Maximize2 size={14} />
        </button>
        <button
          type="button"
          aria-label="关闭"
          onClick={() => desktopWindow?.close()}
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
}

function GlobalMiniPlayer() {
  const location = useLocation();
  const { current, playing, adjacent, togglePlay, playbackError, clearPlaybackError, miniPlayerEnabled } = useMusicPlayer();
  const playerRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("pretends-note-mini-player-collapsed") === "true");
  const [position, setPosition] = useState<{ x: number; y: number } | null>(() => {
    try {
      const value = JSON.parse(localStorage.getItem("pretends-note-mini-player-position") || "null");
      return Number.isFinite(value?.x) && Number.isFinite(value?.y) ? value : null;
    } catch { return null; }
  });

  function clampPosition(x: number, y: number) {
    const element = playerRef.current;
    const width = element?.offsetWidth || (collapsed ? 88 : 370);
    const height = element?.offsetHeight || 58;
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(48, Math.min(y, window.innerHeight - height - 8)),
    };
  }

  function beginDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const rect = playerRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePlayer(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPosition(clampPosition(event.clientX - drag.offsetX, event.clientY - drag.offsetY));
  }

  function endDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  useEffect(() => {
    localStorage.setItem("pretends-note-mini-player-collapsed", String(collapsed));
    const frame = window.requestAnimationFrame(() => {
      const rect = playerRef.current?.getBoundingClientRect();
      if (rect && position) setPosition(clampPosition(rect.left, rect.top));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [collapsed]);

  useEffect(() => {
    if (position) localStorage.setItem("pretends-note-mini-player-position", JSON.stringify(position));
  }, [position]);

  useEffect(() => {
    const keepVisible = () => {
      const rect = playerRef.current?.getBoundingClientRect();
      if (rect) setPosition(clampPosition(rect.left, rect.top));
    };
    window.addEventListener("resize", keepVisible);
    return () => window.removeEventListener("resize", keepVisible);
  });

  if (!current || !miniPlayerEnabled || location.pathname === "/music") return null;
  return (
    <section ref={playerRef} className={`global-mini-player ${collapsed ? "collapsed" : ""} ${playbackError ? "has-error" : ""}`} style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined} aria-label="全局音乐播放器">
      {playbackError && <div className="global-mini-error" role="status"><span>{playbackError}</span><button onClick={clearPlaybackError} aria-label="关闭播放错误"><X size={13} /></button></div>}
      <button className="global-mini-drag" onPointerDown={beginDrag} onPointerMove={movePlayer} onPointerUp={endDrag} onPointerCancel={endDrag} aria-label="拖动迷你播放器"><GripHorizontal size={15} /></button>
      {collapsed ? <><button className={`mini-charm ${playing ? "playing" : ""}`} onClick={() => setCollapsed(false)} aria-label="展开迷你播放器"><Music2 size={18} /><Sparkles className="mini-sparkle" size={10} /></button><button className="mini-expand" onClick={() => setCollapsed(false)} aria-label="展开"><ChevronUp size={14} /></button></> : <>
        <NavLink to="/music" className="global-mini-track" title="返回音乐室">
          <span className={`mini-record ${playing ? "playing" : ""}`}><Music2 size={15} /></span>
          <span><strong>{current.title}</strong><small>{current.artist}</small></span>
        </NavLink>
        <div className="global-mini-controls">
          <button onClick={() => adjacent(-1)} aria-label="上一首"><SkipBack size={17} /></button>
          <button className="global-mini-play" onClick={togglePlay} aria-label={playing ? "暂停" : "播放"}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
          <button onClick={() => adjacent(1)} aria-label="下一首"><SkipForward size={17} /></button>
        </div>
        <button className="mini-collapse" onClick={() => setCollapsed(true)} aria-label="收起迷你播放器"><ChevronDown size={15} /></button>
      </>}
    </section>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [musicShortcutFeedback, setMusicShortcutFeedback] = useState<{
    id: number;
    action: "toggle" | "previous" | "next";
    label: string;
    title: string;
  } | null>(null);
  const [noteRecall, setNoteRecall] = useState<{
    noteId: string;
    path: string;
    title: string;
    state: unknown;
    expiresAt: number;
  } | null>(null);
  const { reduceMotion, nickname, avatar, appearance } = usePreferences();
  const { notes } = useLibrary();
  const routeLocation = useLocation();
  const navigate = useNavigate();
  const previousRoute = useRef(routeLocation);
  const musicFeedbackTimer = useRef<number | null>(null);

  useEffect(() => {
    const showFeedback = (event: Event) => {
      const detail = (event as CustomEvent<{
        action: "toggle" | "previous" | "next";
        label: string;
        title: string;
      }>).detail;
      if (!detail) return;
      setMusicShortcutFeedback({ ...detail, id: Date.now() });
      if (musicFeedbackTimer.current) window.clearTimeout(musicFeedbackTimer.current);
      musicFeedbackTimer.current = window.setTimeout(() => {
        setMusicShortcutFeedback(null);
        musicFeedbackTimer.current = null;
      }, 1350);
    };
    window.addEventListener("pretend:music-shortcut-feedback", showFeedback);
    return () => {
      window.removeEventListener("pretend:music-shortcut-feedback", showFeedback);
      if (musicFeedbackTimer.current) window.clearTimeout(musicFeedbackTimer.current);
    };
  }, []);

  useEffect(() => {
    const previous = previousRoute.current;
    const previousNote = parseNoteRoute(previous.pathname);
    if (shouldDismissNoteRecall(routeLocation.pathname)) {
      setNoteRecall(null);
    } else if (
      previousNote &&
      shouldOfferNoteRecall(previous.pathname, routeLocation.pathname)
    ) {
      setNoteRecall({
        noteId: previousNote.id,
        path: previous.pathname,
        title:
          notes.find((item) => item.id === previousNote.id)?.title ||
          "刚才的笔记",
        state: previous.state,
        expiresAt: Date.now() + 10_000,
      });
    }
    previousRoute.current = routeLocation;
  }, [notes, routeLocation]);

  useEffect(() => {
    if (!noteRecall) return;
    if (!notes.some((item) => item.id === noteRecall.noteId)) {
      setNoteRecall(null);
      return;
    }
    const timer = window.setTimeout(
      () => setNoteRecall(null),
      Math.max(0, noteRecall.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [noteRecall, notes]);

  return (
    <div
      className={`app ${collapsed ? "sidebar-collapsed" : ""} ${reduceMotion ? "reduce-motion" : ""} density-${appearance.density}`}
      style={themeVariables(appearance.accentColor)}
    >
      <TitleBar />
      <aside
        className="sidebar"
        onPointerDownCapture={releaseTextInteraction}
        onDragStart={(event) => event.preventDefault()}
      >
        <div className="profile" aria-label={`${nickname}的私人书房`}>
          <div className={`avatar ${avatar ? "has-profile-image" : ""}`}>
            {avatar ? (
              <img src={avatar} alt="" />
            ) : (
              nickname.slice(0, 1).toLocaleUpperCase()
            )}
          </div>
          {!collapsed && (
            <div>
              <strong>{nickname}</strong>
              <span>私人书房</span>
            </div>
          )}
        </div>
        <button
          className="collapse-button sidebar-top-collapse"
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? "展开导航" : "折叠导航"}
          title={collapsed ? "展开导航" : "折叠导航"}
        >
          {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
        </button>
        <nav className="main-nav" aria-label="主导航">
          {navItems.map(({ label, icon: Icon, to }) => (
            <NavLink
              key={label}
              to={to}
              draggable={false}
              end={to === "/"}
              className={({ isActive }) =>
                isActive ? "nav-item active" : "nav-item"
              }
              title={collapsed ? label : undefined}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer sidebar-utility-zone">
          <NavLink
            to="/settings"
            draggable={false}
            className={({ isActive }) =>
              isActive ? "nav-item active" : "nav-item"
            }
          >
            <Settings size={18} />
            <span>设置</span>
          </NavLink>
          <NavLink
            to="/trash"
            draggable={false}
            className={({ isActive }) =>
              isActive ? "nav-item active" : "nav-item"
            }
          >
            <Trash2 size={18} />
            <span>回收站</span>
          </NavLink>
        </div>
      </aside>
      <main className="page">
        <RouteErrorBoundary key={routeLocation.pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </main>
      <GlobalMiniPlayer />
      {musicShortcutFeedback && (
        <section key={musicShortcutFeedback.id} className="music-shortcut-feedback" role="status" aria-live="polite">
          <span className="music-shortcut-feedback-icon" aria-hidden="true">
            {musicShortcutFeedback.action === "previous" ? <SkipBack size={18} /> : musicShortcutFeedback.action === "next" ? <SkipForward size={18} /> : <Music2 size={18} />}
          </span>
          <span>
            <strong>{musicShortcutFeedback.label}</strong>
            <small>{musicShortcutFeedback.title}</small>
          </span>
        </section>
      )}
      {noteRecall && (
        <section
          key={noteRecall.expiresAt}
          className="note-recall-toast"
          role="status"
          aria-label="返回刚才阅读的笔记"
        >
          <button
            className="note-recall-main"
            onClick={() => {
              const target = noteRecall;
              setNoteRecall(null);
              const previousState =
                target.state && typeof target.state === "object"
                  ? target.state
                  : {};
              navigate(target.path, {
                state: {
                  ...previousState,
                  restoreReadingPosition: target.path.startsWith("/note/"),
                },
              });
            }}
          >
            <span><Undo2 size={16} /></span>
            <span>
              <small>返回刚才笔记</small>
              <strong>{noteRecall.title}</strong>
            </span>
          </button>
          <button
            className="note-recall-dismiss"
            onClick={() => setNoteRecall(null)}
            aria-label="关闭返回笔记提示"
          >
            <X size={14} />
          </button>
          <i aria-hidden="true" />
        </section>
      )}
      <StudyAssistant />
      <CommandCenter />
    </div>
  );
}
