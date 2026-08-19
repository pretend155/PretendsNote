import type { AssistantSettings } from "./types";

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  enabled: true,
  side: "left",
  mode: "draggable",
  size: "medium",
  eyeTracking: true,
  eyeTrackingStrength: 70,
  headTrackingStrength: 45,
  trackingSmoothing: "soft",
  clickDialog: true,
  launchDialog: true,
  pageDialog: true,
  autoCollapseInFocus: true,
  bubbleDuration: 4500,
  collapsed: false,
  positionX: null,
  positionY: null,
  placement: "docked",
  rememberSleep: false,
  launchLines: [
    "Ciallo～ (∠・ω< )⌒★",
    "哼，我只是刚好路过而已！",
    "早、早上好……",
    "嘟嘟噜♪",
  ],
  touchLines: ["Ciallo～ (∠・ω< )⌒★", "HENTAI!", "喵呼呼~", "uu（呜…）"],
  galgameLines: ["Ciallo～ (∠・ω< )⌒★"],
  wakeLines: ["休息够了，该陪你一会儿了。", "唔……我醒啦。", "Ciallo～ (∠・ω< )⌒★"],
};

export const ASSISTANT_LAUNCH_LINES = [
  "Ciallo～ (∠・ω< )⌒★",
  "哼，我只是刚好路过而已！",
  "早、早上好……",
  "嘟嘟噜♪",
] as const;

export const ASSISTANT_TOUCH_LINES = [
  { text: "Ciallo～ (∠・ω< )⌒★", expression: null },
  { text: "HENTAI!", expression: "eyeclose" },
  { text: "喵呼呼~", expression: "eyeclose" },
  { text: "uu（呜…）", expression: "tears" },
] as const;

export function randomDifferent<T>(items: readonly T[], previous?: T): T {
  const pool = items.length > 1 ? items.filter((item) => item !== previous) : [...items];
  return pool[Math.floor(Math.random() * pool.length)] ?? items[0];
}

export function assistantPageMode(pathname: string, autoCollapse: boolean) {
  if (!autoCollapse) return "normal" as const;
  if (pathname.startsWith("/editor/") || pathname.startsWith("/note/")) return "focus" as const;
  return "normal" as const;
}
