import { describe, expect, it } from "vitest";
import {
  BREAK_SECONDS,
  completePomodoro,
  defaultPomodoroState,
  formatPomodoroTime,
  pausePomodoro,
  readPomodoroState,
  secondsLeft,
  startPomodoro,
  switchPomodoroMode,
} from "./pomodoro";

describe("pomodoro state", () => {
  it("uses wall clock time so a running focus survives an app restart", () => {
    const running = startPomodoro(defaultPomodoroState(), 1_000);
    expect(secondsLeft(running, 11_000)).toBe(1490);
    const restored = readPomodoroState(JSON.stringify(running));
    expect(secondsLeft(restored, 11_000)).toBe(1490);
  });

  it("pauses with the exact remaining time and keeps task selection", () => {
    const running = startPomodoro(
      { ...defaultPomodoroState(), selectedTaskId: "task-1" },
      5_000,
    );
    const paused = pausePomodoro(running, 10_001);
    expect(paused.status).toBe("paused");
    expect(paused.remainingSeconds).toBe(1495);
    expect(paused.selectedTaskId).toBe("task-1");
  });

  it("moves from focus to an idle five minute break", () => {
    const completed = completePomodoro(defaultPomodoroState());
    expect(completed.mode).toBe("break");
    expect(completed.remainingSeconds).toBe(BREAK_SECONDS);
    expect(completed.status).toBe("idle");
  });

  it("switches modes safely and formats the clock", () => {
    const rest = switchPomodoroMode(defaultPomodoroState(), "break");
    expect(rest.remainingSeconds).toBe(300);
    expect(formatPomodoroTime(rest.remainingSeconds)).toBe("05:00");
    expect(formatPomodoroTime(0)).toBe("00:00");
  });

  it("falls back when persisted JSON is invalid", () => {
    expect(readPomodoroState("broken")).toEqual(defaultPomodoroState());
  });
});
