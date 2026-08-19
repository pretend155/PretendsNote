import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Flame,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Trophy,
} from "lucide-react";
import {
  calendarDays,
  checkInStats,
  dailyQuote,
  localDateKey,
} from "../checkin";
import { useLibrary } from "../library";
import { usePreferences } from "../preferences";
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
      await toggleCheckIn(today, !stats.checkedToday);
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
              className="pomodoro-dial"
              style={{ "--timer-progress": `${timerProgress * 360}deg` } as CSSProperties}
            >
              <div>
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
    </div>
  );
}
