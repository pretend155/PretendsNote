export const FOCUS_SECONDS = 25 * 60;
export const BREAK_SECONDS = 5 * 60;

export type PomodoroMode = "focus" | "break";
export type PomodoroStatus = "idle" | "running" | "paused";

export type PomodoroState = {
  mode: PomodoroMode;
  status: PomodoroStatus;
  selectedTaskId: string | null;
  remainingSeconds: number;
  endsAt: number | null;
};

export function durationFor(mode: PomodoroMode) {
  return mode === "focus" ? FOCUS_SECONDS : BREAK_SECONDS;
}

export function defaultPomodoroState(): PomodoroState {
  return {
    mode: "focus",
    status: "idle",
    selectedTaskId: null,
    remainingSeconds: FOCUS_SECONDS,
    endsAt: null,
  };
}

export function readPomodoroState(value: string | null): PomodoroState {
  if (!value) return defaultPomodoroState();
  try {
    const parsed = JSON.parse(value) as Partial<PomodoroState>;
    const mode: PomodoroMode = parsed.mode === "break" ? "break" : "focus";
    const status: PomodoroStatus = ["idle", "running", "paused"].includes(
      parsed.status ?? "",
    )
      ? (parsed.status as PomodoroStatus)
      : "idle";
    const maximum = durationFor(mode);
    const remainingSeconds = Number.isFinite(parsed.remainingSeconds)
      ? Math.min(maximum, Math.max(0, Math.ceil(parsed.remainingSeconds ?? maximum)))
      : maximum;
    const endsAt =
      status === "running" && Number.isFinite(parsed.endsAt)
        ? Number(parsed.endsAt)
        : null;
    return {
      mode,
      status: endsAt === null && status === "running" ? "paused" : status,
      selectedTaskId:
        typeof parsed.selectedTaskId === "string" ? parsed.selectedTaskId : null,
      remainingSeconds,
      endsAt,
    };
  } catch {
    return defaultPomodoroState();
  }
}

export function secondsLeft(state: PomodoroState, now = Date.now()) {
  if (state.status !== "running" || state.endsAt === null) {
    return state.remainingSeconds;
  }
  return Math.max(0, Math.ceil((state.endsAt - now) / 1000));
}

export function startPomodoro(state: PomodoroState, now = Date.now()): PomodoroState {
  const remaining = Math.max(1, secondsLeft(state, now));
  return {
    ...state,
    status: "running",
    remainingSeconds: remaining,
    endsAt: now + remaining * 1000,
  };
}

export function pausePomodoro(state: PomodoroState, now = Date.now()): PomodoroState {
  return {
    ...state,
    status: "paused",
    remainingSeconds: secondsLeft(state, now),
    endsAt: null,
  };
}

export function resetPomodoro(state: PomodoroState): PomodoroState {
  return {
    ...state,
    status: "idle",
    remainingSeconds: durationFor(state.mode),
    endsAt: null,
  };
}

export function switchPomodoroMode(
  state: PomodoroState,
  mode: PomodoroMode,
): PomodoroState {
  return {
    ...state,
    mode,
    status: "idle",
    remainingSeconds: durationFor(mode),
    endsAt: null,
  };
}

export function completePomodoro(state: PomodoroState): PomodoroState {
  const nextMode: PomodoroMode = state.mode === "focus" ? "break" : "focus";
  return {
    ...state,
    mode: nextMode,
    status: "idle",
    remainingSeconds: durationFor(nextMode),
    endsAt: null,
  };
}

export function formatPomodoroTime(seconds: number) {
  const safe = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}
