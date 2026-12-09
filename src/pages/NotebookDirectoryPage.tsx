import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  FolderCog,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useLibrary } from "../library";
import { convertFileSrc } from "@tauri-apps/api/core";
import { CroppedImage } from "../components/ImageCropDialog";
import { NewNoteMenu } from "../components/NewNoteMenu";
import { AnimeSelect } from "../components/AnimeSelect";
import { OverlayPortal } from "../components/OverlayPortal";
import { releaseTextInteraction } from "../interaction";

type DialogState =
  | { kind: "create" }
  | { kind: "rename"; category: string }
  | { kind: "delete"; category: string };

export function NotebookDirectoryPage() {
  const { name = "" } = useParams();
  const notebookName = decodeURIComponent(name);
  const navigate = useNavigate();
  const {
    desktop,
    notes,
    organization,
    refreshOrganization,
    createCategory,
    renameCategory,
    deleteEmptyCategory,
  } = useLibrary();
  const notebook = organization.notebooks.find(
    (item) => item.name === notebookName,
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("全部分类");
  const [direction, setDirection] = useState<"desc" | "asc">(() =>
    localStorage.getItem("pretend-notebook-directory-sort") === "asc"
      ? "asc"
      : "desc",
  );
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void refreshOrganization();
  }, [refreshOrganization]);
  const visible = useMemo(
    () =>
      notes
        .filter((note) => note.notebook === notebookName)
        .filter((note) => category === "全部分类" || note.category === category)
        .filter(
          (note) =>
            !query.trim() ||
            note.title
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase()),
        )
        .sort((a, b) =>
          direction === "desc"
            ? b.createdAt - a.createdAt
            : a.createdAt - b.createdAt,
        ),
    [category, direction, notebookName, notes, query],
  );
  const groups = useMemo(
    () =>
      visible.reduce<Record<string, typeof visible>>((result, note) => {
        const date = new Date(note.createdAt);
        const key = `${date.getFullYear()}年 ${date.getMonth() + 1}月`;
        (result[key] ||= []).push(note);
        return result;
      }, {}),
    [visible],
  );

  function openDialog(next: DialogState) {
    setDialog(next);
    setDraft(next.kind === "rename" ? next.category : "");
    setError("");
  }
  async function submit() {
    if (!dialog || working) return;
    setWorking(true);
    setError("");
    try {
      if (dialog.kind === "create") await createCategory(notebookName, draft);
      if (dialog.kind === "rename")
        await renameCategory(notebookName, dialog.category, draft);
      if (dialog.kind === "delete") {
        await deleteEmptyCategory(notebookName, dialog.category);
        if (category === dialog.category) setCategory("全部分类");
      }
      setDialog(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(false);
    }
  }

  if (!notebook)
    return (
      <div className="empty-state">
        <BookOpen size={30} />
        <h2>没有找到这个笔记本</h2>
        <button
          className="secondary-button"
          onClick={() => navigate("/notebooks")}
        >
          返回书架
        </button>
      </div>
    );
  return (
    <div className="notebook-directory-page">
      <button className="reader-back" onClick={() => navigate("/notebooks")}>
        <ArrowLeft size={16} />
        返回书架
      </button>
      <header className="directory-hero">
        <div>
          <p>Notebook contents</p>
          <h1>{notebook.name}</h1>
          <span>
            {notebook.noteCount} 篇笔记 · {notebook.categories.length} 个分类
          </span>
        </div>
        <NewNoteMenu
          notebook={notebookName}
          category={category === "全部分类" ? undefined : category}
          label="在本笔记本新建"
        />
      </header>
      <div className="directory-toolbar">
        <label>
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索本笔记本的标题"
          />
        </label>
        <AnimeSelect
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option>全部分类</option>
          {notebook.categories.map((item) => (
            <option key={item.name}>{item.name}</option>
          ))}
        </AnimeSelect>
        <button
          onClick={() => {
            const next = direction === "desc" ? "asc" : "desc";
            setDirection(next);
            localStorage.setItem("pretend-notebook-directory-sort", next);
          }}
        >
          <ArrowUpDown size={15} />
          创建时间{direction === "desc" ? "↓" : "↑"}
        </button>
        <button onClick={() => setManagerOpen(true)} disabled={!desktop}>
          <FolderCog size={15} />
          管理分类
        </button>
      </div>
      <div className="directory-categories">
        {notebook.categories.map((item) => (
          <span key={item.name}>
            <button onClick={() => setCategory(item.name)}>
              {item.name} · {item.noteCount}
            </button>
            <button
              aria-label={`重命名${item.name}`}
              onClick={() =>
                openDialog({ kind: "rename", category: item.name })
              }
            >
              <Pencil size={12} />
            </button>
            <button
              disabled={item.noteCount > 0}
              aria-label={`删除${item.name}`}
              onClick={() =>
                openDialog({ kind: "delete", category: item.name })
              }
            >
              <Trash2 size={12} />
            </button>
          </span>
        ))}
      </div>
      {visible.length ? (
        <div className="directory-groups">
          {Object.entries(groups).map(([month, items]) => (
            <section key={month}>
              <h2>
                {month}
                <span>{items.length}</span>
              </h2>
              {items.map((note) => (
                <article
                  key={note.id}
                  tabIndex={0}
                  role="link"
                  draggable={false}
                  onPointerDown={releaseTextInteraction}
                  onDragStart={(event) => event.preventDefault()}
                  onClick={() => navigate(`/note/${note.id}`, { state: { returnTo: `/notebooks/${encodeURIComponent(name)}` } })}
                  onKeyDown={(event) =>
                    event.key === "Enter" && navigate(`/note/${note.id}`, { state: { returnTo: `/notebooks/${encodeURIComponent(name)}` } })
                  }
                >
                  <div
                    className={`directory-note-cover ${note.coverPath ? "has-image" : ""}`}
                  >
                    {note.coverPath ? (
                      <CroppedImage
                        src={convertFileSrc(note.coverPath)}
                        alt=""
                        value={{
                          focusX: note.coverFocusX,
                          focusY: note.coverFocusY,
                          zoom: note.coverZoom,
                        }}
                      />
                    ) : (
                      <span>{note.title.slice(0, 1)}</span>
                    )}
                  </div>
                  <time>
                    {new Intl.DateTimeFormat("zh-CN", {
                      day: "2-digit",
                      weekday: "short",
                    }).format(new Date(note.createdAt))}
                  </time>
                  <div>
                    <h3>{note.title}</h3>
                    <p>{note.excerpt || "这篇笔记还没有摘要。"}</p>
                    <footer>
                      <span>{note.category}</span>
                      {note.tags.slice(0, 3).map((tag) => (
                        <i key={tag}>#{tag}</i>
                      ))}
                    </footer>
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="empty-state directory-empty">
          <Search size={27} />
          <h2>当前条件下没有笔记</h2>
          <p>可以切换分类、清空搜索，或在这个笔记本中新建一篇。</p>
        </div>
      )}
      {managerOpen && (
        <OverlayPortal lockScroll>
          <div className="confirm-backdrop">
          <section
            className="category-manager-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="管理分类"
          >
            <button
              className="dialog-close"
              onClick={() => setManagerOpen(false)}
            >
              <X size={17} />
            </button>
            <p>Category manager</p>
            <header>
              <div>
                <h2>管理「{notebook.name}」的分类</h2>
                <span>可以新增、重命名；只有空分类可以删除。</span>
              </div>
              <button
                className="primary-button compact"
                onClick={() => openDialog({ kind: "create" })}
              >
                <Plus size={15} />
                新增分类
              </button>
            </header>
            <div className="category-manager-list">
              {notebook.categories.length ? (
                notebook.categories.map((item) => (
                  <article key={item.name}>
                    <div>
                      <strong>{item.name}</strong>
                      <span>{item.noteCount} 篇笔记</span>
                    </div>
                    <div>
                      <button
                        onClick={() =>
                          openDialog({ kind: "rename", category: item.name })
                        }
                      >
                        <Pencil size={14} />
                        重命名
                      </button>
                      <button
                        className="danger-text"
                        disabled={item.noteCount > 0}
                        onClick={() =>
                          openDialog({ kind: "delete", category: item.name })
                        }
                      >
                        <Trash2 size={14} />
                        删除
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                <div className="category-manager-empty">
                  <FolderCog size={24} />
                  <p>还没有分类</p>
                  <span>新增一个分类，为笔记建立更清晰的目录。</span>
                </div>
              )}
            </div>
            <footer>
              <button
                className="secondary-button"
                onClick={() => setManagerOpen(false)}
              >
                完成
              </button>
            </footer>
          </section>
        </div>
        </OverlayPortal>
      )}
      {dialog && (
        <OverlayPortal lockScroll>
          <div className="confirm-backdrop">
          <section
            className="organization-dialog"
            role="dialog"
            aria-modal="true"
          >
            <button className="dialog-close" onClick={() => setDialog(null)}>
              <X size={17} />
            </button>
            <p>Category settings</p>
            <h2>
              {dialog.kind === "create"
                ? "新建分类"
                : dialog.kind === "rename"
                  ? `重命名「${dialog.category}」`
                  : `删除空分类「${dialog.category}」？`}
            </h2>
            {dialog.kind !== "delete" && (
              <label>
                分类名称
                <input
                  autoFocus
                  maxLength={48}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
              </label>
            )}
            {dialog.kind === "delete" && (
              <p>只会删除空目录；含有笔记的分类无法删除。</p>
            )}
            {error && <p className="scene-error">{error}</p>}
            <footer>
              <button
                className="secondary-button"
                onClick={() => setDialog(null)}
              >
                取消
              </button>
              <button
                className={
                  dialog.kind === "delete" ? "danger-button" : "primary-button"
                }
                disabled={
                  working || (dialog.kind !== "delete" && !draft.trim())
                }
                onClick={() => void submit()}
              >
                {working && <LoaderCircle className="spin" size={15} />}确认
              </button>
            </footer>
          </section>
        </div>
        </OverlayPortal>
      )}
    </div>
  );
}
