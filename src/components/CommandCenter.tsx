import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Check, Command, ListFilter, Search, Sparkles, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLibrary } from "../library";
import {
  chordFromEvent,
  SHORTCUT_DEFINITIONS,
  type ShortcutAction,
} from "../shortcuts";
import { usePreferences } from "../preferences";
import { useMusicPlayer } from "../musicPlayer";
import { OverlayPortal } from "./OverlayPortal";

type Overlay = "quick" | "commands" | null;
type PaletteCommand = {
  id: string;
  title: string;
  detail: string;
  keywords: string;
  shortcut?: string;
  run: () => void;
};

function editorEvent(command: string) {
  window.dispatchEvent(
    new CustomEvent("pretend:editor-command", { detail: { command } }),
  );
}

function isBlockedByDialog() {
  return Boolean(document.querySelector('[aria-modal="true"]'));
}

export function CommandCenter() {
  const navigate = useNavigate();
  const location = useLocation();
  const { notes, desktop } = useLibrary();
  const { shortcuts, reduceMotion, setReduceMotion } = usePreferences();
  const { current, playing, adjacent, togglePlay } = useMusicPlayer();
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const editor = location.pathname.startsWith("/editor/");

  function close() {
    setOverlay(null);
    setQuery("");
    setSelected(0);
  }
  function open(next: Exclude<Overlay, null>) {
    setOverlay(next);
    setQuery("");
    setSelected(0);
  }
  function go(path: string) {
    close();
    navigate(path);
  }
  function runEditor(command: string) {
    close();
    editorEvent(command);
  }

  function announceMusicShortcut(action: "toggle" | "previous" | "next") {
    const label = action === "toggle"
      ? playing ? "已暂停" : "继续播放"
      : action === "previous" ? "切换到上一首" : "切换到下一首";
    window.dispatchEvent(new CustomEvent("pretend:music-shortcut-feedback", {
      detail: { action, label, title: current?.title || "本地音乐" },
    }));
  }

  const commands = useMemo<PaletteCommand[]>(() => {
    const global: PaletteCommand[] = [
      {
        id: "new",
        title: "新建空白笔记",
        detail: desktop
          ? "打开一张新的 Markdown 纸页"
          : "桌面测试版中执行真实新建",
        keywords: "new note 新建",
        shortcut: shortcuts.newNote,
        run: () => {
          close();
          if (desktop) navigate("/editor/new");
        },
      },
      {
        id: "quick",
        title: "快速打开笔记",
        detail: "按标题检索纸页索引",
        keywords: "quick open search 搜索",
        shortcut: shortcuts.quickOpen,
        run: () => open("quick"),
      },
      {
        id: "notes",
        title: "打开全部笔记",
        detail: "回到完整笔记卡片库",
        keywords: "notes library 全部",
        run: () => go("/notes"),
      },
      {
        id: "notebooks",
        title: "打开笔记本书架",
        detail: "浏览笔记本与目录",
        keywords: "notebook shelf 书架",
        run: () => go("/notebooks"),
      },
      {
        id: "bookmarks",
        title: "打开网址收藏",
        detail: "查看网站票夹与书签墙",
        keywords: "bookmark web url 网址 收藏",
        run: () => go("/bookmarks"),
      },
      {
        id: "galgames",
        title: "打开 Galgame 档案室",
        detail: "查看游戏档案与角色",
        keywords: "game galgame 游戏",
        run: () => go("/galgames"),
      },
      {
        id: "check-in",
        title: "打开学习打卡",
        detail: "查看热力图与今日任务",
        keywords: "check study 学习 打卡",
        run: () => go("/check-in"),
      },
      {
        id: "settings",
        title: "打开设置",
        detail: "调整书房偏好与数据",
        keywords: "settings preferences 设置",
        shortcut: shortcuts.openSettings,
        run: () => go("/settings"),
      },
      {
        id: "toggle-playback",
        title: "播放 / 暂停",
        detail: "切换当前歌曲的播放状态",
        keywords: "music play pause toggle 音乐 播放 暂停",
        shortcut: shortcuts.togglePlayback,
        run: () => {
          togglePlay();
          close();
        },
      },
      {
        id: "previous-track",
        title: "播放上一首",
        detail: "切换到当前播放队列的上一首歌曲",
        keywords: "music previous track 音乐 上一首",
        shortcut: shortcuts.previousTrack,
        run: () => {
          adjacent(-1);
          close();
        },
      },
      {
        id: "next-track",
        title: "播放下一首",
        detail: "切换到当前播放队列的下一首歌曲",
        keywords: "music next track 音乐 下一首",
        shortcut: shortcuts.nextTrack,
        run: () => {
          adjacent(1);
          close();
        },
      },
      {
        id: "motion",
        title: reduceMotion ? "恢复界面动态效果" : "减少界面动态效果",
        detail: reduceMotion
          ? "重新开启卡片与弹层动效"
          : "关闭位移、柔光和入场动画",
        keywords: "motion animation 动效",
        run: () => {
          setReduceMotion(!reduceMotion);
          close();
        },
      },
    ];
    if (!editor) return global;
    return [
      ...global,
      {
        id: "save",
        title: "保存当前笔记",
        detail: "立即安全写入 Markdown",
        keywords: "save 保存",
        shortcut: shortcuts.saveNote,
        run: () => runEditor("save"),
      },
      {
        id: "find",
        title: "查找当前笔记",
        detail: "定位正文中的文字",
        keywords: "find search 查找",
        shortcut: shortcuts.findNote,
        run: () => runEditor("find"),
      },
      ...SHORTCUT_DEFINITIONS.filter(item => item.scope === "编辑器" && !["saveNote", "findNote"].includes(item.action)).map(item => ({
        id: `format-${item.action}`,
        title: item.name,
        detail: item.description,
        keywords: `markdown format ${item.name}`,
        shortcut: shortcuts[item.action],
        run: () => runEditor(item.action),
      })),
      {
        id: "edit-mode",
        title: "切换为编辑模式",
        detail: "只显示 Markdown 源码",
        keywords: "editor mode 编辑",
        run: () => runEditor("mode-edit"),
      },
      {
        id: "split-mode",
        title: "切换为分栏模式",
        detail: "同时显示源码与预览",
        keywords: "split mode 分栏",
        run: () => runEditor("mode-split"),
      },
      {
        id: "preview-mode",
        title: "切换为预览模式",
        detail: "安静阅读渲染结果",
        keywords: "preview mode 预览",
        run: () => runEditor("mode-preview"),
      },
      {
        id: "cover",
        title: "调整笔记封面",
        detail: "更换图片或修改 16:9 裁切",
        keywords: "cover image 封面",
        run: () => runEditor("cover"),
      },
    ];
  }, [adjacent, desktop, editor, reduceMotion, shortcuts, togglePlay]);

  const commandResults = useMemo(() => {
    const value = query.trim().toLocaleLowerCase();
    return commands.filter(
      (item) =>
        !value ||
        `${item.title} ${item.detail} ${item.keywords}`
          .toLocaleLowerCase()
          .includes(value),
    );
  }, [commands, query]);
  const noteResults = useMemo(() => {
    const value = query.trim().toLocaleLowerCase();
    return [...notes]
      .filter(
        (note) => !value || note.title.toLocaleLowerCase().includes(value),
      )
      .sort(
        (a, b) =>
          b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, "zh-CN"),
      )
      .slice(0, 12);
  }, [notes, query]);
  const resultCount =
    overlay === "quick" ? noteResults.length : commandResults.length;

  useEffect(() => {
    setSelected(0);
  }, [overlay, query]);
  useEffect(() => {
    if (overlay) requestAnimationFrame(() => inputRef.current?.focus());
  }, [overlay]);

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (overlay || isBlockedByDialog()) return;
      const chord = chordFromEvent(event);
      if (!chord) return;
      const match = (
        Object.entries(shortcuts) as Array<[ShortcutAction, string]>
      ).find(
        ([, value]) => value.toLocaleLowerCase() === chord.toLocaleLowerCase(),
      )?.[0];
      if (!match) return;
      const editorOnly =
        SHORTCUT_DEFINITIONS.find((item) => item.action === match)?.scope ===
        "编辑器";
      if (editorOnly && !editor) return;
      event.preventDefault();
      if (match === "quickOpen") open("quick");
      else if (match === "commandPalette") open("commands");
      else if (match === "newNote") {
        if (desktop) navigate("/editor/new");
      } else if (match === "openSettings") navigate("/settings");
      else if (match === "togglePlayback") {
        togglePlay();
        announceMusicShortcut("toggle");
      } else if (match === "previousTrack") {
        adjacent(-1);
        announceMusicShortcut("previous");
      } else if (match === "nextTrack") {
        adjacent(1);
        announceMusicShortcut("next");
      }
      else
        editorEvent(
          match === "saveNote" ? "save" : match === "findNote" ? "find" : match,
        );
    }
    window.addEventListener("keydown", keyboard);
    const onOpenEvent = (event: Event) => {
      if (isBlockedByDialog()) return;
      const mode = (event as CustomEvent<{ mode?: "quick" | "commands" }>).detail?.mode || "quick";
      open(mode);
    };
    window.addEventListener("pretend:open-command-center", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("pretend:open-command-center", onOpenEvent);
    };
  }, [adjacent, current?.title, desktop, editor, navigate, overlay, playing, shortcuts, togglePlay]);

  function overlayKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!resultCount) return;
      setSelected(
        (current) =>
          (current + (event.key === "ArrowDown" ? 1 : -1) + resultCount) %
          resultCount,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (overlay === "quick" && noteResults[selected])
        go(`/note/${noteResults[selected].id}`);
      if (overlay === "commands" && commandResults[selected])
        commandResults[selected].run();
    }
  }

  if (!overlay) return null;
  return (
    <OverlayPortal lockScroll>
      <div
        className="index-drawer-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
      <section
        className="index-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={overlay === "quick" ? "快速打开笔记" : "命令面板"}
      >
        <header>
          <div>
            <p>{overlay === "quick" ? "Quick open" : "Command palette"}</p>
            <h2>{overlay === "quick" ? "纸页索引匣" : "书房命令笺"}</h2>
          </div>
          <button onClick={close} aria-label="关闭">
            <X size={17} />
          </button>
        </header>
        <label className="index-drawer-search">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={overlayKey}
            placeholder={
              overlay === "quick" ? "搜索笔记标题…" : "输入命令名称或关键词…"
            }
          />
          <kbd>Esc</kbd>
        </label>
        <div
          className="index-drawer-results"
          role="listbox"
          aria-label="搜索结果"
        >
          {overlay === "quick"
            ? noteResults.map((note, index) => (
                <button
                  key={note.id}
                  className={selected === index ? "selected" : ""}
                  onMouseEnter={() => setSelected(index)}
                  onClick={() => go(`/note/${note.id}`)}
                  role="option"
                  aria-selected={selected === index}
                >
                  <i>{String(index + 1).padStart(2, "0")}</i>
                  <span>
                    <strong>{note.title}</strong>
                    <small>
                      {note.notebook} / {note.category}
                    </small>
                  </span>
                  <time>
                    {new Date(note.updatedAt).toLocaleDateString("zh-CN", {
                      month: "short",
                      day: "numeric",
                    })}
                  </time>
                </button>
              ))
            : commandResults.map((item, index) => (
                <button
                  key={item.id}
                  className={selected === index ? "selected" : ""}
                  onMouseEnter={() => setSelected(index)}
                  onClick={item.run}
                  role="option"
                  aria-selected={selected === index}
                >
                  <i>
                    {selected === index ? (
                      <Check size={14} />
                    ) : (
                      <Command size={14} />
                    )}
                  </i>
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.detail}</small>
                  </span>
                  {item.shortcut && <kbd>{item.shortcut}</kbd>}
                </button>
              ))}
          {resultCount === 0 && (
            <div className="index-drawer-empty">
              <ListFilter size={22} />
              <strong>没有找到对应纸页</strong>
              <span>
                {overlay === "quick"
                  ? "这里只按笔记标题搜索。"
                  : "换一个更短的动作名称试试。"}
              </span>
            </div>
          )}
        </div>
        <footer>
          <span>
            <Sparkles size={13} />
            {overlay === "quick"
              ? `${notes.length} 篇可打开笔记`
              : `${commands.length} 项当前可用命令`}
          </span>
          <small>↑↓ 选择 · Enter 执行</small>
        </footer>
      </section>
      </div>
    </OverlayPortal>
  );
}
