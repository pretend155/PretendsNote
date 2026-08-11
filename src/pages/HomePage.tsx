import { useMemo } from "react";
import {
  ArrowRight,
  CalendarCheck,
  Flame,
  Gamepad2,
  Sparkles,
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

export function HomePage() {
  const navigate = useNavigate();
  const { background, nickname, appearance } = usePreferences();
  const { notes, galgames, checkIns, desktop, toggleCheckIn } = useLibrary();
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
      }).format(new Date()),
    [],
  );
  function checkIn() {
    void toggleCheckIn(today, true);
  }

  return (
    <div
      className="home page-with-background tunable-scene-background"
      style={sceneVariables(background, appearance.scenes.home)}
    >
      {!desktop && (
        <div className="preview-banner">浏览器视觉预览 · 数据不会保存</div>
      )}
      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="eyebrow">
            <Sparkles size={15} /> {dateText}
          </p>
          <h1>早上好，{nickname}</h1>
          <p className="welcome-quote">“今天也留下一点值得记住的东西。”</p>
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
