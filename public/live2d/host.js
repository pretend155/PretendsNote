let widget = null;
let loaded = false;
let idleFrame = 0;
let idleStart = performance.now();
let lookTarget = { x: 0, y: 0, eye: 0, head: 0 };
let lookCurrent = { x: 0, y: 0 };
let expressionUntil = 0;
function tell(type, extra) { parent.postMessage(Object.assign({ type }, extra || {}), "*"); }
function defaultParams(extra) { return Object.assign({ Param17: 0, Param39: 0, Param40: 0, Param41: 0, ParamCheek: 0 }, extra || {}); }
function applyDefault() { if (widget && loaded) try { widget.l2d.setParams(defaultParams()); } catch (_) {} }
function animate(now) {
  if (widget && loaded) {
    const seconds = (now - idleStart) / 1000;
    lookCurrent.x += (lookTarget.x - lookCurrent.x) * .075;
    lookCurrent.y += (lookTarget.y - lookCurrent.y) * .075;
    const calm = Math.sin(seconds * .72);
    const drift = Math.sin(seconds * .31 + 1.2);
    const params = {
      ParamEyeBallX: lookCurrent.x * lookTarget.eye,
      ParamEyeBallY: lookCurrent.y * lookTarget.eye,
      ParamAngleX: lookCurrent.x * 18 * lookTarget.head + drift * 2.2,
      ParamAngleY: lookCurrent.y * 12 * lookTarget.head + calm * 1.15,
      ParamAngleZ: Math.sin(seconds * .24) * 1.8,
      ParamBodyAngleX: Math.sin(seconds * .38) * 1.2,
      ParamBreath: .5 + Math.sin(seconds * 1.05) * .32,
    };
    if (now > expressionUntil) Object.assign(params, defaultParams());
    try { widget.l2d.setParams(params); } catch (_) {}
  }
  idleFrame = requestAnimationFrame(animate);
}
function destroy() { if (idleFrame) cancelAnimationFrame(idleFrame); idleFrame = 0; if (widget) { try { widget.destroy(); } catch (_) {} } widget = null; loaded = false; }
window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "pretend-assistant-init") {
    destroy();
    try {
      widget = L2D_WIDGET.createWidget({
        model: { path: "./noir/noir.model3.json", scale: data.scale || 1 },
        position: "bottom-left",
        size: { width: data.width || 300, height: data.height || 330 },
        transitionDuration: data.reduceMotion ? 1 : 650,
        transitionType: "fade",
        menus: { items: [] },
        tips: false,
      });
      widget.l2d.on("loaded", () => { loaded = true; idleStart = performance.now(); applyDefault(); idleFrame = requestAnimationFrame(animate); tell("pretend-assistant-loaded"); });
      widget.l2d.on("tap", () => tell("pretend-assistant-tap"));
    } catch (error) { tell("pretend-assistant-error", { message: String(error) }); }
  }
  if (!widget || !loaded) return;
  if (data.type === "pretend-assistant-expression") {
    expressionUntil = performance.now() + Math.max(800, data.duration || 1900);
    try { widget.l2d.setExpression(data.name); } catch (_) {}
  }
  if (data.type === "pretend-assistant-reset-expression") {
    expressionUntil = 0;
    applyDefault();
  }
  if (data.type === "pretend-assistant-look") {
    lookTarget = { x: data.x || 0, y: data.y || 0, eye: data.eyeStrength ?? 1, head: data.headStrength ?? .65 };
  }
  if (data.type === "pretend-assistant-neutral") { expressionUntil = 0; lookTarget.x = 0; lookTarget.y = 0; applyDefault(); }
  if (data.type === "pretend-assistant-sleep") widget.sleep();
  if (data.type === "pretend-assistant-destroy") destroy();
});
window.addEventListener("error", event => tell("pretend-assistant-error", { message: event.message }));
