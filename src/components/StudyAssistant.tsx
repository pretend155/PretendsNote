import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Bed, LoaderCircle, RotateCcw } from "lucide-react";
import { useLocation } from "react-router-dom";
import { ASSISTANT_LAUNCH_LINES, ASSISTANT_TOUCH_LINES, assistantPageMode, randomDifferent } from "../assistant";
import { usePreferences } from "../preferences";

type Bubble = { text: string; priority: number } | null;
type Position = { x: number; y: number };
const SIZE = { small: [190, 245], medium: [225, 290], large: [270, 345] } as const;
const DRAG_THRESHOLD = 6;

function randomLine(lines: string[], fallback: readonly string[]) {
  const source = lines.map((line) => line.trim()).filter(Boolean);
  return randomDifferent(source.length ? source : fallback);
}

function expressionFor(text: string) {
  if (text === "HENTAI!" || text.includes("喵呼呼")) return "eyeclose";
  if (text.includes("呜") || text.includes("哭")) return "tears";
  return null;
}

export function StudyAssistant() {
  const location = useLocation();
  const { assistantSettings, saveAssistantSettings, reduceMotion } = usePreferences();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const bubbleTimer = useRef<number | null>(null);
  const expressionTimer = useRef<number | null>(null);
  const retryTimer = useRef<number | null>(null);
  const launchShown = useRef(false);
  const lastGalgame = useRef(false);
  const lastTouch = useRef<string | undefined>(undefined);
  const lastTapAt = useRef(0);
  const pendingWakeLine = useRef<string | null>(null);
  const lookFrame = useRef<number | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [sleeping, setSleeping] = useState(() => localStorage.getItem("pretends-note-mascot-sleeping") === "true");
  const [goingToSleep, setGoingToSleep] = useState(false);
  const [appearing, setAppearing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [bubble, setBubble] = useState<Bubble>(null);
  const [position, setPosition] = useState<Position | null>(() => assistantSettings.placement === "free" && assistantSettings.positionX !== null && assistantSettings.positionY !== null ? { x: assistantSettings.positionX, y: assistantSettings.positionY } : null);
  const loaded = loadState === "loaded";
  const pageMode = assistantPageMode(location.pathname, assistantSettings.autoCollapseInFocus);
  const focusSleeping = pageMode === "focus";
  const resting = sleeping || focusSleeping || assistantSettings.collapsed;
  const dimensions = SIZE[assistantSettings.size];

  const showBubble = useCallback((text: string, priority = 1) => {
    setBubble((current) => current && current.priority > priority ? current : { text, priority });
    if (bubbleTimer.current !== null) window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), assistantSettings.bubbleDuration);
  }, [assistantSettings.bubbleDuration]);
  const send = useCallback((message: object) => frameRef.current?.contentWindow?.postMessage(message, "*"), []);

  const touch = useCallback(() => {
    const now = Date.now();
    if (!assistantSettings.clickDialog || resting || now - lastTapAt.current < 600) return;
    lastTapAt.current = now;
    const lines = assistantSettings.touchLines.map((line) => line.trim()).filter(Boolean);
    const fallback = ASSISTANT_TOUCH_LINES.map((line) => line.text);
    const text = randomDifferent(lines.length ? lines : fallback, lastTouch.current);
    lastTouch.current = text;
    showBubble(text, 2);
    const expression = expressionFor(text);
    if (expression) {
      send({ type: "pretend-assistant-expression", name: expression, duration: 1900 });
      if (expressionTimer.current !== null) window.clearTimeout(expressionTimer.current);
      expressionTimer.current = window.setTimeout(() => send({ type: "pretend-assistant-reset-expression" }), 2000);
    }
  }, [assistantSettings.clickDialog, assistantSettings.touchLines, resting, send, showBubble]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type === "pretend-assistant-loaded") {
        setLoadState("loaded");
        setAppearing(false);
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => setAppearing(true)));
        window.setTimeout(() => setAppearing(false), reduceMotion ? 50 : 760);
        if (pendingWakeLine.current) {
          const line = pendingWakeLine.current;
          pendingWakeLine.current = null;
          window.setTimeout(() => showBubble(line, 3), reduceMotion ? 20 : 720);
        }
        if (!launchShown.current && assistantSettings.launchDialog && !resting) {
          launchShown.current = true;
          window.setTimeout(() => showBubble(randomLine(assistantSettings.launchLines, ASSISTANT_LAUNCH_LINES), 1), reduceMotion ? 20 : 720);
        }
      }
      if (event.data?.type === "pretend-assistant-error") setLoadState("error");
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [assistantSettings.launchDialog, assistantSettings.launchLines, reduceMotion, resting, showBubble]);

  useEffect(() => {
    const isGalgame = location.pathname === "/galgames" || location.pathname.startsWith("/galgame/");
    if (loaded && isGalgame && !lastGalgame.current && assistantSettings.pageDialog && !resting) showBubble(randomLine(assistantSettings.galgameLines, ["Ciallo～ (∠・ω< )⌒★"]), 3);
    lastGalgame.current = isGalgame;
  }, [assistantSettings.galgameLines, assistantSettings.pageDialog, loaded, location.pathname, resting, showBubble]);

  useEffect(() => {
    setPosition(assistantSettings.placement === "free" && assistantSettings.positionX !== null && assistantSettings.positionY !== null ? { x: assistantSettings.positionX, y: assistantSettings.positionY } : null);
  }, [assistantSettings.placement, assistantSettings.positionX, assistantSettings.positionY]);

  useEffect(() => {
    function keepVisible() {
      if (assistantSettings.placement !== "free") { setPosition(null); return; }
      setPosition((current) => current ? {
        x: Math.max(0, Math.min(window.innerWidth - dimensions[0], current.x)),
        y: Math.max(40, Math.min(window.innerHeight - dimensions[1], current.y)),
      } : current);
    }
    window.addEventListener("resize", keepVisible);
    return () => window.removeEventListener("resize", keepVisible);
  }, [assistantSettings.placement, dimensions]);

  useEffect(() => {
    if (loadState !== "loading" || resting) return;
    const timer = window.setTimeout(() => setLoadState("error"), 9000);
    return () => window.clearTimeout(timer);
  }, [loadAttempt, loadState, resting]);

  useEffect(() => {
    if (loadState !== "error" || loadAttempt >= 1 || resting) return;
    retryTimer.current = window.setTimeout(() => { setLoadAttempt((value) => value + 1); setLoadState("loading"); }, 900);
    return () => { if (retryTimer.current !== null) window.clearTimeout(retryTimer.current); retryTimer.current = null; };
  }, [loadAttempt, loadState, resting]);

  useEffect(() => {
    if (!loaded || resting) return;
    const smoothing = { soft: 0.45, standard: 0.7, responsive: 1 }[assistantSettings.trackingSmoothing];
    function look(event: PointerEvent) {
      if (!assistantSettings.eyeTracking || dragging || lookFrame.current !== null) return;
      lookFrame.current = window.requestAnimationFrame(() => {
        lookFrame.current = null;
        send({
          type: "pretend-assistant-look",
          x: Math.max(-1, Math.min(1, event.clientX / window.innerWidth * 2 - 1)),
          y: Math.max(-1, Math.min(1, 1 - event.clientY / window.innerHeight * 2)),
          eyeStrength: assistantSettings.eyeTrackingStrength / 100 * smoothing,
          headStrength: assistantSettings.headTrackingStrength / 100 * smoothing,
        });
      });
    }
    window.addEventListener("pointermove", look);
    return () => { window.removeEventListener("pointermove", look); if (lookFrame.current !== null) window.cancelAnimationFrame(lookFrame.current); lookFrame.current = null; };
  }, [assistantSettings.eyeTracking, assistantSettings.eyeTrackingStrength, assistantSettings.headTrackingStrength, assistantSettings.trackingSmoothing, dragging, loaded, resting, send]);

  useEffect(() => () => {
    if (bubbleTimer.current !== null) window.clearTimeout(bubbleTimer.current);
    if (expressionTimer.current !== null) window.clearTimeout(expressionTimer.current);
    if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
  }, []);

  const frameStyle = useMemo(() => ({ width: dimensions[0], height: dimensions[1] }), [dimensions]);

  function initializeFrame() {
    setLoadState("loading");
    send({ type: "pretend-assistant-init", width: dimensions[0], height: dimensions[1], scale: 1, reduceMotion, eyeTracking: assistantSettings.eyeTracking });
  }

  function beginCharacterDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || resting) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = rootRef.current!.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
    let moved = false;
    const move = (next: PointerEvent) => {
      const dx = next.clientX - start.x; const dy = next.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (assistantSettings.mode !== "draggable") return;
      moved = true; setDragging(true);
      setPosition({ x: Math.max(0, Math.min(window.innerWidth - dimensions[0], start.left + dx)), y: Math.max(40, Math.min(window.innerHeight - dimensions[1], start.top + dy)) });
    };
    const up = (next: PointerEvent) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setDragging(false);
      if (!moved) { touch(); return; }
      const x = Math.max(0, Math.min(window.innerWidth - dimensions[0], start.left + next.clientX - start.x));
      const y = Math.max(40, Math.min(window.innerHeight - dimensions[1], start.top + next.clientY - start.y));
      const leftSide = x + dimensions[0] / 2 < window.innerWidth / 2;
      const nearBottom = y >= window.innerHeight - dimensions[1] - 72;
      if (nearBottom) {
        setPosition(null);
        void saveAssistantSettings({ ...assistantSettings, side: leftSide ? "left" : "right", placement: "docked", positionX: null, positionY: null, collapsed: false });
      } else {
        const free = { x: leftSide ? 0 : window.innerWidth - dimensions[0] - 8, y };
        setPosition(free);
        void saveAssistantSettings({ ...assistantSettings, side: leftSide ? "left" : "right", placement: "free", positionX: free.x, positionY: free.y, collapsed: false });
      }
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  }

  function rest() {
    setBubble(null); setGoingToSleep(true);
    send({ type: "pretend-assistant-neutral" });
    window.setTimeout(() => {
      setGoingToSleep(false); setSleeping(true);
      if (assistantSettings.rememberSleep) localStorage.setItem("pretends-note-mascot-sleeping", "true");
    }, reduceMotion ? 40 : 380);
  }

  function wake() {
    pendingWakeLine.current = randomLine(assistantSettings.wakeLines, ["唔……我醒啦。"]);
    setSleeping(false); setAppearing(false); localStorage.removeItem("pretends-note-mascot-sleeping");
    if (assistantSettings.collapsed) void saveAssistantSettings({ ...assistantSettings, collapsed: false });
  }

  if (!assistantSettings.enabled) return null;
  if (resting) return <button className="mascot-rest-tab" onClick={wake} title="唤醒看板娘"><Bed size={17} /><span>{focusSleeping ? "陪读休息" : "正在休息"}</span></button>;
  if (loadState === "error") return <button className="mascot-rest-tab mascot-load-error" onClick={() => { setLoadAttempt((value) => value + 1); setLoadState("loading"); }} title="看板娘加载失败，点击重试"><RotateCcw size={17} /><span>重新加载</span></button>;

  const positionStyle = position ? { left: position.x, top: position.y } : assistantSettings.side === "left" ? { left: 0, bottom: 0 } : { right: 8, bottom: 0 };
  return (
    <aside ref={rootRef} className={`study-assistant mascot size-${assistantSettings.size} ${assistantSettings.side} ${loaded ? "loaded" : "loading"} ${dragging ? "dragging" : ""} ${appearing ? "appearing" : ""} ${goingToSleep ? "sleeping-out" : ""}`} style={{ ...positionStyle, ...frameStyle }} aria-label="看板娘 NOIR">
      {bubble && <button className="assistant-bubble mascot-bubble" onClick={() => setBubble(null)}>{bubble.text}</button>}
      {!loaded && <div className="assistant-loading-badge" role="status"><LoaderCircle size={18} /><span>看板娘正在出现</span></div>}
      <iframe key={`${assistantSettings.size}-${reduceMotion}-${loadAttempt}`} ref={frameRef} src="/live2d/host.html" title="NOIR Live2D 看板娘" onLoad={initializeFrame} />
      <button className="assistant-character-hitbox" onPointerDown={beginCharacterDrag} aria-label="点击或拖动看板娘" />
      <button className="mascot-sleep-action" onClick={rest} title="让看板娘休息"><Bed size={18} /></button>
    </aside>
  );
}
