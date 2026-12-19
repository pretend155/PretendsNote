import { motion } from "motion/react";
import { usePreferences } from "../preferences";
import { Heart, MoreHorizontal, Pin, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState, type MouseEvent } from "react";
import type { NoteSummary } from "../types";
import { convertFileSrc } from "@tauri-apps/api/core";
import { releaseTextInteraction } from "../interaction";

const covers = [
  "linear-gradient(135deg, #f7c8d8, #d9c7ef 58%, #b9dce8)",
  "linear-gradient(135deg, #b8ddea, #ded0f1 58%, #fff0f5)",
  "linear-gradient(135deg, #c6e4d2, #f1e6bc 58%, #f5ccd5)",
];

function Highlighted({ text, query }: { text: string; query?: string }) {
  const value = query?.trim();
  if (!value) return <>{text}</>;
  const index = text.toLocaleLowerCase().indexOf(value.toLocaleLowerCase());
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + value.length)}</mark>
      {text.slice(index + value.length)}
    </>
  );
}

export function NoteCard({
  note,
  index = 0,
  mode = "grid",
  onDelete,
  onState,
  searchSnippet,
  searchQuery,
  returnTo,
}: {
  note: NoteSummary;
  index?: number;
  mode?: "grid" | "list";
  onDelete?: (note: NoteSummary) => void;
  onState?: (note: NoteSummary, action: "favorite" | "pin") => void;
  searchSnippet?: string;
  searchQuery?: string;
  returnTo?: string;
}) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const { ambientEffects, reduceMotion } = usePreferences();
  const cover = note.coverPath
    ? convertFileSrc(note.coverPath)
    : covers[index % covers.length];
  const time = new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(note.updatedAt));

  function trackGlow(event: MouseEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--mouse-x",
      `${event.clientX - rect.left}px`,
    );
    event.currentTarget.style.setProperty(
      "--mouse-y",
      `${event.clientY - rect.top}px`,
    );
  }

  return (
    <motion.article
      layout={ambientEffects.enabled && ambientEffects.transitions && !reduceMotion ? "position" : false}
      transition={{ layout: { duration: .25 } }}
      data-note-id={note.id}
      className={`note-card glow-card ${mode}`}
      style={{ "--delay": `${index * 38}ms` } as React.CSSProperties}
      onMouseMove={trackGlow}
      onPointerDown={releaseTextInteraction}
      onDragStart={(event) => event.preventDefault()}
      onClick={() => navigate(`/note/${note.id}`, { state: { returnTo } })}
      onKeyDown={(event) =>
        event.key === "Enter" && navigate(`/note/${note.id}`, { state: { returnTo } })
      }
      tabIndex={0}
      role="link"
      draggable={false}
      aria-label={`阅读笔记：${note.title}`}
    >
      <div
        className="note-cover"
        style={note.coverPath ? undefined : { background: cover }}
      >
        {note.coverPath && (
          <img
            src={cover}
            loading="lazy"
            decoding="async"
            alt=""
            style={{
              objectPosition: `${note.coverFocusX}% ${note.coverFocusY}%`,
              transform: `scale(${note.coverZoom})`,
              transformOrigin: `${note.coverFocusX}% ${note.coverFocusY}%`,
            }}
          />
        )}
      </div>
      <div className="note-card-body">
        <div className="note-card-title-row">
          <h3>{note.title}</h3>
          <span className="note-state-marks">
            {note.pinnedAt && <Pin size={13} aria-label="已置顶" />}
            {note.isFavorite && (
              <Heart size={13} fill="currentColor" aria-label="已收藏" />
            )}
          </span>
          {onDelete && (
            <div className="note-card-menu">
              <button
                type="button"
                aria-label="更多操作"
                aria-expanded={menuOpen}
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen((value) => !value);
                }}
              >
                <MoreHorizontal size={18} />
              </button>
              {menuOpen && (
                <div
                  className="note-card-menu-popover"
                  onClick={(event) => event.stopPropagation()}
                >
                  {onState && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onState(note, "favorite");
                        }}
                      >
                        <Heart size={14} />
                        {note.isFavorite ? "取消收藏" : "收藏笔记"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onState(note, "pin");
                        }}
                      >
                        <Pin size={14} />
                        {note.pinnedAt ? "取消置顶" : "置顶笔记"}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete(note);
                    }}
                  >
                    <Trash2 size={14} />
                    移到回收站
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        <p>
          <Highlighted
            text={searchSnippet || note.excerpt}
            query={searchQuery}
          />
        </p>
        <div className="note-card-meta">
          <span className="category-pill">{note.category}</span>
          {note.tags.slice(0, 2).map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
        <time>{time}</time>
      </div>
    </motion.article>
  );
}
