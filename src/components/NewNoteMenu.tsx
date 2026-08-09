import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  FilePlus2,
  LayoutTemplate,
  LoaderCircle,
  Settings2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useLibrary } from "../library";

export function NewNoteMenu({
  notebook,
  category,
  label = "新建笔记",
}: {
  notebook?: string;
  category?: string;
  label?: string;
}) {
  const navigate = useNavigate();
  const { desktop, templates, createFromTemplate } = useLibrary();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [popoverPosition, setPopoverPosition] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !root.current?.contains(target) &&
        !popover.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPopoverPosition(null);
      return;
    }

    const updatePosition = () => {
      const trigger = root.current?.getBoundingClientRect();
      if (!trigger) return;

      const edge = 16;
      const gap = 9;
      const width = Math.min(330, window.innerWidth - edge * 2);
      const left = Math.max(
        edge,
        Math.min(trigger.right - width, window.innerWidth - width - edge),
      );
      const below = window.innerHeight - trigger.bottom - gap - edge;
      const above = trigger.top - gap - edge;

      if (below >= above || below >= 360) {
        setPopoverPosition({
          left,
          top: trigger.bottom + gap,
          maxHeight: Math.max(120, Math.min(570, below)),
        });
      } else {
        setPopoverPosition({
          left,
          bottom: window.innerHeight - trigger.top + gap,
          maxHeight: Math.max(120, Math.min(570, above)),
        });
      }
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    document.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      document.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  async function useTemplate(id: string) {
    if (!desktop || working) return;
    setWorking(id);
    setError("");
    try {
      const note = await createFromTemplate(id, notebook, category);
      setOpen(false);
      navigate(`/editor/${note.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking("");
    }
  }

  const builtIn = templates.filter((item) => item.builtIn);
  const custom = templates.filter((item) => !item.builtIn);
  return (
    <div className="new-note-split" ref={root}>
      <button
        className="primary-button new-note-main"
        disabled={!desktop || Boolean(working)}
        onClick={() => void useTemplate("builtin-blank")}
      >
        {working === "builtin-blank" ? (
          <LoaderCircle className="spin" size={16} />
        ) : (
          <FilePlus2 size={16} />
        )}
        {label}
      </button>
      <button
        className="primary-button new-note-toggle"
        disabled={!desktop || Boolean(working)}
        aria-label="选择笔记模板"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDown size={15} />
      </button>
      {open &&
        popoverPosition &&
        createPortal(
        <div
          className="new-note-popover"
          ref={popover}
          style={popoverPosition}
        >
          <header>
            <LayoutTemplate size={15} />
            <span>从模板新建</span>
          </header>
          <section>
            <small>内置模板</small>
            {builtIn.map((template) => (
              <button
                key={template.id}
                onClick={() => void useTemplate(template.id)}
              >
                <span>
                  <strong>{template.name}</strong>
                  <i>{template.description}</i>
                </span>
                {working === template.id && (
                  <LoaderCircle className="spin" size={14} />
                )}
              </button>
            ))}
          </section>
          {custom.length > 0 && (
            <section>
              <small>我的模板</small>
              {custom.map((template) => (
                <button
                  key={template.id}
                  onClick={() => void useTemplate(template.id)}
                >
                  <span>
                    <strong>{template.name}</strong>
                    <i>{template.description || "自定义 Markdown 模板"}</i>
                  </span>
                  {working === template.id && (
                    <LoaderCircle className="spin" size={14} />
                  )}
                </button>
              ))}
            </section>
          )}
          {error && <p>{error}</p>}
          <footer>
            <button
              onClick={() => {
                setOpen(false);
                navigate("/templates");
              }}
            >
              <Settings2 size={14} />
              管理模板
            </button>
          </footer>
        </div>,
        document.body,
      )}
    </div>
  );
}
