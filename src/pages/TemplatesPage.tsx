import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Copy,
  FileText,
  LayoutTemplate,
  LoaderCircle,
  LockKeyhole,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useNavigate } from "react-router-dom";
import { useLibrary } from "../library";
import { OverlayPortal } from "../components/OverlayPortal";
import type { NoteTemplate, SaveTemplateInput } from "../types";

const emptyDraft = (): SaveTemplateInput => ({
  name: "",
  description: "",
  notebook: null,
  category: null,
  tags: [],
  content: "# 新模板\n\n从这里编写模板正文……",
});

export function TemplatesPage() {
  const navigate = useNavigate();
  const {
    desktop,
    templates,
    organization,
    refreshTemplates,
    saveTemplate,
    deleteTemplate,
    createFromTemplate,
  } = useLibrary();
  const [selectedId, setSelectedId] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SaveTemplateInput>(emptyDraft());
  const [tagsText, setTagsText] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<NoteTemplate | null>(null);
  useEffect(() => {
    void refreshTemplates();
  }, [refreshTemplates]);
  useEffect(() => {
    if (!templates.some((item) => item.id === selectedId))
      setSelectedId(templates[0]?.id || "");
  }, [selectedId, templates]);
  const selected = useMemo(
    () => templates.find((item) => item.id === selectedId) || null,
    [selectedId, templates],
  );
  const builtIn = templates.filter((item) => item.builtIn);
  const custom = templates.filter((item) => !item.builtIn);

  function edit(template?: NoteTemplate) {
    setDraft(
      template
        ? {
            id: template.id,
            name: template.name,
            description: template.description,
            notebook: template.notebook,
            category: template.category,
            tags: template.tags,
            content: template.content,
          }
        : emptyDraft(),
    );
    setTagsText(template?.tags.join("，") || "");
    setError("");
    setEditing(true);
  }
  async function save() {
    setWorking(true);
    setError("");
    try {
      const result = await saveTemplate({
        ...draft,
        tags: tagsText
          .split(/[,，]/)
          .map((item) => item.trim())
          .filter(Boolean),
      });
      setSelectedId(result.id);
      setEditing(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(false);
    }
  }
  async function copyTemplate(template: NoteTemplate) {
    setWorking(true);
    setError("");
    try {
      const result = await saveTemplate({
        name: `${template.name} 副本`,
        description: template.description,
        notebook: template.notebook,
        category: template.category,
        tags: template.tags,
        content: template.content,
      });
      setSelectedId(result.id);
      setEditing(false);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWorking(false);
    }
  }
  async function useTemplate(template: NoteTemplate) {
    setWorking(true);
    setError("");
    try {
      const note = await createFromTemplate(template.id);
      navigate(`/editor/${note.id}`);
    } catch (reason) {
      setError(String(reason));
      setWorking(false);
    }
  }
  async function remove() {
    if (!deleteTarget) return;
    setWorking(true);
    setError("");
    try {
      await deleteTemplate(deleteTarget.id);
      setDeleteTarget(null);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="templates-page">
      <header className="templates-heading">
        <button className="reader-back" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} />
          返回
        </button>
        <div>
          <p>Writing patterns</p>
          <h1>模板管理</h1>
          <span>把经常使用的笔记结构留成可重复翻阅的纸样。</span>
        </div>
        <button
          className="primary-button"
          disabled={!desktop}
          onClick={() => edit()}
        >
          <Plus size={16} />
          新建模板
        </button>
      </header>
      <div className="template-workbench">
        <aside className="template-index">
          <TemplateGroup
            title="内置模板"
            templates={builtIn}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              setEditing(false);
            }}
          />
          <TemplateGroup
            title="我的模板"
            templates={custom}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              setEditing(false);
            }}
            empty="还没有自定义模板"
          />
        </aside>
        <main className="template-stage">
          {editing ? (
            <TemplateEditor
              draft={draft}
              setDraft={setDraft}
              tagsText={tagsText}
              setTagsText={setTagsText}
              organization={organization}
              error={error}
              working={working}
              onCancel={() => setEditing(false)}
              onSave={() => void save()}
            />
          ) : selected ? (
            <TemplatePreview
              template={selected}
              working={working}
              error={error}
              onUse={() => void useTemplate(selected)}
              onCopy={() => void copyTemplate(selected)}
              onEdit={() => edit(selected)}
              onDelete={() => setDeleteTarget(selected)}
            />
          ) : (
            <div className="template-empty">
              <LayoutTemplate size={29} />
              <h2>选择一张模板</h2>
              <p>左侧模板会在这里展开完整 Markdown 纸页。</p>
            </div>
          )}
        </main>
      </div>
      {deleteTarget && (
        <OverlayPortal lockScroll>
          <div className="confirm-backdrop">
          <section
            className="delete-confirm"
            role="alertdialog"
            aria-modal="true"
          >
            <button
              className="dialog-close"
              onClick={() => setDeleteTarget(null)}
            >
              <X size={16} />
            </button>
            <span className="delete-confirm-icon">
              <Trash2 size={20} />
            </span>
            <p>Delete template</p>
            <h2>删除「{deleteTarget.name}」？</h2>
            <div className="delete-confirm-copy">
              只删除模板文件；已经从它创建的笔记不会受到影响。
            </div>
            <footer>
              <button
                className="secondary-button"
                onClick={() => setDeleteTarget(null)}
              >
                取消
              </button>
              <button
                className="danger-button"
                disabled={working}
                onClick={() => void remove()}
              >
                {working && <LoaderCircle className="spin" size={15} />}确认删除
              </button>
            </footer>
          </section>
        </div>
        </OverlayPortal>
      )}
    </div>
  );
}

function TemplateGroup({
  title,
  templates,
  selectedId,
  onSelect,
  empty,
}: {
  title: string;
  templates: NoteTemplate[];
  selectedId: string;
  onSelect: (id: string) => void;
  empty?: string;
}) {
  return (
    <section>
      <h2>
        {title}
        <span>{templates.length}</span>
      </h2>
      {templates.length ? (
        templates.map((template) => (
          <button
            key={template.id}
            className={selectedId === template.id ? "active" : ""}
            onClick={() => onSelect(template.id)}
          >
            <i>
              {template.builtIn ? (
                <LockKeyhole size={13} />
              ) : (
                <FileText size={13} />
              )}
            </i>
            <span>
              <strong>{template.name}</strong>
              <small>{template.description || "自定义 Markdown 模板"}</small>
            </span>
          </button>
        ))
      ) : (
        <p>{empty}</p>
      )}
    </section>
  );
}

function TemplatePreview({
  template,
  working,
  error,
  onUse,
  onCopy,
  onEdit,
  onDelete,
}: {
  template: NoteTemplate;
  working: boolean;
  error: string;
  onUse: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="template-preview">
      <header>
        <div>
          <p>{template.builtIn ? "Built-in pattern" : "Custom pattern"}</p>
          <h2>{template.name}</h2>
          <span>{template.description}</span>
        </div>
        <div className="template-actions">
          <button
            className="primary-button compact"
            disabled={working}
            onClick={onUse}
          >
            <FileText size={14} />
            使用模板
          </button>
          <button
            className="secondary-button compact"
            disabled={working}
            onClick={onCopy}
          >
            <Copy size={14} />
            复制为自定义
          </button>
          {!template.builtIn && (
            <button className="secondary-button compact" onClick={onEdit}>
              <Pencil size={14} />
              编辑
            </button>
          )}
          {!template.builtIn && (
            <button className="danger-button compact" onClick={onDelete}>
              <Trash2 size={14} />
              删除
            </button>
          )}
        </div>
      </header>
      <div className="template-meta">
        {template.notebook && <span>{template.notebook}</span>}
        {template.category && <span>{template.category}</span>}
        {template.tags.map((tag) => (
          <i key={tag}>#{tag}</i>
        ))}
      </div>
      {error && <p className="scene-error">{error}</p>}
      <div className="template-paper markdown-preview">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {template.content}
        </ReactMarkdown>
      </div>
    </article>
  );
}

function TemplateEditor({
  draft,
  setDraft,
  tagsText,
  setTagsText,
  organization,
  error,
  working,
  onCancel,
  onSave,
}: {
  draft: SaveTemplateInput;
  setDraft: React.Dispatch<React.SetStateAction<SaveTemplateInput>>;
  tagsText: string;
  setTagsText: (value: string) => void;
  organization: ReturnType<typeof useLibrary>["organization"];
  error: string;
  working: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="template-editor">
      <header>
        <div>
          <p>Custom pattern</p>
          <h2>{draft.id ? "编辑自定义模板" : "新建自定义模板"}</h2>
        </div>
        <div>
          <button className="secondary-button" onClick={onCancel}>
            取消
          </button>
          <button
            className="primary-button"
            disabled={working || !draft.name.trim()}
            onClick={onSave}
          >
            {working ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <Save size={15} />
            )}
            保存模板
          </button>
        </div>
      </header>
      <div className="template-fields">
        <label>
          模板名称
          <input
            maxLength={64}
            value={draft.name}
            onChange={(event) =>
              setDraft((current) => ({ ...current, name: event.target.value }))
            }
          />
        </label>
        <label className="wide">
          说明
          <input
            maxLength={160}
            value={draft.description}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                description: event.target.value,
              }))
            }
          />
        </label>
        <label>
          默认笔记本
          <input
            list="template-notebooks"
            value={draft.notebook || ""}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                notebook: event.target.value || null,
              }))
            }
          />
          <datalist id="template-notebooks">
            {organization.notebooks.map((item) => (
              <option key={item.name} value={item.name} />
            ))}
          </datalist>
        </label>
        <label>
          默认分类
          <input
            value={draft.category || ""}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                category: event.target.value || null,
              }))
            }
          />
        </label>
        <label className="wide">
          默认标签
          <input
            value={tagsText}
            onChange={(event) => setTagsText(event.target.value)}
            placeholder="用逗号分隔，例如：学习，复习"
          />
        </label>
      </div>
      {error && <p className="scene-error">{error}</p>}
      <div className="template-editor-split">
        <section>
          <span>Markdown 模板正文</span>
          <textarea
            value={draft.content}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                content: event.target.value,
              }))
            }
            spellCheck={false}
          />
        </section>
        <section>
          <span>实时预览</span>
          <article className="markdown-preview">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {draft.content}
            </ReactMarkdown>
          </article>
        </section>
      </div>
    </div>
  );
}
