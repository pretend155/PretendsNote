import { useVisualFeedback } from './useVisualFeedback'
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookHeart,
  Bookmark,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coffee,
  Disc3,
  FileText,
  Gamepad2,
  Home,
  GripHorizontal,
  PanelsTopLeft,
  PanelLeftClose,
  Maximize, Minimize,
  Leaf,
  Snowflake,
  Waves,
  Library,
  MoonStar,
  Music2,
  Network,
  Palette,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Type,
  Wand2,
  Maximize2,
  Minus,
  Settings,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { usePreferences } from "../preferences";
import { CommandCenter } from "./CommandCenter";
import { RouteErrorBoundary } from "./RouteErrorBoundary";
import { themeVariables } from "../appearance";
import { useMusicPlayer } from "../musicPlayer";
import { StudyAssistant } from "./StudyAssistant";
import { AmbientBackdrop } from "./AmbientBackdrop";
import { OverlayPortal } from "./OverlayPortal";
import { ToastHost } from "./ToastHost";
import { skinAccent, THEME_SKINS, themeSkinMode, type ThemeSkinId } from "../themeSkin";
import { FONT_PRESETS } from "../uiTypography";
import { notifyToast } from "../toast";
import { useLibrary } from "../library";
import {
  parseNoteRoute,
  shouldDismissNoteRecall,
  shouldOfferNoteRecall,
} from "../noteRecall";
import { releaseTextInteraction } from "../interaction";

const workspaceNavItems = [
  { label: "首页", icon: Home, to: "/" },
  { label: "全部笔记", icon: FileText, to: "/notes" },
  { label: "笔记本", icon: Library, to: "/notebooks" },
  { label: "网址收藏", icon: Bookmark, to: "/bookmarks" },
  { label: "知识地图", icon: Network, to: "/knowledge-maps" },
];

const leisureNavItems = [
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

function SkinIcon({ skin }: { skin: ThemeSkinId }) {
  if (skin === "warm-study") return <Coffee size={14} />;
  if (skin === "cyber-noir") return <Disc3 size={14} />;
  if (skin === "maple-dusk") return <Leaf size={14} />;
  if (skin === "first-snow") return <Snowflake size={14} />;
  if (skin === "summer-sky") return <Waves size={14} />;
  if (skin === "starry-night") return <MoonStar size={14} />;
  if (skin === "aurora-prism") return <Sparkles size={14} />;
  return <Sun size={14} />;
}

function TitleBar({ toggleFull }: { toggleFull: () => void }) {
  const location = useLocation();
  const {
    themeSkin,
    setThemeSkin,
    ambientEffects,
    setAmbientEffects,
    fontPreset,
    setFontPreset,
    sidebarAutoHide,
    setSidebarAutoHide,
    shortcuts,
  } = usePreferences();
  const [skinMenuOpen, setSkinMenuOpen] = useState(false);
  const [controlOpen, setControlOpen] = useState(false);
  const currentSkinMeta = THEME_SKINS.find((item) => item.id === themeSkin) || THEME_SKINS[0];
  const lightSkins = THEME_SKINS.filter((item) => item.mode === "light");
  const darkSkins = THEME_SKINS.filter((item) => item.mode === "dark");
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
    if (event.button !== 0 || (event.target as HTMLElement).closest(".window-controls, .titlebar-tools, .titlebar-spotlight")) return;
    void desktopWindow?.startDragging();
  };
  const toggleWindowMaximize = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest(".window-controls, .titlebar-tools, .titlebar-spotlight")) return;
    void desktopWindow?.toggleMaximize();
  };
  return (
    <header className="titlebar" onMouseDown={startWindowDrag} onDoubleClick={toggleWindowMaximize}>
      <div className="titlebar-brand">
        <BookHeart size={17} /> Pretend's Note
      </div>
      <div className="titlebar-center">
        <button
          type="button"
          className="titlebar-spotlight"
          onClick={() => window.dispatchEvent(new CustomEvent("pretend:open-command-center", { detail: { mode: "quick" } }))}
          title={`快速检索笔记与命令 (${shortcuts.quickOpen})`}
          aria-label={`当前页面：${title}，点击快速检索`}
        >
          <Search size={13} />
          <span className="spotlight-page">{title}</span>
          <i className="spotlight-divider" aria-hidden="true" />
          <span className="spotlight-hint">快速检索…</span>
          <kbd>{shortcuts.quickOpen}</kbd>
        </button>
      </div>
      <div className="titlebar-right">
        <div className="titlebar-tools" aria-label="快捷视觉与控制中心">
          <button
            type="button"
            className={`titlebar-tool-btn ${skinMenuOpen ? "active" : ""}`}
            onClick={() => {
              setControlOpen(false);
              setSkinMenuOpen((open) => !open);
            }}
            aria-label="切换主题皮肤"
            aria-expanded={skinMenuOpen}
            title={`当前皮肤：${currentSkinMeta.name}`}
          >
            <SkinIcon skin={themeSkin} />
            <span>{currentSkinMeta.name}</span>
          </button>
          <button
            type="button"
            className={`titlebar-tool-btn icon-only ${controlOpen ? "active" : ""}`}
            onClick={() => {
              setSkinMenuOpen(false);
              setControlOpen((open) => !open);
            }}
            aria-label="书房控制中心"
            aria-expanded={controlOpen}
            title="书房控制中心（特效 / 字体 / 全屏 / 布局）"
          >
            <SlidersHorizontal size={14} />
          </button>
        </div>
        {skinMenuOpen && (
          <OverlayPortal>
            <div className="v2-skin-popover-scrim" onMouseDown={() => setSkinMenuOpen(false)}>
              <section
                className="v2-skin-popover v3-skin-popover"
                role="dialog"
                aria-label="选择主题皮肤"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <header>
                  <div>
                    <p>Visual Atmosphere</p>
                    <h3>切换书房皮肤</h3>
                  </div>
                  <Palette size={16} />
                </header>
                <div className="v3-skin-group-label">浅色画册 · {lightSkins.length}</div>
                <div className="v2-skin-list">
                  {lightSkins.map((skin) => (
                    <button
                      key={skin.id}
                      type="button"
                      className={themeSkin === skin.id ? "active" : ""}
                      onClick={(event) => {
                        setThemeSkin(skin.id, event);
                        setSkinMenuOpen(false);
                      }}
                    >
                      <span className="v2-skin-swatches" aria-hidden="true">
                        {skin.swatches.map((hex) => (
                          <i key={hex} style={{ background: hex }} />
                        ))}
                      </span>
                      <span className="v2-skin-copy">
                        <strong>{skin.name}</strong>
                        <small>{skin.subtitle}</small>
                      </span>
                      {themeSkin === skin.id && <Check size={15} className="v2-skin-check" />}
                    </button>
                  ))}
                </div>
                <div className="v3-skin-group-label dark">暗黑夜色 · {darkSkins.length}</div>
                <div className="v2-skin-list">
                  {darkSkins.map((skin) => (
                    <button
                      key={skin.id}
                      type="button"
                      className={themeSkin === skin.id ? "active" : ""}
                      onClick={(event) => {
                        setThemeSkin(skin.id, event);
                        setSkinMenuOpen(false);
                      }}
                    >
                      <span className="v2-skin-swatches" aria-hidden="true">
                        {skin.swatches.map((hex) => (
                          <i key={hex} style={{ background: hex }} />
                        ))}
                      </span>
                      <span className="v2-skin-copy">
                        <strong>{skin.name}</strong>
                        <small>{skin.subtitle}</small>
                      </span>
                      {themeSkin === skin.id && <Check size={15} className="v2-skin-check" />}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </OverlayPortal>
        )}
        {controlOpen && (
          <OverlayPortal>
            <div className="v2-skin-popover-scrim" onMouseDown={() => setControlOpen(false)}>
              <section
                className="v3-control-center"
                role="dialog"
                aria-label="书房控制中心"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <header>
                  <div>
                    <p>Control Center</p>
                    <h3>书房控制中心</h3>
                  </div>
                  <SlidersHorizontal size={15} />
                </header>
                <div className="v3-cc-toggles">
                  <button
                    type="button"
                    className={`v3-cc-tile ${ambientEffects.enabled ? "active" : ""}`}
                    onClick={() => setAmbientEffects({ ...ambientEffects, enabled: !ambientEffects.enabled })}
                  >
                    <Wand2 size={15} />
                    <span>氛围特效</span>
                    <small>{ambientEffects.enabled ? "已开启" : "已关闭"}</small>
                  </button>
                  <button
                    type="button"
                    className={`v3-cc-tile ${ambientEffects.enabled && ambientEffects.particles ? "active" : ""}`}
                    disabled={!ambientEffects.enabled}
                    onClick={() => setAmbientEffects({ ...ambientEffects, particles: !ambientEffects.particles })}
                  >
                    <Sparkles size={15} />
                    <span>环境粒子</span>
                    <small>{ambientEffects.particles ? "飘落中" : "已暂停"}</small>
                  </button>
                  <button
                    type="button"
                    className={`v3-cc-tile ${sidebarAutoHide ? "active" : ""}`}
                    onClick={() => {
                      const next = !sidebarAutoHide;
                      setSidebarAutoHide(next);
                      notifyToast(next ? "已开启侧栏边缘自动呼出" : "已恢复常驻悬浮侧栏", "info", 2200);
                    }}
                  >
                    <PanelLeftClose size={15} />
                    <span>自动隐藏侧栏</span>
                    <small>{sidebarAutoHide ? "移至左缘呼出" : "常驻显示"}</small>
                  </button>
                  <button
                    type="button"
                    className="v3-cc-tile"
                    onClick={() => {
                      setControlOpen(false);
                      toggleFull();
                    }}
                  >
                    <Maximize size={15} />
                    <span>沉浸全屏</span>
                    <small>快捷键 F11</small>
                  </button>
                </div>
                <div className="v3-cc-section">
                  <span><Type size={13} /> 排印字体方案</span>
                  <div className="v3-font-pills">
                    {FONT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={fontPreset === preset.id ? "active" : ""}
                        onClick={() => setFontPreset(preset.id)}
                        title={preset.subtitle}
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
                {location.pathname === "/" && (
                  <button
                    type="button"
                    className="v3-cc-layout-btn"
                    onClick={() => {
                      setControlOpen(false);
                      window.dispatchEvent(new Event("pretend:edit-home-layout"));
                    }}
                  >
                    <PanelsTopLeft size={15} />
                    <span>编辑首页实时布局</span>
                    <ChevronRight size={14} />
                  </button>
                )}
              </section>
            </div>
          </OverlayPortal>
        )}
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
  const {
    reduceMotion,
    nickname,
    avatar,
    appearance,
    themeSkin,
    ambientEffects,
    assistantSettings,
    fontPreset,
    sidebarAutoHide,
  } = usePreferences();
  const [sidebarPeek, setSidebarPeek] = useState(false);
  const peekHideTimer = useRef<number | null>(null);
  const showSidebarPeek = () => {
    if (peekHideTimer.current !== null) {
      window.clearTimeout(peekHideTimer.current);
      peekHideTimer.current = null;
    }
    setSidebarPeek(true);
  };
  const scheduleHideSidebarPeek = () => {
    if (peekHideTimer.current !== null) window.clearTimeout(peekHideTimer.current);
    peekHideTimer.current = window.setTimeout(() => {
      setSidebarPeek(false);
      peekHideTimer.current = null;
    }, 220);
  };
  useEffect(() => {
    if (!sidebarAutoHide) setSidebarPeek(false);
    return () => {
      if (peekHideTimer.current !== null) window.clearTimeout(peekHideTimer.current);
    };
  }, [sidebarAutoHide]);
  const { notes } = useLibrary();
  const mascotDockedLeft =
    assistantSettings.enabled &&
    !assistantSettings.collapsed &&
    assistantSettings.side === "left" &&
    assistantSettings.placement !== "free";
  const [immersive, setImmersive] = useState(false);
  const changing = useRef(false);
  async function toggleFull() {
    if (changing.current) return;
    changing.current = true;
    try {
      if ("__TAURI_INTERNALS__" in window) {
        await getCurrentWindow().setFullscreen(!immersive);
        setImmersive(!immersive);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch (error) {
      notifyToast("无法切换全屏：" + String(error), "error");
    } finally {
      changing.current = false;
    }
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.repeat || event.defaultPrevented) return;
      if (event.key === "F11" || (immersive && event.key === "Escape" && !document.querySelector('[role="dialog"],dialog[open],[role="alertdialog"]'))) {
        event.preventDefault();
        void toggleFull();
      }
    }
    const sync = () => setImmersive(Boolean(document.fullscreenElement));
    window.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", sync);
    };
  }, [immersive]);
  useVisualFeedback(ambientEffects, reduceMotion);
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
      className={`app ${collapsed ? "sidebar-collapsed" : ""} ${reduceMotion ? "reduce-motion" : ""} ${mascotDockedLeft ? "mascot-docked-left" : ""} ${sidebarPeek ? "sidebar-peek" : ""} density-${appearance.density}`}
      data-immersive={immersive}
      data-theme-skin={themeSkin}
      data-theme-mode={themeSkinMode(themeSkin)}
      data-font-preset={fontPreset}
      data-sidebar-autohide={sidebarAutoHide ? "true" : "false"}
      data-ambient={ambientEffects.enabled ? "on" : "off"}
      data-glow={ambientEffects.enabled && ambientEffects.glow && !reduceMotion}
      data-transitions={ambientEffects.enabled && ambientEffects.transitions && !reduceMotion}
      style={themeVariables(skinAccent(themeSkin, appearance.accentColor))}
    >
      <AmbientBackdrop />
      <TitleBar toggleFull={toggleFull} />
      {immersive && <button className="exit-immersive" onClick={toggleFull} title="退出全屏 F11" aria-label="退出全屏"><Minimize size={16} /></button>}
      {sidebarAutoHide && !immersive && (
        <div
          className="v3-sidebar-edge-sensor"
          aria-hidden="true"
          onMouseEnter={showSidebarPeek}
        />
      )}
      <aside
        className="sidebar"
        onMouseEnter={sidebarAutoHide ? showSidebarPeek : undefined}
        onMouseLeave={sidebarAutoHide ? scheduleHideSidebarPeek : undefined}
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
          {!collapsed && <div className="nav-group-label">工作台</div>}
          {workspaceNavItems.map(({ label, icon: Icon, to }) => (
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
              {({ isActive }) => (
                <>
                  {isActive && ambientEffects.enabled && ambientEffects.transitions && !reduceMotion && (
                    <motion.span
                      layoutId="v2-sidebar-active-pill"
                      className="nav-active-pill"
                      transition={{ type: "spring", stiffness: 390, damping: 32 }}
                    />
                  )}
                  <Icon size={18} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
          {!collapsed && <div className="nav-group-label">灵感空间</div>}
          {leisureNavItems.map(({ label, icon: Icon, to }) => (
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
              {({ isActive }) => (
                <>
                  {isActive && ambientEffects.enabled && ambientEffects.transitions && !reduceMotion && (
                    <motion.span
                      layoutId="v2-sidebar-active-pill"
                      className="nav-active-pill"
                      transition={{ type: "spring", stiffness: 390, damping: 32 }}
                    />
                  )}
                  <Icon size={18} />
                  <span>{label}</span>
                </>
              )}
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
      <ToastHost />
    </div>
  );
}
