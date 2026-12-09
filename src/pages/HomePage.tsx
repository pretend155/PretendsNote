import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  Flame,
  Gamepad2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { NoteCard } from "../components/NoteCard";
import { usePreferences } from "../preferences";
import { useLibrary } from "../library";
import { convertFileSrc } from "@tauri-apps/api/core";
import { CroppedImage } from "../components/ImageCropDialog";
import { addLocalDays, checkInStats, localDateKey } from "../checkin";
import { NewNoteMenu } from "../components/NewNoteMenu";
import { sceneVariables } from "../appearance";
import type { FavoriteGalgameScreenshot } from "../types";

export function HomePage() {
  const navigate = useNavigate();
  const { background, nickname, appearance, reduceMotion } = usePreferences();
  const { notes, galgames, checkIns, desktop, toggleCheckIn, listFavoriteGalgameScreenshots } = useLibrary();
  const [favorites, setFavorites] = useState<FavoriteGalgameScreenshot[]>([]);
  const [slide, setSlide] = useState(0);
  const [outgoingSlide, setOutgoingSlide] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const transitionTimer = useRef<number | null>(null);
  const activeNotes = useMemo(
    () => [...notes].sort((left, right) => right.updatedAt - left.updatedAt),
    [notes],
  );
  const playing = galgames.find((game) => game.status === "游玩中");
  const today = localDateKey();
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
  const activeFavorite = favorites[slide];
  const activeSlide = activeFavorite ? convertFileSrc(activeFavorite.path) : background;
  function showSlide(next: number) {
    if (!favorites.length) return;
    const normalized = (next + favorites.length) % favorites.length;
    if (normalized === slide) return;
    if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    if (!reduceMotion) {
      setOutgoingSlide(activeSlide);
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
    if (reduceMotion || paused || favorites.length < 2) return;
    const timer = window.setInterval(() => showSlide(slide + 1), 7000);
    return () => window.clearInterval(timer);
  }, [activeSlide, favorites.length, paused, reduceMotion, slide]);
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

  return (
    <div
      className="home cinematic-home page-with-background tunable-scene-background"
      style={sceneVariables(background, appearance.scenes.home)}
    >
      {!desktop && (
        <div className="preview-banner">浏览器视觉预览 · 数据不会保存</div>
      )}
      <section className={`welcome-panel ${activeFavorite ? "has-favorite-slide" : ""}`} style={sceneVariables("", appearance.scenes.welcome)} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} onKeyDown={event => { if (event.key === "ArrowLeft") showSlide(slide - 1); if (event.key === "ArrowRight") showSlide(slide + 1) }}>
        <div className="welcome-slide-stage" aria-hidden="true">
          {outgoingSlide && <div className="welcome-slide-layer outgoing" style={{ backgroundImage: `url(${outgoingSlide})` }} />}
          <div key={activeSlide} className={`welcome-slide-layer ${outgoingSlide ? "incoming" : "current"}`} style={{ backgroundImage: `url(${activeSlide})` }} />
          <div className="welcome-scene-mask" />
          <div className="welcome-readability-gradient" />
        </div>
        <div className="welcome-copy">
          <p className="eyebrow">
            <Sparkles size={15} /> {dateText}
          </p>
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
        <div className="welcome-air" aria-hidden="true" />
        {favorites.length > 1 && <><button className="welcome-slide-arrow previous" onClick={() => showSlide(slide - 1)} aria-label="上一张收藏截图"><ChevronLeft size={20} /></button><button className="welcome-slide-arrow next" onClick={() => showSlide(slide + 1)} aria-label="下一张收藏截图"><ChevronRight size={20} /></button></>}
      </section>
      <section className="dashboard-row">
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
          <p>本月已经留下 {stats.monthCount} 个学习日</p>
        </article>
        {playing ? (
          <article
            className="glass-panel playing-card"
            onClick={() => navigate(`/galgame/${playing.id}`)}
            tabIndex={0}
            role="link"
          >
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
      </section>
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
          <div className="note-grid home-note-grid">
            {activeNotes.slice(0, 3).map((note, index) => (
              <NoteCard key={note.id} note={note} index={index} />
            ))}
          </div>
        ) : (
          <div className="empty-state home-empty">
            <p>资料库还没有笔记，从第一篇开始吧。</p>
          </div>
        )}
      </section>
    </div>
  );
}
