import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  Award,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Flame,
  LoaderCircle,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import {
  addLocalDays,
  calendarDays,
  checkInStats,
  dailyQuote,
  localDateKey,
} from "../checkin";
import { useLibrary } from "../library";
import { usePreferences } from "../preferences";
import { OverlayPortal } from "../components/OverlayPortal";
import { notifyToast } from "../toast";
import type { DailyTask } from "../types";
import { sceneVariables } from "../appearance";
import {
  completePomodoro,
  durationFor,
  formatPomodoroTime,
  pausePomodoro,
  readPomodoroState,
  resetPomodoro,
  secondsLeft,
  startPomodoro,
  switchPomodoroMode,
  type PomodoroMode,
  type PomodoroState,
} from "../pomodoro";

const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
const POMODORO_STORAGE_KEY = "pretends-note-pomodoro-state-v1";

function DailyTaskRow({
  task,
  working,
  selected,
  onSelect,
  onSave,
  onToggle,
  onDelete,
}: {
  task: DailyTask;
  working: boolean;
  selected: boolean;
  onSelect: (task: DailyTask) => void;
  onSave: (task: DailyTask, title: string) => void;
  onToggle: (task: DailyTask) => void;
  onDelete: (task: DailyTask) => void;
}) {
  const [draft, setDraft] = useState(task.title);
  useEffect(() => setDraft(task.title), [task.title]);
  function save() {
    const next = draft.trim();
    if (next !== task.title) onSave(task, next);
    else setDraft(task.title);
  }
  return (
    <div
      className={`daily-task-row ${task.completed ? "completed" : ""} ${selected ? "selected" : ""}`}
    >
      <button
        className="daily-task-focus"
        onClick={() => onSelect(task)}
        disabled={working}
        aria-label={selected ? `已选择计时：${task.title}` : `选择计时：${task.title}`}
        aria-pressed={selected}
      >
        <Timer size={13} />
      </button>
      <button
        className="daily-task-check"
        onClick={() => onToggle(task)}
        disabled={working}
        aria-label={
          task.completed ? `取消完成：${task.title}` : `完成任务：${task.title}`
        }
      >
        {task.completed && <Check size={14} />}
      </button>
      <input
        value={draft}
        maxLength={120}
        disabled={working}
        aria-label={`任务标题：${task.title}`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(task.title);
            event.currentTarget.blur();
          }
        }}
      />
      <span className="daily-task-pomodoros" title="已完成的专注番茄钟">
        <i aria-hidden="true" />
        {task.pomodoroCount}
      </span>
      <button
        className="daily-task-delete"
        onClick={() => onDelete(task)}
        disabled={working}
        aria-label={`删除任务：${task.title}`}
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}

export function CheckInPage() {
  const {
    checkIns,
    dailyTasks,
    desktop,
    toggleCheckIn,
    createDailyTask,
    updateDailyTask,
    deleteDailyTask,
    incrementDailyTaskPomodoro,
  } = useLibrary();
  const { checkInBackground, nickname, appearance } = usePreferences();
  const today = localDateKey();
  const now = new Date();
  const [visible, setVisible] = useState(
    () => new Date(now.getFullYear(), now.getMonth(), 1, 12),
  );
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [newTask, setNewTask] = useState("");
  const [taskWorking, setTaskWorking] = useState("");
  const [taskError, setTaskError] = useState("");
  const [pomodoro, setPomodoro] = useState<PomodoroState>(() =>
    readPomodoroState(window.localStorage.getItem(POMODORO_STORAGE_KEY)),
  );
  const [zenOpen, setZenOpen] = useState(false);
  const [clockSeconds, setClockSeconds] = useState(() =>
    secondsLeft(pomodoro),
  );
  const [timerNotice, setTimerNotice] = useState("");
  const handledCompletion = useRef("");
  const visibleKey = `${visible.getFullYear()}-${String(visible.getMonth() + 1).padStart(2, "0")}`;
  const stats = checkInStats(checkIns, today, visibleKey);
  const days = useMemo(
    () =>
      calendarDays(visible.getFullYear(), visible.getMonth(), checkIns, today),
    [checkIns, today, visible],
  );
  const dateText = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(now);
  const monthText = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
  }).format(visible);
  const isCurrentMonth =
    visible.getFullYear() === now.getFullYear() &&
    visible.getMonth() === now.getMonth();
  const completedTasks = dailyTasks.filter((task) => task.completed).length;
  const selectedTask = dailyTasks.find(
    (task) => task.id === pomodoro.selectedTaskId,
  );
  const timerProgress = Math.min(
    1,
    Math.max(0, 1 - clockSeconds / durationFor(pomodoro.mode)),
  );
  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - timerProgress);
  const checkedSet = useMemo(() => new Set(checkIns), [checkIns]);
  const heatmapWeeks = useMemo(() => {
    const totalDays = 26 * 7;
    const allDays = Array.from({ length: totalDays }, (_, index) => {
      const date = addLocalDays(today, index - (totalDays - 1));
      return { date, done: checkedSet.has(date), today: date === today };
    });
    const weeks: Array<typeof allDays> = [];
    for (let i = 0; i < allDays.length; i += 7) {
      weeks.push(allDays.slice(i, i + 7));
    }
    return weeks;
  }, [checkedSet, today]);
  const milestones = useMemo(
    () => [
      { id: "first", label: "初启星火", desc: "累计 1 天", unlocked: checkIns.length >= 1 },
      { id: "streak7", label: "七日连击", desc: "连续 7 天", unlocked: stats.longestStreak >= 7 },
      { id: "total10", label: "十日留痕", desc: "累计 10 天", unlocked: checkIns.length >= 10 },
      { id: "streak30", label: "自律行者", desc: "连续 30 天", unlocked: stats.longestStreak >= 30 },
      { id: "total100", label: "百日书房", desc: "累计 100 天", unlocked: checkIns.length >= 100 },
    ],
    [checkIns.length, stats.longestStreak],
  );

  useEffect(() => {
    if (!zenOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setZenOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zenOpen]);

  function commitPomodoro(next: PomodoroState) {
    window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(next));
    setPomodoro(next);
    setClockSeconds(secondsLeft(next));
  }

  useEffect(() => {
    if (!dailyTasks.length) return;
    const selectedStillExists = dailyTasks.some(
      (task) => task.id === pomodoro.selectedTaskId,
    );
    if (pomodoro.selectedTaskId && !selectedStillExists) {
      const next = { ...pomodoro, selectedTaskId: null };
      window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(next));
      setPomodoro(next);
      return;
    }
    if (!pomodoro.selectedTaskId) {
      const preferred = dailyTasks.find((task) => !task.completed) ?? dailyTasks[0];
      const next = { ...pomodoro, selectedTaskId: preferred.id };
      window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(next));
      setPomodoro(next);
    }
  }, [dailyTasks, pomodoro]);

  useEffect(() => {
    if (pomodoro.status !== "running" || pomodoro.endsAt === null) return;
    function tick() {
      const remaining = secondsLeft(pomodoro);
      setClockSeconds(remaining);
      if (remaining > 0 || pomodoro.endsAt === null) return;
      const completionKey = `${pomodoro.mode}:${pomodoro.endsAt}`;
      if (handledCompletion.current === completionKey) return;
      handledCompletion.current = completionKey;
      const finishedMode = pomodoro.mode;
      const finishedTaskId = pomodoro.selectedTaskId;
      const next = completePomodoro(pomodoro);
      window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(next));
      setPomodoro(next);
      setClockSeconds(next.remainingSeconds);
      if (finishedMode === "focus") {
        setTimerNotice("专注完成，休息五分钟吧。");
        if (finishedTaskId) {
          void incrementDailyTaskPomodoro(finishedTaskId).catch((reason) =>
            setTaskError(reason instanceof Error ? reason.message : String(reason)),
          );
        }
      } else {
        setTimerNotice("休息结束，准备好再开始下一轮。");
      }
    }
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [incrementDailyTaskPomodoro, pomodoro]);

  function changeMonth(amount: number) {
    setVisible(
      (current) =>
        new Date(current.getFullYear(), current.getMonth() + amount, 1, 12),
    );
  }

  async function toggleToday() {
    if (working) return;
    setWorking(true);
    setError("");
    try {
      const nextChecked = !stats.checkedToday;
      await toggleCheckIn(today, nextChecked);
      notifyToast(
        nextChecked ? "今日学习已打卡，继续保持节奏！" : "已撤销今日打卡",
        nextChecked ? "success" : "info",
        2400,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(false);
    }
  }

  async function addTask() {
    const title = newTask.trim();
    if (!title) {
      setTaskError("请先写下今天要完成的事。");
      return;
    }
    if ([...title].length > 120) {
      setTaskError("任务标题不能超过 120 个字符。");
      return;
    }
    setTaskWorking("new");
    setTaskError("");
    try {
      await createDailyTask(title);
      setNewTask("");
    } catch (reason) {
      setTaskError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setTaskWorking("");
    }
  }

  async function changeTask(
    task: DailyTask,
    title: string,
    completed: boolean,
  ) {
    const nextTitle = title.trim();
    if (!nextTitle) {
      setTaskError("任务标题不能为空。");
      return;
    }
    if ([...nextTitle].length > 120) {
      setTaskError("任务标题不能超过 120 个字符。");
      return;
    }
    setTaskWorking(task.id);
    setTaskError("");
    try {
      await updateDailyTask(task, nextTitle, completed);
    } catch (reason) {
      setTaskError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setTaskWorking("");
    }
  }

  async function removeTask(task: DailyTask) {
    setTaskWorking(task.id);
    setTaskError("");
    try {
      await deleteDailyTask(task.id);
    } catch (reason) {
      setTaskError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setTaskWorking("");
    }
  }

  return (
    <div
      className={`checkin-page ${checkInBackground ? "scene-background tunable-scene-background" : ""}`}
      style={
        checkInBackground
          ? sceneVariables(checkInBackground, appearance.scenes.checkIn)
          : undefined
      }
    >
      {!desktop && (
        <div className="preview-banner">
          浏览器视觉预览 · 打卡变化仅在本次预览中有效
        </div>
      )}
      <section className="checkin-hero">
        <div className="checkin-hero-copy">
          <p>
            <Sparkles size={15} />
            {dateText}
          </p>
          <h1>今天也来过这里，{nickname}</h1>
          <blockquote>“{dailyQuote(today)}”</blockquote>
          <button
            className={
              stats.checkedToday ? "checkin-undo-button" : "primary-button"
            }
            onClick={toggleToday}
            disabled={working}
          >
            {working ? (
              <LoaderCircle className="spin" size={17} />
            ) : stats.checkedToday ? (
              <RotateCcw size={17} />
            ) : (
              <CalendarCheck2 size={17} />
            )}
            {stats.checkedToday ? "撤销今日打卡" : "完成今日打卡"}
          </button>
          {error && <span className="checkin-error">{error}</span>}
        </div>
        <div className="checkin-paper-art" aria-hidden="true">
          <i className="paper-star one" />
          <i className="paper-star two" />
          <div className="paper-sheet">
            <span>{String(now.getDate()).padStart(2, "0")}</span>
            <small>
              {new Intl.DateTimeFormat("en-US", { month: "short" })
                .format(now)
                .toUpperCase()}
            </small>
          </div>
          <div className="paper-feather" />
        </div>
      </section>

      <section className="checkin-dashboard">
        <article className="calendar-paper">
          <header>
            <div>
              <p>Monthly rhythm</p>
              <h2>{monthText}</h2>
            </div>
            <div className="calendar-nav">
              <button onClick={() => changeMonth(-1)} aria-label="上个月">
                <ChevronLeft size={17} />
              </button>
              <button
                className="today-button"
                onClick={() =>
                  setVisible(new Date(now.getFullYear(), now.getMonth(), 1, 12))
                }
                disabled={isCurrentMonth}
              >
                本月
              </button>
              <button onClick={() => changeMonth(1)} aria-label="下个月">
                <ChevronRight size={17} />
              </button>
            </div>
          </header>
          <div className="calendar-weekdays">
            {weekdays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="calendar-grid">
            {days.map((day) => (
              <div
                key={day.key}
                className={`${day.inMonth ? "" : "outside"} ${day.checked ? "checked" : ""} ${day.today ? "today" : ""} ${day.future ? "future" : ""}`}
                title={`${day.key}${day.checked ? " · 已打卡" : ""}`}
              >
                <span>{String(day.day).padStart(2, "0")}</span>
                {day.checked && <Check size={12} />}
              </div>
            ))}
          </div>
          <footer>
            <span>
              <i className="legend-dot checked" />
              已打卡
            </span>
            <span>
              <i className="legend-dot today" />
              今天
            </span>
            <p>历史日期仅供回顾，暂不支持补签。</p>
          </footer>
        </article>

        <aside className="checkin-stats">
          <article className="featured">
            <div>
              <Flame size={19} />
              <span>Current streak</span>
            </div>
            <strong>
              {stats.currentStreak}
              <small>天</small>
            </strong>
            <p>
              {stats.checkedToday
                ? "今天的记录已经点亮。"
                : "完成今日打卡，继续这段节奏。"}
            </p>
          </article>
          <article>
            <div>
              <CalendarDays size={18} />
              <span>本月打卡</span>
            </div>
            <strong>
              {stats.monthCount}
              <small>次</small>
            </strong>
            <p>{monthText}的学习足迹</p>
          </article>
          <article>
            <div>
              <Trophy size={18} />
              <span>最长连续</span>
            </div>
            <strong>
              {stats.longestStreak}
              <small>天</small>
            </strong>
            <p>从第一条记录开始计算</p>
          </article>
        </aside>
      </section>
      <section className="v3-year-footprint">
        <header>
          <div>
            <p>Half-year footprint</p>
            <h2><CalendarDays size={18} /> 学习热力足迹 <small>近 26 周 · 累计 {checkIns.length} 天</small></h2>
          </div>
          <div className="v3-milestones" aria-label="打卡纪念印章">
            {milestones.map((item) => (
              <span
                key={item.id}
                className={`v3-stamp ${item.unlocked ? "unlocked" : ""}`}
                title={`${item.label}（${item.desc}）`}
              >
                <Award size={13} />
                {item.label}
              </span>
            ))}
          </div>
        </header>
        <div className="v3-heatmap-scroll">
          <div className="v3-year-heatmap" role="img" aria-label={`最近 26 周共打卡 ${heatmapWeeks.flat().filter((d) => d.done).length} 天`}>
            {heatmapWeeks.map((week, weekIdx) => (
              <div className="v3-heatmap-col" key={weekIdx}>
                {week.map((day) => (
                  <i
                    key={day.date}
                    className={`${day.done ? "done" : ""} ${day.today ? "today" : ""}`}
                    title={`${day.date}${day.done ? " · 已打卡" : ""}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="daily-tasks-paper pomodoro-paper">
        <header>
          <div>
            <p>Pomodoro focus</p>
            <h2>
              <Timer size={20} />
              番茄钟任务{" "}
              <small>
                {completedTasks} / {dailyTasks.length}
              </small>
            </h2>
          </div>
          <span className="pomodoro-summary">
            {dailyTasks.length
              ? `${Math.round((completedTasks / dailyTasks.length) * 100)}% 完成`
              : "从一件小事开始"}
          </span>
        </header>
        <div className="pomodoro-workspace">
          <div className={`pomodoro-console ${pomodoro.mode}`}>
            <div className="pomodoro-mode-switch" aria-label="计时模式">
              <button
                className={pomodoro.mode === "focus" ? "active" : ""}
                onClick={() => commitPomodoro(switchPomodoroMode(pomodoro, "focus"))}
              >
                <Timer size={14} /> 专注 25
              </button>
              <button
                className={pomodoro.mode === "break" ? "active" : ""}
                onClick={() => commitPomodoro(switchPomodoroMode(pomodoro, "break"))}
              >
                <Coffee size={14} /> 休息 5
              </button>
            </div>
            <div
              className={`pomodoro-dial v3-svg-dial ${pomodoro.status === "running" ? "running" : ""}`}
              style={{ "--timer-progress": `${timerProgress * 360}deg` } as CSSProperties}
            >
              <svg className="v3-pomodoro-ring" viewBox="0 0 168 168" aria-hidden="true">
                <circle className="track" cx="84" cy="84" r={ringRadius} />
                <circle
                  className="progress"
                  cx="84"
                  cy="84"
                  r={ringRadius}
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                />
              </svg>
              <div className="v3-dial-inner">
                <small>{pomodoro.mode === "focus" ? "FOCUS" : "BREAK"}</small>
                <strong>{formatPomodoroTime(clockSeconds)}</strong>
                <span>
                  {pomodoro.status === "running"
                    ? "正在计时"
                    : pomodoro.status === "paused"
                      ? "已暂停"
                      : "准备开始"}
                </span>
              </div>
            </div>
            <p className="pomodoro-current-task">
              {pomodoro.mode === "break"
                ? "让眼睛和思绪都歇一会儿"
                : selectedTask
                  ? selectedTask.title
                  : "请从右侧选择一个任务"}
            </p>
            <div className="pomodoro-controls">
              <button
                className="pomodoro-main-control"
                disabled={pomodoro.mode === "focus" && !selectedTask}
                onClick={() => {
                  setTimerNotice("");
                  commitPomodoro(
                    pomodoro.status === "running"
                      ? pausePomodoro(pomodoro)
                      : startPomodoro(pomodoro),
                  );
                }}
              >
                {pomodoro.status === "running" ? <Pause size={16} /> : <Play size={16} />}
                {pomodoro.status === "running" ? "暂停" : pomodoro.status === "paused" ? "继续" : "开始"}
              </button>
              <button
                className="pomodoro-reset"
                onClick={() => {
                  setTimerNotice("");
                  commitPomodoro(resetPomodoro(pomodoro));
                }}
                aria-label="重置本轮计时"
              >
                <RotateCcw size={15} />
              </button>
              <button
                className="pomodoro-reset"
                onClick={() => setZenOpen(true)}
                aria-label="进入专注全屏"
                title="进入极简专注全屏"
              >
                <Maximize2 size={15} />
              </button>
            </div>
            {timerNotice && <p className="pomodoro-notice">{timerNotice}</p>}
          </div>

          <div className="pomodoro-task-panel">
            <div className="daily-task-adder">
              <input
                value={newTask}
                maxLength={120}
                disabled={Boolean(taskWorking)}
                placeholder="写下今天要专注的事…"
                aria-label="新任务标题"
                onChange={(event) => {
                  setNewTask(event.target.value);
                  setTaskError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void addTask();
                }}
              />
              <button
                className="primary-button"
                onClick={() => void addTask()}
                disabled={Boolean(taskWorking)}
              >
                {taskWorking === "new" ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Plus size={16} />
                )}
                添加任务
              </button>
            </div>
            {taskError && <p className="daily-task-error">{taskError}</p>}
            <div className="daily-task-list">
              {dailyTasks.length ? (
                dailyTasks.map((task) => (
                  <DailyTaskRow
                    key={task.id}
                    task={task}
                    working={taskWorking === task.id}
                    selected={pomodoro.selectedTaskId === task.id}
                    onSelect={(item) =>
                      commitPomodoro({ ...pomodoro, selectedTaskId: item.id })
                    }
                    onSave={(item, title) =>
                      void changeTask(item, title, item.completed)
                    }
                    onToggle={(item) =>
                      void changeTask(item, item.title, !item.completed)
                    }
                    onDelete={(item) => void removeTask(item)}
                  />
                ))
              ) : (
                <div className="daily-task-empty">
                  <span>·</span>
                  <p>今天还没有番茄钟任务</p>
                  <small>写下一件事，选中后开始第一轮专注。</small>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {zenOpen && (
        <OverlayPortal lockScroll>
          <div className={`v3-pomodoro-zen ${pomodoro.mode}`} role="dialog" aria-modal="true" aria-label="极简专注全屏">
            <button type="button" className="v3-zen-close" onClick={() => setZenOpen(false)} aria-label="退出专注全屏">
              <X size={18} />
              <span>退出专注 (Esc)</span>
            </button>
            <div className="v3-zen-glow" aria-hidden="true" />
            <p className="v3-zen-mode">{pomodoro.mode === "focus" ? "DEEP FOCUS SESSION" : "MINDFUL BREAK"}</p>
            <div className={`v3-zen-dial ${pomodoro.status === "running" ? "running" : ""}`}>
              <svg viewBox="0 0 168 168" aria-hidden="true">
                <circle className="track" cx="84" cy="84" r={ringRadius} />
                <circle
                  className="progress"
                  cx="84"
                  cy="84"
                  r={ringRadius}
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                />
              </svg>
              <strong>{formatPomodoroTime(clockSeconds)}</strong>
            </div>
            <h2 className="v3-zen-task">
              {pomodoro.mode === "break"
                ? "让眼睛和思绪都歇一会儿"
                : selectedTask
                  ? selectedTask.title
                  : "沉浸在当下这一刻"}
            </h2>
            <div className="v3-zen-actions">
              <button
                type="button"
                className="primary-button"
                disabled={pomodoro.mode === "focus" && !selectedTask}
                onClick={() => {
                  setTimerNotice("");
                  commitPomodoro(
                    pomodoro.status === "running"
                      ? pausePomodoro(pomodoro)
                      : startPomodoro(pomodoro),
                  );
                }}
              >
                {pomodoro.status === "running" ? <Pause size={17} /> : <Play size={17} />}
                {pomodoro.status === "running" ? "暂停" : pomodoro.status === "paused" ? "继续" : "开始专注"}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setTimerNotice("");
                  commitPomodoro(resetPomodoro(pomodoro));
                }}
              >
                <RotateCcw size={16} /> 重置
              </button>
            </div>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}
