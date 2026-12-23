import { useEffect, useState } from "react";
import {
  BookOpen,
  ImagePlus,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useLibrary } from "../library";
import { usePreferences } from "../preferences";
import {
  CroppedImage,
  ImageCropDialog,
  type CropValues,
} from "../components/ImageCropDialog";
import type { NotebookIndex } from "../types";
import { sceneVariables } from "../appearance";
import { OverlayPortal } from "../components/OverlayPortal";

type NameDialog =
  | { kind: "create" }
  | { kind: "rename"; notebook: NotebookIndex }
  | { kind: "delete"; notebook: NotebookIndex };
type CropDialog = {
  notebook: NotebookIndex;
  image: string;
  sourcePath?: string;
  value: CropValues;
};

export function NotebooksPage() {
  const navigate = useNavigate();
  const { bookshelfBackground, saveBackground, appearance } = usePreferences();
  const {
    desktop,
    organization,
    refreshOrganization,
    createNotebook,
    renameNotebook,
    deleteEmptyNotebook,
    previewLocalImage,
    setNotebookCover,
    updateNotebookCoverCrop,
    clearNotebookCover,
  } = useLibrary();
  const [menu, setMenu] = useState("");
  const [dialog, setDialog] = useState<NameDialog | null>(null);
  const [crop, setCrop] = useState<CropDialog | null>(null);
  const [draft, setDraft] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void refreshOrganization();
  }, [refreshOrganization]);

  function openNameDialog(next: NameDialog) {
    setDialog(next);
    setMenu("");
    setDraft(next.kind === "rename" ? next.notebook.name : "");
    setError("");
  }
  async function submitName() {
    if (!dialog || working) return;
    setWorking(true);
    setError("");
    try {
      if (dialog.kind === "create") await createNotebook(draft);
      if (dialog.kind === "rename")
        await renameNotebook(dialog.notebook.name, draft);
      if (dialog.kind === "delete")
        await deleteEmptyNotebook(dialog.notebook.name);
      setDialog(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(false);
    }
  }
  async function chooseCover(notebook: NotebookIndex) {
    setMenu("");
    setError("");
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [
        {
          name: "图片",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"],
        },
      ],
    });
    if (!selected) return;
    try {
      setCrop({
        notebook,
        image: await previewLocalImage(selected),
        sourcePath: selected,
        value: { focusX: 50, focusY: 50, zoom: 1 },
      });
    } catch (reason) {
      setError(String(reason));
    }
  }
  function adjustCover(notebook: NotebookIndex) {
    if (!notebook.coverPath) return;
    setMenu("");
    setCrop({
      notebook,
      image: convertFileSrc(notebook.coverPath),
      value: {
        focusX: notebook.coverFocusX,
        focusY: notebook.coverFocusY,
        zoom: notebook.coverZoom,
      },
    });
  }
  async function saveCrop(value: CropValues) {
    if (!crop || working) return;
    setWorking(true);
    try {
      const updated = crop.sourcePath
        ? await setNotebookCover(
          crop.notebook.name,
          crop.sourcePath,
          value.focusX,
          value.focusY,
          value.zoom,
        )
        : await updateNotebookCoverCrop(
          crop.notebook.name,
          value.focusX,
          value.focusY,
          value.zoom,
        );
      setDialog((current) => current?.kind === "rename" ? { ...current, notebook: updated } : current);
      setCrop(null);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWorking(false);
    }
  }
  async function removeCover(notebook: NotebookIndex) {
    setMenu("");
    try {
      const updated = await clearNotebookCover(notebook.name);
      setDialog((current) => current?.kind === "rename" ? { ...current, notebook: updated } : current);
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function chooseBookshelfBackground() {
    const selected = await open({
      multiple: false,
      directory: false,
      title: "选择书架背景",
      filters: [
        { name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] },
      ],
    });
    if (typeof selected !== "string") return;
    setWorking(true);
    try {
      await saveBackground("bookshelf", selected);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div
      className={`bookshelf-page ${bookshelfBackground ? "has-bookshelf-background tunable-scene-background" : ""}`}
      style={bookshelfBackground ? sceneVariables(bookshelfBackground, appearance.scenes.bookshelf) : undefined}
    >
      {!desktop && (
        <div className="preview-banner">
          浏览器视觉预览 · 封面和目录操作请使用桌面测试版
        </div>
      )}
      <header className="page-heading bookshelf-heading">
        <div>
          <p>Private library</p>
          <h1>
            我的书架 <span>{organization.notebooks.length} 本</span>
          </h1>
          <small>每一本笔记本，都是一段可以翻阅的长期记录。</small>
        </div>
        <div className="bookshelf-heading-actions">
          <button className="secondary-button" disabled={!desktop || working} onClick={() => void chooseBookshelfBackground()}>
            <ImagePlus size={16} />更换书架背景
          </button>
          {bookshelfBackground && <button className="secondary-button" disabled={!desktop || working} onClick={() => void saveBackground("bookshelf", null)}>
            恢复默认背景
          </button>}
          <button className="primary-button" disabled={!desktop} onClick={() => openNameDialog({ kind: "create" })}>
            <Plus size={17} />新建笔记本
          </button>
        </div>
      </header>
      {error && <p className="scene-error bookshelf-error">{error}</p>}
      {organization.notebooks.length ? (
        <div className="book-shelves">
          {organization.notebooks.map((notebook, index) => (
            <article
              className="notebook-book"
              key={notebook.name}
              style={{ "--book-index": index } as React.CSSProperties}
              tabIndex={0}
              role="link"
              onClick={() =>
                navigate(`/notebooks/${encodeURIComponent(notebook.name)}`)
              }
              onKeyDown={(event) =>
                event.key === "Enter" &&
                navigate(`/notebooks/${encodeURIComponent(notebook.name)}`)
              }
            >
              <div
                className={`book-cover ${notebook.coverPath ? "has-image" : ""}`}
              >
                {notebook.coverPath ? (
                  <CroppedImage
                    src={convertFileSrc(notebook.coverPath)}
                    alt=""
                    value={{
                      focusX: notebook.coverFocusX,
                      focusY: notebook.coverFocusY,
                      zoom: notebook.coverZoom,
                    }}
                  />
                ) : (
                  <>
                    <i>PRETEND'S NOTE</i>
                    <h2>{notebook.name}</h2>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                  </>
                )}
                <span className="book-spine" aria-hidden="true" />
                <span className="book-pages-edge" aria-hidden="true" />
                <span className="book-ribbon" aria-hidden="true">{notebook.noteCount} 篇</span>
                <div className="book-shine" />
              </div>
              <footer>
                <div>
                  <strong>{notebook.name}</strong>
                  <span>
                    {notebook.noteCount} 篇 ·{" "}
                    {notebook.updatedAt
                      ? new Intl.DateTimeFormat("zh-CN", {
                          month: "short",
                          day: "numeric",
                        }).format(new Date(notebook.updatedAt))
                      : "等待第一篇"}
                  </span>
                </div>
                <button
                  className="book-edit-button"
                  aria-label={`编辑${notebook.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    openNameDialog({ kind: "rename", notebook });
                  }}
                >
                  <Pencil size={15} />编辑
                </button>
                <button
                  aria-label={`${notebook.name}更多操作`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setMenu(menu === notebook.name ? "" : notebook.name);
                  }}
                >
                  <MoreHorizontal size={18} />
                </button>
                {menu === notebook.name && (
                  <div
                    className="book-menu"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <button onClick={() => void chooseCover(notebook)}>
                      <ImagePlus size={14} />
                      {notebook.coverPath ? "更换封面" : "设置封面"}
                    </button>
                    {notebook.coverPath && (
                      <>
                        <button onClick={() => adjustCover(notebook)}>
                          <Pencil size={14} />
                          调整裁切
                        </button>
                        <button onClick={() => void removeCover(notebook)}>
                          <Trash2 size={14} />
                          恢复默认封面
                        </button>
                      </>
                    )}
                    <button
                      onClick={() =>
                        openNameDialog({ kind: "rename", notebook })
                      }
                    >
                      <Pencil size={14} />
                      编辑笔记本
                    </button>
                    <button
                      disabled={notebook.noteCount > 0}
                      onClick={() =>
                        openNameDialog({ kind: "delete", notebook })
                      }
                    >
                      <Trash2 size={14} />
                      删除空本
                    </button>
                  </div>
                )}
              </footer>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <BookOpen size={30} />
          <h2>书架还是空的</h2>
          <p>新建第一本笔记本，让零散想法有一个归处。</p>
        </div>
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
            <p>Notebook settings</p>
            <h2>
              {dialog.kind === "create"
                ? "新建笔记本"
                : dialog.kind === "rename"
                  ? `重命名「${dialog.notebook.name}」`
                  : `删除空笔记本「${dialog.notebook.name}」？`}
            </h2>
            {dialog.kind !== "delete" ? (
              <>
                <label>
                  笔记本名称
                  <input autoFocus maxLength={48} value={draft} onChange={(event) => setDraft(event.target.value)} />
                </label>
                {dialog.kind === "rename" && <div className="notebook-editor-cover">
                  <div className={`notebook-editor-cover-preview ${dialog.notebook.coverPath ? "has-image" : ""}`}>
                    {dialog.notebook.coverPath ? <CroppedImage src={convertFileSrc(dialog.notebook.coverPath)} alt="笔记本封面" value={{ focusX: dialog.notebook.coverFocusX, focusY: dialog.notebook.coverFocusY, zoom: dialog.notebook.coverZoom }} /> : <span>{draft.trim() || dialog.notebook.name}</span>}
                  </div>
                  <div><strong>笔记本封面</strong><small>名称保存后会同步更新本内全部笔记。</small><div>
                    <button className="secondary-button compact" type="button" onClick={() => void chooseCover(dialog.notebook)}><ImagePlus size={14} />更换图片</button>
                    {dialog.notebook.coverPath && <button className="secondary-button compact" type="button" onClick={() => adjustCover(dialog.notebook)}><Pencil size={14} />调整裁切</button>}
                    {dialog.notebook.coverPath && <button className="secondary-button compact" type="button" onClick={() => void removeCover(dialog.notebook)}><Trash2 size={14} />恢复默认</button>}
                  </div></div>
                </div>}
              </>
            ) : (
              <p>
                只删除空笔记本及其封面配置；任何笔记、分类或未知文件都会阻止删除。
              </p>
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
                onClick={() => void submitName()}
              >
                {working && <LoaderCircle className="spin" size={15} />}确认
              </button>
            </footer>
          </section>
        </div>
        </OverlayPortal>
      )}
      {crop && (
        <ImageCropDialog
          freeComposition
          image={crop.image}
          title={`调整「${crop.notebook.name}」封面`}
          description="拖动图片定位，缩放后将统一显示为 3:4 书封。"
          aspectRatio="3 / 4"
          value={crop.value}
          onCancel={() => !working && setCrop(null)}
          onConfirm={(value) => void saveCrop(value)}
        />
      )}
    </div>
  );
}
