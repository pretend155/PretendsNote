import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Grid2X2,
  Library,
  List,
  LoaderCircle,
  Search,
  Tags,
  Trash2,
  X,
  Heart,
  Archive,
} from "lucide-react";
import { useLocation } from "react-router-dom";
import { NoteCard } from "../components/NoteCard";
import { usePreferences } from "../preferences";
import { useLibrary } from "../library";
import type { NoteSearchHit, NoteSummary } from "../types";
import { NewNoteMenu } from "../components/NewNoteMenu";
import { sceneVariables } from "../appearance";
import { buildNoteTimeline } from "../noteTimeline";
import { AnimeSelect } from "../components/AnimeSelect";
import { OverlayPortal } from "../components/OverlayPortal";

export function NotesPage() {
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}`;
  const { background, appearance } = usePreferences();
  const { notes, desktop, moveNoteToTrash, setNoteState } = useLibrary();
  const [view, setView] = useState<"all" | "favorite" | "timeline">("all");
  const [titleOnly, setTitleOnly] = useState(false);
  const [searchHits, setSearchHits] = useState<Record<string, string>>({});
  const [searching, setSearching] = useState(false);
  const [stateError, setStateError] = useState("");
  const visibleNotes = useMemo(
    () => notes.filter((note) => view !== "favorite" || note.isFavorite),
    [notes, view],
  );
  const notebooks = useMemo(
    () =>
      Array.from(new Set(visibleNotes.map((note) => note.notebook))).sort(
        (a, b) => a.localeCompare(b, "zh-CN"),
      ),
    [visibleNotes],
  );
  const tags = useMemo(
    () =>
      Array.from(new Set(visibleNotes.flatMap((note) => note.tags))).sort(
        (a, b) => a.localeCompare(b, "zh-CN"),
      ),
    [visibleNotes],
  );
  const query = new URLSearchParams(location.search);
  const queryNotebook = query.get("notebook") || "";
  const queryCategory = query.get("category") || "全部";
  const queryTag = query.get("tag") || "";
  const [search, setSearch] = useState("");
  const [notebook, setNotebook] = useState(queryNotebook);
  const [category, setCategory] = useState(queryCategory);
  const [tag, setTag] = useState(queryTag);
  const [sort, setSort] = useState<"updated" | "created">("updated");
  const [mode, setMode] = useState<"grid" | "list">("grid");
  const [deleteTarget, setDeleteTarget] = useState<NoteSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const categories = useMemo(
    () => [
      "全部",
      ...Array.from(
        new Set(
          visibleNotes
            .filter((note) => !notebook || note.notebook === notebook)
            .map((note) => note.category),
        ),
      ),
    ],
    [notebook, visibleNotes],
  );
  useEffect(() => {
    const value = search.trim();
    if (!desktop || !value) {
      setSearchHits({});
      setSearching(false);
      return;
    }
    setSearchHits({});
    setSearching(true);
    let active = true;
    const timer = window.setTimeout(() => {
      void invoke<NoteSearchHit[]>("search_notes", {
        query: value,
        titleOnly,
        archived: false,
      })
        .then((hits) => {
          if (active)
            setSearchHits(
              Object.fromEntries(hits.map((hit) => [hit.id, hit.snippet])),
            );
        })
        .catch((reason) => {
          if (active) setStateError(String(reason));
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [desktop, search, titleOnly, view]);
  useEffect(() => {
    setNotebook(queryNotebook);
    setCategory(queryCategory);
    setTag(queryTag);
  }, [queryCategory, queryNotebook, queryTag]);
  const filtered = useMemo(
    () =>
      visibleNotes
        .filter((note) => {
          const value = search.trim().toLowerCase();
          const metadata = titleOnly
            ? note.title
            : `${note.title} ${note.notebook} ${note.category} ${note.tags.join(" ")}`;
          const metadataMatch = metadata.toLowerCase().includes(value);
          const searchMatch =
            !value || metadataMatch || Boolean(searchHits[note.id]);
          return (
            (!notebook || note.notebook === notebook) &&
            (category === "全部" || note.category === category) &&
            (!tag || note.tags.includes(tag)) &&
            searchMatch
          );
        })
        .sort((left, right) => {
          if (view === "timeline") return right.createdAt - left.createdAt;
          const pin =
            Number(Boolean(right.pinnedAt)) - Number(Boolean(left.pinnedAt));
          if (pin) return pin;
          if (left.pinnedAt && right.pinnedAt)
            return right.pinnedAt - left.pinnedAt;
          return sort === "updated"
            ? right.updatedAt - left.updatedAt
            : right.createdAt - left.createdAt;
        }),
    [
      category,
      notebook,
      search,
      searchHits,
      sort,
      tag,
      titleOnly,
      view,
      visibleNotes,
    ],
  );

  const timeline = useMemo(() => buildNoteTimeline(filtered), [filtered]);

  async function changeState(note: NoteSummary, action: "favorite" | "pin") {
    setStateError("");
    try {
      if (action === "favorite")
        await setNoteState(note.id, { favorite: !note.isFavorite });
      if (action === "pin")
        await setNoteState(note.id, { pinned: !note.pinnedAt });
    } catch (reason) {
      setStateError(String(reason));
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await moveNoteToTrash(deleteTarget.id);
      setDeleteTarget(null);
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="notes-page page-with-background tunable-scene-background"
      style={sceneVariables(background, appearance.scenes.home)}
    >
      {!desktop && (
        <div className="preview-banner">
          浏览器视觉预览 · 新建与保存请使用桌面测试版
        </div>
      )}
      <header className="page-heading">
        <div>
          <p>Library</p>
          <h1>
            全部笔记 <span>{filtered.length} 篇</span>
          </h1>
        </div>
        <NewNoteMenu />
      </header>
      <section className="filter-panel">
        <label className="search-box">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索标题、正文、分类或标签…"
          />
          {search && (
            <button onClick={() => setSearch("")} aria-label="清空搜索">
              <X size={15} />
            </button>
          )}
        </label>
        <label className="notebook-filter">
          <Library size={16} />
          <AnimeSelect
            aria-label="按笔记本筛选"
            value={notebook}
            onChange={(event) => {
              setNotebook(event.target.value);
              setCategory("全部");
            }}
          >
            <option value="">全部笔记本</option>
            {notebooks.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </AnimeSelect>
        </label>
        <label className="tag-filter">
          <Tags size={16} />
          <AnimeSelect
            aria-label="按标签筛选"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
          >
            <option value="">全部标签</option>
            {tags.map((item) => (
              <option key={item} value={item}>
                #{item}
              </option>
            ))}
          </AnimeSelect>
        </label>
        {view === "timeline" ? (
          <span className="timeline-sort-hint">
            <Archive size={15} />
            按创建时间
          </span>
        ) : (
          <AnimeSelect
            aria-label="排序方式"
            value={sort}
            onChange={(event) =>
              setSort(event.target.value as "updated" | "created")
            }
          >
            <option value="updated">最近修改</option>
            <option value="created">最近创建</option>
          </AnimeSelect>
        )}
        {view !== "timeline" && (
          <div className="view-switch">
            <button
              className={mode === "grid" ? "active" : ""}
              onClick={() => setMode("grid")}
              aria-label="卡片模式"
            >
              <Grid2X2 size={16} />
            </button>
            <button
              className={mode === "list" ? "active" : ""}
              onClick={() => setMode("list")}
              aria-label="列表模式"
            >
              <List size={17} />
            </button>
          </div>
        )}
      </section>
      <div className="notes-view-tabs" aria-label="笔记视图">
        <button
          className={view === "all" ? "active" : ""}
          onClick={() => {
            setView("all");
            setNotebook("");
            setCategory("全部");
            setTag("");
          }}
        >
          全部笔记
        </button>
        <button
          className={view === "favorite" ? "active" : ""}
          onClick={() => {
            setView("favorite");
            setNotebook("");
            setCategory("全部");
            setTag("");
          }}
        >
          <Heart size={14} />
          收藏
        </button>
        <button
          className={view === "timeline" ? "active" : ""}
          onClick={() => {
            setView("timeline");
            setNotebook("");
            setCategory("全部");
            setTag("");
          }}
        >
          <Archive size={14} />
          时间归档
        </button>
        <button
          className={`search-scope ${titleOnly ? "active" : ""}`}
          onClick={() => setTitleOnly((value) => !value)}
        >
          {titleOnly ? "仅搜索标题" : "搜索全部内容"}
        </button>
        {searching && <span>正在查找正文…</span>}
      </div>
      {stateError && (
        <p className="scene-error notes-state-error">{stateError}</p>
      )}
      <div className="category-tabs">
        {categories.map((item) => (
          <button
            key={item}
            className={category === item ? "active" : ""}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>
      {filtered.length && view === "timeline" ? (
        <div className="note-timeline">
          {timeline.map((year) => (
            <section className="note-timeline-year" key={year.year}>
              <header>
                <strong>{year.year}</strong>
                <span>
                  {year.months.reduce(
                    (count, month) => count + month.items.length,
                    0,
                  )}{" "}
                  篇
                </span>
              </header>
              {year.months.map((month) => (
                <section className="note-timeline-month" key={month.month}>
                  <h2>{month.month} 月</h2>
                  <div>
                    {month.items.map((note, index) => (
                      <div className="note-timeline-entry" key={note.id}>
                        <time>
                          {new Date(note.createdAt)
                            .getDate()
                            .toString()
                            .padStart(2, "0")}
                        </time>
                        <NoteCard
                          note={note}
                          index={index}
                          mode="list"
                          onDelete={desktop ? setDeleteTarget : undefined}
                          onState={desktop ? changeState : undefined}
                          searchSnippet={searchHits[note.id]}
                          searchQuery={search}
                          returnTo={returnTo}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </section>
          ))}
        </div>
      ) : filtered.length ? (
        <div className={`note-grid ${mode === "list" ? "list-layout" : ""}`}>
          {filtered.map((note, index) => (
            <NoteCard
              key={note.id}
              note={note}
              index={index}
              mode={mode}
              onDelete={desktop ? setDeleteTarget : undefined}
              onState={desktop ? changeState : undefined}
              searchSnippet={searchHits[note.id]}
              searchQuery={search}
              returnTo={returnTo}
            />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <Search size={28} />
          <h2>{notes.length ? "没有符合条件的笔记" : "资料库还是空的"}</h2>
          <p>
            {notes.length
              ? "换一个标题关键词，或者清除当前筛选。"
              : "新建第一篇笔记，开始留下今天的记录。"}
          </p>
          {notes.length ? (
            <button
              className="secondary-button"
              onClick={() => {
                setSearch("");
                setNotebook("");
                setCategory("全部");
                setTag("");
              }}
            >
              清除筛选
            </button>
          ) : (
            <NewNoteMenu label="新建第一篇笔记" />
          )}
        </div>
      )}
      {deleteTarget && (
        <OverlayPortal lockScroll>
          <div
            className="confirm-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !deleting)
                setDeleteTarget(null);
            }}
          >
          <section
            className="delete-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-label="确认将笔记移到回收站"
          >
            <span className="delete-confirm-icon">
              <Trash2 size={20} />
            </span>
            <p>Move to trash</p>
            <h2>将《{deleteTarget.title}》移到回收站？</h2>
            <div className="delete-confirm-copy">
              正文、附件和封面会一起移动，30 天内可以从回收站恢复。
            </div>
            {deleteError && <p className="scene-error">{deleteError}</p>}
            <footer>
              <button
                className="secondary-button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                取消
              </button>
              <button
                className="danger-button"
                onClick={confirmDelete}
                disabled={deleting}
              >
                {deleting ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Trash2 size={16} />
                )}
                移到回收站
              </button>
            </footer>
          </section>
        </div>
        </OverlayPortal>
      )}
    </div>
  );
}
