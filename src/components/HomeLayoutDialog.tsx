import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ArrowDown, ArrowUp, BookOpen, CalendarCheck, Check, Disc3,
  Gamepad2, GripVertical, Image, ListChecks, RotateCcw, X,
} from "lucide-react";

const widgets = {
  welcome: { label: "欢迎卡片", icon: Image },
  study: { label: "学习节奏", icon: CalendarCheck },
  game: { label: "正在游玩", icon: Gamepad2 },
  music: { label: "音乐与快捷入口", icon: Disc3 },
  tasks: { label: "今日待办", icon: ListChecks },
  recent: { label: "最近编辑", icon: BookOpen },
};

type Widget = keyof typeof widgets;
export type HomeLayout = {
  order: Widget[];
  sizes: Partial<Record<Widget, number>>;
  height: number;
  noteCount: number;
};

export const storageKey = "pretends-note-home-layout-v1";
const allWidgets = Object.keys(widgets) as Widget[];
const presets: Record<string, HomeLayout> = {
  综合: {
    order: ["welcome", "study", "game", "music", "recent"],
    sizes: {}, height: 400, noteCount: 3,
  },
  学习: {
    order: ["tasks", "study", "recent", "welcome"],
    sizes: { tasks: 2 }, height: 300, noteCount: 6,
  },
  休闲: {
    order: ["welcome", "game", "music", "recent"],
    sizes: { game: 2 }, height: 480, noteCount: 3,
  },
};

export function loadHomeLayout(): HomeLayout {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (!Array.isArray(value?.order)) return presets.综合;
    const order = [...new Set<Widget>(value.order.filter((id: Widget) => allWidgets.includes(id)))];
    if (!order.length) return presets.综合;
    const sizes: HomeLayout["sizes"] = {};
    for (const id of allWidgets) {
      if ([1, 2, 3].includes(value.sizes?.[id])) sizes[id] = value.sizes[id];
    }
    return {
      order, sizes,
      height: Number.isFinite(value.height) ? Math.max(280, Math.min(600, value.height)) : 400,
      noteCount: [3, 6, 9].includes(value.noteCount) ? value.noteCount : 3,
    };
  } catch {
    return presets.综合;
  }
}

export function widgetWidth(layout: HomeLayout, id: Widget) {
  return id === "welcome" || id === "recent" ? 3 : layout.sizes[id] ?? 1;
}

type Props = {
  layout: HomeLayout;
  onSave: (layout: HomeLayout) => void;
  onClose: () => void;
  onLive: (draft: HomeLayout) => void;
};

export function HomeLayoutDialog({ layout, onSave, onClose, onLive }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(layout);
  const [selected, setSelected] = useState(layout.order[0]);
  const [target, setTarget] = useState<Widget>();
  const [error, setError] = useState("");
  const position = draft.order.indexOf(selected);
  const hidden = allWidgets.filter(id => !draft.order.includes(id));

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  function choosePreset(next: HomeLayout) {
    setDraft(next);
    setSelected(next.order[0]);
  }

  function move(id: Widget, index: number) {
    const order = [...draft.order];
    order.splice(order.indexOf(id), 1);
    order.splice(index, 0, id);
    setDraft({ ...draft, order });
  }

  // WebView2 会接管系统文件拖放，卡片排序采用指针捕获。
  function underPointer(event: PointerEvent) {
    return document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-widget]")?.dataset.widget as Widget | undefined;
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
      onSave(draft);
      onClose();
    } catch {
      setError("无法保存布局，请检查本地存储空间后重试。");
    }
  }

  return (
    <dialog ref={dialog} className="layout-dialog" onCancel={onClose} aria-label="首页布局">
      <header>
        <h2>首页布局</h2>
        <button onClick={onClose} aria-label="关闭布局编辑"><X size={18} /></button>
      </header>
      <div className="layout-presets">
        {Object.entries(presets).map(([name, preset]) => (
          <button key={name} onClick={() => choosePreset(preset)}>{name}</button>
        ))}
        <span>拖动卡片排序，点选调整大小</span>
      </div>
      <div className="layout-workspace">
        <div className="layout-preview">
          <div className="home-blocks">
            {draft.order.map(id => {
              const { label, icon: Icon } = widgets[id];
              return (
                <button key={id} data-widget={id} data-width={widgetWidth(draft, id)}
                  className="home-block" aria-pressed={selected === id}
                  data-target={target === id}
                  style={{ minHeight: id === "welcome" ? draft.height / 4 : id === "recent" ? 48 + draft.noteCount * 7 : 82 }}
                  onClick={() => setSelected(id)}
                  onPointerDown={event => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setSelected(id);
                  }}
                  onPointerMove={event => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) setTarget(underPointer(event));
                  }}
                  onPointerUp={event => {
                    const destination = underPointer(event);
                    if (destination && destination !== id) move(id, draft.order.indexOf(destination));
                    setTarget(undefined);
                  }}
                  onLostPointerCapture={() => setTarget(undefined)}>
                  <GripVertical size={14} /><Icon size={19} />{label}
                </button>
              );
            })}
          </div>
        </div>
        <aside>
          <strong>{widgets[selected].label}</strong>
          <div className="layout-controls">
            <button disabled={!position} onClick={() => move(selected, position - 1)}><ArrowUp size={14} />前移</button>
            <button disabled={position === draft.order.length - 1} onClick={() => move(selected, position + 1)}><ArrowDown size={14} />后移</button>
          </div>
          {selected === "welcome" ? (
            <label>最低高度 · {draft.height} px
              <input type="range" min="280" max="600" step="20" value={draft.height}
                onChange={event => setDraft({ ...draft, height: event.target.valueAsNumber })} />
            </label>
          ) : selected === "recent" ? (
            <label>显示笔记数量
              <select value={draft.noteCount} onChange={event => setDraft({ ...draft, noteCount: Number(event.target.value) })}>
                {[3, 6, 9].map(n => <option key={n} value={n}>{n} 篇</option>)}
              </select>
            </label>
          ) : (
            <label>卡片宽度
              <select value={widgetWidth(draft, selected)}
                onChange={event => setDraft({ ...draft, sizes: { ...draft.sizes, [selected]: Number(event.target.value) } })}>
                <option value="1">标准 · 一列</option><option value="2">加宽 · 两列</option><option value="3">整行</option>
              </select>
            </label>
          )}
          <button disabled={draft.order.length === 1} onClick={() => {
            const order = draft.order.filter(id => id !== selected);
            setDraft({ ...draft, order });
            setSelected(order[Math.min(position, order.length - 1)]);
          }}>隐藏卡片</button>
          {hidden.length > 0 && <div className="layout-hidden">
            <strong>添加到首页</strong>
            {hidden.map(id => <button key={id} onClick={() => {
              setDraft({ ...draft, order: [...draft.order, id] });
              setSelected(id);
            }}>＋ {widgets[id].label}</button>)}
          </div>}
        </aside>
      </div>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button onClick={() => choosePreset(presets.综合)}><RotateCcw size={14} />恢复默认</button>
        <button onClick={() => onLive(draft)}>在首页调整</button>
        <button onClick={onClose}>取消</button>
        <button className="primary-button" onClick={save}><Check size={15} />保存布局</button>
      </footer>
    </dialog>
  );
}
