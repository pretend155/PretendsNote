import { HomeLayoutDialog, loadHomeLayout, storageKey, widgetWidth } from "../components/HomeLayoutDialog";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, Crop, GripVertical,
  Bookmark,
  CalendarCheck,
  Disc3,
  Flame,
  ListChecks,
  Gamepad2,
  Music2,
  Network,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { motion } from "motion/react";
import { useNavigate } from "react-router-dom";
import { NoteCard } from "../components/NoteCard";
import { TiltCard } from "../components/TiltCard";
import { usePreferences } from "../preferences";
import { useLibrary } from "../library";
import { useMusicPlayer } from "../musicPlayer";
import { convertFileSrc } from "@tauri-apps/api/core";
import { CroppedImage, ImageCropDialog, type CropValues } from "../components/ImageCropDialog";
import { addLocalDays, checkInStats, localDateKey } from "../checkin";
import { NewNoteMenu } from "../components/NewNoteMenu";
import { sceneVariables } from "../appearance";
import { notifyToast } from "../toast";
import type { FavoriteGalgameScreenshot } from "../types";

function slideStyle(image: string, crop?: CropValues) {
  const backgroundImage = 'url("' + image + '")';
  if (!crop) return { backgroundImage };
  const position = crop.focusX + '% ' + crop.focusY + '%';
  return {
    backgroundImage, backgroundSize: 'cover', backgroundPosition: position,
    transformOrigin: position, transform: 'scale(' + crop.zoom + ')',
  };
}

export function HomePage() {
  const navigate = useNavigate();
  const { background, nickname, appearance, reduceMotion } = usePreferences();
  const { notes, galgames, dailyTasks, refreshDailyTasks, checkIns, desktop, toggleCheckIn, listFavoriteGalgameScreenshots } = useLibrary();
  const { current: currentTrack, playing: musicPlaying, togglePlay: toggleMusicPlay, adjacent: adjacentMusic } = useMusicPlayer();
  const [savedLayout, setLayout] = useState(loadHomeLayout);
  const [live, setLive] = useState<typeof savedLayout | null>(null);
  const layout = live ?? savedLayout;
  const [dropIndex, setDropIndex] = useState(-1);
  const [cropRatio, setCropRatio] = useState(0);
  const [crops, setCrops] = useState<Record<string, CropValues>>(() => {
    try { return JSON.parse(localStorage.getItem("pretends-welcome-crops") || "{}") ?? {}; }
    catch { return {}; }
  });
  function saveLive() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(layout));
      setLayout(layout);
      setLive(null);
      notifyToast("首页实时布局已保存", "success", 2200);
    } catch { notifyToast("布局保存失败，请检查存储空间。", "error"); }
  }
  const [editingLayout, setEditingLayout] = useState(false);
  const showWelcome = layout.order.includes("welcome");
  useEffect(() => {
    const openLayout = () => { if (!live) setEditingLayout(true); };
    window.addEventListener("pretend:edit-home-layout", openLayout);
    return () => window.removeEventListener("pretend:edit-home-layout", openLayout);
  }, [live]);
  const [favorites, setFavorites] = useState<FavoriteGalgameScreenshot[]>([]);
  const [slide, setSlide] = useState(0);
  const [outgoingSlide, setOutgoingSlide] = useState<{ image: string; crop?: CropValues } | null>(null);
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const transitionTimer = useRef<number | null>(null);
  const activeNotes = useMemo(
    () => [...notes].sort((left, right) => right.updatedAt - left.updatedAt),
    [notes],
  );
  const playing = galgames.find((game) => game.status === "游玩中");
  const today = localDateKey();
  const showTasks = layout.order.includes("tasks");
  const todayTasks = dailyTasks.filter(task => task.taskDate === today);
  useEffect(() => {
    if (showTasks && desktop) void refreshDailyTasks(today).catch(console.error);
  }, [desktop, showTasks, today, refreshDailyTasks]);
  const stats = checkInStats(checkIns, today);
  const checkedDates = useMemo(() => new Set(checkIns), [checkIns]);
  const recentDays = useMemo(
    () =>
      Array.from({ length: 14 }, (_, index) => addLocalDays(today, index - 13)),
    [today],
  );
  const dateText = useMemo(
    () =>
      new Intl.DateTimeFormat("zh-CN", {
        month: "long",
        day: "numeric",
        weekday: "long",
      }).format(now),
    [now],
  );
  const greeting = now.getHours() >= 5 && now.getHours() < 12 ? "早上好" : now.getHours() < 18 ? "下午好" : "晚上好";
  const monthDaysTotal = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthProgress = Math.min(100, Math.round((stats.monthCount / monthDaysTotal) * 100));
  const activeFavorite = favorites[slide];
  const activeSlide = activeFavorite ? convertFileSrc(activeFavorite.path) : background;
  const cropKey = activeFavorite ? activeFavorite.galgameId + "/" + activeFavorite.id : activeSlide;
  const crop = crops[cropKey];
  function saveCrop(value?: CropValues) {
    const updated = { ...crops };
    if (value) updated[cropKey] = value;
    else delete updated[cropKey];
    try {
      localStorage.setItem("pretends-welcome-crops", JSON.stringify(updated));
      setCrops(updated);
      setCropRatio(0);
      notifyToast(value ? "轮播图裁切已保存" : "已恢复原图构图", "success", 2200);
    } catch { notifyToast("裁切保存失败，请检查存储空间。", "error"); }
  }
  const [brightSlide, setBrightSlide] = useState(false);
  useEffect(() => {
    setBrightSlide(false);
    if (!showWelcome || !activeSlide) return;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const sample = document.createElement("canvas");
      sample.width = sample.height = 8;
      const context = sample.getContext("2d");
      if (!context) return;
      context.drawImage(image, 0, 0, 8, 8);
      const pixels = context.getImageData(0, 0, 4, 8).data;
      let brightness = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        brightness += pixels[i] * .21 + pixels[i + 1] * .72 + pixels[i + 2] * .07;
      }
      setBrightSlide(brightness / 32 > 145);
    };
    image.src = activeSlide;
    return () => { image.onload = null; };
  }, [activeSlide, showWelcome]);
  function showSlide(next: number) {
    if (cropRatio || !favorites.length) return;
    const normalized = (next + favorites.length) % favorites.length;
    if (normalized === slide) return;
    if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    if (!reduceMotion) {
      setOutgoingSlide({ image: activeSlide, crop });
      transitionTimer.current = window.setTimeout(() => {
        setOutgoingSlide(null);
        transitionTimer.current = null;
      }, 850);
    } else {
      setOutgoingSlide(null);
    }
    setSlide(normalized);
  }
  useEffect(() => { void listFavoriteGalgameScreenshots().then(setFavorites) }, [listFavoriteGalgameScreenshots]);
  useEffect(() => { if (!favorites.length) setSlide(0); else setSlide(current => current % favorites.length) }, [favorites.length]);
  useEffect(() => {
    if (cropRatio || live || !showWelcome || editingLayout || reduceMotion || paused || favorites.length < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && document.hasFocus()) showSlide(slide + 1);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [cropRatio, live, activeSlide, showWelcome, editingLayout, favorites.length, paused, reduceMotion, slide]);
  useEffect(() => () => {
    if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  function checkIn() {
    void toggleCheckIn(today, true);
  }

  const widgets = {
    welcome: (
      <section className={`welcome-panel ${activeFavorite ? "has-favorite-slide" : ""}`} style={sceneVariables("", appearance.scenes.welcome)} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} onKeyDown={event => { if (event.key === "ArrowLeft") showSlide(slide - 1); if (event.key === "ArrowRight") showSlide(slide + 1) }}>
        <div className="welcome-slide-stage" data-bright={brightSlide} data-auto-fit={appearance.scenes.welcome.fit === "cover" && (appearance.scenes.welcome.zoom ?? 1) === 1 && (appearance.scenes.welcome.focusX ?? 50) === 50 && (appearance.scenes.welcome.focusY ?? 50) === 50} aria-hidden="true">
          {activeSlide && <div className="welcome-extension" style={{ backgroundImage: 'url(' + activeSlide + ')' }} />}
          {outgoingSlide && <div className="welcome-slide-layer outgoing" data-cropped={!!outgoingSlide.crop} style={slideStyle(outgoingSlide.image, outgoingSlide.crop)} />}
          <div key={activeSlide} className={`welcome-slide-layer ${outgoingSlide ? "incoming" : "current"}`} data-cropped={!!crop} style={slideStyle(activeSlide, crop)} />
          <div className="welcome-scene-mask" />
          <div className="welcome-readability-gradient" />
        </div>
        <div className="welcome-copy">
          <div className="welcome-top-bar">
            <p className="eyebrow">
              <Sparkles size={15} /> {dateText}
            </p>
            <div className="v2-hero-badges">
              <span>{notes.length} 篇笔记</span>
              <span>{galgames.length} 部档案</span>
              <span>连续 {stats.currentStreak} 天</span>
            </div>
          </div>
          <h1>{greeting}，{nickname}。</h1>
          <p className="welcome-quote">今天也留下一点值得记住的东西。</p>
          <div className="welcome-actions">
            <NewNoteMenu />
            <button
              className={`secondary-button ${stats.checkedToday ? "checked" : ""}`}
              onClick={checkIn}
              disabled={stats.checkedToday}
            >
              <CalendarCheck size={17} />
              {stats.checkedToday ? "今日已打卡" : "今日打卡"}
            </button>
          </div>
        </div>
        {activeSlide && !live && <div className="slide-tools">
          <button onClick={event => {
            const panel = event.currentTarget.closest("section")!;
            setCropRatio(panel.clientWidth / panel.clientHeight);
          }}><Crop size={14} />调整此图</button>
          {crop && <button onClick={() => saveCrop()}>恢复自动</button>}
        </div>}
        <div className="welcome-air" aria-hidden="true" />
        {favorites.length > 1 && (
          <>
            <button className="welcome-slide-arrow previous" onClick={() => showSlide(slide - 1)} aria-label="上一张收藏截图"><ChevronLeft size={20} /></button>
            <button className="welcome-slide-arrow next" onClick={() => showSlide(slide + 1)} aria-label="下一张收藏截图"><ChevronRight size={20} /></button>
            <div className="v2-slide-dots" role="tablist" aria-label="收藏截图轮播指示">
              {favorites.slice(0, 8).map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  className={idx === slide % Math.min(favorites.length, 8) ? "active" : ""}
                  onClick={() => showSlide(idx)}
                  aria-label={`切换到第 ${idx + 1} 张收藏截图`}
                />
              ))}
            </div>
          </>
        )}
      </section>
    ),
    study: (
      <TiltCard className="v2-bento-slot">
        <article
          className="glass-panel checkin-card home-checkin-link"
          onClick={() => navigate("/check-in")}
          tabIndex={0}
          role="link"
        >
          <div className="section-kicker">
            <Flame size={17} />
            学习节奏
          </div>
          <div className="streak">
            <strong>{stats.currentStreak}</strong>
            <span>天连续打卡</span>
          </div>
          <div className="mini-heatmap" aria-label="最近两周打卡情况">
            {recentDays.map((date) => (
              <i
                key={date}
                className={checkedDates.has(date) ? "done" : ""}
                title={date}
              />
            ))}
          </div>
          <div className="v2-month-progress">
            <div>
              <span>本月打卡 {stats.monthCount} / {monthDaysTotal} 天</span>
              <strong>{monthProgress}%</strong>
            </div>
            <div className="v2-progress-track"><i style={{ width: `${monthProgress}%` }} /></div>
          </div>
        </article>
      </TiltCard>
    ),
    game: (
      <TiltCard className="v2-bento-slot">
        {playing ? (
          <article
            className="glass-panel playing-card v2-playing-ambient"
            onClick={() => navigate(`/galgame/${playing.id}`)}
            tabIndex={0}
            role="link"
          >
            {playing.coverPath && (
              <div
                className="v2-playing-glow"
                style={{ backgroundImage: `url(${convertFileSrc(playing.coverPath)})` }}
                aria-hidden="true"
              />
            )}
            <div className="playing-cover">
              {playing.coverPath ? (
                <CroppedImage
                  src={convertFileSrc(playing.coverPath)}
                  value={{
                    focusX: playing.coverFocusX,
                    focusY: playing.coverFocusY,
                    zoom: playing.coverZoom,
                  }}
                  alt={`${playing.name}封面`}
                />
              ) : (
                <span>{playing.name.slice(0, 2)}</span>
              )}
            </div>
            <div className="playing-info">
              <div className="section-kicker">
                <Gamepad2 size={17} />
                正在游玩
              </div>
              <h2>{playing.name}</h2>
              <p>{playing.originalName || "尚未填写原名"}</p>
              <div className="playing-meta">
                <span className="bookmark-status">{playing.status}</span>
                <span>{playing.score ?? "—"} / 10</span>
                <span>{playing.playtimeHours ?? "—"} 小时</span>
              </div>
            </div>
            <ArrowRight className="playing-arrow" size={20} />
          </article>
        ) : (
          <article
            className="glass-panel playing-card playing-empty"
            onClick={() => navigate("/galgames")}
            tabIndex={0}
            role="link"
          >
            <div className="playing-cover">
              <Gamepad2 size={24} />
            </div>
            <div className="playing-info">
              <div className="section-kicker">
                <Gamepad2 size={17} />
                正在游玩
              </div>
              <h2>还没有游玩中的档案</h2>
              <p>从想玩清单选择一部开始记录。</p>
            </div>
            <ArrowRight className="playing-arrow" size={20} />
          </article>
        )}
      </TiltCard>
    ),
    music: (
      <TiltCard className="v2-bento-slot">
        <article className="glass-panel v2-pulse-card">
          <div className="section-kicker">
            <Disc3 size={17} className={musicPlaying ? "v2-spin-slow" : ""} />
            书房即时脉搏
          </div>
          {currentTrack ? (
            <div className="v2-pulse-track" onClick={() => navigate("/music")} role="link" tabIndex={0}>
              <div className={`v2-pulse-disc ${musicPlaying ? "playing" : ""}`}>
                <Music2 size={18} />
              </div>
              <div className="v2-pulse-meta">
                <strong>{currentTrack.title}</strong>
                <span>{currentTrack.artist || "本地音乐室"}</span>
              </div>
              <div className="v2-pulse-controls" onClick={(event) => event.stopPropagation()}>
                <button type="button" onClick={toggleMusicPlay} aria-label={musicPlaying ? "暂停音乐" : "播放音乐"}>
                  {musicPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button type="button" onClick={() => adjacentMusic(1)} aria-label="下一首">
                  <SkipForward size={15} />
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="v2-pulse-empty" onClick={() => navigate("/music")}>
              <Music2 size={16} />
              <span>进入音乐室，播放你的本地歌单</span>
              <ArrowRight size={14} />
            </button>
          )}
          <div className="v2-quick-shortcuts">
            <button type="button" onClick={() => navigate("/knowledge-maps")}>
              <Network size={14} />
              <span>知识地图</span>
            </button>
            <button type="button" onClick={() => navigate("/bookmarks")}>
              <Bookmark size={14} />
              <span>网址收藏</span>
            </button>
            <button type="button" onClick={() => navigate("/galgames")}>
              <Gamepad2 size={14} />
              <span>档案室</span>
            </button>
          </div>
        </article>
      </TiltCard>
    ),
    recent: (
      <section className="recent-section">
        <header className="section-heading">
          <div>
            <p>Recent notes</p>
            <h2>最近编辑</h2>
          </div>
          <button type="button" onClick={() => navigate("/notes")}>
            查看全部 <ArrowRight size={16} />
          </button>
        </header>
        {activeNotes.length ? (
          <motion.div
            className="note-grid home-note-grid"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: "easeOut" }}
          >
            {activeNotes.slice(0, layout.noteCount).map((note, index) => (
              <NoteCard returnTo="/" key={note.id} note={note} index={index} />
            ))}
          </motion.div>
        ) : (
          <div className="empty-state home-empty">
            <p>资料库还没有笔记，从第一篇开始吧。</p>
          </div>
        )}
      </section>
    ),
    tasks: (
      <TiltCard className="v2-bento-slot">
        <button className="glass-panel home-tasks" onClick={() => navigate("/check-in")}>
          <span className="section-kicker"><ListChecks size={17} />今日待办</span>
          {todayTasks.length ? todayTasks.slice(0, 4).map(task => (
            <span key={task.id} data-done={task.completed}>{task.completed ? "✓" : "○"}　{task.title}</span>
          )) : <span>今天还没有任务，去添加 <ArrowRight size={14} /></span>}
          {todayTasks.length > 4 && <small>查看全部 {todayTasks.length} 项</small>}
        </button>
      </TiltCard>
    ),
  };

  return (
    <div
      className="home cinematic-home page-with-background tunable-scene-background"
      style={sceneVariables(background, appearance.scenes.home)}
    >
      {!desktop && (
        <div className="preview-banner">浏览器视觉预览 · 数据不会保存</div>
      )}
      {cropRatio > 0 && <ImageCropDialog image={activeSlide} title="调整欢迎图"
        description="拖动画面调整位置，缩放仅应用于这张图。" aspectRatio={String(cropRatio)}
        value={crop ?? { focusX: 50, focusY: 50, zoom: 1 }}
        onCancel={() => setCropRatio(0)} onConfirm={saveCrop} />}
      {live && <div className="live-toolbar">
        <strong>调整首页</strong>拖动手柄排序，滑动调整大小
        <button className="secondary-button" onClick={() => setLive(null)}>取消</button>
        <button className="primary-button" onClick={saveLive}>保存布局</button>
      </div>}
      <div className="home-blocks" data-compact={layout.height < 380}>
        {layout.order.map((id, index) => (
          <div className="home-block" data-index={index} data-drop={dropIndex === index} key={id} data-width={widgetWidth(layout, id)}
            style={id === "welcome" ? { minHeight: layout.height } : undefined}>
            {live && <div className="live-tools">
              <button aria-label="拖动排序" onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
                onPointerMove={event => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                  const page = event.currentTarget.closest(".page");
                  if (page && event.clientY < 120) page.scrollTop -= 16;
                  if (page && event.clientY > innerHeight - 60) page.scrollTop += 16;
                  const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(".home-block");
                  setDropIndex(Number(slot?.dataset.index ?? -1));
                }}
                onPointerUp={() => {
                  if (dropIndex >= 0) {
                    const order = [...layout.order];
                    order.splice(index, 1);
                    order.splice(dropIndex, 0, id);
                    setLive({ ...layout, order });
                  }
                  setDropIndex(-1);
                }} onLostPointerCapture={() => setDropIndex(-1)}><GripVertical size={18} /></button>
              {id === "welcome" ? <label>高度 {layout.height}
                <input type="range" min="280" max="600" step="20" value={layout.height}
                  onChange={e => setLive({ ...live, height: e.target.valueAsNumber })} /></label>
                : id === "recent" ? <label>显示 {layout.noteCount} 篇
                  <input type="range" min="3" max="9" step="3" value={layout.noteCount}
                    onChange={e => setLive({ ...live, noteCount: e.target.valueAsNumber })} /></label>
                : <label>宽度 {widgetWidth(layout, id)} 列
                  <input type="range" min="1" max="3" value={widgetWidth(layout, id)}
                    onChange={e => setLive({ ...live, sizes: { ...live.sizes, [id]: e.target.valueAsNumber } })} /></label>}
            </div>}
            <div className="home-content" inert={!!live}>{widgets[id]}</div>
          </div>
        ))}
      </div>
      {editingLayout && <HomeLayoutDialog onLive={draft => { setEditingLayout(false); setLive(draft); }} layout={layout} onSave={setLayout} onClose={() => setEditingLayout(false)} />}
    </div>
  );
}
