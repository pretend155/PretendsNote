import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Bookmark as BookmarkIcon,
  ExternalLink,
  Heart,
  ImagePlus,
  LoaderCircle,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { sceneVariables } from "../appearance";
import { useLibrary } from "../library";
import { usePreferences } from "../preferences";
import { AnimeSelect } from "../components/AnimeSelect";
import { OverlayPortal } from "../components/OverlayPortal";
import type { Bookmark, SaveBookmarkInput } from "../types";

const previewBookmarks: Bookmark[] = [
  {
    id: "preview-1",
    url: "https://developer.mozilla.org/",
    siteTitle: "MDN Web Docs",
    customTitle: null,
    title: "MDN Web Docs",
    description: "查阅前端 API 与浏览器兼容性。",
    category: "开发资料",
    tags: ["前端", "文档"],
    siteIconPath: null,
    customIconPath: null,
    iconPath: null,
    favorite: true,
    pinnedAt: Date.now(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastOpenedAt: null,
  },
  {
    id: "preview-2",
    url: "https://github.com/",
    siteTitle: "GitHub",
    customTitle: "我的代码收藏",
    title: "我的代码收藏",
    description: "项目、灵感与待研究的仓库入口。",
    category: "收藏",
    tags: ["代码"],
    siteIconPath: null,
    customIconPath: null,
    iconPath: null,
    favorite: false,
    pinnedAt: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastOpenedAt: null,
  },
];

type Draft = {
  id?: string;
  url: string;
  title: string;
  useSiteTitle: boolean;
  description: string;
  category: string;
  tags: string;
  favorite: boolean;
  pinned: boolean;
  customIconSourcePath?: string;
  customIconPreview?: string;
  clearCustomIcon: boolean;
  refreshMetadata: boolean;
  siteTitle?: string;
  siteIconPath?: string | null;
};

const emptyDraft = (): Draft => ({
  url: "https://",
  title: "",
  useSiteTitle: true,
  description: "",
  category: "未分类",
  tags: "",
  favorite: false,
  pinned: false,
  clearCustomIcon: false,
  refreshMetadata: true,
});

function hostOf(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

export function BookmarksPage() {
  const { desktop, previewLocalImage } = useLibrary();
  const { bookmarksBackground, appearance } = usePreferences();
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(
    desktop ? [] : previewBookmarks,
  );
  const [loading, setLoading] = useState(desktop);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "favorite">("all");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<"opened" | "updated" | "created" | "name">(
    "updated",
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Bookmark | null>(null);

  async function refresh() {
    if (!desktop) return;
    setLoading(true);
    try {
      setBookmarks(await invoke<Bookmark[]>("list_bookmarks"));
    } catch (reason) {
      setError(String(reason));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [desktop]);

  const categories = useMemo(
    () =>
      Array.from(new Set(bookmarks.map((item) => item.category))).sort((a, b) =>
        a.localeCompare(b, "zh-CN"),
      ),
    [bookmarks],
  );
  const tags = useMemo(
    () =>
      Array.from(new Set(bookmarks.flatMap((item) => item.tags))).sort((a, b) =>
        a.localeCompare(b, "zh-CN"),
      ),
    [bookmarks],
  );
  const filtered = useMemo(
    () =>
      bookmarks
        .filter((item) => {
          const text =
            `${item.title} ${item.siteTitle} ${item.url} ${item.description} ${item.category} ${item.tags.join(" ")}`.toLowerCase();
          return (
            (!query.trim() || text.includes(query.trim().toLowerCase())) &&
            (view !== "favorite" || item.favorite) &&
            (!category || item.category === category) &&
            (!tag || item.tags.includes(tag))
          );
        })
        .sort((left, right) => {
          const pin =
            Number(Boolean(right.pinnedAt)) - Number(Boolean(left.pinnedAt));
          if (pin) return pin;
          if (left.pinnedAt && right.pinnedAt)
            return right.pinnedAt - left.pinnedAt;
          if (sort === "name")
            return left.title.localeCompare(right.title, "zh-CN");
          if (sort === "created") return right.createdAt - left.createdAt;
          if (sort === "opened")
            return (right.lastOpenedAt || 0) - (left.lastOpenedAt || 0);
          return right.updatedAt - left.updatedAt;
        }),
    [bookmarks, category, query, sort, tag, view],
  );
  const pinned = filtered.filter((item) => item.pinnedAt);
  const regular = filtered.filter((item) => !item.pinnedAt);

  function edit(item: Bookmark) {
    setDraft({
      id: item.id,
      url: item.url,
      title: item.title,
      useSiteTitle: !item.customTitle,
      description: item.description,
      category: item.category,
      tags: item.tags.join(", "),
      favorite: item.favorite,
      pinned: Boolean(item.pinnedAt),
      clearCustomIcon: false,
      refreshMetadata: false,
      siteTitle: item.siteTitle,
      siteIconPath: item.siteIconPath,
      customIconPreview: item.customIconPath
        ? convertFileSrc(item.customIconPath)
        : undefined,
    });
  }

  async function chooseIcon() {
    const source = await open({
      multiple: false,
      directory: false,
      title: "选择自定义网站图标",
      filters: [
        {
          name: "图片",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"],
        },
      ],
    });
    if (typeof source !== "string") return;
    const preview = await previewLocalImage(source);
    setDraft((current) =>
      current
        ? {
            ...current,
            customIconSourcePath: source,
            customIconPreview: preview,
            clearCustomIcon: false,
          }
        : current,
    );
  }

  async function save() {
    if (!draft || working || !desktop) return;
    setWorking(true);
    setError("");
    const input: SaveBookmarkInput = {
      id: draft.id,
      url: draft.url,
      title: draft.title,
      useSiteTitle: draft.useSiteTitle,
      description: draft.description,
      category: draft.category,
      tags: draft.tags
        .split(/[,，]/)
        .map((value) => value.trim())
        .filter(Boolean),
      favorite: draft.favorite,
      pinned: draft.pinned,
      customIconSourcePath: draft.customIconSourcePath,
      clearCustomIcon: draft.clearCustomIcon,
      refreshMetadata: draft.refreshMetadata,
    };
    try {
      await invoke<Bookmark>("save_bookmark", { input });
      setDraft(null);
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWorking(false);
    }
  }

  async function quickState(
    item: Bookmark,
    patch: Partial<Pick<Draft, "favorite" | "pinned">>,
  ) {
    if (!desktop) return;
    const input: SaveBookmarkInput = {
      id: item.id,
      url: item.url,
      title: item.title,
      useSiteTitle: !item.customTitle,
      description: item.description,
      category: item.category,
      tags: item.tags,
      favorite: patch.favorite ?? item.favorite,
      pinned: patch.pinned ?? Boolean(item.pinnedAt),
      clearCustomIcon: false,
      refreshMetadata: false,
    };
    try {
      await invoke<Bookmark>("save_bookmark", { input });
      await refresh();
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function visit(item: Bookmark) {
    if (!desktop) return;
    setError("");
    try {
      await openUrl(item.url);
      try {
        await invoke("mark_bookmark_opened", { id: item.id });
        await refresh();
      } catch (reason) {
        setError(`网页已经打开，但记录最近打开时间失败：${String(reason)}`);
      }
    } catch (reason) {
      setError(`无法使用系统浏览器打开网页：${String(reason)}`);
    }
  }

  async function remove() {
    if (!deleteTarget || working || !desktop) return;
    setWorking(true);
    setError("");
    try {
      await invoke("delete_bookmark", { id: deleteTarget.id });
      setDeleteTarget(null);
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWorking(false);
    }
  }

  const card = (item: Bookmark) => (
    <article className="bookmark-ticket" key={item.id}>
      <button
        className="bookmark-main"
        onClick={() => void visit(item)}
        aria-label={`打开网址：${item.title}`}
      >
        <span className="bookmark-stamp">
          {item.iconPath ? (
            <img src={convertFileSrc(item.iconPath)} alt="" />
          ) : (
            <b>{hostOf(item.url).slice(0, 1).toUpperCase()}</b>
          )}
        </span>
        <span className="bookmark-copy">
          <strong>{item.title}</strong>
          <small>{hostOf(item.url)}</small>
          <p>{item.description || "还没有备注。"}</p>
          <span>
            {item.category}
            {item.tags.slice(0, 2).map((value) => (
              <i key={value}>#{value}</i>
            ))}
          </span>
        </span>
        <span className="bookmark-open-hint">
          打开网页
          <ExternalLink size={14} />
        </span>
      </button>
      <div className="bookmark-actions">
        <button
          className={item.favorite ? "active" : ""}
          onClick={() => void quickState(item, { favorite: !item.favorite })}
          aria-label={item.favorite ? "取消收藏" : "收藏"}
        >
          <Heart size={15} fill={item.favorite ? "currentColor" : "none"} />
        </button>
        <button
          className={item.pinnedAt ? "active" : ""}
          onClick={() => void quickState(item, { pinned: !item.pinnedAt })}
          aria-label={item.pinnedAt ? "取消置顶" : "置顶"}
        >
          <Pin size={15} />
        </button>
        <button onClick={() => edit(item)} aria-label="编辑网址">
          <Pencil size={15} />
        </button>
        <button onClick={() => setDeleteTarget(item)} aria-label="删除网址">
          <Trash2 size={15} />
        </button>
      </div>
    </article>
  );

  return (
    <div
      className="bookmarks-page tunable-scene-background"
      style={sceneVariables(bookmarksBackground, appearance.scenes.bookmarks)}
    >
      <header className="page-heading bookmark-heading">
        <div>
          <p>Web bookmark atelier</p>
          <h1>
            网址收藏 <span>{bookmarks.length} 枚书签</span>
          </h1>
          <em>把散落在网络里的入口，夹进自己的书房。</em>
        </div>
        <button
          className="primary-button"
          onClick={() => setDraft(emptyDraft())}
        >
          <Plus size={16} />
          收藏新网址
        </button>
      </header>
      <section className={`bookmark-toolbar-lite ${filtersOpen ? "expanded" : ""}`}>
        <div className="bookmark-search-row">
          <label>
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索标题、域名或备注…"
            />
            {query && (
              <button onClick={() => setQuery("")} aria-label="清空">
                <X size={14} />
              </button>
            )}
          </label>
          <div className="bookmark-view-switch">
            <button
              className={view === "all" ? "active" : ""}
              onClick={() => setView("all")}
            >
              全部
            </button>
            <button
              className={view === "favorite" ? "active" : ""}
              onClick={() => setView("favorite")}
            >
              <Heart size={14} />
              收藏
            </button>
          </div>
          <button
            className={`bookmark-filter-toggle ${category || tag || sort !== "updated" ? "active" : ""}`}
            onClick={() => setFiltersOpen((value) => !value)}
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal size={15} />
            筛选
            {(category || tag || sort !== "updated") && <b>{Number(Boolean(category)) + Number(Boolean(tag)) + Number(sort !== "updated")}</b>}
          </button>
        </div>
        {filtersOpen && (
          <div className="bookmark-advanced-filters">
            <AnimeSelect
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="分类筛选"
            >
              <option value="">全部分类</option>
              {categories.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </AnimeSelect>
            <AnimeSelect
              value={tag}
              onChange={(event) => setTag(event.target.value)}
              aria-label="标签筛选"
            >
              <option value="">全部标签</option>
              {tags.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </AnimeSelect>
            <AnimeSelect
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              aria-label="排序"
            >
              <option value="updated">最近修改</option>
              <option value="opened">最近打开</option>
              <option value="created">最近创建</option>
              <option value="name">名称</option>
            </AnimeSelect>
            {(category || tag || sort !== "updated") && (
              <button onClick={() => { setCategory(""); setTag(""); setSort("updated"); }}>
                清除筛选
              </button>
            )}
          </div>
        )}
      </section>
      {error && <p className="scene-error bookmark-error">{error}</p>}
      {loading ? (
        <div className="editor-loading">
          <LoaderCircle className="spin" />
          正在整理网址票夹…
        </div>
      ) : filtered.length ? (
        <main className="bookmark-wall">
          {pinned.length > 0 && (
            <section className="pinned-tickets">
              <header>
                <Pin size={14} />
                <span>Pinned tickets · 置顶</span>
              </header>
              <div>{pinned.map(card)}</div>
            </section>
          )}
          <section className="regular-tickets">
            <header>
              <BookmarkIcon size={15} />
              <span>Bookmark wall · 书签墙</span>
            </header>
            <div>{regular.map(card)}</div>
            {regular.length === 0 && pinned.length > 0 && (
              <p>其余网址都在置顶票夹里。</p>
            )}
          </section>
        </main>
      ) : (
        <section className="bookmark-empty">
          <BookmarkIcon size={30} />
          <h2>
            {bookmarks.length ? "没有符合条件的网址" : "网址票夹还是空的"}
          </h2>
          <p>
            {bookmarks.length
              ? "清除筛选或换一个关键词。"
              : "收藏第一个经常回访的网站。"}
          </p>
          <button
            className="primary-button"
            onClick={() => setDraft(emptyDraft())}
          >
            <Plus size={15} />
            收藏网址
          </button>
        </section>
      )}

      {draft && (
        <OverlayPortal lockScroll>
          <div
            className="bookmark-drawer-backdrop"
            onMouseDown={(event) =>
              event.target === event.currentTarget && !working && setDraft(null)
            }
          >
          <section
            className="bookmark-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={draft.id ? "编辑网址" : "收藏新网址"}
          >
            <header>
              <div>
                <p>Web ticket</p>
                <h2>{draft.id ? "整理这枚书签" : "夹入一枚新书签"}</h2>
              </div>
              <button onClick={() => setDraft(null)} aria-label="关闭">
                <X size={17} />
              </button>
            </header>
            <label>
              <span>网址</span>
              <input
                value={draft.url}
                onChange={(event) =>
                  setDraft({ ...draft, url: event.target.value })
                }
                placeholder="https://example.com"
              />
            </label>
            <label>
              <span>显示标题</span>
              <input
                value={draft.title}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    title: event.target.value,
                    useSiteTitle: false,
                  })
                }
                placeholder="留空时使用网站标题"
              />
            </label>
            {draft.siteTitle && (
              <button
                className="text-button drawer-inline-action"
                onClick={() =>
                  setDraft({
                    ...draft,
                    title: draft.siteTitle || "",
                    useSiteTitle: true,
                  })
                }
              >
                <RefreshCw size={13} />
                恢复网站标题：{draft.siteTitle}
              </button>
            )}
            <div className="bookmark-form-grid">
              <label>
                <span>分类</span>
                <input
                  value={draft.category}
                  onChange={(event) =>
                    setDraft({ ...draft, category: event.target.value })
                  }
                />
              </label>
              <label>
                <span>标签</span>
                <input
                  value={draft.tags}
                  onChange={(event) =>
                    setDraft({ ...draft, tags: event.target.value })
                  }
                  placeholder="前端, 文档"
                />
              </label>
            </div>
            <label>
              <span>备注</span>
              <textarea
                value={draft.description}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
                rows={4}
                placeholder="为什么收藏、适合什么时候回来……"
              />
            </label>
            <div className="bookmark-icon-editor">
              <span className="bookmark-stamp large">
                {draft.customIconPreview ? (
                  <img src={draft.customIconPreview} alt="自定义图标预览" />
                ) : draft.siteIconPath ? (
                  <img
                    src={convertFileSrc(draft.siteIconPath)}
                    alt="网站图标"
                  />
                ) : (
                  <b>{hostOf(draft.url).slice(0, 1).toUpperCase()}</b>
                )}
              </span>
              <div>
                <strong>网站图标</strong>
                <p>默认获取网站 favicon，也可以换成本地图片。</p>
                <button
                  className="secondary-button compact"
                  onClick={() => void chooseIcon()}
                >
                  <ImagePlus size={14} />
                  自定义图标
                </button>
                <button
                  className="text-button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      customIconSourcePath: undefined,
                      customIconPreview: undefined,
                      clearCustomIcon: true,
                    })
                  }
                >
                  恢复网站图标
                </button>
              </div>
            </div>
            <div className="bookmark-form-switches">
              <label>
                <input
                  type="checkbox"
                  checked={draft.favorite}
                  onChange={(event) =>
                    setDraft({ ...draft, favorite: event.target.checked })
                  }
                />
                收藏
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.pinned}
                  onChange={(event) =>
                    setDraft({ ...draft, pinned: event.target.checked })
                  }
                />
                置顶
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.refreshMetadata}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      refreshMetadata: event.target.checked,
                    })
                  }
                />
                重新获取网站标题和图标
              </label>
            </div>
            {error && <p className="scene-error">{error}</p>}
            <footer>
              <button
                className="secondary-button"
                onClick={() => setDraft(null)}
                disabled={working}
              >
                取消
              </button>
              <button
                className="primary-button"
                onClick={() => void save()}
                disabled={working || !draft.url.trim()}
              >
                {working ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <BookmarkIcon size={15} />
                )}
                {working ? "正在读取网站信息…" : "保存网址"}
              </button>
            </footer>
          </section>
        </div>
        </OverlayPortal>
      )}
      {deleteTarget && (
        <OverlayPortal lockScroll>
          <div className="confirm-backdrop">
          <section
            className="delete-confirm"
            role="alertdialog"
            aria-modal="true"
          >
            <span className="delete-confirm-icon">
              <Trash2 size={20} />
            </span>
            <p>Permanent delete</p>
            <h2>永久删除《{deleteTarget.title}》？</h2>
            <div className="delete-confirm-copy">
              网址及其本地图标会被直接删除，不会进入回收站，也无法恢复。
            </div>
            <footer>
              <button
                className="secondary-button"
                onClick={() => setDeleteTarget(null)}
                disabled={working}
              >
                取消
              </button>
              <button
                className="danger-button"
                onClick={() => void remove()}
                disabled={working}
              >
                {working ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <Trash2 size={15} />
                )}
                永久删除
              </button>
            </footer>
          </section>
        </div>
        </OverlayPortal>
      )}
    </div>
  );
}
