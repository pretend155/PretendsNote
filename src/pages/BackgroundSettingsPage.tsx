import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarCheck2,
  Check,
  Crop,
  Gamepad2,
  ImagePlus,
  Library,
  LoaderCircle,
  Disc3,
  Music2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  SwatchBook,
  Bookmark,
  Network,
  Palette,
  Wand2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { AnimeSelect } from "../components/AnimeSelect";
import { open } from "@tauri-apps/plugin-dialog";
import { useNavigate } from "react-router-dom";
import { usePreferences, type BackgroundKind } from "../preferences";
import { useLibrary } from "../library";
import {
  cloneAppearance,
  DEFAULT_APPEARANCE,
  hasReadabilityRisk,
  sceneVariables,
  THEME_PRESETS,
  themeVariables,
} from "../appearance";
import type { AppearanceSettings, MusicVisualSettings, SceneAppearance } from "../types";
import { skinAccent, THEME_SKINS } from "../themeSkin";
import { FONT_PRESETS } from "../uiTypography";
import { CroppedImage, ImageCropDialog, type CropValues } from "../components/ImageCropDialog";

type SceneKind = BackgroundKind | "welcome";

const scenes: Array<{
  kind: SceneKind;
  label: string;
  title: string;
  copy: string;
  icon: typeof BookOpen;
  managesImage?: boolean;
}> = [
  { kind: "home", label: "Study room", title: "首页与笔记列表", copy: "首页、笔记列表与阅读入口共享这一束光。", icon: BookOpen, managesImage: true },
  { kind: "welcome", label: "Welcome screen", title: "首页欢迎屏", copy: "单独调节首页收藏截图轮播；文字和按钮始终保持清晰。", icon: Sparkles },
  { kind: "checkIn", label: "Daily rhythm", title: "学习打卡", copy: "月历、今日任务和学习足迹的安静底色。", icon: CalendarCheck2, managesImage: true },
  { kind: "galgame", label: "Visual archive", title: "Galgame 档案室", copy: "横屏封面收藏架背后的档案氛围。", icon: Gamepad2, managesImage: true },
  { kind: "bookshelf", label: "Private shelves", title: "笔记本书架", copy: "书封与纸质层板背后的私人收藏空间。", icon: Library, managesImage: true },
  { kind: "music", label: "Local record room", title: "音乐室", copy: "唱片、歌词与私人歌单背后的夜色。", icon: Music2, managesImage: true },
  { kind: "bookmarks", label: "Web ticket wall", title: "网址收藏", copy: "网站票根与书签印章背后的私人网络入口。", icon: Bookmark, managesImage: true },
  { kind: "knowledgeMap", label: "Knowledge atlas", title: "知识地图", copy: "地图列表与知识卡片背后的安静画布。", icon: Network, managesImage: true },
];

type SliderKey = "opacity" | "blur" | "brightness" | "maskStrength";

const sliderFields: Array<{ key: SliderKey; label: string; min: number; max: number; unit: string }> = [
  { key: "opacity", label: "照片透明度", min: 20, max: 100, unit: "%" },
  { key: "blur", label: "柔焦模糊", min: 0, max: 16, unit: "px" },
  { key: "brightness", label: "照片亮度", min: 60, max: 130, unit: "%" },
  { key: "maskStrength", label: "遮罩强度", min: 0, max: 90, unit: "%" },
];

export function BackgroundSettingsPage() {
  const navigate = useNavigate();
  const { desktop, previewLocalImage, listFavoriteGalgameScreenshots } = useLibrary();
  const {
    background,
    checkInBackground,
    galgameBackground,
    bookshelfBackground,
    musicBackground,
    bookmarksBackground,
    knowledgeMapBackground,
    appearance,
    themeSkin,
    setThemeSkin, autoTheme, setAutoTheme,
    ambientEffects,
    setAmbientEffects,
    fontPreset,
    setFontPreset,
    sidebarAutoHide,
    setSidebarAutoHide,
    saveAppearance,
    saveBackground,
    refreshAppearance,
    refreshBackgrounds,
  } = usePreferences();
  const [draft, setDraft] = useState<AppearanceSettings>(() => cloneAppearance(appearance));
  const [working, setWorking] = useState<SceneKind | "theme" | null>(null);
  const [saved, setSaved] = useState<SceneKind | "theme" | null>(null);
  const [errors, setErrors] = useState<Partial<Record<SceneKind | "theme", string>>>({});
  const [welcomePreview, setWelcomePreview] = useState(background);
  const touched = useRef(false);
  const [musicVisual, setMusicVisual] = useState<MusicVisualSettings>({ discPath: null, discFocusX: 50, discFocusY: 50, discZoom: 1 });
  const [discCrop, setDiscCrop] = useState<{ sourcePath: string | null; preview: string; value: CropValues } | null>(null);
  const [backgroundCrop, setBackgroundCrop] = useState<{
    kind: SceneKind;
    sourcePath: string | null;
    preview: string;
    value: CropValues;
  } | null>(null);
  const values: Record<SceneKind, string> = {
    home: background,
    welcome: welcomePreview,
    checkIn: checkInBackground,
    galgame: galgameBackground,
    bookshelf: bookshelfBackground,
    music: musicBackground,
    bookmarks: bookmarksBackground,
    knowledgeMap: knowledgeMapBackground,
  };

  useEffect(() => {
    void refreshBackgrounds();
    void refreshAppearance();
    if (desktop) void invoke<MusicVisualSettings>("get_music_visual_settings").then(setMusicVisual);
  }, [desktop, refreshAppearance, refreshBackgrounds]);

  useEffect(() => {
    void listFavoriteGalgameScreenshots().then((items) => {
      setWelcomePreview(items[0]?.path ? convertFileSrc(items[0].path) : background);
    });
  }, [background, listFavoriteGalgameScreenshots]);

  async function chooseDiscImage() {
    if (!desktop || working) return;
    const source = await open({ multiple: false, directory: false, title: "选择音乐室共用唱片图片", filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }] });
    if (typeof source !== "string") return;
    try {
      setDiscCrop({ sourcePath: source, preview: await previewLocalImage(source), value: { focusX: 50, focusY: 50, zoom: 1 } });
    } catch (reason) { setErrors((current) => ({ ...current, music: String(reason) })); }
  }

  async function saveDiscCrop(value: CropValues) {
    if (!discCrop) return;
    setWorking("music");
    try {
      setMusicVisual(await invoke<MusicVisualSettings>("save_music_disc", { sourcePath: discCrop.sourcePath, focusX: value.focusX, focusY: value.focusY, zoom: value.zoom }));
      setDiscCrop(null);
    } catch (reason) { setErrors((current) => ({ ...current, music: String(reason) })); }
    finally { setWorking(null); }
  }

  async function clearDiscImage() {
    if (!desktop || working) return;
    setWorking("music");
    try { setMusicVisual(await invoke<MusicVisualSettings>("clear_music_disc")); }
    catch (reason) { setErrors((current) => ({ ...current, music: String(reason) })); }
    finally { setWorking(null); }
  }

  useEffect(() => {
    if (!touched.current) setDraft(cloneAppearance(appearance));
  }, [appearance]);

  function editDraft(change: (current: AppearanceSettings) => AppearanceSettings) {
    touched.current = true;
    setSaved(null);
    setDraft(change);
  }

  function updateScene(kind: SceneKind, patch: Partial<SceneAppearance>) {
    editDraft((current) => ({
      ...current,
      scenes: { ...current.scenes, [kind]: { ...current.scenes[kind], ...patch } },
    }));
  }

  async function chooseBackground(kind: BackgroundKind) {
    if (!desktop || working) return;
    const source = await open({
      multiple: false,
      directory: false,
      title: `选择${scenes.find((item) => item.kind === kind)?.title || ""}背景`,
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }],
    });
    if (typeof source !== "string") return;
    setErrors((current) => ({ ...current, [kind]: "" }));
    try {
      setBackgroundCrop({
        kind,
        sourcePath: source,
        preview: await previewLocalImage(source),
        value: { focusX: 50, focusY: 50, zoom: 1 },
      });
    } catch (reason) {
      setErrors((current) => ({ ...current, [kind]: reason instanceof Error ? reason.message : String(reason) }));
    }
  }

  function adjustBackgroundCrop(kind: SceneKind) {
    const preview = values[kind];
    if (!preview || working) return;
    const scene = appearance.scenes[kind];
    setBackgroundCrop({
      kind,
      sourcePath: null,
      preview,
      value: {
        focusX: scene.focusX ?? 50,
        focusY: scene.focusY ?? 50,
        zoom: scene.zoom ?? 1,
      },
    });
  }

  async function saveBackgroundCrop(value: CropValues) {
    if (!backgroundCrop) return;
    const { kind, sourcePath } = backgroundCrop;
    setWorking(kind);
    setErrors((current) => ({ ...current, [kind]: "" }));
    try {
      if (sourcePath && kind !== "welcome") {
        await saveBackground(kind as BackgroundKind, sourcePath);
      }
      const crop = { focusX: value.focusX, focusY: value.focusY, zoom: value.zoom };
      await saveAppearance({
        ...appearance,
        scenes: {
          ...appearance.scenes,
          [kind]: { ...appearance.scenes[kind], ...crop },
        },
      });
      setDraft((current) => ({
        ...current,
        scenes: {
          ...current.scenes,
          [kind]: { ...current.scenes[kind], ...crop },
        },
      }));
      setSaved(kind);
      setBackgroundCrop(null);
    } catch (reason) {
      setErrors((current) => ({ ...current, [kind]: reason instanceof Error ? reason.message : String(reason) }));
    } finally {
      setWorking(null);
    }
  }

  async function resetBackground(kind: BackgroundKind) {
    if (!desktop || working) return;
    setWorking(kind);
    setErrors((current) => ({ ...current, [kind]: "" }));
    try {
      await saveBackground(kind, null);
      const crop = { focusX: 50, focusY: 50, zoom: 1 };
      await saveAppearance({
        ...appearance,
        scenes: {
          ...appearance.scenes,
          [kind]: { ...appearance.scenes[kind], ...crop },
        },
      });
      setDraft((current) => ({
        ...current,
        scenes: {
          ...current.scenes,
          [kind]: { ...current.scenes[kind], ...crop },
        },
      }));
    } catch (reason) {
      setErrors((current) => ({ ...current, [kind]: reason instanceof Error ? reason.message : String(reason) }));
    } finally {
      setWorking(null);
    }
  }

  async function saveTheme() {
    if (working) return;
    setWorking("theme");
    setErrors((current) => ({ ...current, theme: "" }));
    try {
      await saveAppearance({ ...appearance, accentColor: draft.accentColor, density: draft.density });
      setSaved("theme");
    } catch (reason) {
      setErrors((current) => ({ ...current, theme: reason instanceof Error ? reason.message : String(reason) }));
    } finally {
      setWorking(null);
    }
  }

  async function saveScene(kind: SceneKind) {
    if (working) return;
    setWorking(kind);
    setErrors((current) => ({ ...current, [kind]: "" }));
    try {
      await saveAppearance({
        ...appearance,
        scenes: { ...appearance.scenes, [kind]: draft.scenes[kind] },
      });
      setSaved(kind);
    } catch (reason) {
      setErrors((current) => ({ ...current, [kind]: reason instanceof Error ? reason.message : String(reason) }));
    } finally {
      setWorking(null);
    }
  }

  return (
    <div className="settings-page background-settings-page" style={themeVariables(skinAccent(themeSkin, draft.accentColor))}>
      <button className="back-link" onClick={() => navigate("/settings")}><ArrowLeft size={16} />返回设置</button>
      <header className="page-heading diy-background-heading">
        <div><p>DIY Background</p><h1>外观与背景</h1><span>先定书房的皮肤与主色，再为每个场景调出舒服的光线。</span></div>
      </header>

      <section className="appearance-console v2-skin-console">
        <header className="appearance-section-heading">
          <span className="appearance-icon"><Palette size={18} /></span>
          <div><p className="setting-label">Atmosphere skin</p><h2>整站主题皮肤与氛围特效</h2><span>一键切换明暗氛围皮肤，粒子飘落与 3D 光影随你随时开关。</span></div>
        </header>
        <div className="v2-skin-cards">
          {THEME_SKINS.map((skin) => (
            <button
              key={skin.id}
              type="button"
              className={`v2-skin-card ${themeSkin === skin.id ? "active" : ""}`}
              onClick={event => setThemeSkin(skin.id, event)}
            >
              <div className="v2-skin-card-preview" data-preview-skin={skin.id}>
                <span className="preview-bar" />
                <span className="preview-body">
                  <i style={{ background: skin.swatches[1] }} />
                  <i style={{ background: skin.swatches[2] }} />
                </span>
              </div>
              <div className="v2-skin-card-info">
                <strong>{skin.name} {themeSkin === skin.id && <Check size={14} />}</strong>
                <span>{skin.subtitle}</span>
              </div>
            </button>
          ))}
        </div>
        <label className="day-switch">
          <input type="checkbox" checked={autoTheme} onChange={event => setAutoTheme(event.target.checked)} />
          自动昼夜切换 · 07:00 使用所选浅色皮肤，19:00 切换所选暗黑皮肤（默认深夜星穹）。手动换肤会关闭自动切换。
        </label>
        <div className="v3-settings-row">
          <div>
            <strong>排印字体方案</strong>
            <span>实时切换全站标题与正文字体搭配</span>
          </div>
          <div className="v3-font-pills">
            {FONT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={fontPreset === preset.id ? "active" : ""}
                onClick={() => setFontPreset(preset.id)}
                title={preset.subtitle}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>
        <label className="day-switch">
          <input type="checkbox" checked={sidebarAutoHide} onChange={event => setSidebarAutoHide(event.target.checked)} />
          侧栏边缘自动呼出 · 开启后内容区全宽显示，鼠标贴近窗口最左缘时平滑呼出导航栏。
        </label>
        <h3>视觉特效</h3>
        <div className="v2-ambient-toggles">
          <label>特效品质
            <select value={ambientEffects.quality} disabled={!ambientEffects.enabled}
              onChange={event => setAmbientEffects({ ...ambientEffects, quality: event.target.value as typeof ambientEffects.quality })}>
              <option value="low">节能</option><option value="normal">标准</option><option value="high">极致</option>
            </select>
          </label>
          {([['glow', '光标高光与镭射反光'], ['transitions', '页面、侧栏与弹窗动画'], ['tint', 'Galgame 封面取色'], ['ripple', '主题切换扩散'], ['clicks', '点击光波']] as const).map(([key, label]) =>
            <label key={key}>{label}
              <input type="checkbox" checked={ambientEffects[key]} disabled={!ambientEffects.enabled}
                onChange={event => setAmbientEffects({ ...ambientEffects, [key]: event.target.checked })} />
            </label>
          )}
          <label>
            <span><Wand2 size={15} /> 开启氛围光晕与特效总开关</span>
            <input
              type="checkbox"
              checked={ambientEffects.enabled}
              onChange={(event) => setAmbientEffects({ ...ambientEffects, enabled: event.target.checked })}
            />
          </label>
          <label>
            <span><Sparkles size={15} /> 主题粒子</span>
            <input
              type="checkbox"
              checked={ambientEffects.particles}
              disabled={!ambientEffects.enabled}
              onChange={(event) => setAmbientEffects({ ...ambientEffects, particles: event.target.checked })}
            />
          </label>
          <label>
            <span><SwatchBook size={15} /> 3D 卡片微倾</span>
            <input
              type="checkbox"
              checked={ambientEffects.cardTilt}
              disabled={!ambientEffects.enabled}
              onChange={(event) => setAmbientEffects({ ...ambientEffects, cardTilt: event.target.checked })}
            />
          </label>
        </div>
      </section>

      <section className="appearance-console film-panel">
        <header className="appearance-section-heading">
          <span className="appearance-icon"><SwatchBook size={18} /></span>
          <div><p className="setting-label">Theme lab</p><h2>主题色与界面密度</h2><span>点击色片只会在本页预览，确认保存后才应用到整套软件。</span></div>
        </header>
        <div className="theme-lab-grid">
          <div className="theme-palette">
            <div className="preset-swatches">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  className={draft.accentColor.toUpperCase() === preset.value ? "active" : ""}
                  onClick={() => editDraft((current) => ({ ...current, accentColor: preset.value }))}
                  aria-label={`使用${preset.name}主题`}
                >
                  <i style={{ background: preset.value }} />
                  <span>{preset.name}</span>
                  {draft.accentColor.toUpperCase() === preset.value && <Check size={13} />}
                </button>
              ))}
            </div>
            <label className="custom-color-field">
              <span>自定义主题色</span>
              <input type="color" value={draft.accentColor} onChange={(event) => editDraft((current) => ({ ...current, accentColor: event.target.value.toUpperCase() }))} />
              <code>{draft.accentColor.toUpperCase()}</code>
            </label>
          </div>
          <div className={`density-preview density-${draft.density}`}>
            <span>Live preview</span>
            <div className="preview-title"><i /><strong>Pretend's Note</strong></div>
            <div className="preview-lines"><b /><b /><b /></div>
            <div className="density-options" role="radiogroup" aria-label="界面密度">
              <button className={draft.density === "comfortable" ? "active" : ""} onClick={() => editDraft((current) => ({ ...current, density: "comfortable" }))}>舒适</button>
              <button className={draft.density === "compact" ? "active" : ""} onClick={() => editDraft((current) => ({ ...current, density: "compact" }))}>紧凑</button>
            </div>
          </div>
        </div>
        {errors.theme && <p className="scene-error">{errors.theme}</p>}
        <footer className="appearance-save-row">
          {saved === "theme" && <span className="save-confirm"><Check size={14} />主题已保存</span>}
          <button className="primary-button" onClick={() => void saveTheme()} disabled={working !== null}>
            {working === "theme" ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />}保存主题与密度
          </button>
        </footer>
      </section>

      <section className="scene-settings diy-scene-settings">
        <header className="appearance-section-heading">
          <span className="appearance-icon"><SlidersHorizontal size={18} /></span>
          <div><p className="setting-label">Scene darkroom</p><h2>场景调光台</h2><span>预览实时变化；每个场景需要单独点击保存。</span></div>
        </header>
        <div className="scene-setting-grid">
          {scenes.map((scene) => {
            const Icon = scene.icon;
            const value = values[scene.kind];
            const sceneDraft = draft.scenes[scene.kind];
            const dirty = JSON.stringify(sceneDraft) !== JSON.stringify(appearance.scenes[scene.kind]);
            return (
              <article className={`scene-setting-card scene-${scene.kind.toLowerCase()} film-card`} key={scene.kind}>
                <div className="scene-preview tunable-scene-preview" style={sceneVariables(value, sceneDraft)}>
                  <span className="scene-bookmark">{scene.label}</span>
                  <div className="scene-wire"><i /><i /><i /></div>
                </div>
                <div className="scene-setting-copy">
                  <div className="scene-title"><Icon size={17} /><h3>{scene.title}</h3>{dirty && <span>未保存</span>}</div>
                  <p>{scene.copy}</p>
                  <div className="scene-controls">
                    {sliderFields.map((field) => (
                      <label className="scene-slider" key={field.key}>
                        <span>{field.label}<output>{sceneDraft[field.key]}{field.unit}</output></span>
                        <input type="range" min={field.min} max={field.max} value={sceneDraft[field.key]} onChange={(event) => updateScene(scene.kind, { [field.key]: Number(event.target.value) })} />
                      </label>
                    ))}
                    <div className="scene-control-row">
                      <label className="mask-color-field"><span>遮罩颜色</span><input type="color" value={sceneDraft.maskColor} onChange={(event) => updateScene(scene.kind, { maskColor: event.target.value.toUpperCase() })} /></label>
                      <label><span>图片适配</span><AnimeSelect value={sceneDraft.fit} onChange={(event) => updateScene(scene.kind, { fit: event.target.value as "cover" | "contain" })}><option value="cover">铺满裁切</option><option value="contain">完整显示</option></AnimeSelect></label>
                    </div>
                  </div>
                  {hasReadabilityRisk(sceneDraft) && <p className="readability-warning"><AlertTriangle size={15} />当前组合可能让文字不够清晰，建议降低亮度或增强遮罩。</p>}
                  {errors[scene.kind] && <span className="scene-error">{errors[scene.kind]}</span>}
                  <footer className="scene-action-groups">
                    <div>
                      {scene.managesImage ? <>
                      <button className="secondary-button compact" onClick={() => void chooseBackground(scene.kind as BackgroundKind)} disabled={!desktop || working !== null}>{working === scene.kind ? <LoaderCircle className="spin" size={15} /> : <ImagePlus size={15} />}更换图片</button>
                      <button className="secondary-button compact" onClick={() => adjustBackgroundCrop(scene.kind)} disabled={!value || working !== null}><Crop size={15} />调整裁剪</button>
                      <button className="text-button" onClick={() => void resetBackground(scene.kind as BackgroundKind)} disabled={!desktop || working !== null}>恢复图片</button>
                      </> : <><span className="scene-image-source">图片来自 Galgame 中标记喜欢的截图</span><button className="secondary-button compact" onClick={() => adjustBackgroundCrop(scene.kind)} disabled={!value || working !== null}><Crop size={15} />调整展示</button></>}
                    </div>
                    <div>
                      <button className="text-button" onClick={() => updateScene(scene.kind, cloneAppearance(DEFAULT_APPEARANCE).scenes[scene.kind])} disabled={working !== null}><RotateCcw size={14} />恢复参数</button>
                      <button className="primary-button compact" onClick={() => void saveScene(scene.kind)} disabled={working !== null || !dirty}><Save size={14} />保存效果</button>
                    </div>
                  </footer>
                  {saved === scene.kind && !dirty && <span className="save-confirm"><Check size={14} />该场景效果已保存</span>}
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <section className="music-disc-settings film-panel">
        <header className="appearance-section-heading"><span className="appearance-icon"><Disc3 size={18} /></span><div><p className="setting-label">Shared record</p><h2>音乐室共用唱片图</h2><span>所有歌曲使用同一张图片，可以随时更换、重新裁切或恢复默认。</span></div></header>
        <div className="music-disc-setting-body">
          <div className="disc-setting-preview">
            {musicVisual.discPath ? <CroppedImage src={convertFileSrc(musicVisual.discPath)} alt="音乐室唱片图" value={{ focusX: musicVisual.discFocusX, focusY: musicVisual.discFocusY, zoom: musicVisual.discZoom }} /> : <Disc3 size={52} />}
          </div>
          <div><p>图片副本保存在资料库，不会移动或修改原照片。方形裁切会同步应用到音乐室中央唱片。</p><div className="disc-setting-actions"><button className="secondary-button" onClick={() => void chooseDiscImage()} disabled={!desktop || working !== null}><ImagePlus size={15} />{musicVisual.discPath ? "更换唱片图" : "选择唱片图"}</button>{musicVisual.discPath && <button className="secondary-button" onClick={() => setDiscCrop({ sourcePath: null, preview: convertFileSrc(musicVisual.discPath!), value: { focusX: musicVisual.discFocusX, focusY: musicVisual.discFocusY, zoom: musicVisual.discZoom } })}>调整裁切</button>}<button className="text-button" onClick={() => void clearDiscImage()} disabled={!musicVisual.discPath || working !== null}>恢复默认</button></div></div>
        </div>
      </section>
      {discCrop && <ImageCropDialog image={discCrop.preview} title="调整唱片图片" description="唱片使用正方形构图，拖动并缩放到喜欢的位置。" aspectRatio="1 / 1" value={discCrop.value} onCancel={() => setDiscCrop(null)} onConfirm={(value) => void saveDiscCrop(value)} />}
      {backgroundCrop && <ImageCropDialog image={backgroundCrop.preview} title={`裁剪${scenes.find((item) => item.kind === backgroundCrop.kind)?.title || "场景"}背景`} description="拖动图片改变视觉焦点，缩放只影响这个场景，不会修改原图。" aspectRatio="16 / 10" value={backgroundCrop.value} onCancel={() => setBackgroundCrop(null)} onConfirm={(value) => void saveBackgroundCrop(value)} />}
    </div>
  );
}
