use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use regex::Regex;
use rusqlite::{params, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::{
    collections::{hash_map::DefaultHasher, BTreeMap, HashMap, HashSet},
    fs,
    hash::{Hash, Hasher},
    io::{Read, Write},
    ops::Range,
    path::{Component, Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::Manager;
use uuid::Uuid;
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

mod m18;
mod v11;
mod knowledge_maps;

const LIBRARY_NAME: &str = "PretendsNoteLibrary";
const CURRENT_SCHEMA_VERSION: i64 = 11;

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppSettings {
    library_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppState {
    initialized: bool,
    library_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CheckInState {
    dates: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DailyTask {
    id: String,
    task_date: String,
    title: String,
    completed: bool,
    pomodoro_count: i64,
    created_at: i64,
    updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MusicTrack {
    id: String,
    title: String,
    artist: String,
    album: String,
    audio_path: String,
    lyrics: Option<String>,
    created_at: i64,
    last_played_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MusicPlaylist {
    id: String,
    name: String,
    track_ids: Vec<String>,
    created_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportMusicInput {
    audio_paths: Vec<String>,
    lyric_paths: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MusicImportReport {
    imported: Vec<MusicTrack>,
    skipped: Vec<String>,
    warnings: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateMusicMetadataInput {
    id: String,
    title: String,
    artist: String,
    album: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TrashedMusicTrack {
    id: String,
    title: String,
    artist: String,
    album: String,
    deleted_at: i64,
    days_remaining: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct CategoryIndex {
    name: String,
    note_count: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct NotebookIndex {
    name: String,
    note_count: usize,
    categories: Vec<CategoryIndex>,
    cover_path: Option<String>,
    cover_focus_x: f64,
    cover_focus_y: f64,
    cover_zoom: f64,
    updated_at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct OrganizationIndex {
    notebooks: Vec<NotebookIndex>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NotebookMetadata {
    version: u32,
    id: String,
    cover_relative_path: Option<String>,
    #[serde(default = "default_focus")]
    cover_focus_x: f64,
    #[serde(default = "default_focus")]
    cover_focus_y: f64,
    #[serde(default = "default_zoom")]
    cover_zoom: f64,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct PageBackgrounds {
    home: Option<String>,
    check_in: Option<String>,
    galgame: Option<String>,
    bookshelf: Option<String>,
    music: Option<String>,
    bookmarks: Option<String>,
    knowledge_map: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MusicVisualSettings {
    disc_path: Option<String>,
    disc_focus_x: f64,
    disc_focus_y: f64,
    disc_zoom: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProfileSettings {
    nickname: String,
    avatar_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct ShortcutSettings {
    bindings: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct SceneAppearance {
    opacity: f64,
    blur: f64,
    brightness: f64,
    mask_color: String,
    mask_strength: f64,
    fit: String,
    #[serde(default = "default_scene_focus")]
    focus_x: f64,
    #[serde(default = "default_scene_focus")]
    focus_y: f64,
    #[serde(default = "default_scene_zoom")]
    zoom: f64,
}

fn default_scene_focus() -> f64 {
    50.0
}

fn default_scene_zoom() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct AppearanceScenes {
    home: SceneAppearance,
    #[serde(default = "default_welcome_scene")]
    welcome: SceneAppearance,
    check_in: SceneAppearance,
    galgame: SceneAppearance,
    bookshelf: SceneAppearance,
    #[serde(default = "default_music_scene")]
    music: SceneAppearance,
    #[serde(default = "default_bookmarks_scene")]
    bookmarks: SceneAppearance,
    #[serde(default = "default_knowledge_map_scene")]
    knowledge_map: SceneAppearance,
}

fn default_welcome_scene() -> SceneAppearance {
    scene_appearance(100.0, 98.0, "#FFF9FC", 12.0)
}

fn default_music_scene() -> SceneAppearance {
    scene_appearance(72.0, 90.0, "#30273A", 42.0)
}

fn default_bookmarks_scene() -> SceneAppearance {
    scene_appearance(72.0, 92.0, "#F7F1F6", 48.0)
}

fn default_knowledge_map_scene() -> SceneAppearance {
    scene_appearance(68.0, 96.0, "#FFF7FB", 72.0)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct AppearanceSettings {
    accent_color: String,
    density: String,
    scenes: AppearanceScenes,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReaderSettings {
    font_size: f64,
    line_height: f64,
    content_width: f64,
    paper_tone: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
#[serde(default)]
struct AssistantSettings {
    enabled: bool,
    side: String,
    mode: String,
    size: String,
    eye_tracking: bool,
    eye_tracking_strength: f64,
    head_tracking_strength: f64,
    tracking_smoothing: String,
    click_dialog: bool,
    launch_dialog: bool,
    page_dialog: bool,
    auto_collapse_in_focus: bool,
    bubble_duration: f64,
    collapsed: bool,
    position_x: Option<f64>,
    position_y: Option<f64>,
    placement: String,
    remember_sleep: bool,
    launch_lines: Vec<String>,
    touch_lines: Vec<String>,
    galgame_lines: Vec<String>,
    wake_lines: Vec<String>,
}

impl Default for AssistantSettings {
    fn default() -> Self {
        default_assistant_settings()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReadingProgress {
    ratio: f64,
    updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReadingProgressStore {
    version: u32,
    entries: BTreeMap<String, ReadingProgress>,
}

fn scene_appearance(
    opacity: f64,
    brightness: f64,
    mask_color: &str,
    mask_strength: f64,
) -> SceneAppearance {
    SceneAppearance {
        opacity,
        blur: 0.0,
        brightness,
        mask_color: mask_color.to_string(),
        mask_strength,
        fit: "cover".to_string(),
        focus_x: default_scene_focus(),
        focus_y: default_scene_focus(),
        zoom: default_scene_zoom(),
    }
}

fn default_appearance_settings() -> AppearanceSettings {
    AppearanceSettings {
        accent_color: "#D8759A".to_string(),
        density: "comfortable".to_string(),
        scenes: AppearanceScenes {
            home: scene_appearance(72.0, 95.0, "#F8F5F8", 58.0),
            welcome: default_welcome_scene(),
            check_in: scene_appearance(88.0, 90.0, "#3D3044", 20.0),
            galgame: scene_appearance(65.0, 85.0, "#F8F5F8", 72.0),
            bookshelf: scene_appearance(72.0, 92.0, "#F7F1F6", 55.0),
            music: default_music_scene(),
            bookmarks: default_bookmarks_scene(),
            knowledge_map: default_knowledge_map_scene(),
        },
    }
}

fn default_reader_settings() -> ReaderSettings {
    ReaderSettings {
        font_size: 16.0,
        line_height: 1.9,
        content_width: 780.0,
        paper_tone: "white".to_string(),
    }
}

fn default_assistant_settings() -> AssistantSettings {
    AssistantSettings {
        enabled: true,
        side: "left".to_string(),
        mode: "draggable".to_string(),
        size: "medium".to_string(),
        eye_tracking: true,
        eye_tracking_strength: 70.0,
        head_tracking_strength: 45.0,
        tracking_smoothing: "soft".to_string(),
        click_dialog: true,
        launch_dialog: true,
        page_dialog: true,
        auto_collapse_in_focus: true,
        bubble_duration: 4500.0,
        collapsed: false,
        position_x: None,
        position_y: None,
        placement: "docked".to_string(),
        remember_sleep: false,
        launch_lines: vec![
            "Ciallo～ (∠・ω< )⌒★".into(),
            "哼，我只是刚好路过而已！".into(),
            "早、早上好……".into(),
            "嘟嘟噜♪".into(),
        ],
        touch_lines: vec!["Ciallo～ (∠・ω< )⌒★".into(), "HENTAI!".into(), "喵呼呼~".into(), "uu（呜…）".into()],
        galgame_lines: vec!["Ciallo～ (∠・ω< )⌒★".into()],
        wake_lines: vec!["休息够了，该陪你一会儿了。".into(), "唔……我醒啦。".into(), "Ciallo～ (∠・ω< )⌒★".into()],
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct NoteTemplate {
    id: String,
    name: String,
    description: String,
    notebook: Option<String>,
    category: Option<String>,
    tags: Vec<String>,
    content: String,
    built_in: bool,
    created_at: i64,
    updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct TemplateFrontMatter {
    id: String,
    name: String,
    #[serde(default)]
    description: String,
    notebook: Option<String>,
    category: Option<String>,
    #[serde(default)]
    tags: Vec<String>,
    created_at: i64,
    updated_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveTemplateInput {
    id: Option<String>,
    name: String,
    description: String,
    notebook: Option<String>,
    category: Option<String>,
    tags: Vec<String>,
    content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateFromTemplateInput {
    template_id: String,
    notebook: Option<String>,
    category: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportPreviewItem {
    source_path: String,
    relative_path: String,
    title: String,
    category: String,
    image_count: usize,
    warnings: Vec<String>,
    error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportPreview {
    source_path: String,
    source_kind: String,
    default_notebook: String,
    note_count: usize,
    image_count: usize,
    skipped_count: usize,
    warning_count: usize,
    items: Vec<ImportPreviewItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportMarkdownInput {
    source_path: String,
    notebook: String,
    category: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportReportEntry {
    source_path: String,
    title: String,
    status: String,
    message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportReport {
    success_count: usize,
    skipped_count: usize,
    failure_count: usize,
    warning_count: usize,
    imported_note_ids: Vec<String>,
    entries: Vec<ImportReportEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupReport {
    path: String,
    file_count: usize,
    size_bytes: u64,
    area_counts: BTreeMap<String, usize>,
    music_included: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupEstimate {
    include_music: bool,
    file_count: usize,
    size_bytes: u64,
    music_file_count: usize,
    music_size_bytes: u64,
}

struct BackupPayload {
    files: Vec<(PathBuf, String)>,
    area_counts: BTreeMap<String, usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupInspection {
    path: String,
    format_version: u64,
    application_version: String,
    created_at: String,
    file_count: usize,
    uncompressed_bytes: u64,
    area_counts: BTreeMap<String, usize>,
    music_included: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreBackupInput {
    backup_path: String,
    destination_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RestoreBackupReport {
    library_path: String,
    file_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TrashedNote {
    id: String,
    title: String,
    notebook: String,
    category: String,
    deleted_at: i64,
    days_remaining: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct NoteSummary {
    id: String,
    title: String,
    notebook: String,
    category: String,
    tags: Vec<String>,
    excerpt: String,
    relative_path: String,
    created_at: i64,
    updated_at: i64,
    cover_path: Option<String>,
    cover_focus_x: f64,
    cover_focus_y: f64,
    cover_zoom: f64,
    has_manual_cover: bool,
    is_favorite: bool,
    pinned_at: Option<i64>,
    archived_at: Option<i64>,
    #[serde(skip_serializing)]
    manual_cover_relative_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct NoteDocument {
    #[serde(flatten)]
    summary: NoteSummary,
    content: String,
    asset_base_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReaderAnnotationPoint {
    x: f64,
    y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReaderTextAnchor {
    exact: String,
    prefix: String,
    suffix: String,
    start: usize,
    end: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReaderAnnotation {
    id: String,
    kind: String,
    anchor: String,
    anchor_quote: String,
    color: String,
    width: f64,
    points: Vec<ReaderAnnotationPoint>,
    text_anchor: Option<ReaderTextAnchor>,
    comment: Option<String>,
    created_at: i64,
    updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ReaderAnnotationDocument {
    version: u8,
    note_id: String,
    annotations: Vec<ReaderAnnotation>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveReaderAnnotationsInput {
    note_id: String,
    annotations: Vec<ReaderAnnotation>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct NoteDiskSnapshot {
    revision: String,
    content: String,
    modified_at: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalNoteResult {
    note: NoteDocument,
    snapshot: NoteDiskSnapshot,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateNoteInput {
    title: Option<String>,
    notebook: Option<String>,
    category: Option<String>,
    content: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveNoteInput {
    id: String,
    title: String,
    content: String,
    tags: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AttachmentResult {
    markdown_path: String,
    absolute_path: String,
    file_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct GalgameSummary {
    id: String,
    name: String,
    original_name: String,
    publisher: String,
    status: String,
    start_date: Option<String>,
    completion_date: Option<String>,
    playtime_hours: Option<f64>,
    score: Option<f64>,
    relative_path: String,
    created_at: i64,
    updated_at: i64,
    cover_path: Option<String>,
    background_path: Option<String>,
    cover_focus_x: f64,
    cover_focus_y: f64,
    cover_zoom: f64,
    #[serde(skip_serializing)]
    cover_relative_path: Option<String>,
    #[serde(skip_serializing)]
    background_relative_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct GalgameDocument {
    #[serde(flatten)]
    summary: GalgameSummary,
    review: String,
    directory_path: String,
    characters: Vec<GalgameCharacter>,
    screenshots: Vec<GalgameScreenshot>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct GalgameCharacter {
    id: String,
    name: String,
    level: String,
    comment: String,
    avatar_path: Option<String>,
    avatar_focus_x: f64,
    avatar_focus_y: f64,
    avatar_zoom: f64,
    #[serde(skip_serializing)]
    avatar_relative_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct GalgameScreenshot {
    id: String,
    path: String,
    favorite: bool,
    #[serde(skip_serializing)]
    relative_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveGalgameCharacterInput {
    id: Option<String>,
    name: String,
    level: String,
    comment: String,
    avatar_source_path: Option<String>,
    #[serde(default = "default_focus")]
    avatar_focus_x: f64,
    #[serde(default = "default_focus")]
    avatar_focus_y: f64,
    #[serde(default = "default_zoom")]
    avatar_zoom: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveGalgameInput {
    id: Option<String>,
    name: String,
    original_name: String,
    #[serde(default)]
    publisher: String,
    status: String,
    start_date: Option<String>,
    completion_date: Option<String>,
    playtime_hours: Option<f64>,
    score: Option<f64>,
    review: String,
    cover_source_path: Option<String>,
    background_source_path: Option<String>,
    #[serde(default = "default_focus")]
    cover_focus_x: f64,
    #[serde(default = "default_focus")]
    cover_focus_y: f64,
    #[serde(default = "default_zoom")]
    cover_zoom: f64,
    #[serde(default)]
    characters: Vec<SaveGalgameCharacterInput>,
    #[serde(default)]
    screenshot_ids: Vec<String>,
    #[serde(default)]
    new_screenshot_source_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredGalgameCharacter {
    id: String,
    name: String,
    level: String,
    #[serde(default)]
    comment: String,
    avatar: Option<String>,
    #[serde(default = "default_focus")]
    avatar_focus_x: f64,
    #[serde(default = "default_focus")]
    avatar_focus_y: f64,
    #[serde(default = "default_zoom")]
    avatar_zoom: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredGalgameScreenshot {
    id: String,
    path: String,
    #[serde(default)]
    favorite: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct FavoriteGalgameScreenshot {
    id: String,
    path: String,
    favorite: bool,
    galgame_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct GalgameFrontMatter {
    id: String,
    name: String,
    #[serde(default)]
    original_name: String,
    #[serde(default)]
    publisher: String,
    status: String,
    start_date: Option<String>,
    completion_date: Option<String>,
    playtime_hours: Option<f64>,
    score: Option<f64>,
    cover: Option<String>,
    background: Option<String>,
    #[serde(default = "default_focus")]
    cover_focus_x: f64,
    #[serde(default = "default_focus")]
    cover_focus_y: f64,
    #[serde(default = "default_zoom")]
    cover_zoom: f64,
    #[serde(default)]
    characters: Vec<StoredGalgameCharacter>,
    #[serde(default)]
    screenshots: Vec<StoredGalgameScreenshot>,
    created_at: i64,
    updated_at: i64,
}

fn default_focus() -> f64 {
    50.0
}

fn default_zoom() -> f64 {
    1.0
}

fn normalized_focus(value: f64) -> f64 {
    if value.is_finite() {
        value.clamp(0.0, 100.0)
    } else {
        default_focus()
    }
}

// A negative scale selects contain; positive scales preserve the existing cover geometry.
fn composition_zoom(value: f64) -> f64 {
    if !value.is_finite() {
        return 1.0;
    }
    if value < 0.0 {
        -(-value).clamp(0.25, 1.0)
    } else {
        value.clamp(1.0, 6.0)
    }
}

fn normalized_zoom(value: f64) -> f64 {
    if value.is_finite() {
        value.clamp(1.0, 2.0)
    } else {
        default_zoom()
    }
}

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn now_millis() -> Result<i64, String> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(message)?
        .as_millis() as i64)
}

fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(message)?
        .join("settings.json"))
}

fn read_app_settings(app: &tauri::AppHandle) -> Result<AppSettings, String> {
    let path = settings_path(app)?;
    if !path.exists() {
        return Ok(AppSettings::default());
    }
    let value = fs::read_to_string(path).map_err(message)?;
    serde_json::from_str(&value).map_err(message)
}

fn write_app_settings(app: &tauri::AppHandle, settings: &AppSettings) -> Result<(), String> {
    let path = settings_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(message)?;
    }
    let json = serde_json::to_string_pretty(settings).map_err(message)?;
    atomic_write(&path, json.as_bytes())
}

fn library_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let configured = read_app_settings(app)?
        .library_path
        .ok_or_else(|| "尚未选择资料库".to_string())?;
    let path = PathBuf::from(configured);
    if !path.join("database/pretend-note.db").is_file() {
        return Err("资料库不存在或尚未完成初始化".to_string());
    }
    Ok(path)
}

fn database_path(library: &Path) -> PathBuf {
    library.join("database").join("pretend-note.db")
}

fn open_database(library: &Path) -> Result<Connection, String> {
    let connection = Connection::open(database_path(library)).map_err(message)?;
    connection
        .execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .map_err(message)?;
    migrate(&connection)?;
    Ok(connection)
}

fn validate_existing_library_at(selected: &Path) -> Result<PathBuf, String> {
    if !selected.is_dir() {
        return Err("请选择一个存在的资料库文件夹".to_string());
    }
    let direct_database = database_path(selected);
    let nested = selected.join(LIBRARY_NAME);
    let candidate = if direct_database.is_file() {
        selected.to_path_buf()
    } else if database_path(&nested).is_file() {
        nested
    } else {
        return Err(
            "所选文件夹不是 Pretend's Note 资料库：缺少 database/pretend-note.db".to_string(),
        );
    };
    let candidate = candidate.canonicalize().map_err(message)?;
    for required in ["notes", "config"] {
        if !candidate.join(required).is_dir() {
            return Err(format!("资料库结构不完整：缺少 {required} 目录"));
        }
    }
    let connection = Connection::open_with_flags(
        database_path(&candidate),
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|error| format!("无法只读打开资料库数据库：{error}"))?;
    let integrity = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get::<_, String>(0))
        .map_err(|error| format!("资料库数据库完整性检查失败：{error}"))?;
    if integrity != "ok" {
        return Err(format!("资料库数据库完整性检查失败：{integrity}"));
    }
    let version = connection
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|_| "资料库缺少有效的迁移版本记录".to_string())?;
    if version <= 0 {
        return Err("资料库迁移版本无效".to_string());
    }
    if version > CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "该资料库来自更新版本（v{version}），当前软件仅支持到 v{CURRENT_SCHEMA_VERSION}"
        ));
    }
    let has_notes_table = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='notes')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(message)?;
    if !has_notes_table {
        return Err("资料库数据库缺少 notes 核心表".to_string());
    }
    Ok(candidate)
}

fn allow_library_assets(app: &tauri::AppHandle, library: &Path) -> Result<(), String> {
    app.asset_protocol_scope()
        .allow_directory(library, true)
        .map_err(message)
}

fn migrate(connection: &Connection) -> Result<(), String> {
    let had_notes = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notes')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .unwrap_or(false);
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                notebook TEXT NOT NULL,
                category TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                excerpt TEXT NOT NULL DEFAULT '',
                relative_path TEXT NOT NULL UNIQUE,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                deleted_at INTEGER,
                manual_cover_path TEXT,
                cover_focus_x REAL NOT NULL DEFAULT 50.0,
                cover_focus_y REAL NOT NULL DEFAULT 50.0,
                cover_zoom REAL NOT NULL DEFAULT 1.0
            );
            CREATE INDEX IF NOT EXISTS idx_notes_updated_at ON notes(updated_at DESC);
            INSERT OR IGNORE INTO schema_migrations(version, applied_at)
            VALUES (1, CAST(strftime('%s','now') AS INTEGER) * 1000);",
        )
        .map_err(message)?;

    let columns = {
        let mut statement = connection
            .prepare("PRAGMA table_info(notes)")
            .map_err(message)?;
        let rows = statement
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(message)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(message)?
    };
    let additions = [
        (
            "manual_cover_path",
            "ALTER TABLE notes ADD COLUMN manual_cover_path TEXT",
        ),
        (
            "cover_focus_x",
            "ALTER TABLE notes ADD COLUMN cover_focus_x REAL NOT NULL DEFAULT 50.0",
        ),
        (
            "cover_focus_y",
            "ALTER TABLE notes ADD COLUMN cover_focus_y REAL NOT NULL DEFAULT 50.0",
        ),
        (
            "cover_zoom",
            "ALTER TABLE notes ADD COLUMN cover_zoom REAL NOT NULL DEFAULT 1.0",
        ),
    ];
    let missing: Vec<_> = additions
        .iter()
        .filter(|(name, _)| !columns.iter().any(|column| column == name))
        .collect();
    if !missing.is_empty() {
        let database = connection
            .path()
            .map(PathBuf::from)
            .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
        let library = database
            .parent()
            .and_then(Path::parent)
            .ok_or_else(|| "无法确定资料库路径".to_string())?;
        let backup_directory = library.join("backups");
        fs::create_dir_all(&backup_directory).map_err(message)?;
        let backup = backup_directory.join(format!("database-before-v2-{}.db", now_millis()?));
        connection
            .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
            .map_err(message)?;
        for (_, sql) in missing {
            connection.execute(sql, []).map_err(message)?;
        }
    }
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (2, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;

    let has_galgames = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'galgames')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(message)?;
    if !has_galgames && had_notes {
        let database = connection
            .path()
            .map(PathBuf::from)
            .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
        let library = database
            .parent()
            .and_then(Path::parent)
            .ok_or_else(|| "无法确定资料库路径".to_string())?;
        let backup_directory = library.join("backups");
        fs::create_dir_all(&backup_directory).map_err(message)?;
        let backup = backup_directory.join(format!("database-before-v3-{}.db", now_millis()?));
        connection
            .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
            .map_err(message)?;
    }
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS galgames (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                original_name TEXT NOT NULL DEFAULT '',
                publisher TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL,
                start_date TEXT,
                completion_date TEXT,
                playtime_hours REAL,
                score REAL,
                relative_path TEXT NOT NULL UNIQUE,
                cover_path TEXT,
                background_path TEXT,
                cover_focus_x REAL NOT NULL DEFAULT 50.0,
                cover_focus_y REAL NOT NULL DEFAULT 50.0,
                cover_zoom REAL NOT NULL DEFAULT 1.0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                deleted_at INTEGER
            );
            CREATE INDEX IF NOT EXISTS idx_galgames_updated_at ON galgames(updated_at DESC);
            CREATE INDEX IF NOT EXISTS idx_galgames_status ON galgames(status);",
        )
        .map_err(message)?;
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (3, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    let galgame_columns = {
        let mut statement = connection
            .prepare("PRAGMA table_info(galgames)")
            .map_err(message)?;
        let rows = statement
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(message)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(message)?
    };
    let galgame_additions = [
        (
            "publisher",
            "ALTER TABLE galgames ADD COLUMN publisher TEXT NOT NULL DEFAULT ''",
        ),
        (
            "cover_focus_x",
            "ALTER TABLE galgames ADD COLUMN cover_focus_x REAL NOT NULL DEFAULT 50.0",
        ),
        (
            "cover_focus_y",
            "ALTER TABLE galgames ADD COLUMN cover_focus_y REAL NOT NULL DEFAULT 50.0",
        ),
        (
            "cover_zoom",
            "ALTER TABLE galgames ADD COLUMN cover_zoom REAL NOT NULL DEFAULT 1.0",
        ),
    ];
    let missing_galgame_columns: Vec<_> = galgame_additions
        .iter()
        .filter(|(name, _)| !galgame_columns.iter().any(|column| column == name))
        .collect();
    if !missing_galgame_columns.is_empty() {
        let database = connection
            .path()
            .map(PathBuf::from)
            .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
        let library = database
            .parent()
            .and_then(Path::parent)
            .ok_or_else(|| "无法确定资料库路径".to_string())?;
        let backup_directory = library.join("backups");
        fs::create_dir_all(&backup_directory).map_err(message)?;
        let backup = backup_directory.join(format!("database-before-v4-{}.db", now_millis()?));
        connection
            .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
            .map_err(message)?;
        for (_, sql) in missing_galgame_columns {
            connection.execute(sql, []).map_err(message)?;
        }
    }
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (4, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    let had_check_ins = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'check_ins')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(message)?;
    if !had_check_ins && has_galgames {
        let database = connection
            .path()
            .map(PathBuf::from)
            .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
        let library = database
            .parent()
            .and_then(Path::parent)
            .ok_or_else(|| "无法确定资料库路径".to_string())?;
        let backup_directory = library.join("backups");
        fs::create_dir_all(&backup_directory).map_err(message)?;
        let backup = backup_directory.join(format!("database-before-v5-{}.db", now_millis()?));
        connection
            .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
            .map_err(message)?;
    }
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS check_ins (
                check_date TEXT PRIMARY KEY,
                created_at INTEGER NOT NULL
            );",
        )
        .map_err(message)?;
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (5, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    let had_daily_tasks = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'daily_tasks')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(message)?;
    if !had_daily_tasks && (had_check_ins || had_notes || has_galgames) {
        let database = connection
            .path()
            .map(PathBuf::from)
            .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
        let library = database
            .parent()
            .and_then(Path::parent)
            .ok_or_else(|| "无法确定资料库路径".to_string())?;
        let backup_directory = library.join("backups");
        fs::create_dir_all(&backup_directory).map_err(message)?;
        let backup = backup_directory.join(format!("database-before-v6-{}.db", now_millis()?));
        connection
            .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
            .map_err(message)?;
    }
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS daily_tasks (
                id TEXT PRIMARY KEY,
                task_date TEXT NOT NULL,
                title TEXT NOT NULL,
                completed INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                pomodoro_count INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_daily_tasks_date_created
                ON daily_tasks(task_date, created_at, id);",
        )
        .map_err(message)?;
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (6, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    let had_music = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'music_tracks')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(message)?;
    if !had_music && (had_daily_tasks || had_notes || has_galgames) {
        let database = connection
            .path()
            .map(PathBuf::from)
            .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
        let library = database
            .parent()
            .and_then(Path::parent)
            .ok_or_else(|| "无法确定资料库路径".to_string())?;
        let backup_directory = library.join("backups");
        fs::create_dir_all(&backup_directory).map_err(message)?;
        let backup = backup_directory.join(format!("database-before-v7-{}.db", now_millis()?));
        connection
            .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
            .map_err(message)?;
    }
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS music_tracks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                artist TEXT NOT NULL DEFAULT '',
                album TEXT NOT NULL DEFAULT '',
                audio_relative_path TEXT NOT NULL UNIQUE,
                lyrics_relative_path TEXT,
                source_hash TEXT NOT NULL UNIQUE,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                last_played_at INTEGER,
                deleted_at INTEGER
            );
            CREATE TABLE IF NOT EXISTS music_playlists (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS music_playlist_tracks (
                playlist_id TEXT NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE,
                track_id TEXT NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
                position INTEGER NOT NULL DEFAULT 0,
                added_at INTEGER NOT NULL,
                PRIMARY KEY (playlist_id, track_id)
            );
            CREATE INDEX IF NOT EXISTS idx_music_tracks_created ON music_tracks(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_music_tracks_recent ON music_tracks(last_played_at DESC);
            CREATE INDEX IF NOT EXISTS idx_music_playlist_position ON music_playlist_tracks(playlist_id, position);",
        )
        .map_err(message)?;
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (7, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    let music_columns = {
        let mut statement = connection
            .prepare("PRAGMA table_info(music_tracks)")
            .map_err(message)?;
        let rows = statement
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(message)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(message)?
    };
    if !music_columns.iter().any(|column| column == "deleted_at") {
        if had_music {
            let database = connection
                .path()
                .map(PathBuf::from)
                .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
            let library = database
                .parent()
                .and_then(Path::parent)
                .ok_or_else(|| "无法确定资料库路径".to_string())?;
            let backup_directory = library.join("backups");
            fs::create_dir_all(&backup_directory).map_err(message)?;
            let backup = backup_directory.join(format!("database-before-v8-{}.db", now_millis()?));
            connection
                .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
                .map_err(message)?;
        }
        connection
            .execute("ALTER TABLE music_tracks ADD COLUMN deleted_at INTEGER", [])
            .map_err(message)?;
    }
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (8, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    m18::migrate_v9(connection)?;
    migrate_v10(connection)?;
    knowledge_maps::migrate(connection)?;
    Ok(())
}

fn migrate_v10(connection: &Connection) -> Result<(), String> {
    let columns = {
        let mut statement = connection
            .prepare("PRAGMA table_info(daily_tasks)")
            .map_err(message)?;
        let result = statement
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(message)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(message)?;
        result
    };
    if !columns.iter().any(|column| column == "pomodoro_count") {
        let database = connection
            .path()
            .map(PathBuf::from)
            .ok_or_else(|| "无法确定数据库路径，不能创建迁移备份".to_string())?;
        let library = database
            .parent()
            .and_then(Path::parent)
            .ok_or_else(|| "无法确定资料库路径".to_string())?;
        let backup_directory = library.join("backups");
        fs::create_dir_all(&backup_directory).map_err(message)?;
        let backup = backup_directory.join(format!(
            "database-before-v10-{}.db",
            now_millis()?
        ));
        connection
            .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
            .map_err(message)?;
        connection
            .execute(
                "ALTER TABLE daily_tasks ADD COLUMN pomodoro_count INTEGER NOT NULL DEFAULT 0",
                [],
            )
            .map_err(message)?;
    }
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (10, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    Ok(())
}

fn initialize_library_at(base: &Path) -> Result<PathBuf, String> {
    if !base.is_dir() {
        return Err("请选择一个存在的文件夹".to_string());
    }
    let is_library = base
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(LIBRARY_NAME));
    let library = if is_library {
        base.to_path_buf()
    } else {
        base.join(LIBRARY_NAME)
    };
    for directory in [
        "notes",
        "galgames",
        "templates",
        "themes",
        "backups",
        "trash",
        "database",
        "config",
        "music/tracks",
        "themes/music",
        "bookmarks",
    ] {
        fs::create_dir_all(library.join(directory)).map_err(message)?;
    }
    let library_settings = library.join("config/settings.json");
    if !library_settings.exists() {
        atomic_write(
            &library_settings,
            br#"{
  "nickname": "Pretend",
  "theme": "sakura",
  "libraryVersion": 1
}"#,
        )?;
    }
    let connection = open_database(&library)?;
    migrate(&connection)?;
    Ok(library)
}

fn safe_segment(value: &str, fallback: &str) -> String {
    let cleaned: String = value
        .trim()
        .chars()
        .map(|ch| match ch {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
            ch if ch.is_control() => '-',
            ch => ch,
        })
        .take(48)
        .collect();
    let cleaned = cleaned.trim_matches([' ', '.', '-']);
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        cleaned.to_string()
    }
}

fn excerpt(content: &str) -> String {
    content
        .lines()
        .map(|line| line.trim().trim_start_matches('#').trim())
        .find(|line| !line.is_empty())
        .unwrap_or("还没有正文内容")
        .chars()
        .take(120)
        .collect()
}

fn normalize_tags(tags: Vec<String>) -> Vec<String> {
    let mut normalized = Vec::new();
    for tag in tags {
        let value: String = tag
            .trim()
            .trim_start_matches('#')
            .chars()
            .take(32)
            .collect();
        if !value.is_empty() && !normalized.contains(&value) {
            normalized.push(value);
        }
        if normalized.len() == 20 {
            break;
        }
    }
    normalized
}

fn first_local_image(library: &Path, relative_note_path: &str, content: &str) -> Option<String> {
    static IMAGE_PATTERN: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let expression = IMAGE_PATTERN.get_or_init(|| {
        Regex::new(r#"!\[[^\]]*\]\((?:<)?(assets/[^\s)>]+)"#).expect("valid Markdown image pattern")
    });
    let image = expression.captures(content)?.get(1)?.as_str();
    let note_directory = Path::new(relative_note_path).parent()?;
    let absolute = library.join(note_directory).join(image);
    absolute.is_file().then(|| {
        fs::canonicalize(&absolute)
            .unwrap_or(absolute)
            .to_string_lossy()
            .to_string()
    })
}

fn hydrate_cover(library: &Path, note: &mut NoteSummary, content: Option<&str>) {
    if let Some(relative) = &note.manual_cover_relative_path {
        let directory = Path::new(&note.relative_path)
            .parent()
            .unwrap_or(Path::new(""));
        let absolute = library.join(directory).join(relative);
        if absolute.is_file() {
            note.cover_path = Some(
                fs::canonicalize(&absolute)
                    .unwrap_or(absolute)
                    .to_string_lossy()
                    .to_string(),
            );
            return;
        }
    }
    let loaded;
    let content = match content {
        Some(content) => content,
        None => {
            let Ok(body) = fs::read_to_string(library.join(&note.relative_path)) else {
                return;
            };
            loaded = body;
            &loaded
        }
    };
    note.cover_path = first_local_image(library, &note.relative_path, content);
    if note.cover_path.is_some() {
        note.cover_focus_x = 50.0;
        note.cover_focus_y = 50.0;
        note.cover_zoom = 1.0;
    }
}

fn supported_image(path: &Path) -> Result<bool, String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !matches!(
        extension.as_str(),
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp"
    ) {
        return Ok(false);
    }
    let mut header = [0u8; 12];
    let mut source = fs::File::open(path).map_err(message)?;
    let length = source.read(&mut header).map_err(message)?;
    let valid = match extension.as_str() {
        "png" => length >= 8 && header[..8] == [137, 80, 78, 71, 13, 10, 26, 10],
        "jpg" | "jpeg" => length >= 3 && header[..3] == [255, 216, 255],
        "gif" => length >= 6 && (&header[..6] == b"GIF87a" || &header[..6] == b"GIF89a"),
        "webp" => length >= 12 && &header[..4] == b"RIFF" && &header[8..12] == b"WEBP",
        "bmp" => length >= 2 && &header[..2] == b"BM",
        _ => false,
    };
    Ok(valid)
}

fn library_settings_path(library: &Path) -> PathBuf {
    library.join("config").join("settings.json")
}

fn read_library_settings(library: &Path) -> Result<serde_json::Value, String> {
    let path = library_settings_path(library);
    if !path.is_file() {
        return Ok(serde_json::json!({
            "nickname": "Pretend",
            "theme": "sakura",
            "libraryVersion": 1
        }));
    }
    let value = fs::read_to_string(path).map_err(message)?;
    let parsed: serde_json::Value = serde_json::from_str(&value).map_err(message)?;
    if !parsed.is_object() {
        return Err("资料库设置文件格式无效".to_string());
    }
    Ok(parsed)
}

fn write_library_settings(library: &Path, value: &serde_json::Value) -> Result<(), String> {
    let content = serde_json::to_vec_pretty(value).map_err(message)?;
    atomic_write(&library_settings_path(library), &content)
}

fn resolve_page_background(library: &Path, relative: Option<&str>) -> Option<String> {
    let relative = Path::new(relative?);
    let components = relative.components().collect::<Vec<_>>();
    if components.len() != 3
        || !matches!(components[0], Component::Normal(value) if value == "themes")
        || !matches!(components[1], Component::Normal(value) if value == "backgrounds")
        || !matches!(components[2], Component::Normal(_))
    {
        return None;
    }
    let root = fs::canonicalize(library).ok()?;
    let absolute = fs::canonicalize(library.join(relative)).ok()?;
    absolute
        .starts_with(root)
        .then(|| absolute.to_string_lossy().to_string())
}

fn get_page_backgrounds_at(library: &Path) -> Result<PageBackgrounds, String> {
    let settings = read_library_settings(library)?;
    let backgrounds = settings.get("backgrounds");
    let path = |key: &str| {
        backgrounds
            .and_then(|value| value.get(key))
            .and_then(serde_json::Value::as_str)
    };
    Ok(PageBackgrounds {
        home: resolve_page_background(library, path("home")),
        check_in: resolve_page_background(library, path("checkIn")),
        galgame: resolve_page_background(library, path("galgame")),
        bookshelf: resolve_page_background(library, path("bookshelf")),
        music: resolve_page_background(library, path("music")),
        bookmarks: resolve_page_background(library, path("bookmarks")),
        knowledge_map: resolve_page_background(library, path("knowledgeMap")),
    })
}

fn set_page_background_at(
    library: &Path,
    kind: &str,
    source_path: Option<&Path>,
) -> Result<PageBackgrounds, String> {
    if !matches!(
        kind,
        "home" | "checkIn" | "galgame" | "bookshelf" | "music" | "bookmarks" | "knowledgeMap"
    ) {
        return Err("未知的背景应用范围".to_string());
    }
    let mut settings = read_library_settings(library)?;
    let relative = if let Some(source) = source_path {
        if !source.is_file() || !supported_image(source)? {
            return Err("请选择有效的 PNG、JPEG、WebP、GIF 或 BMP 图片".to_string());
        }
        let extension = source
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("png")
            .to_ascii_lowercase();
        let directory = library.join("themes").join("backgrounds");
        fs::create_dir_all(&directory).map_err(message)?;
        let file_name = format!(
            "{}-{}.{}",
            kind.to_ascii_lowercase(),
            Uuid::new_v4(),
            extension
        );
        let destination = directory.join(&file_name);
        let mut input = fs::File::open(source).map_err(message)?;
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&destination)
            .map_err(message)?;
        if let Err(error) = std::io::copy(&mut input, &mut output).and_then(|_| output.flush()) {
            drop(output);
            let _ = fs::remove_file(&destination);
            return Err(message(error));
        }
        Some(format!("themes/backgrounds/{file_name}"))
    } else {
        None
    };
    let root = settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?;
    let backgrounds = root
        .entry("backgrounds".to_string())
        .or_insert_with(|| serde_json::json!({}));
    let map = backgrounds
        .as_object_mut()
        .ok_or_else(|| "背景设置格式无效".to_string())?;
    if let Some(relative) = relative {
        map.insert(kind.to_string(), serde_json::Value::String(relative));
    } else {
        map.remove(kind);
    }
    write_library_settings(library, &settings)?;
    get_page_backgrounds_at(library)
}

fn get_music_visual_settings_at(library: &Path) -> Result<MusicVisualSettings, String> {
    let settings = read_library_settings(library)?;
    let visual = settings.get("musicVisual");
    let relative = visual
        .and_then(|value| value.get("discPath"))
        .and_then(serde_json::Value::as_str);
    let disc_path = relative.and_then(|value| {
        let relative = Path::new(value);
        let components: Vec<_> = relative.components().collect();
        if components.len() != 3
            || !matches!(components[0], Component::Normal(value) if value == "themes")
            || !matches!(components[1], Component::Normal(value) if value == "music")
        {
            return None;
        }
        let candidate = library.join(relative);
        candidate
            .is_file()
            .then(|| candidate.to_string_lossy().to_string())
    });
    Ok(MusicVisualSettings {
        disc_path,
        disc_focus_x: visual
            .and_then(|value| value.get("discFocusX"))
            .and_then(serde_json::Value::as_f64)
            .map(normalized_focus)
            .unwrap_or(default_focus()),
        disc_focus_y: visual
            .and_then(|value| value.get("discFocusY"))
            .and_then(serde_json::Value::as_f64)
            .map(normalized_focus)
            .unwrap_or(default_focus()),
        disc_zoom: visual
            .and_then(|value| value.get("discZoom"))
            .and_then(serde_json::Value::as_f64)
            .map(normalized_zoom)
            .unwrap_or(default_zoom()),
    })
}

fn save_music_disc_at(
    library: &Path,
    source: Option<&Path>,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<MusicVisualSettings, String> {
    let mut settings = read_library_settings(library)?;
    let existing_relative = settings
        .get("musicVisual")
        .and_then(|value| value.get("discPath"))
        .and_then(serde_json::Value::as_str)
        .map(str::to_string);
    let relative = if let Some(source) = source {
        if !source.is_file() || !supported_image(source)? {
            return Err("请选择有效的 PNG、JPEG、WebP、GIF 或 BMP 图片".to_string());
        }
        let directory = library.join("themes").join("music");
        fs::create_dir_all(&directory).map_err(message)?;
        let extension = source
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("png")
            .to_ascii_lowercase();
        let file_name = format!("disc-{}.{}", Uuid::new_v4(), extension);
        copy_music_file(source, &directory.join(&file_name))?;
        Some(format!("themes/music/{file_name}"))
    } else {
        existing_relative
    };
    let value = serde_json::json!({
        "discPath": relative,
        "discFocusX": normalized_focus(focus_x),
        "discFocusY": normalized_focus(focus_y),
        "discZoom": normalized_zoom(zoom)
    });
    settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?
        .insert("musicVisual".to_string(), value);
    write_library_settings(library, &settings)?;
    get_music_visual_settings_at(library)
}

fn clear_music_disc_at(library: &Path) -> Result<MusicVisualSettings, String> {
    let mut settings = read_library_settings(library)?;
    settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?
        .remove("musicVisual");
    write_library_settings(library, &settings)?;
    get_music_visual_settings_at(library)
}

fn resolve_profile_avatar(library: &Path, relative: Option<&str>) -> Option<String> {
    let relative = Path::new(relative?);
    let components: Vec<_> = relative.components().collect();
    if components.len() != 3
        || !matches!(components[0], Component::Normal(value) if value == "themes")
        || !matches!(components[1], Component::Normal(value) if value == "profile")
        || !matches!(components[2], Component::Normal(_))
    {
        return None;
    }
    let root = fs::canonicalize(library).ok()?;
    let absolute = fs::canonicalize(library.join(relative)).ok()?;
    (absolute.starts_with(root) && supported_image(&absolute).ok()?)
        .then(|| absolute.to_string_lossy().to_string())
}

fn get_profile_settings_at(library: &Path) -> Result<ProfileSettings, String> {
    let settings = read_library_settings(library)?;
    let nickname = settings
        .get("nickname")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("Pretend")
        .to_string();
    let avatar_path = resolve_profile_avatar(
        library,
        settings.get("avatar").and_then(serde_json::Value::as_str),
    );
    Ok(ProfileSettings {
        nickname,
        avatar_path,
    })
}

fn save_profile_settings_at(
    library: &Path,
    nickname: &str,
    avatar_source_path: Option<&Path>,
    clear_avatar: bool,
) -> Result<ProfileSettings, String> {
    let nickname = nickname.trim();
    if nickname.is_empty() || nickname.chars().count() > 32 {
        return Err("昵称不能为空且不能超过 32 个字符".to_string());
    }
    let mut settings = read_library_settings(library)?;
    let new_avatar = if let Some(source) = avatar_source_path {
        let directory = library.join("themes").join("profile");
        fs::create_dir_all(&directory).map_err(message)?;
        Some(atomic_copy_image(
            source,
            &directory,
            &format!("avatar-{}", Uuid::new_v4()),
        )?)
    } else {
        None
    };
    let root = settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?;
    root.insert(
        "nickname".to_string(),
        serde_json::Value::String(nickname.to_string()),
    );
    if let Some(file_name) = new_avatar {
        root.insert(
            "avatar".to_string(),
            serde_json::Value::String(format!("themes/profile/{file_name}")),
        );
    } else if clear_avatar {
        root.remove("avatar");
    }
    write_library_settings(library, &settings)?;
    get_profile_settings_at(library)
}

fn get_shortcut_settings_at(library: &Path) -> Result<ShortcutSettings, String> {
    let settings = read_library_settings(library)?;
    let bindings = settings
        .get("shortcuts")
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(message)?
        .unwrap_or_default();
    Ok(ShortcutSettings { bindings })
}

fn save_shortcut_settings_at(
    library: &Path,
    input: ShortcutSettings,
) -> Result<ShortcutSettings, String> {
    const ACTIONS: [&str; 24] = [
        "newNote",
        "saveNote",
        "quickOpen",
        "findNote",
        "commandPalette",
        "openSettings",
        "togglePlayback",
        "previousTrack",
        "nextTrack",
        "bold",
        "italic",
        "link",
        "strikethrough",
        "inlineCode",
        "heading1",
        "heading2",
        "heading3",
        "quote",
        "bulletList",
        "orderedList",
        "taskList",
        "codeBlock",
        "horizontalRule",
        "table",
    ];
    if input.bindings.len() != ACTIONS.len()
        || ACTIONS
            .iter()
            .any(|action| !input.bindings.contains_key(*action))
    {
        return Err("快捷键配置不完整，请恢复默认后重试".to_string());
    }
    let mut seen = HashSet::new();
    for (action, chord) in &input.bindings {
        if !ACTIONS.contains(&action.as_str()) {
            return Err(format!("未知快捷键动作：{action}"));
        }
        let chord = chord.trim();
        if chord.is_empty() || chord.chars().count() > 32 {
            return Err("快捷键不能为空且不能超过 32 个字符".to_string());
        }
        let lower = chord.to_ascii_lowercase();
        if lower.contains("meta+") || (!lower.starts_with("ctrl+") && !lower.starts_with("alt+")) {
            return Err(format!(
                "快捷键必须包含 Ctrl 或 Alt，且不能使用 Windows 键：{chord}"
            ));
        }
        if lower == "alt+f4" {
            return Err("Alt+F4 是系统关闭窗口快捷键，不能覆盖".to_string());
        }
        if !seen.insert(lower) {
            return Err(format!("快捷键冲突：{chord}"));
        }
    }
    let mut settings = read_library_settings(library)?;
    let root = settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?;
    root.insert(
        "shortcuts".to_string(),
        serde_json::to_value(&input.bindings).map_err(message)?,
    );
    write_library_settings(library, &settings)?;
    get_shortcut_settings_at(library)
}

fn validate_hex_color(value: &str) -> bool {
    value.len() == 7
        && value.starts_with('#')
        && value[1..]
            .chars()
            .all(|character| character.is_ascii_hexdigit())
}

fn validate_scene_appearance(scene: &SceneAppearance) -> Result<(), String> {
    if !scene.opacity.is_finite() || !(20.0..=100.0).contains(&scene.opacity) {
        return Err("背景可见度必须在 20%～100% 之间".to_string());
    }
    if !scene.blur.is_finite() || !(0.0..=16.0).contains(&scene.blur) {
        return Err("背景模糊必须在 0～16px 之间".to_string());
    }
    if !scene.brightness.is_finite() || !(60.0..=130.0).contains(&scene.brightness) {
        return Err("背景亮度必须在 60%～130% 之间".to_string());
    }
    if !scene.mask_strength.is_finite() || !(0.0..=90.0).contains(&scene.mask_strength) {
        return Err("遮罩强度必须在 0%～90% 之间".to_string());
    }
    if !validate_hex_color(&scene.mask_color) {
        return Err(format!("遮罩颜色格式无效：{}", scene.mask_color));
    }
    if !matches!(scene.fit.as_str(), "cover" | "contain") {
        return Err(format!("未知背景填充方式：{}", scene.fit));
    }
    if !scene.focus_x.is_finite() || !(0.0..=100.0).contains(&scene.focus_x) {
        return Err("背景水平焦点必须在 0%～100% 之间".to_string());
    }
    if !scene.focus_y.is_finite() || !(0.0..=100.0).contains(&scene.focus_y) {
        return Err("背景垂直焦点必须在 0%～100% 之间".to_string());
    }
    if !scene.zoom.is_finite() || !(1.0..=2.0).contains(&scene.zoom) {
        return Err("背景缩放必须在 1～2 倍之间".to_string());
    }
    Ok(())
}

fn get_appearance_settings_at(library: &Path) -> Result<AppearanceSettings, String> {
    let settings = read_library_settings(library)?;
    settings
        .get("appearance")
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(message)
        .map(|value| value.unwrap_or_else(default_appearance_settings))
}

fn save_appearance_settings_at(
    library: &Path,
    input: AppearanceSettings,
) -> Result<AppearanceSettings, String> {
    if !validate_hex_color(&input.accent_color) {
        return Err("主题色必须是 #RRGGBB 格式".to_string());
    }
    if !matches!(input.density.as_str(), "comfortable" | "compact") {
        return Err("布局密度只能是舒适或紧凑".to_string());
    }
    for scene in [
        &input.scenes.home,
        &input.scenes.welcome,
        &input.scenes.check_in,
        &input.scenes.galgame,
        &input.scenes.bookshelf,
        &input.scenes.music,
        &input.scenes.bookmarks,
        &input.scenes.knowledge_map,
    ] {
        validate_scene_appearance(scene)?;
    }
    let mut settings = read_library_settings(library)?;
    settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?
        .insert(
            "appearance".to_string(),
            serde_json::to_value(&input).map_err(message)?,
        );
    write_library_settings(library, &settings)?;
    get_appearance_settings_at(library)
}

fn validate_reader_settings(input: &ReaderSettings) -> Result<(), String> {
    if !input.font_size.is_finite() || !(14.0..=22.0).contains(&input.font_size) {
        return Err("阅读字号必须在 14～22px 之间".to_string());
    }
    if !input.line_height.is_finite() || !(1.5..=2.2).contains(&input.line_height) {
        return Err("阅读行距必须在 1.5～2.2 之间".to_string());
    }
    if !input.content_width.is_finite() || !(680.0..=920.0).contains(&input.content_width) {
        return Err("正文宽度必须在 680～920px 之间".to_string());
    }
    if !matches!(input.paper_tone.as_str(), "white" | "blush" | "warm") {
        return Err("未知的阅读纸张颜色".to_string());
    }
    Ok(())
}

fn get_reader_settings_at(library: &Path) -> Result<ReaderSettings, String> {
    let settings = read_library_settings(library)?;
    settings
        .get("reader")
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(message)
        .map(|value| value.unwrap_or_else(default_reader_settings))
}

fn save_reader_settings_at(
    library: &Path,
    input: ReaderSettings,
) -> Result<ReaderSettings, String> {
    validate_reader_settings(&input)?;
    let mut settings = read_library_settings(library)?;
    settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?
        .insert(
            "reader".to_string(),
            serde_json::to_value(&input).map_err(message)?,
        );
    write_library_settings(library, &settings)?;
    get_reader_settings_at(library)
}

fn validate_assistant_settings(input: &AssistantSettings) -> Result<(), String> {
    if !matches!(input.side.as_str(), "left" | "right") {
        return Err("看板娘位置只能是左侧或右侧".to_string());
    }
    if !matches!(input.mode.as_str(), "fixed" | "draggable") {
        return Err("看板娘模式只能是固定或可拖动".to_string());
    }
    if !matches!(input.size.as_str(), "small" | "medium" | "large") {
        return Err("看板娘尺寸无效".to_string());
    }
    if !matches!(input.tracking_smoothing.as_str(), "soft" | "standard" | "responsive") {
        return Err("看板娘视线平滑模式无效".to_string());
    }
    if !matches!(input.placement.as_str(), "docked" | "free") {
        return Err("看板娘停靠状态无效".to_string());
    }
    for (name, value) in [("眼球跟随强度", input.eye_tracking_strength), ("头部跟随强度", input.head_tracking_strength)] {
        if !value.is_finite() || !(0.0..=100.0).contains(&value) {
            return Err(format!("{name}必须在 0～100 之间"));
        }
    }
    if !input.bubble_duration.is_finite() || !(2000.0..=10000.0).contains(&input.bubble_duration) {
        return Err("对话显示时间必须在 2～10 秒之间".to_string());
    }
    for value in [input.position_x, input.position_y].into_iter().flatten() {
        if !value.is_finite() || !(-2000.0..=10000.0).contains(&value) {
            return Err("看板娘保存位置无效".to_string());
        }
    }
    for (name, lines) in [("启动台词", &input.launch_lines), ("点击台词", &input.touch_lines), ("Galgame 台词", &input.galgame_lines), ("唤醒台词", &input.wake_lines)] {
        if lines.len() > 30 || lines.iter().any(|line| line.trim().is_empty() || line.chars().count() > 120) {
            return Err(format!("{name}每组最多 30 条，每条需为 1～120 个字符"));
        }
    }
    Ok(())
}

fn get_assistant_settings_at(library: &Path) -> Result<AssistantSettings, String> {
    let settings = read_library_settings(library)?;
    let Some(value) = settings.get("assistant").cloned() else {
        return Ok(default_assistant_settings());
    };
    let mut merged = serde_json::to_value(default_assistant_settings()).map_err(message)?;
    let legacy_edge_position = value.get("placement").is_none()
        && value.get("positionX").and_then(|item| item.as_f64()).is_some()
        && value.get("positionY").and_then(|item| item.as_f64()).is_some()
        && (value.get("positionX").and_then(|item| item.as_f64()).unwrap_or(99.0) <= 16.0
            || value.get("side").and_then(|item| item.as_str()) == Some("right"));
    if let (Some(defaults), Some(saved)) = (merged.as_object_mut(), value.as_object()) {
        for (key, value) in saved { defaults.insert(key.clone(), value.clone()); }
    }
    if legacy_edge_position {
        let object = merged.as_object_mut().ok_or_else(|| "看板娘设置格式无效".to_string())?;
        object.insert("placement".into(), serde_json::json!("docked"));
        object.insert("positionX".into(), serde_json::Value::Null);
        object.insert("positionY".into(), serde_json::Value::Null);
    }
    serde_json::from_value(merged).map_err(message)
}

fn save_assistant_settings_at(
    library: &Path,
    input: AssistantSettings,
) -> Result<AssistantSettings, String> {
    validate_assistant_settings(&input)?;
    let mut settings = read_library_settings(library)?;
    settings
        .as_object_mut()
        .ok_or_else(|| "资料库设置文件格式无效".to_string())?
        .insert(
            "assistant".to_string(),
            serde_json::to_value(&input).map_err(message)?,
        );
    write_library_settings(library, &settings)?;
    get_assistant_settings_at(library)
}

fn reading_progress_path(library: &Path) -> PathBuf {
    library.join("config").join("reading-progress.json")
}

fn read_reading_progress_store(library: &Path) -> Result<ReadingProgressStore, String> {
    let path = reading_progress_path(library);
    if !path.is_file() {
        return Ok(ReadingProgressStore {
            version: 1,
            entries: BTreeMap::new(),
        });
    }
    let store: ReadingProgressStore =
        serde_json::from_str(&fs::read_to_string(path).map_err(message)?).map_err(message)?;
    if store.version != 1 {
        return Err("不支持的阅读进度文件版本".to_string());
    }
    Ok(store)
}

fn get_reading_progress_at(
    library: &Path,
    note_id: &str,
) -> Result<Option<ReadingProgress>, String> {
    let note_id = Uuid::parse_str(note_id)
        .map_err(|_| "笔记 ID 无效".to_string())?
        .to_string();
    Ok(read_reading_progress_store(library)?
        .entries
        .get(&note_id)
        .cloned())
}

fn save_reading_progress_at(
    library: &Path,
    note_id: &str,
    ratio: f64,
) -> Result<ReadingProgress, String> {
    let note_id = Uuid::parse_str(note_id)
        .map_err(|_| "笔记 ID 无效".to_string())?
        .to_string();
    if !ratio.is_finite() || !(0.0..=1.0).contains(&ratio) {
        return Err("阅读进度必须在 0～1 之间".to_string());
    }
    let mut store = read_reading_progress_store(library)?;
    let progress = ReadingProgress {
        ratio,
        updated_at: now_millis()?,
    };
    store.entries.insert(note_id, progress.clone());
    let content = serde_json::to_vec_pretty(&store).map_err(message)?;
    atomic_write(&reading_progress_path(library), &content)?;
    Ok(progress)
}

fn built_in_templates() -> Vec<NoteTemplate> {
    vec![
        NoteTemplate { id: "builtin-blank".into(), name: "空白笔记".into(), description: "一张干净纸页，从任何想法开始。".into(), notebook: None, category: None, tags: vec![], content: "# 未命名笔记\n\n从这里开始记录……".into(), built_in: true, created_at: 0, updated_at: 0 },
        NoteTemplate { id: "builtin-study".into(), name: "学习笔记".into(), description: "整理概念、例子、疑问与复习线索。".into(), notebook: Some("学习笔记".into()), category: Some("未分类".into()), tags: vec!["学习".into()], content: "# 学习主题\n\n## 核心概念\n\n## 示例与推导\n\n## 仍然不清楚的问题\n\n## 复习摘要\n".into(), built_in: true, created_at: 0, updated_at: 0 },
        NoteTemplate { id: "builtin-interview".into(), name: "面试知识点".into(), description: "用问题、答案与追问组织面试知识。".into(), notebook: Some("面试整理".into()), category: Some("未分类".into()), tags: vec!["面试".into()], content: "# 面试知识点\n\n## 问题\n\n## 核心回答\n\n## 常见追问\n\n## 易错点\n".into(), built_in: true, created_at: 0, updated_at: 0 },
        NoteTemplate { id: "builtin-daily".into(), name: "每日总结".into(), description: "记录今天完成的事、收获与明日重点。".into(), notebook: Some("日常记录".into()), category: Some("生活".into()), tags: vec!["日记".into()], content: "# 今日总结\n\n## 今天完成\n\n- \n\n## 今天学到\n\n## 遇到的问题\n\n## 明天最先做\n".into(), built_in: true, created_at: 0, updated_at: 0 },
        NoteTemplate { id: "builtin-retro".into(), name: "项目复盘".into(), description: "从目标、结果和行动项回看一个项目。".into(), notebook: Some("项目记录".into()), category: Some("复盘".into()), tags: vec!["复盘".into()], content: "# 项目复盘\n\n## 目标与范围\n\n## 实际结果\n\n## 做得好的地方\n\n## 可以改进的地方\n\n## 后续行动\n- [ ] \n".into(), built_in: true, created_at: 0, updated_at: 0 },
    ]
}

fn split_template_record(content: &str) -> Result<(TemplateFrontMatter, String), String> {
    let normalized = content.replace("\r\n", "\n");
    let body = normalized
        .strip_prefix("---\n")
        .ok_or_else(|| "模板缺少 YAML Front Matter".to_string())?;
    let (yaml, markdown) = body
        .split_once("\n---\n")
        .ok_or_else(|| "模板 Front Matter 未正确结束".to_string())?;
    Ok((
        serde_yaml::from_str(yaml).map_err(message)?,
        markdown.trim_start_matches('\n').to_string(),
    ))
}

fn render_template_record(front: &TemplateFrontMatter, content: &str) -> Result<String, String> {
    let yaml = serde_yaml::to_string(front).map_err(message)?;
    Ok(format!(
        "---\n{}---\n\n{}",
        yaml.trim_start_matches("---\n"),
        content
    ))
}

fn template_from_file(path: &Path) -> Result<NoteTemplate, String> {
    let record = fs::read_to_string(path).map_err(message)?;
    let (front, content) = split_template_record(&record)?;
    Uuid::parse_str(&front.id).map_err(|_| "自定义模板 ID 无效".to_string())?;
    Ok(NoteTemplate {
        id: front.id,
        name: front.name,
        description: front.description,
        notebook: front.notebook,
        category: front.category,
        tags: normalize_tags(front.tags),
        content,
        built_in: false,
        created_at: front.created_at,
        updated_at: front.updated_at,
    })
}

fn list_templates_at(library: &Path) -> Result<Vec<NoteTemplate>, String> {
    let root = library.join("templates");
    fs::create_dir_all(&root).map_err(message)?;
    let mut result = built_in_templates();
    let mut custom = Vec::new();
    for entry in fs::read_dir(&root).map_err(message)? {
        let entry = entry.map_err(message)?;
        if !entry.file_type().map_err(message)?.is_dir()
            || Uuid::parse_str(&entry.file_name().to_string_lossy()).is_err()
        {
            continue;
        }
        let record = entry.path().join("template.md");
        if record.is_file() {
            custom.push(template_from_file(&record)?);
        }
    }
    custom.sort_by(|left, right| {
        right
            .updated_at
            .cmp(&left.updated_at)
            .then_with(|| left.name.cmp(&right.name))
    });
    result.extend(custom);
    Ok(result)
}

fn get_template_at(library: &Path, id: &str) -> Result<NoteTemplate, String> {
    if let Some(template) = built_in_templates().into_iter().find(|item| item.id == id) {
        return Ok(template);
    }
    let id = Uuid::parse_str(id)
        .map_err(|_| "模板 ID 无效".to_string())?
        .to_string();
    template_from_file(&library.join("templates").join(id).join("template.md"))
}

fn optional_organization_name(
    value: Option<String>,
    label: &str,
) -> Result<Option<String>, String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
        .map(|item| organization_name(&item, label))
        .transpose()
}

fn save_template_at(library: &Path, input: SaveTemplateInput) -> Result<NoteTemplate, String> {
    let name = input.name.trim();
    if name.is_empty() || name.chars().count() > 64 {
        return Err("模板名称不能为空且不能超过 64 个字符".to_string());
    }
    let description = input.description.trim();
    if description.chars().count() > 160 {
        return Err("模板说明不能超过 160 个字符".to_string());
    }
    let id = match input.id {
        Some(value) => Uuid::parse_str(&value)
            .map_err(|_| "内置模板不能直接修改".to_string())?
            .to_string(),
        None => Uuid::new_v4().to_string(),
    };
    let directory = library.join("templates").join(&id);
    let created_directory = !directory.exists();
    fs::create_dir_all(&directory).map_err(message)?;
    let existing = directory.join("template.md");
    let timestamp = now_millis()?;
    let created_at = if existing.is_file() {
        template_from_file(&existing)?.created_at
    } else {
        timestamp
    };
    let front = TemplateFrontMatter {
        id: id.clone(),
        name: name.to_string(),
        description: description.to_string(),
        notebook: optional_organization_name(input.notebook, "笔记本")?,
        category: optional_organization_name(input.category, "分类")?,
        tags: normalize_tags(input.tags),
        created_at,
        updated_at: timestamp,
    };
    let rendered = render_template_record(&front, &input.content)?;
    if let Err(error) = atomic_write(&existing, rendered.as_bytes()) {
        if created_directory {
            let _ = fs::remove_dir(&directory);
        }
        return Err(error);
    }
    get_template_at(library, &id)
}

fn delete_template_at(library: &Path, id: &str) -> Result<Vec<NoteTemplate>, String> {
    let id = Uuid::parse_str(id)
        .map_err(|_| "内置模板不能删除".to_string())?
        .to_string();
    let root = library.join("templates");
    let directory = existing_managed_directory(&root, &id, "模板")?;
    let entries: Vec<_> = fs::read_dir(&directory)
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    if entries.len() != 1
        || entries[0].file_name() != "template.md"
        || !entries[0].file_type().map_err(message)?.is_file()
    {
        return Err("模板目录中存在未知文件，已停止删除".to_string());
    }
    fs::remove_file(directory.join("template.md")).map_err(message)?;
    fs::remove_dir(directory).map_err(message)?;
    list_templates_at(library)
}

fn create_note_from_template_at(
    library: &Path,
    input: CreateFromTemplateInput,
) -> Result<NoteDocument, String> {
    let template = get_template_at(library, &input.template_id)?;
    let notebook =
        optional_organization_name(input.notebook, "笔记本")?.or(template.notebook.clone());
    let category =
        optional_organization_name(input.category, "分类")?.or(template.category.clone());
    let title = if template.id == "builtin-blank" {
        "未命名笔记".to_string()
    } else {
        template.name.clone()
    };
    let created = create_note_at(
        library,
        CreateNoteInput {
            title: Some(title.clone()),
            notebook,
            category,
            content: Some(template.content.clone()),
        },
    )?;
    if template.tags.is_empty() {
        return Ok(created);
    }
    save_note_at(
        library,
        SaveNoteInput {
            id: created.summary.id,
            title,
            content: template.content,
            tags: template.tags,
        },
    )
}

fn atomic_write(path: &Path, content: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| "无效的文件路径".to_string())?;
    fs::create_dir_all(parent).map_err(message)?;
    let temporary = parent.join(format!(".{}.tmp", Uuid::new_v4()));
    let backup = parent.join(format!(".{}.bak", Uuid::new_v4()));
    fs::write(&temporary, content).map_err(message)?;

    if !path.exists() {
        return fs::rename(&temporary, path).map_err(message);
    }

    fs::rename(path, &backup).map_err(message)?;
    if let Err(error) = fs::rename(&temporary, path) {
        let _ = fs::rename(&backup, path);
        let _ = fs::remove_file(&temporary);
        return Err(message(error));
    }
    fs::remove_file(backup).map_err(message)
}

fn row_to_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<NoteSummary> {
    let tags_json: String = row.get(4)?;
    let manual_cover_relative_path: Option<String> = row.get(9)?;
    Ok(NoteSummary {
        id: row.get(0)?,
        title: row.get(1)?,
        notebook: row.get(2)?,
        category: row.get(3)?,
        tags: serde_json::from_str(&tags_json).unwrap_or_default(),
        excerpt: row.get(5)?,
        relative_path: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
        cover_path: None,
        cover_focus_x: row.get(10)?,
        cover_focus_y: row.get(11)?,
        cover_zoom: row.get(12)?,
        has_manual_cover: manual_cover_relative_path.is_some(),
        manual_cover_relative_path,
        is_favorite: row.get(13)?,
        pinned_at: row.get(14)?,
        archived_at: row.get(15)?,
    })
}

fn list_notes_at(library: &Path) -> Result<Vec<NoteSummary>, String> {
    cleanup_expired_trash_at(library)?;
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare(
            "SELECT id, title, notebook, category, tags_json, excerpt, relative_path,
                    created_at, updated_at, manual_cover_path, cover_focus_x, cover_focus_y, cover_zoom,
                    is_favorite, pinned_at, archived_at
             FROM notes WHERE deleted_at IS NULL
             ORDER BY archived_at IS NOT NULL, pinned_at IS NULL, pinned_at DESC, updated_at DESC",
        )
        .map_err(message)?;
    let rows = statement.query_map([], row_to_summary).map_err(message)?;
    let mut notes = rows.collect::<Result<Vec<_>, _>>().map_err(message)?;
    for note in &mut notes {
        hydrate_cover(library, note, None);
    }
    Ok(notes)
}

fn create_note_at(library: &Path, input: CreateNoteInput) -> Result<NoteDocument, String> {
    let id = Uuid::new_v4().to_string();
    let title = input.title.unwrap_or_else(|| "未命名笔记".to_string());
    let notebook = input.notebook.unwrap_or_else(|| "默认笔记本".to_string());
    let category = input.category.unwrap_or_else(|| "未分类".to_string());
    let content = input.content.unwrap_or_default();
    let directory_name = format!("{}-{}", safe_segment(&title, "未命名笔记"), &id[..8]);
    let relative_directory = PathBuf::from("notes")
        .join(safe_segment(&notebook, "默认笔记本"))
        .join(safe_segment(&category, "未分类"))
        .join(directory_name);
    let note_directory = library.join(&relative_directory);
    let relative_path = relative_directory.join("note.md");
    fs::create_dir_all(note_directory.join("assets")).map_err(message)?;
    if let Err(error) = atomic_write(&library.join(&relative_path), content.as_bytes()) {
        let _ = fs::remove_dir_all(&note_directory);
        return Err(error);
    }
    let timestamp = now_millis()?;
    let summary = NoteSummary {
        id: id.clone(),
        title: title.clone(),
        notebook: notebook.clone(),
        category: category.clone(),
        tags: vec![],
        excerpt: excerpt(&content),
        relative_path: relative_path.to_string_lossy().replace('\\', "/"),
        created_at: timestamp,
        updated_at: timestamp,
        cover_path: None,
        cover_focus_x: 50.0,
        cover_focus_y: 50.0,
        cover_zoom: 1.0,
        has_manual_cover: false,
        manual_cover_relative_path: None,
        is_favorite: false,
        pinned_at: None,
        archived_at: None,
    };
    let connection = open_database(library)?;
    if let Err(error) = connection.execute(
        "INSERT INTO notes
         (id, title, notebook, category, tags_json, excerpt, relative_path, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, '[]', ?5, ?6, ?7, ?8)",
        params![
            summary.id,
            summary.title,
            summary.notebook,
            summary.category,
            summary.excerpt,
            summary.relative_path,
            summary.created_at,
            summary.updated_at
        ],
    ) {
        let _ = fs::remove_dir_all(&note_directory);
        return Err(message(error));
    }
    m18::index_note(&connection, &summary.id, &summary.title, &content)?;
    Ok(NoteDocument {
        asset_base_path: note_directory.join("assets").to_string_lossy().to_string(),
        summary,
        content,
    })
}

fn get_note_at(library: &Path, id: &str) -> Result<NoteDocument, String> {
    let connection = open_database(library)?;
    let mut summary = connection
        .query_row(
            "SELECT id, title, notebook, category, tags_json, excerpt, relative_path,
                    created_at, updated_at, manual_cover_path, cover_focus_x, cover_focus_y, cover_zoom,
                    is_favorite, pinned_at, archived_at
             FROM notes WHERE id = ?1 AND deleted_at IS NULL",
            [id],
            row_to_summary,
        )
        .map_err(message)?;
    let content = fs::read_to_string(library.join(&summary.relative_path)).map_err(message)?;
    hydrate_cover(library, &mut summary, Some(&content));
    let asset_base_path = library
        .join(
            Path::new(&summary.relative_path)
                .parent()
                .unwrap_or(Path::new("")),
        )
        .join("assets")
        .to_string_lossy()
        .to_string();
    Ok(NoteDocument {
        summary,
        content,
        asset_base_path,
    })
}

fn note_annotations_path(library: &Path, note: &NoteDocument) -> Result<PathBuf, String> {
    let note_directory = Path::new(&note.summary.relative_path)
        .parent()
        .ok_or_else(|| "笔记路径无效".to_string())?;
    Ok(library.join(note_directory).join("annotations.json"))
}

fn empty_reader_annotations(note_id: &str) -> ReaderAnnotationDocument {
    ReaderAnnotationDocument {
        version: 1,
        note_id: note_id.to_string(),
        annotations: Vec::new(),
    }
}

fn validate_reader_annotations(
    note_id: &str,
    annotations: &[ReaderAnnotation],
) -> Result<(), String> {
    if annotations.len() > 2_000 {
        return Err("单篇笔记最多保存 2000 条批注".to_string());
    }
    let color_pattern = Regex::new(r"^#[0-9a-fA-F]{6}$").map_err(message)?;
    let mut ids = HashSet::new();
    for annotation in annotations {
        Uuid::parse_str(&annotation.id).map_err(|_| "批注标识无效".to_string())?;
        if !ids.insert(annotation.id.as_str()) {
            return Err("批注中存在重复标识".to_string());
        }
        if !matches!(annotation.kind.as_str(), "pen" | "marker" | "text") {
            return Err("批注工具类型无效".to_string());
        }
        if annotation.anchor.is_empty() || annotation.anchor.len() > 320 {
            return Err("批注锚点无效".to_string());
        }
        if annotation.anchor_quote.len() > 1_000 {
            return Err("批注锚点文字过长".to_string());
        }
        if !color_pattern.is_match(&annotation.color) {
            return Err("批注颜色无效".to_string());
        }
        if !annotation.width.is_finite() || !(0.5..=40.0).contains(&annotation.width) {
            return Err("批注粗细无效".to_string());
        }
        if annotation.points.len() > 12_000 {
            return Err("单条笔迹包含的坐标过多".to_string());
        }
        for point in &annotation.points {
            if !point.x.is_finite()
                || !point.y.is_finite()
                || !(-0.25..=1.25).contains(&point.x)
                || !(-0.25..=1.25).contains(&point.y)
            {
                return Err("批注坐标无效".to_string());
            }
        }
        if matches!(annotation.kind.as_str(), "pen" | "marker") && annotation.points.len() < 2 {
            return Err("笔迹至少需要两个坐标".to_string());
        }
        if let Some(anchor) = &annotation.text_anchor {
            if anchor.start > anchor.end
                || anchor.exact.len() > 20_000
                || anchor.prefix.len() > 400
                || anchor.suffix.len() > 400
            {
                return Err("文字批注范围无效".to_string());
            }
        }
        if annotation.comment.as_deref().unwrap_or("").len() > 20_000 {
            return Err("旁注内容不能超过 20000 个字符".to_string());
        }
        if annotation.created_at <= 0 || annotation.updated_at <= 0 {
            return Err("批注时间无效".to_string());
        }
    }
    Uuid::parse_str(note_id).map_err(|_| "笔记标识无效".to_string())?;
    Ok(())
}

fn get_note_annotations_at(
    library: &Path,
    note_id: &str,
) -> Result<ReaderAnnotationDocument, String> {
    let note = get_note_at(library, note_id)?;
    let path = note_annotations_path(library, &note)?;
    if !path.is_file() {
        return Ok(empty_reader_annotations(note_id));
    }
    let bytes = fs::read(&path).map_err(message)?;
    let document: ReaderAnnotationDocument = serde_json::from_slice(&bytes)
        .map_err(|error| format!("无法读取这篇笔记的批注文件：{error}"))?;
    if document.version != 1 || document.note_id != note_id {
        return Err("批注文件版本或笔记标识不匹配".to_string());
    }
    validate_reader_annotations(note_id, &document.annotations)?;
    Ok(document)
}

fn save_note_annotations_at(
    library: &Path,
    input: SaveReaderAnnotationsInput,
) -> Result<ReaderAnnotationDocument, String> {
    validate_reader_annotations(&input.note_id, &input.annotations)?;
    let note = get_note_at(library, &input.note_id)?;
    let path = note_annotations_path(library, &note)?;
    let document = ReaderAnnotationDocument {
        version: 1,
        note_id: input.note_id,
        annotations: input.annotations,
    };
    let bytes = serde_json::to_vec_pretty(&document).map_err(message)?;
    atomic_write(&path, &bytes)?;
    Ok(document)
}

fn note_disk_snapshot_at(library: &Path, id: &str) -> Result<NoteDiskSnapshot, String> {
    let connection = open_database(library)?;
    let relative_path: String = connection
        .query_row(
            "SELECT relative_path FROM notes WHERE id = ?1 AND deleted_at IS NULL",
            [id],
            |row| row.get(0),
        )
        .map_err(message)?;
    let path = library.join(relative_path);
    if !path.is_file() {
        return Err("笔记文件已被外部删除或移动；当前内容尚未被覆盖".to_string());
    }
    let content = fs::read_to_string(&path)
        .map_err(|error| format!("无法读取外部笔记文件；当前内容尚未被覆盖：{error}"))?;
    let metadata = fs::metadata(&path).map_err(message)?;
    let modified = metadata
        .modified()
        .unwrap_or(UNIX_EPOCH)
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let modified_at = modified.as_millis().min(i64::MAX as u128) as i64;
    let mut hasher = DefaultHasher::new();
    content.hash(&mut hasher);
    let revision = format!(
        "{:016x}-{}-{}",
        hasher.finish(),
        content.len(),
        modified.as_nanos()
    );
    Ok(NoteDiskSnapshot {
        revision,
        content,
        modified_at,
    })
}

fn accept_external_note_at(library: &Path, id: &str) -> Result<ExternalNoteResult, String> {
    for _ in 0..3 {
        let snapshot = note_disk_snapshot_at(library, id)?;
        let connection = open_database(library)?;
        let changed = connection
            .execute(
                "UPDATE notes SET excerpt = ?1, updated_at = ?2
                 WHERE id = ?3 AND deleted_at IS NULL",
                params![excerpt(&snapshot.content), now_millis()?, id],
            )
            .map_err(message)?;
        if changed == 0 {
            return Err("要同步的笔记不存在或已进入回收站".to_string());
        }
        let note = get_note_at(library, id)?;
        if note.content == snapshot.content {
            m18::index_note(&connection, id, &note.summary.title, &snapshot.content)?;
            return Ok(ExternalNoteResult { note, snapshot });
        }
    }
    Err("外部程序正在持续修改笔记文件，请稍后重试".to_string())
}

fn attach_note_image_at(
    library: &Path,
    note_id: &str,
    source_path: &Path,
) -> Result<AttachmentResult, String> {
    if !source_path.is_file() || !supported_image(source_path)? {
        return Err("请选择有效的 PNG、JPEG、WebP、GIF 或 BMP 图片".to_string());
    }
    let note = get_note_at(library, note_id)?;
    let note_directory = Path::new(&note.summary.relative_path)
        .parent()
        .ok_or_else(|| "笔记路径无效".to_string())?;
    let assets = library.join(note_directory).join("assets");
    fs::create_dir_all(&assets).map_err(message)?;
    let extension = source_path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();
    let stem = source_path
        .file_stem()
        .and_then(|value| value.to_str())
        .map(|value| safe_segment(value, "image").replace(' ', "-"))
        .unwrap_or_else(|| "image".to_string());
    let mut file_name = format!("{stem}.{extension}");
    if assets.join(&file_name).exists() {
        file_name = format!("{stem}-{}.{}", &Uuid::new_v4().to_string()[..8], extension);
    }
    let destination = assets.join(&file_name);
    let mut source = fs::File::open(source_path).map_err(message)?;
    let mut target = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&destination)
        .map_err(message)?;
    if let Err(error) = std::io::copy(&mut source, &mut target).and_then(|_| target.flush()) {
        drop(target);
        let _ = fs::remove_file(&destination);
        return Err(message(error));
    }
    Ok(AttachmentResult {
        markdown_path: format!("assets/{file_name}"),
        absolute_path: fs::canonicalize(&destination)
            .unwrap_or(destination)
            .to_string_lossy()
            .to_string(),
        file_name,
    })
}

fn attach_note_clipboard_image_at(
    library: &Path,
    note_id: &str,
    bytes: &[u8],
    mime_type: &str,
) -> Result<AttachmentResult, String> {
    const MAX_CLIPBOARD_IMAGE_BYTES: usize = 25 * 1024 * 1024;
    if bytes.is_empty() || bytes.len() > MAX_CLIPBOARD_IMAGE_BYTES {
        return Err("剪贴板图片为空或超过 25 MB".to_string());
    }
    let extension = match mime_type.to_ascii_lowercase().as_str() {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        "image/bmp" => "bmp",
        _ => return Err("剪贴板中不是受支持的图片格式".to_string()),
    };
    let temporary = std::env::temp_dir().join(format!("pretends-note-{}.{}", Uuid::new_v4(), extension));
    fs::write(&temporary, bytes).map_err(message)?;
    let result = attach_note_image_at(library, note_id, &temporary);
    let _ = fs::remove_file(&temporary);
    result
}

fn set_note_cover_at(
    library: &Path,
    note_id: &str,
    source_path: &Path,
) -> Result<NoteDocument, String> {
    let attachment = attach_note_image_at(library, note_id, source_path)?;
    let connection = open_database(library)?;
    if let Err(error) = connection.execute(
        "UPDATE notes SET manual_cover_path = ?1, cover_focus_x = 50.0,
                          cover_focus_y = 50.0, cover_zoom = 1.0, updated_at = ?2
         WHERE id = ?3 AND deleted_at IS NULL",
        params![attachment.markdown_path, now_millis()?, note_id],
    ) {
        return Err(message(error));
    }
    get_note_at(library, note_id)
}

fn update_note_cover_crop_at(
    library: &Path,
    note_id: &str,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<NoteDocument, String> {
    if !focus_x.is_finite() || !focus_y.is_finite() || !zoom.is_finite() {
        return Err("封面裁切参数无效".to_string());
    }
    let connection = open_database(library)?;
    let changed = connection
        .execute(
            "UPDATE notes SET cover_focus_x = ?1, cover_focus_y = ?2, cover_zoom = ?3,
                              updated_at = ?4
             WHERE id = ?5 AND deleted_at IS NULL AND manual_cover_path IS NOT NULL",
            params![
                focus_x.clamp(0.0, 100.0),
                focus_y.clamp(0.0, 100.0),
                zoom.clamp(1.0, 2.0),
                now_millis()?,
                note_id
            ],
        )
        .map_err(message)?;
    if changed == 0 {
        return Err("当前笔记没有可裁切的手动封面".to_string());
    }
    get_note_at(library, note_id)
}

fn clear_note_cover_at(library: &Path, note_id: &str) -> Result<NoteDocument, String> {
    let connection = open_database(library)?;
    connection
        .execute(
            "UPDATE notes SET manual_cover_path = NULL, cover_focus_x = 50.0,
                              cover_focus_y = 50.0, cover_zoom = 1.0, updated_at = ?1
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now_millis()?, note_id],
        )
        .map_err(message)?;
    get_note_at(library, note_id)
}

fn save_note_at(library: &Path, input: SaveNoteInput) -> Result<NoteDocument, String> {
    let current = get_note_at(library, &input.id)?;
    atomic_write(
        &library.join(&current.summary.relative_path),
        input.content.as_bytes(),
    )?;
    let timestamp = now_millis()?;
    let note_excerpt = excerpt(&input.content);
    let tags_json = serde_json::to_string(&normalize_tags(input.tags)).map_err(message)?;
    let connection = open_database(library)?;
    connection
        .execute(
            "UPDATE notes SET title = ?1, excerpt = ?2, updated_at = ?3, tags_json = ?4
             WHERE id = ?5 AND deleted_at IS NULL",
            params![input.title, note_excerpt, timestamp, tags_json, input.id],
        )
        .map_err(message)?;
    m18::index_note(
        &connection,
        &current.summary.id,
        &input.title,
        &input.content,
    )?;
    get_note_at(library, &current.summary.id)
}

fn move_note_location_at(
    library: &Path,
    note_id: &str,
    requested_notebook: &str,
    requested_category: &str,
) -> Result<NoteDocument, String> {
    let current = get_note_at(library, note_id)?;
    let notebook = safe_segment(requested_notebook, "默认笔记本");
    let category = safe_segment(requested_category, "未分类");
    let current_note_path = PathBuf::from(&current.summary.relative_path);
    let current_directory = current_note_path
        .parent()
        .ok_or_else(|| "笔记路径无效".to_string())?;
    let stable_directory_name = current_directory
        .file_name()
        .ok_or_else(|| "笔记目录无效".to_string())?;
    let target_directory = PathBuf::from("notes")
        .join(&notebook)
        .join(&category)
        .join(stable_directory_name);
    let current_absolute = library.join(current_directory);
    let target_absolute = library.join(&target_directory);
    let moved = current_absolute != target_absolute;
    if !moved && notebook == current.summary.notebook && category == current.summary.category {
        return Ok(current);
    }
    if moved {
        let canonical_library = fs::canonicalize(library).map_err(message)?;
        let canonical_current = fs::canonicalize(&current_absolute).map_err(message)?;
        if !canonical_current.starts_with(&canonical_library) {
            return Err("拒绝移动资料库之外的笔记目录".to_string());
        }
        if target_absolute.exists() {
            return Err("目标笔记目录已存在，请更换笔记本或分类名称".to_string());
        }
        fs::create_dir_all(
            target_absolute
                .parent()
                .ok_or_else(|| "目标目录无效".to_string())?,
        )
        .map_err(message)?;
        fs::rename(&current_absolute, &target_absolute).map_err(message)?;
    }
    let relative_path = target_directory
        .join("note.md")
        .to_string_lossy()
        .replace('\\', "/");
    let mut connection = open_database(library)?;
    let database_result = (|| -> Result<(), String> {
        let transaction = connection.transaction().map_err(message)?;
        transaction
            .execute(
                "UPDATE notes SET notebook = ?1, category = ?2, relative_path = ?3, updated_at = ?4
                 WHERE id = ?5 AND deleted_at IS NULL",
                params![notebook, category, relative_path, now_millis()?, note_id],
            )
            .map_err(message)?;
        transaction.commit().map_err(message)
    })();
    if let Err(error) = database_result {
        if moved {
            if let Err(rollback_error) = fs::rename(&target_absolute, &current_absolute) {
                return Err(format!(
                    "数据库更新失败，且目录回滚失败：{error}；{rollback_error}"
                ));
            }
        }
        return Err(error);
    }
    get_note_at(library, note_id)
}

const TRASH_RETENTION_MILLIS: i64 = 30 * 24 * 60 * 60 * 1000;

fn trash_note_directory(library: &Path, note_id: &str) -> Result<PathBuf, String> {
    Uuid::parse_str(note_id).map_err(|_| "笔记标识无效".to_string())?;
    Ok(library.join("trash").join("notes").join(note_id))
}

fn move_note_to_trash_at(library: &Path, note_id: &str) -> Result<(), String> {
    let current = get_note_at(library, note_id)?;
    let source = library.join(
        Path::new(&current.summary.relative_path)
            .parent()
            .ok_or_else(|| "笔记路径无效".to_string())?,
    );
    let destination = trash_note_directory(library, note_id)?;
    if destination.exists() {
        return Err("回收站中已经存在同一笔记目录".to_string());
    }
    let canonical_library = fs::canonicalize(library).map_err(message)?;
    let canonical_source = fs::canonicalize(&source).map_err(message)?;
    if !canonical_source.starts_with(&canonical_library) {
        return Err("拒绝移动资料库之外的笔记目录".to_string());
    }
    fs::create_dir_all(
        destination
            .parent()
            .ok_or_else(|| "回收站目录无效".to_string())?,
    )
    .map_err(message)?;
    fs::rename(&source, &destination).map_err(message)?;
    let connection = open_database(library)?;
    let changed = connection.execute(
        "UPDATE notes SET deleted_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
        params![now_millis()?, note_id],
    );
    match changed {
        Ok(1) => Ok(()),
        Ok(_) => {
            let _ = fs::rename(&destination, &source);
            Err("笔记不存在或已经在回收站中".to_string())
        }
        Err(error) => {
            if let Err(rollback) = fs::rename(&destination, &source) {
                return Err(format!(
                    "数据库更新失败，且目录回滚失败：{error}；{rollback}"
                ));
            }
            Err(message(error))
        }
    }
}

fn list_trashed_notes_at(library: &Path) -> Result<Vec<TrashedNote>, String> {
    cleanup_expired_trash_at(library)?;
    let now = now_millis()?;
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare(
            "SELECT id, title, notebook, category, deleted_at
             FROM notes WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC",
        )
        .map_err(message)?;
    let rows = statement
        .query_map([], |row| {
            let deleted_at: i64 = row.get(4)?;
            let elapsed = now.saturating_sub(deleted_at);
            let remaining = TRASH_RETENTION_MILLIS.saturating_sub(elapsed);
            Ok(TrashedNote {
                id: row.get(0)?,
                title: row.get(1)?,
                notebook: row.get(2)?,
                category: row.get(3)?,
                deleted_at,
                days_remaining: ((remaining + 86_400_000 - 1) / 86_400_000).max(0),
            })
        })
        .map_err(message)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(message)
}

fn restore_note_at(library: &Path, note_id: &str) -> Result<NoteDocument, String> {
    let connection = open_database(library)?;
    let relative_path: String = connection
        .query_row(
            "SELECT relative_path FROM notes WHERE id = ?1 AND deleted_at IS NOT NULL",
            [note_id],
            |row| row.get(0),
        )
        .map_err(message)?;
    let source = trash_note_directory(library, note_id)?;
    if !source.is_dir() {
        return Err("回收站中的笔记目录不存在，无法恢复".to_string());
    }
    let destination = library.join(
        Path::new(&relative_path)
            .parent()
            .ok_or_else(|| "原笔记路径无效".to_string())?,
    );
    if destination.exists() {
        return Err("原位置已经存在同名笔记目录，未执行覆盖".to_string());
    }
    fs::create_dir_all(
        destination
            .parent()
            .ok_or_else(|| "原笔记父目录无效".to_string())?,
    )
    .map_err(message)?;
    fs::rename(&source, &destination).map_err(message)?;
    let changed = connection.execute(
        "UPDATE notes SET deleted_at = NULL, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NOT NULL",
        params![now_millis()?, note_id],
    );
    match changed {
        Ok(1) => {
            let note = get_note_at(library, note_id)?;
            m18::index_note(&connection, note_id, &note.summary.title, &note.content)?;
            Ok(note)
        }
        Ok(_) => {
            let _ = fs::rename(&destination, &source);
            Err("笔记不在回收站中".to_string())
        }
        Err(error) => {
            if let Err(rollback) = fs::rename(&destination, &source) {
                return Err(format!(
                    "数据库更新失败，且目录回滚失败：{error}；{rollback}"
                ));
            }
            Err(message(error))
        }
    }
}

fn permanently_delete_note_at(library: &Path, note_id: &str) -> Result<(), String> {
    let source = trash_note_directory(library, note_id)?;
    let connection = open_database(library)?;
    let exists: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1 AND deleted_at IS NOT NULL)",
            [note_id],
            |row| row.get(0),
        )
        .map_err(message)?;
    if !exists {
        return Err("笔记不在回收站中".to_string());
    }
    if source.exists() {
        let staging = source
            .parent()
            .ok_or_else(|| "回收站目录无效".to_string())?
            .join(format!(".purging-{}", Uuid::new_v4()));
        fs::rename(&source, &staging).map_err(message)?;
        if let Err(error) = connection.execute("DELETE FROM notes WHERE id = ?1", [note_id]) {
            let _ = fs::rename(&staging, &source);
            return Err(message(error));
        }
        fs::remove_dir_all(&staging)
            .map_err(|error| format!("笔记索引已删除，但临时清理目录失败：{error}"))?;
    } else {
        connection
            .execute("DELETE FROM notes WHERE id = ?1", [note_id])
            .map_err(message)?;
    }
    Ok(())
}

fn cleanup_expired_trash_at(library: &Path) -> Result<(), String> {
    let cutoff = now_millis()?.saturating_sub(TRASH_RETENTION_MILLIS);
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare("SELECT id FROM notes WHERE deleted_at IS NOT NULL AND deleted_at <= ?1")
        .map_err(message)?;
    let ids = statement
        .query_map([cutoff], |row| row.get::<_, String>(0))
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    drop(statement);
    drop(connection);
    for id in ids {
        let _ = permanently_delete_note_at(library, &id);
    }
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare("SELECT id FROM music_tracks WHERE deleted_at IS NOT NULL AND deleted_at <= ?1")
        .map_err(message)?;
    let music_ids = statement
        .query_map([cutoff], |row| row.get::<_, String>(0))
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    drop(statement);
    drop(connection);
    for id in music_ids {
        let _ = permanently_delete_music_at(library, &id);
    }
    Ok(())
}

fn row_to_galgame_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<GalgameSummary> {
    Ok(GalgameSummary {
        id: row.get(0)?,
        name: row.get(1)?,
        original_name: row.get(2)?,
        publisher: row.get(3)?,
        status: row.get(4)?,
        start_date: row.get(5)?,
        completion_date: row.get(6)?,
        playtime_hours: row.get(7)?,
        score: row.get(8)?,
        relative_path: row.get(9)?,
        cover_relative_path: row.get(10)?,
        background_relative_path: row.get(11)?,
        cover_focus_x: row.get(12)?,
        cover_focus_y: row.get(13)?,
        cover_zoom: normalized_zoom(row.get(14)?),
        created_at: row.get(15)?,
        updated_at: row.get(16)?,
        cover_path: None,
        background_path: None,
    })
}

fn hydrate_galgame_images(library: &Path, summary: &mut GalgameSummary) {
    let directory = Path::new(&summary.relative_path)
        .parent()
        .unwrap_or(Path::new(""));
    summary.cover_path = summary.cover_relative_path.as_ref().and_then(|relative| {
        let absolute = library.join(directory).join(relative);
        absolute.is_file().then(|| {
            fs::canonicalize(&absolute)
                .unwrap_or(absolute)
                .to_string_lossy()
                .to_string()
        })
    });
    summary.background_path = summary
        .background_relative_path
        .as_ref()
        .and_then(|relative| {
            let absolute = library.join(directory).join(relative);
            absolute.is_file().then(|| {
                fs::canonicalize(&absolute)
                    .unwrap_or(absolute)
                    .to_string_lossy()
                    .to_string()
            })
        });
}

fn list_galgames_at(library: &Path) -> Result<Vec<GalgameSummary>, String> {
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare(
            "SELECT id, name, original_name, publisher, status, start_date, completion_date,
                    playtime_hours, score, relative_path, cover_path, background_path,
                    cover_focus_x, cover_focus_y, cover_zoom, created_at, updated_at
             FROM galgames WHERE deleted_at IS NULL ORDER BY updated_at DESC",
        )
        .map_err(message)?;
    let rows = statement
        .query_map([], row_to_galgame_summary)
        .map_err(message)?;
    let mut galgames = rows.collect::<Result<Vec<_>, _>>().map_err(message)?;
    for galgame in &mut galgames {
        hydrate_galgame_images(library, galgame);
    }
    Ok(galgames)
}

fn split_galgame_record(content: &str) -> Result<(GalgameFrontMatter, String), String> {
    let normalized = content.replace("\r\n", "\n");
    let body = normalized
        .strip_prefix("---\n")
        .ok_or_else(|| "Galgame 档案缺少 YAML Front Matter".to_string())?;
    let (yaml, review) = body
        .split_once("\n---\n")
        .ok_or_else(|| "Galgame 档案的 YAML Front Matter 未正确结束".to_string())?;
    let front_matter = serde_yaml::from_str(yaml).map_err(message)?;
    Ok((front_matter, review.trim_start_matches('\n').to_string()))
}

fn render_galgame_record(
    front_matter: &GalgameFrontMatter,
    review: &str,
) -> Result<String, String> {
    let yaml = serde_yaml::to_string(front_matter).map_err(message)?;
    Ok(format!(
        "---\n{}---\n\n{}",
        yaml.trim_start_matches("---\n"),
        review
    ))
}

fn resolve_galgame_asset(
    library: &Path,
    record_relative_path: &str,
    relative_asset: &str,
    expected_directory: &str,
) -> Option<String> {
    let asset_path = Path::new(relative_asset);
    let mut components = asset_path.components();
    if !matches!(components.next(), Some(Component::Normal(value)) if value == expected_directory)
        || components.any(|component| !matches!(component, Component::Normal(_)))
    {
        return None;
    }
    let directory = Path::new(record_relative_path).parent()?;
    let root = fs::canonicalize(library.join(directory)).ok()?;
    let absolute = fs::canonicalize(library.join(directory).join(asset_path)).ok()?;
    absolute
        .starts_with(root)
        .then(|| absolute.to_string_lossy().to_string())
}

fn get_galgame_at(library: &Path, id: &str) -> Result<GalgameDocument, String> {
    let connection = open_database(library)?;
    let mut summary = connection
        .query_row(
            "SELECT id, name, original_name, publisher, status, start_date, completion_date,
                    playtime_hours, score, relative_path, cover_path, background_path,
                    cover_focus_x, cover_focus_y, cover_zoom, created_at, updated_at
             FROM galgames WHERE id = ?1 AND deleted_at IS NULL",
            [id],
            row_to_galgame_summary,
        )
        .map_err(message)?;
    let record_path = library.join(&summary.relative_path);
    let (front_matter, review) =
        split_galgame_record(&fs::read_to_string(&record_path).map_err(message)?)?;
    if front_matter.id != summary.id {
        return Err("Galgame 档案 ID 与数据库索引不一致".to_string());
    }
    summary.name = front_matter.name;
    summary.original_name = front_matter.original_name;
    summary.publisher = front_matter.publisher;
    summary.status = front_matter.status;
    summary.start_date = front_matter.start_date;
    summary.completion_date = front_matter.completion_date;
    summary.playtime_hours = front_matter.playtime_hours;
    summary.score = front_matter.score;
    summary.cover_relative_path = front_matter.cover;
    summary.background_relative_path = front_matter.background;
    summary.cover_focus_x = normalized_focus(front_matter.cover_focus_x);
    summary.cover_focus_y = normalized_focus(front_matter.cover_focus_y);
    summary.cover_zoom = normalized_zoom(front_matter.cover_zoom);
    summary.created_at = front_matter.created_at;
    summary.updated_at = front_matter.updated_at;
    hydrate_galgame_images(library, &mut summary);
    let characters = front_matter
        .characters
        .into_iter()
        .map(|character| GalgameCharacter {
            avatar_path: character.avatar.as_deref().and_then(|relative| {
                resolve_galgame_asset(library, &summary.relative_path, relative, "characters")
            }),
            avatar_relative_path: character.avatar,
            id: character.id,
            name: character.name,
            level: character.level,
            comment: character.comment,
            avatar_focus_x: normalized_focus(character.avatar_focus_x),
            avatar_focus_y: normalized_focus(character.avatar_focus_y),
            avatar_zoom: composition_zoom(character.avatar_zoom),
        })
        .collect();
    let screenshots = front_matter
        .screenshots
        .into_iter()
        .filter_map(|screenshot| {
            resolve_galgame_asset(
                library,
                &summary.relative_path,
                &screenshot.path,
                "screenshots",
            )
            .map(|path| GalgameScreenshot {
                id: screenshot.id,
                path,
                favorite: screenshot.favorite,
                relative_path: screenshot.path,
            })
        })
        .collect();
    let directory_path = record_path
        .parent()
        .unwrap_or(library)
        .to_string_lossy()
        .to_string();
    Ok(GalgameDocument {
        summary,
        review,
        directory_path,
        characters,
        screenshots,
    })
}

fn list_favorite_galgame_screenshots_at(
    library: &Path,
) -> Result<Vec<FavoriteGalgameScreenshot>, String> {
    let mut result = Vec::new();
    for summary in list_galgames_at(library)? {
        let document = get_galgame_at(library, &summary.id)?;
        result.extend(document.screenshots.into_iter().filter(|item| item.favorite).map(|item| {
            FavoriteGalgameScreenshot {
                id: item.id,
                path: item.path,
                favorite: true,
                galgame_id: summary.id.clone(),
            }
        }));
    }
    Ok(result)
}

fn set_galgame_screenshot_favorite_at(
    library: &Path,
    galgame_id: &str,
    screenshot_id: &str,
    favorite: bool,
) -> Result<GalgameDocument, String> {
    let document = get_galgame_at(library, galgame_id)?;
    let record_path = library.join(&document.summary.relative_path);
    let content = fs::read_to_string(&record_path).map_err(message)?;
    let (mut front_matter, review) = split_galgame_record(&content)?;
    let screenshot = front_matter
        .screenshots
        .iter_mut()
        .find(|item| item.id == screenshot_id)
        .ok_or_else(|| "游戏截图不存在".to_string())?;
    screenshot.favorite = favorite;
    atomic_write(&record_path, render_galgame_record(&front_matter, &review)?.as_bytes())?;
    get_galgame_at(library, galgame_id)
}

fn normalize_date(value: Option<String>, label: &str) -> Result<Option<String>, String> {
    let Some(value) = value.map(|item| item.trim().to_string()) else {
        return Ok(None);
    };
    if value.is_empty() {
        return Ok(None);
    }
    let parts: Vec<_> = value.split('-').collect();
    let valid = parts.len() == 3
        && parts[0].len() == 4
        && parts[1].len() == 2
        && parts[2].len() == 2
        && parts
            .iter()
            .all(|part| part.chars().all(|ch| ch.is_ascii_digit()))
        && parts[1]
            .parse::<u8>()
            .is_ok_and(|month| (1..=12).contains(&month))
        && parts[2]
            .parse::<u8>()
            .is_ok_and(|day| (1..=31).contains(&day));
    if !valid {
        return Err(format!("{label}必须使用 YYYY-MM-DD 格式"));
    }
    Ok(Some(value))
}

fn atomic_copy_image(source: &Path, directory: &Path, stem: &str) -> Result<String, String> {
    if !source.is_file() || !supported_image(source)? {
        return Err("请选择有效的 PNG、JPEG、WebP、GIF 或 BMP 图片".to_string());
    }
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();
    let file_name = format!("{stem}.{extension}");
    let destination = directory.join(&file_name);
    if destination.exists() && fs::canonicalize(source).ok() == fs::canonicalize(&destination).ok()
    {
        return Ok(file_name);
    }
    let temporary = directory.join(format!(".{stem}-{}.tmp", Uuid::new_v4()));
    let backup = directory.join(format!(".{stem}-{}.bak", Uuid::new_v4()));
    let copy_result = (|| -> Result<(), String> {
        let mut input = fs::File::open(source).map_err(message)?;
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(message)?;
        std::io::copy(&mut input, &mut output).map_err(message)?;
        output.flush().map_err(message)
    })();
    if let Err(error) = copy_result {
        let _ = fs::remove_file(&temporary);
        return Err(error);
    }
    if destination.exists() {
        fs::rename(&destination, &backup).map_err(message)?;
    }
    if let Err(error) = fs::rename(&temporary, &destination) {
        if backup.exists() {
            let _ = fs::rename(&backup, &destination);
        }
        let _ = fs::remove_file(&temporary);
        return Err(message(error));
    }
    if backup.exists() {
        fs::remove_file(backup).map_err(message)?;
    }
    Ok(file_name)
}

fn local_image_preview_at(source: &Path) -> Result<String, String> {
    if !source.is_file() || !supported_image(source)? {
        return Err("请选择有效的 PNG、JPEG、WebP、GIF 或 BMP 图片".to_string());
    }
    if fs::metadata(source).map_err(message)?.len() > 20 * 1024 * 1024 {
        return Err("预览图片不能超过 20 MB".to_string());
    }
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let mime = match extension.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => return Err("不支持的图片格式".to_string()),
    };
    Ok(format!(
        "data:{mime};base64,{}",
        BASE64.encode(fs::read(source).map_err(message)?)
    ))
}

struct GalgameWrites {
    copied: Vec<PathBuf>,
    previous_record: Option<(PathBuf, Option<Vec<u8>>)>,
    committed: bool,
}

impl GalgameWrites {
    fn image(&mut self, source: &str, directory: &Path, stem: &str) -> Result<String, String> {
        let file = atomic_copy_image(Path::new(source), directory, stem)
            .map_err(|error| format!("{}：{error}", Path::new(source).file_name().unwrap_or_default().to_string_lossy()))?;
        self.copied.push(directory.join(&file));
        Ok(file)
    }
}

impl Drop for GalgameWrites {
    fn drop(&mut self) {
        if self.committed { return; }
        if let Some((path, previous)) = &self.previous_record {
            let restored = match previous {
                Some(bytes) => atomic_write(path, bytes).is_ok(),
                None => fs::remove_file(path).is_ok(),
            };
            if !restored { return; }
        }
        for path in &self.copied {
            let _ = fs::remove_file(path);
        }
    }
}

fn save_galgame_at(library: &Path, input: SaveGalgameInput) -> Result<GalgameDocument, String> {
    let name: String = input.name.trim().chars().take(120).collect();
    if name.is_empty() {
        return Err("游戏名称不能为空".to_string());
    }
    let original_name: String = input.original_name.trim().chars().take(160).collect();
    let publisher: String = input.publisher.trim().chars().take(120).collect();
    let status: String = input.status.trim().chars().take(40).collect();
    if status.is_empty() {
        return Err("游玩状态不能为空".to_string());
    }
    if input
        .score
        .is_some_and(|score| !score.is_finite() || !(0.0..=10.0).contains(&score))
    {
        return Err("评分必须在 0～10 之间".to_string());
    }
    if input
        .playtime_hours
        .is_some_and(|hours| !hours.is_finite() || hours < 0.0)
    {
        return Err("游玩时长不能小于 0".to_string());
    }
    let start_date = normalize_date(input.start_date, "开始日期")?;
    let completion_date = normalize_date(input.completion_date, "通关日期")?;
    let cover_focus_x = normalized_focus(input.cover_focus_x);
    let cover_focus_y = normalized_focus(input.cover_focus_y);
    let cover_zoom = normalized_zoom(input.cover_zoom);
    if start_date
        .as_ref()
        .zip(completion_date.as_ref())
        .is_some_and(|(start, completion)| completion < start)
    {
        return Err("通关日期不能早于开始日期".to_string());
    }

    let existing = input
        .id
        .as_deref()
        .map(|id| get_galgame_at(library, id))
        .transpose()?;
    let id = existing
        .as_ref()
        .map(|document| document.summary.id.clone())
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let relative_directory = existing
        .as_ref()
        .and_then(|document| Path::new(&document.summary.relative_path).parent())
        .map(Path::to_path_buf)
        .unwrap_or_else(|| {
            PathBuf::from("galgames").join(format!(
                "{}-{}",
                safe_segment(&name, "未命名游戏"),
                &id[..8]
            ))
        });
    let directory = library.join(&relative_directory);
    fs::create_dir_all(directory.join("characters")).map_err(message)?;
    fs::create_dir_all(directory.join("screenshots")).map_err(message)?;
    let record_path = directory.join("record.md");
    let previous_record = if existing.is_some() {
        Some(fs::read(&record_path).map_err(message)?)
    } else {
        None
    };
    let revision = Uuid::new_v4();
    let mut writes = GalgameWrites { copied: Vec::new(), previous_record: None, committed: false };
    let mut connection = open_database(library)?;
    let transaction = connection.transaction().map_err(message)?;
    let timestamp = now_millis()?;
    let created_at = existing
        .as_ref()
        .map(|document| document.summary.created_at)
        .unwrap_or(timestamp);
    let cover = if let Some(source) = input.cover_source_path.as_deref() {
        Some(writes.image(source, &directory, &format!("cover-{revision}"))?)
    } else {
        existing
            .as_ref()
            .and_then(|document| document.summary.cover_relative_path.clone())
    };
    let background = if let Some(source) = input.background_source_path.as_deref() {
        Some(writes.image(source, &directory, &format!("background-{revision}"))?)
    } else {
        existing
            .as_ref()
            .and_then(|document| document.summary.background_relative_path.clone())
    };
    let mut character_ids = Vec::new();
    let mut characters = Vec::new();
    for character in input.characters {
        let name: String = character.name.trim().chars().take(80).collect();
        if name.is_empty() {
            return Err("角色名称不能为空".to_string());
        }
        if !matches!(
            character.level.as_str(),
            "本命" | "非常喜欢" | "喜欢" | "一般"
        ) {
            return Err(format!("角色“{name}”的喜爱程度无效"));
        }
        let matched = character.id.as_deref().and_then(|character_id| {
            existing.as_ref().and_then(|document| {
                document
                    .characters
                    .iter()
                    .find(|item| item.id == character_id)
            })
        });
        let character_id = matched
            .map(|item| item.id.clone())
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        if character_ids.contains(&character_id) {
            return Err(format!("角色“{name}”被重复提交"));
        }
        character_ids.push(character_id.clone());
        let avatar = if let Some(source) = character.avatar_source_path.as_deref() {
            let file_name = writes.image(source, &directory.join("characters"), &format!("{character_id}-{revision}"))?;
            Some(format!("characters/{file_name}"))
        } else {
            matched.and_then(|item| item.avatar_relative_path.clone())
        };
        characters.push(StoredGalgameCharacter {
            id: character_id,
            name,
            level: character.level,
            comment: character.comment.trim().chars().take(1000).collect(),
            avatar,
            avatar_focus_x: normalized_focus(character.avatar_focus_x),
            avatar_focus_y: normalized_focus(character.avatar_focus_y),
            avatar_zoom: composition_zoom(character.avatar_zoom),
        });
    }
    let mut screenshot_ids = Vec::new();
    let mut screenshots = Vec::new();
    for screenshot_id in input.screenshot_ids {
        if screenshot_ids.contains(&screenshot_id) {
            continue;
        }
        let Some(screenshot) = existing.as_ref().and_then(|document| {
            document
                .screenshots
                .iter()
                .find(|item| item.id == screenshot_id)
        }) else {
            return Err("提交的游戏截图不属于当前档案".to_string());
        };
        screenshot_ids.push(screenshot.id.clone());
        screenshots.push(StoredGalgameScreenshot {
            id: screenshot.id.clone(),
            path: screenshot.relative_path.clone(),
            favorite: screenshot.favorite,
        });
    }
    for source in input.new_screenshot_source_paths {
        let screenshot_id = Uuid::new_v4().to_string();
        let file_name = writes.image(&source, &directory.join("screenshots"), &screenshot_id)?;
        screenshot_ids.push(screenshot_id.clone());
        screenshots.push(StoredGalgameScreenshot {
            id: screenshot_id,
            path: format!("screenshots/{file_name}"),
            favorite: false,
        });
    }
    let front_matter = GalgameFrontMatter {
        id: id.clone(),
        name: name.clone(),
        original_name: original_name.clone(),
        publisher: publisher.clone(),
        status: status.clone(),
        start_date: start_date.clone(),
        completion_date: completion_date.clone(),
        playtime_hours: input.playtime_hours,
        score: input.score,
        cover: cover.clone(),
        background: background.clone(),
        cover_focus_x,
        cover_focus_y,
        cover_zoom,
        characters,
        screenshots,
        created_at,
        updated_at: timestamp,
    };
    let rendered = render_galgame_record(&front_matter, &input.review)?;
    let relative_path = relative_directory
        .join("record.md")
        .to_string_lossy()
        .replace('\\', "/");
    transaction.execute(
        "INSERT INTO galgames
         (id, name, original_name, publisher, status, start_date, completion_date, playtime_hours,
          score, relative_path, cover_path, background_path, cover_focus_x, cover_focus_y,
          cover_zoom, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
         ON CONFLICT(id) DO UPDATE SET
          name = excluded.name, original_name = excluded.original_name,
          publisher = excluded.publisher, status = excluded.status,
          start_date = excluded.start_date, completion_date = excluded.completion_date,
          playtime_hours = excluded.playtime_hours, score = excluded.score,
          cover_path = excluded.cover_path, background_path = excluded.background_path,
          cover_focus_x = excluded.cover_focus_x, cover_focus_y = excluded.cover_focus_y,
          cover_zoom = excluded.cover_zoom,
          updated_at = excluded.updated_at",
        params![
            id,
            name,
            original_name,
            publisher,
            status,
            start_date,
            completion_date,
            input.playtime_hours,
            input.score,
            relative_path,
            cover,
            background,
            cover_focus_x,
            cover_focus_y,
            cover_zoom,
            created_at,
            timestamp
        ],
    ).map_err(message)?;
    atomic_write(&record_path, rendered.as_bytes())?;
    writes.previous_record = Some((record_path, previous_record));
    transaction.commit().map_err(message)?;
    writes.committed = true;
    get_galgame_at(library, &id)
}

fn valid_check_date(value: &str) -> bool {
    if !value.is_ascii() || value.len() != 10 || &value[4..5] != "-" || &value[7..8] != "-" {
        return false;
    }
    let Ok(year) = value[0..4].parse::<i32>() else {
        return false;
    };
    let Ok(month) = value[5..7].parse::<u32>() else {
        return false;
    };
    let Ok(day) = value[8..10].parse::<u32>() else {
        return false;
    };
    if !(1900..=9999).contains(&year) || !(1..=12).contains(&month) {
        return false;
    }
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    (1..=days).contains(&day)
}

fn get_check_ins_at(library: &Path) -> Result<CheckInState, String> {
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare("SELECT check_date FROM check_ins ORDER BY check_date")
        .map_err(message)?;
    let dates = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    Ok(CheckInState { dates })
}

fn set_check_in_at(library: &Path, date: &str, checked: bool) -> Result<CheckInState, String> {
    if !valid_check_date(date) {
        return Err("打卡日期格式无效".to_string());
    }
    let connection = open_database(library)?;
    if checked {
        connection
            .execute(
                "INSERT OR IGNORE INTO check_ins(check_date, created_at) VALUES (?1, ?2)",
                params![date, now_millis()?],
            )
            .map_err(message)?;
    } else {
        connection
            .execute("DELETE FROM check_ins WHERE check_date = ?1", [date])
            .map_err(message)?;
    }
    drop(connection);
    get_check_ins_at(library)
}

fn normalized_task_title(value: &str) -> Result<String, String> {
    let title = value.trim();
    if title.is_empty() {
        return Err("任务标题不能为空".to_string());
    }
    if title.chars().count() > 120 {
        return Err("任务标题不能超过 120 个字符".to_string());
    }
    Ok(title.to_string())
}

fn get_daily_tasks_at(library: &Path, date: &str) -> Result<Vec<DailyTask>, String> {
    if !valid_check_date(date) {
        return Err("任务日期格式无效".to_string());
    }
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare(
            "SELECT id, task_date, title, completed, pomodoro_count, created_at, updated_at
             FROM daily_tasks WHERE task_date = ?1 ORDER BY created_at, id",
        )
        .map_err(message)?;
    let rows = statement
        .query_map([date], |row| {
            Ok(DailyTask {
                id: row.get(0)?,
                task_date: row.get(1)?,
                title: row.get(2)?,
                completed: row.get(3)?,
                pomodoro_count: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(message)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(message)
}

fn create_daily_task_at(library: &Path, date: &str, title: &str) -> Result<Vec<DailyTask>, String> {
    if !valid_check_date(date) {
        return Err("任务日期格式无效".to_string());
    }
    let title = normalized_task_title(title)?;
    let timestamp = now_millis()?;
    let connection = open_database(library)?;
    connection
        .execute(
            "INSERT INTO daily_tasks(id, task_date, title, completed, created_at, updated_at)
             VALUES (?1, ?2, ?3, 0, ?4, ?5)",
            params![
                Uuid::new_v4().to_string(),
                date,
                title,
                timestamp,
                timestamp
            ],
        )
        .map_err(message)?;
    drop(connection);
    get_daily_tasks_at(library, date)
}

fn update_daily_task_at(
    library: &Path,
    id: &str,
    title: &str,
    completed: bool,
) -> Result<Vec<DailyTask>, String> {
    Uuid::parse_str(id).map_err(|_| "任务标识无效".to_string())?;
    let title = normalized_task_title(title)?;
    let connection = open_database(library)?;
    let date: String = connection
        .query_row(
            "SELECT task_date FROM daily_tasks WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .map_err(message)?;
    connection
        .execute(
            "UPDATE daily_tasks SET title = ?1, completed = ?2, updated_at = ?3 WHERE id = ?4",
            params![title, completed, now_millis()?, id],
        )
        .map_err(message)?;
    drop(connection);
    get_daily_tasks_at(library, &date)
}

fn increment_daily_task_pomodoro_at(
    library: &Path,
    id: &str,
) -> Result<Vec<DailyTask>, String> {
    Uuid::parse_str(id).map_err(|_| "任务标识无效".to_string())?;
    let connection = open_database(library)?;
    let date: String = connection
        .query_row(
            "SELECT task_date FROM daily_tasks WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .map_err(message)?;
    let changed = connection
        .execute(
            "UPDATE daily_tasks
             SET pomodoro_count = pomodoro_count + 1, updated_at = ?1
             WHERE id = ?2",
            params![now_millis()?, id],
        )
        .map_err(message)?;
    if changed != 1 {
        return Err("没有找到要记录番茄钟的任务".to_string());
    }
    drop(connection);
    get_daily_tasks_at(library, &date)
}

fn delete_daily_task_at(library: &Path, id: &str) -> Result<Vec<DailyTask>, String> {
    Uuid::parse_str(id).map_err(|_| "任务标识无效".to_string())?;
    let connection = open_database(library)?;
    let date: String = connection
        .query_row(
            "SELECT task_date FROM daily_tasks WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .map_err(message)?;
    connection
        .execute("DELETE FROM daily_tasks WHERE id = ?1", [id])
        .map_err(message)?;
    drop(connection);
    get_daily_tasks_at(library, &date)
}

fn organization_name(value: &str, label: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(format!("{label}名称不能为空"));
    }
    if value.chars().count() > 48 {
        return Err(format!("{label}名称不能超过 48 个字符"));
    }
    if value.ends_with([' ', '.'])
        || value.chars().any(|ch| {
            ch.is_control() || matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
        })
    {
        return Err(format!("{label}名称包含 Windows 路径不允许的字符"));
    }
    let stem = value
        .split('.')
        .next()
        .unwrap_or(value)
        .to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || stem
            .strip_prefix("COM")
            .and_then(|number| number.parse::<u8>().ok())
            .is_some_and(|number| (1..=9).contains(&number))
        || stem
            .strip_prefix("LPT")
            .and_then(|number| number.parse::<u8>().ok())
            .is_some_and(|number| (1..=9).contains(&number));
    if reserved {
        return Err(format!("{label}名称不能使用 Windows 保留名"));
    }
    Ok(value.to_string())
}

fn new_notebook_metadata() -> NotebookMetadata {
    NotebookMetadata {
        version: 1,
        id: Uuid::new_v4().to_string(),
        cover_relative_path: None,
        cover_focus_x: default_focus(),
        cover_focus_y: default_focus(),
        cover_zoom: default_zoom(),
    }
}

fn read_notebook_metadata(directory: &Path) -> Option<NotebookMetadata> {
    let content = fs::read_to_string(directory.join("notebook.json")).ok()?;
    serde_json::from_str(&content).ok()
}

fn notebook_cover_path(directory: &Path, metadata: &NotebookMetadata) -> Option<String> {
    let relative = metadata.cover_relative_path.as_deref()?;
    let mut components = Path::new(relative).components();
    if !matches!(components.next(), Some(Component::Normal(_))) || components.next().is_some() {
        return None;
    }
    let absolute = directory.join(relative);
    if !absolute.is_file() || !supported_image(&absolute).ok()? {
        return None;
    }
    Some(
        fs::canonicalize(&absolute)
            .unwrap_or(absolute)
            .to_string_lossy()
            .to_string(),
    )
}

fn write_notebook_metadata(directory: &Path, metadata: &NotebookMetadata) -> Result<(), String> {
    atomic_write(
        &directory.join("notebook.json"),
        &serde_json::to_vec_pretty(metadata).map_err(message)?,
    )
}

fn organization_index_at(library: &Path) -> Result<OrganizationIndex, String> {
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare(
            "SELECT notebook, category, updated_at FROM notes
             WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY notebook, category",
        )
        .map_err(message)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?,
            ))
        })
        .map_err(message)?;
    let mut counts: BTreeMap<String, BTreeMap<String, usize>> = BTreeMap::new();
    let mut updated: BTreeMap<String, i64> = BTreeMap::new();
    for row in rows {
        let (notebook, category, updated_at) = row.map_err(message)?;
        *counts
            .entry(notebook.clone())
            .or_default()
            .entry(category)
            .or_default() += 1;
        updated
            .entry(notebook)
            .and_modify(|value| *value = (*value).max(updated_at))
            .or_insert(updated_at);
    }

    let notes_root = library.join("notes");
    fs::create_dir_all(&notes_root).map_err(message)?;
    for notebook_entry in fs::read_dir(&notes_root).map_err(message)? {
        let notebook_entry = notebook_entry.map_err(message)?;
        if !notebook_entry.file_type().map_err(message)?.is_dir() {
            continue;
        }
        let notebook = notebook_entry.file_name().to_string_lossy().to_string();
        let categories = counts.entry(notebook).or_default();
        for category_entry in fs::read_dir(notebook_entry.path()).map_err(message)? {
            let category_entry = category_entry.map_err(message)?;
            if category_entry.file_type().map_err(message)?.is_dir() {
                categories
                    .entry(category_entry.file_name().to_string_lossy().to_string())
                    .or_default();
            }
        }
    }

    let notebooks = counts
        .into_iter()
        .map(|(name, categories)| {
            let categories: Vec<CategoryIndex> = categories
                .into_iter()
                .map(|(name, note_count)| CategoryIndex { name, note_count })
                .collect();
            let directory = notes_root.join(&name);
            let metadata = read_notebook_metadata(&directory);
            let updated_at = updated.get(&name).copied().unwrap_or(0);
            NotebookIndex {
                name,
                note_count: categories.iter().map(|item| item.note_count).sum(),
                categories,
                cover_path: metadata
                    .as_ref()
                    .and_then(|value| notebook_cover_path(&directory, value)),
                cover_focus_x: metadata.as_ref().map_or(default_focus(), |value| {
                    normalized_focus(value.cover_focus_x)
                }),
                cover_focus_y: metadata.as_ref().map_or(default_focus(), |value| {
                    normalized_focus(value.cover_focus_y)
                }),
                cover_zoom: metadata
                    .as_ref()
                    .map_or(default_zoom(), |value| composition_zoom(value.cover_zoom)),
                updated_at,
            }
        })
        .collect();
    Ok(OrganizationIndex { notebooks })
}

fn existing_managed_directory(parent: &Path, name: &str, label: &str) -> Result<PathBuf, String> {
    let path = parent.join(name);
    if !path.is_dir() {
        return Err(format!("{label}不存在"));
    }
    let parent = fs::canonicalize(parent).map_err(message)?;
    let canonical = fs::canonicalize(&path).map_err(message)?;
    if canonical.parent() != Some(parent.as_path()) {
        return Err(format!("拒绝操作资料库之外的{label}"));
    }
    Ok(path)
}

fn create_notebook_at(library: &Path, name: &str) -> Result<OrganizationIndex, String> {
    let name = organization_name(name, "笔记本")?;
    let notes_root = library.join("notes");
    fs::create_dir_all(&notes_root).map_err(message)?;
    let target = notes_root.join(name);
    if target.exists() {
        return Err("同名笔记本已存在".to_string());
    }
    fs::create_dir(&target).map_err(message)?;
    organization_index_at(library)
}

fn create_category_at(
    library: &Path,
    notebook: &str,
    name: &str,
) -> Result<OrganizationIndex, String> {
    let notebook = organization_name(notebook, "笔记本")?;
    let name = organization_name(name, "分类")?;
    let notebook_path = existing_managed_directory(&library.join("notes"), &notebook, "笔记本")?;
    let target = notebook_path.join(name);
    if target.exists() {
        return Err("当前笔记本中已存在同名分类".to_string());
    }
    fs::create_dir(&target).map_err(message)?;
    organization_index_at(library)
}

fn renamed_relative_path(path: &str, old_prefix: &str, new_prefix: &str) -> Result<String, String> {
    path.strip_prefix(old_prefix)
        .map(|suffix| format!("{new_prefix}{suffix}"))
        .ok_or_else(|| format!("笔记索引路径与待重命名目录不一致：{path}"))
}

fn rename_notebook_at(
    library: &Path,
    current_name: &str,
    requested_name: &str,
) -> Result<OrganizationIndex, String> {
    let current_name = organization_name(current_name, "笔记本")?;
    let requested_name = organization_name(requested_name, "笔记本")?;
    if current_name == requested_name {
        return organization_index_at(library);
    }
    let notes_root = library.join("notes");
    let source = existing_managed_directory(&notes_root, &current_name, "笔记本")?;
    let target = notes_root.join(&requested_name);
    if target.exists() {
        return Err("目标笔记本已存在，不会合并或覆盖".to_string());
    }
    fs::rename(&source, &target).map_err(message)?;
    let old_prefix = format!("notes/{current_name}/");
    let new_prefix = format!("notes/{requested_name}/");
    let mut connection = open_database(library)?;
    let database_result = (|| -> Result<(), String> {
        let transaction = connection.transaction().map_err(message)?;
        let indexed: Vec<(String, String)> = {
            let mut statement = transaction
                .prepare("SELECT id, relative_path FROM notes WHERE notebook = ?1")
                .map_err(message)?;
            let rows = statement
                .query_map([&current_name], |row| Ok((row.get(0)?, row.get(1)?)))
                .map_err(message)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(message)?
        };
        for (id, path) in indexed {
            let path = renamed_relative_path(&path, &old_prefix, &new_prefix)?;
            transaction
                .execute(
                    "UPDATE notes SET notebook = ?1, relative_path = ?2 WHERE id = ?3",
                    params![requested_name, path, id],
                )
                .map_err(message)?;
        }
        transaction.commit().map_err(message)
    })();
    if let Err(error) = database_result {
        return match fs::rename(&target, &source) {
            Ok(_) => Err(error),
            Err(rollback) => Err(format!(
                "数据库更新失败，且目录回滚失败：{error}；{rollback}"
            )),
        };
    }
    organization_index_at(library)
}

fn rename_category_at(
    library: &Path,
    notebook: &str,
    current_name: &str,
    requested_name: &str,
) -> Result<OrganizationIndex, String> {
    let notebook = organization_name(notebook, "笔记本")?;
    let current_name = organization_name(current_name, "分类")?;
    let requested_name = organization_name(requested_name, "分类")?;
    if current_name == requested_name {
        return organization_index_at(library);
    }
    let notebook_path = existing_managed_directory(&library.join("notes"), &notebook, "笔记本")?;
    let source = existing_managed_directory(&notebook_path, &current_name, "分类")?;
    let target = notebook_path.join(&requested_name);
    if target.exists() {
        return Err("目标分类已存在，不会合并或覆盖".to_string());
    }
    fs::rename(&source, &target).map_err(message)?;
    let old_prefix = format!("notes/{notebook}/{current_name}/");
    let new_prefix = format!("notes/{notebook}/{requested_name}/");
    let mut connection = open_database(library)?;
    let database_result = (|| -> Result<(), String> {
        let transaction = connection.transaction().map_err(message)?;
        let indexed: Vec<(String, String)> = {
            let mut statement = transaction
                .prepare(
                    "SELECT id, relative_path FROM notes WHERE notebook = ?1 AND category = ?2",
                )
                .map_err(message)?;
            let rows = statement
                .query_map(params![notebook, current_name], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })
                .map_err(message)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(message)?
        };
        for (id, path) in indexed {
            let path = renamed_relative_path(&path, &old_prefix, &new_prefix)?;
            transaction
                .execute(
                    "UPDATE notes SET category = ?1, relative_path = ?2 WHERE id = ?3",
                    params![requested_name, path, id],
                )
                .map_err(message)?;
        }
        transaction.commit().map_err(message)
    })();
    if let Err(error) = database_result {
        return match fs::rename(&target, &source) {
            Ok(_) => Err(error),
            Err(rollback) => Err(format!(
                "数据库更新失败，且目录回滚失败：{error}；{rollback}"
            )),
        };
    }
    organization_index_at(library)
}

fn set_notebook_cover_at(
    library: &Path,
    notebook: &str,
    source: &Path,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<OrganizationIndex, String> {
    let notebook = organization_name(notebook, "笔记本")?;
    let directory = existing_managed_directory(&library.join("notes"), &notebook, "笔记本")?;
    let mut metadata = read_notebook_metadata(&directory).unwrap_or_else(new_notebook_metadata);
    let file_name = atomic_copy_image(source, &directory, &format!("cover-{}", Uuid::new_v4()))?;
    metadata.version = 1;
    metadata.cover_relative_path = Some(file_name.clone());
    metadata.cover_focus_x = normalized_focus(focus_x);
    metadata.cover_focus_y = normalized_focus(focus_y);
    metadata.cover_zoom = composition_zoom(zoom);
    if let Err(error) = write_notebook_metadata(&directory, &metadata) {
        let _ = fs::remove_file(directory.join(file_name));
        return Err(error);
    }
    organization_index_at(library)
}

fn update_notebook_cover_crop_at(
    library: &Path,
    notebook: &str,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<OrganizationIndex, String> {
    let notebook = organization_name(notebook, "笔记本")?;
    let directory = existing_managed_directory(&library.join("notes"), &notebook, "笔记本")?;
    let mut metadata =
        read_notebook_metadata(&directory).ok_or_else(|| "该笔记本还没有自定义封面".to_string())?;
    if notebook_cover_path(&directory, &metadata).is_none() {
        return Err("笔记本封面文件不存在或格式无效".to_string());
    }
    metadata.cover_focus_x = normalized_focus(focus_x);
    metadata.cover_focus_y = normalized_focus(focus_y);
    metadata.cover_zoom = composition_zoom(zoom);
    write_notebook_metadata(&directory, &metadata)?;
    organization_index_at(library)
}

fn clear_notebook_cover_at(library: &Path, notebook: &str) -> Result<OrganizationIndex, String> {
    let notebook = organization_name(notebook, "笔记本")?;
    let directory = existing_managed_directory(&library.join("notes"), &notebook, "笔记本")?;
    let mut metadata = read_notebook_metadata(&directory).unwrap_or_else(new_notebook_metadata);
    metadata.cover_relative_path = None;
    metadata.cover_focus_x = default_focus();
    metadata.cover_focus_y = default_focus();
    metadata.cover_zoom = default_zoom();
    write_notebook_metadata(&directory, &metadata)?;
    organization_index_at(library)
}

fn delete_empty_directory_at(
    library: &Path,
    notebook: &str,
    category: Option<&str>,
) -> Result<OrganizationIndex, String> {
    let notebook = organization_name(notebook, "笔记本")?;
    let notes_root = library.join("notes");
    let notebook_path = existing_managed_directory(&notes_root, &notebook, "笔记本")?;
    let (target, label) = if let Some(category) = category {
        let category = organization_name(category, "分类")?;
        (
            existing_managed_directory(&notebook_path, &category, "分类")?,
            "分类",
        )
    } else {
        (notebook_path, "笔记本")
    };
    if category.is_some() {
        if fs::read_dir(&target).map_err(message)?.next().is_some() {
            return Err(format!("{label}不是空的，请先移动其中内容"));
        }
    } else {
        let mut removable_files = Vec::new();
        let mut empty_categories = Vec::new();
        for entry in fs::read_dir(&target).map_err(message)? {
            let entry = entry.map_err(message)?;
            let name = entry.file_name().to_string_lossy().to_string();
            let file_type = entry.file_type().map_err(message)?;
            let is_known_cover = file_type.is_file()
                && name.starts_with("cover-")
                && matches!(
                    entry
                        .path()
                        .extension()
                        .and_then(|value| value.to_str())
                        .map(|value| value.to_ascii_lowercase())
                        .as_deref(),
                    Some("png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp")
                );
            if file_type.is_dir() {
                if fs::read_dir(entry.path())
                    .map_err(message)?
                    .next()
                    .is_some()
                {
                    return Err("笔记本中仍有非空分类，请先移动其中内容".to_string());
                }
                empty_categories.push(entry.path());
            } else if file_type.is_file() && (name == "notebook.json" || is_known_cover) {
                removable_files.push(entry.path());
            } else {
                return Err("笔记本中仍有分类、笔记或未知文件，请先移动其中内容".to_string());
            }
        }
        for path in removable_files {
            fs::remove_file(path).map_err(message)?;
        }
        for path in empty_categories {
            fs::remove_dir(path).map_err(message)?;
        }
    }
    fs::remove_dir(&target).map_err(message)?;
    organization_index_at(library)
}

#[derive(Debug, Clone)]
struct MarkdownImageReference {
    path_range: Range<usize>,
    value: String,
}

fn markdown_image_references(content: &str) -> Vec<MarkdownImageReference> {
    let expression =
        match Regex::new(r#"!\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s\)]+))(?:\s+[\"'][^\)]*)?\s*\)"#) {
            Ok(value) => value,
            Err(_) => return Vec::new(),
        };
    expression
        .captures_iter(content)
        .filter_map(|capture| {
            let path = capture.get(1).or_else(|| capture.get(2))?;
            Some(MarkdownImageReference {
                path_range: path.start()..path.end(),
                value: path.as_str().to_string(),
            })
        })
        .collect()
}

fn markdown_title_and_content(path: &Path, content: &str) -> (String, String) {
    let mut offset = 0usize;
    for line in content.split_inclusive('\n') {
        let trimmed = line.trim_end_matches(['\r', '\n']).trim();
        if let Some(title) = trimmed.strip_prefix("# ") {
            let title: String = title.trim().chars().take(120).collect();
            if !title.is_empty() {
                let mut body = String::with_capacity(content.len().saturating_sub(line.len()));
                body.push_str(&content[..offset]);
                body.push_str(&content[offset + line.len()..]);
                return (title, body.trim_start_matches(['\r', '\n']).to_string());
            }
        }
        offset += line.len();
    }
    let title = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("导入笔记")
        .trim();
    (
        if title.is_empty() {
            "导入笔记".to_string()
        } else {
            title.chars().take(120).collect()
        },
        content.to_string(),
    )
}

fn collect_markdown_files(directory: &Path, output: &mut Vec<PathBuf>) -> Result<(), String> {
    let mut entries = fs::read_dir(directory)
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    entries.sort_by_key(|entry| entry.file_name().to_string_lossy().to_lowercase());
    for entry in entries {
        let metadata = fs::symlink_metadata(entry.path()).map_err(message)?;
        if metadata.file_type().is_symlink() {
            continue;
        }
        if metadata.is_dir() {
            collect_markdown_files(&entry.path(), output)?;
        } else if metadata.is_file()
            && entry
                .path()
                .extension()
                .and_then(|value| value.to_str())
                .is_some_and(|value| value.eq_ignore_ascii_case("md"))
        {
            output.push(entry.path());
        }
    }
    Ok(())
}

fn import_source_files(source: &Path) -> Result<(PathBuf, bool, Vec<PathBuf>), String> {
    if source.is_file() {
        if !source
            .extension()
            .and_then(|value| value.to_str())
            .is_some_and(|value| value.eq_ignore_ascii_case("md"))
        {
            return Err("请选择 .md 文件".to_string());
        }
        let root = source
            .parent()
            .ok_or_else(|| "无法确定 Markdown 所在目录".to_string())?
            .canonicalize()
            .map_err(message)?;
        return Ok((root, false, vec![source.canonicalize().map_err(message)?]));
    }
    if !source.is_dir() {
        return Err("导入来源不存在或无法访问".to_string());
    }
    let root = source.canonicalize().map_err(message)?;
    let mut files = Vec::new();
    collect_markdown_files(&root, &mut files)?;
    Ok((root, true, files))
}

fn import_category(root: &Path, file: &Path, folder: bool) -> (String, Option<String>) {
    if !folder {
        return ("未分类".to_string(), None);
    }
    let parent = file.parent().unwrap_or(root);
    let relative = parent.strip_prefix(root).unwrap_or(Path::new(""));
    let raw = relative
        .components()
        .filter_map(|component| match component {
            Component::Normal(value) => Some(value.to_string_lossy().to_string()),
            _ => None,
        })
        .collect::<Vec<_>>();
    if raw.is_empty() {
        return ("未分类".to_string(), None);
    }
    let joined = raw.join(" - ");
    let mut normalized = safe_segment(&joined, "未分类");
    normalized = normalized.chars().take(48).collect();
    let warning =
        (normalized != joined).then(|| format!("分类路径“{joined}”已安全转换为“{normalized}”"));
    (normalized, warning)
}

fn resolve_import_image(
    raw: &str,
    note_directory: &Path,
    scope_root: &Path,
) -> Result<PathBuf, String> {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("asset:")
    {
        return Err(format!("外部图片引用已保留：{raw}"));
    }
    let relative = Path::new(raw.trim());
    if relative.is_absolute()
        || relative.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err(format!("不安全或越界的图片引用已保留：{raw}"));
    }
    let source = note_directory.join(relative);
    if !source.is_file() {
        return Err(format!("找不到图片，已保留原始引用：{raw}"));
    }
    let source = source.canonicalize().map_err(message)?;
    if !source.starts_with(scope_root) {
        return Err(format!("图片位于导入范围之外，已保留原始引用：{raw}"));
    }
    if !supported_image(&source)? {
        return Err(format!("图片格式或文件签名无效，已保留原始引用：{raw}"));
    }
    Ok(source)
}

fn import_preview_item(root: &Path, file: &Path, folder: bool) -> ImportPreviewItem {
    let relative = file
        .strip_prefix(root)
        .unwrap_or(file)
        .to_string_lossy()
        .replace('\\', "/");
    let (category, category_warning) = import_category(root, file, folder);
    let content = match fs::read_to_string(file) {
        Ok(value) => value,
        Err(error) => {
            return ImportPreviewItem {
                source_path: file.to_string_lossy().to_string(),
                relative_path: relative,
                title: file
                    .file_stem()
                    .and_then(|value| value.to_str())
                    .unwrap_or("无法读取")
                    .to_string(),
                category,
                image_count: 0,
                warnings: category_warning.into_iter().collect(),
                error: Some(format!("无法按 UTF-8 读取：{error}")),
            }
        }
    };
    let (title, body) = markdown_title_and_content(file, &content);
    let mut warnings = category_warning.into_iter().collect::<Vec<_>>();
    let mut image_count = 0usize;
    for reference in markdown_image_references(&body) {
        match resolve_import_image(&reference.value, file.parent().unwrap_or(root), root) {
            Ok(_) => image_count += 1,
            Err(warning) if !warnings.contains(&warning) => warnings.push(warning),
            Err(_) => {}
        }
    }
    ImportPreviewItem {
        source_path: file.to_string_lossy().to_string(),
        relative_path: relative,
        title,
        category,
        image_count,
        warnings,
        error: None,
    }
}

fn preview_markdown_import_at(source: &Path) -> Result<ImportPreview, String> {
    let (root, folder, files) = import_source_files(source)?;
    let items = files
        .iter()
        .map(|file| import_preview_item(&root, file, folder))
        .collect::<Vec<_>>();
    let note_count = items.iter().filter(|item| item.error.is_none()).count();
    let skipped_count = items.len().saturating_sub(note_count);
    let image_count = items.iter().map(|item| item.image_count).sum();
    let warning_count = items.iter().map(|item| item.warnings.len()).sum();
    let default_notebook = if folder {
        root.file_name()
            .and_then(|value| value.to_str())
            .map(|value| safe_segment(value, "导入笔记"))
            .unwrap_or_else(|| "导入笔记".to_string())
    } else {
        "默认笔记本".to_string()
    };
    Ok(ImportPreview {
        source_path: source.to_string_lossy().to_string(),
        source_kind: if folder { "folder" } else { "file" }.to_string(),
        default_notebook,
        note_count,
        image_count,
        skipped_count,
        warning_count,
        items,
    })
}

fn rewrite_import_images(
    library: &Path,
    note_id: &str,
    content: &str,
    source_file: &Path,
    scope_root: &Path,
) -> (String, usize, Vec<String>) {
    let references = markdown_image_references(content);
    if references.is_empty() {
        return (content.to_string(), 0, Vec::new());
    }
    let mut rewritten = String::with_capacity(content.len());
    let mut cursor = 0usize;
    let mut copied = 0usize;
    let mut warnings = Vec::new();
    let mut imported = HashMap::<PathBuf, String>::new();
    for reference in references {
        rewritten.push_str(&content[cursor..reference.path_range.start]);
        let replacement = match resolve_import_image(
            &reference.value,
            source_file.parent().unwrap_or(scope_root),
            scope_root,
        ) {
            Ok(source) => {
                if let Some(existing) = imported.get(&source) {
                    Some(existing.clone())
                } else {
                    match attach_note_image_at(library, note_id, &source) {
                        Ok(attachment) => {
                            copied += 1;
                            imported.insert(source, attachment.markdown_path.clone());
                            Some(attachment.markdown_path)
                        }
                        Err(error) => {
                            warnings.push(format!("图片复制失败，已保留原始引用：{error}"));
                            None
                        }
                    }
                }
            }
            Err(warning) => {
                if !warnings.contains(&warning) {
                    warnings.push(warning);
                }
                None
            }
        };
        rewritten.push_str(replacement.as_deref().unwrap_or(&reference.value));
        cursor = reference.path_range.end;
    }
    rewritten.push_str(&content[cursor..]);
    (rewritten, copied, warnings)
}

fn rollback_imported_note(library: &Path, note: &NoteDocument) {
    if let Ok(connection) = open_database(library) {
        let _ = connection.execute("DELETE FROM notes WHERE id = ?1", [&note.summary.id]);
    }
    if let Some(directory) = Path::new(&note.summary.relative_path).parent() {
        let _ = fs::remove_dir_all(library.join(directory));
    }
}

fn import_markdown_at(library: &Path, input: ImportMarkdownInput) -> Result<ImportReport, String> {
    let source = PathBuf::from(&input.source_path);
    let (root, folder, files) = import_source_files(&source)?;
    let notebook = organization_name(&input.notebook, "笔记本")?;
    let single_category = if folder {
        None
    } else {
        Some(organization_name(
            input.category.as_deref().unwrap_or("未分类"),
            "分类",
        )?)
    };
    let mut report = ImportReport {
        success_count: 0,
        skipped_count: 0,
        failure_count: 0,
        warning_count: 0,
        imported_note_ids: Vec::new(),
        entries: Vec::new(),
    };
    for file in files {
        let relative = file
            .strip_prefix(&root)
            .unwrap_or(&file)
            .to_string_lossy()
            .replace('\\', "/");
        let source_content = match fs::read_to_string(&file) {
            Ok(value) => value,
            Err(error) => {
                report.skipped_count += 1;
                report.entries.push(ImportReportEntry {
                    source_path: relative,
                    title: file
                        .file_stem()
                        .and_then(|value| value.to_str())
                        .unwrap_or("无法读取")
                        .to_string(),
                    status: "skipped".to_string(),
                    message: format!("无法按 UTF-8 读取：{error}"),
                });
                continue;
            }
        };
        let (title, content) = markdown_title_and_content(&file, &source_content);
        let category = single_category
            .clone()
            .unwrap_or_else(|| import_category(&root, &file, true).0);
        let created = match create_note_at(
            library,
            CreateNoteInput {
                title: Some(title.clone()),
                notebook: Some(notebook.clone()),
                category: Some(category),
                content: Some(content.clone()),
            },
        ) {
            Ok(value) => value,
            Err(error) => {
                report.failure_count += 1;
                report.entries.push(ImportReportEntry {
                    source_path: relative,
                    title,
                    status: "failed".to_string(),
                    message: error,
                });
                continue;
            }
        };
        let (rewritten, copied, warnings) =
            rewrite_import_images(library, &created.summary.id, &content, &file, &root);
        if rewritten != content {
            if let Err(error) = save_note_at(
                library,
                SaveNoteInput {
                    id: created.summary.id.clone(),
                    title: title.clone(),
                    content: rewritten,
                    tags: Vec::new(),
                },
            ) {
                rollback_imported_note(library, &created);
                report.failure_count += 1;
                report.entries.push(ImportReportEntry {
                    source_path: relative,
                    title,
                    status: "failed".to_string(),
                    message: format!("保存重写后的图片引用失败，已回滚：{error}"),
                });
                continue;
            }
        }
        report.success_count += 1;
        report.warning_count += warnings.len();
        report.imported_note_ids.push(created.summary.id);
        let message = if warnings.is_empty() {
            format!("导入成功，复制 {copied} 张图片")
        } else {
            format!("导入成功，复制 {copied} 张图片；{}", warnings.join("；"))
        };
        report.entries.push(ImportReportEntry {
            source_path: relative,
            title,
            status: if warnings.is_empty() {
                "success"
            } else {
                "warning"
            }
            .to_string(),
            message,
        });
    }
    Ok(report)
}

fn collect_backup_files(
    root: &Path,
    current: &Path,
    files: &mut Vec<(PathBuf, String)>,
) -> Result<(), String> {
    let mut entries = fs::read_dir(current)
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    entries.sort_by_key(|entry| entry.file_name().to_string_lossy().to_lowercase());
    for entry in entries {
        let path = entry.path();
        let metadata = fs::symlink_metadata(&path).map_err(message)?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if metadata.file_type().is_symlink() {
            continue;
        }
        if metadata.is_dir() {
            collect_backup_files(root, &path, files)?;
            continue;
        }
        if !metadata.is_file() {
            continue;
        }
        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        if extension.eq_ignore_ascii_case("tmp") || extension.eq_ignore_ascii_case("bak") {
            continue;
        }
        let relative = path
            .strip_prefix(root)
            .map_err(message)?
            .to_string_lossy()
            .replace('\\', "/");
        files.push((path, relative));
    }
    Ok(())
}

fn collect_backup_payload(library: &Path, include_music: bool) -> Result<BackupPayload, String> {
    let mut files = Vec::<(PathBuf, String)>::new();
    let mut area_counts = BTreeMap::<String, usize>::new();
    for area in [
        "notes",
        "galgames",
        "templates",
        "themes",
        "config",
        "bookmarks",
    ] {
        let directory = library.join(area);
        let before = files.len();
        if directory.is_dir() {
            collect_backup_files(library, &directory, &mut files)?;
        }
        area_counts.insert(area.to_string(), files.len() - before);
    }
    let trash_notes = library.join("trash").join("notes");
    let before_trash = files.len();
    if trash_notes.is_dir() {
        collect_backup_files(library, &trash_notes, &mut files)?;
    }
    let trash_galgames = library.join("trash").join("galgames");
    if trash_galgames.is_dir() {
        collect_backup_files(library, &trash_galgames, &mut files)?;
    }
    let trash_resources = library.join("trash").join("resources");
    if trash_resources.is_dir() {
        collect_backup_files(library, &trash_resources, &mut files)?;
    }
    if include_music {
        let trash_music = library.join("trash").join("music");
        if trash_music.is_dir() {
            collect_backup_files(library, &trash_music, &mut files)?;
        }
    }
    area_counts.insert("trash".to_string(), files.len() - before_trash);
    let before_music = files.len();
    if include_music {
        let music = library.join("music");
        if music.is_dir() {
            collect_backup_files(library, &music, &mut files)?;
        }
    }
    area_counts.insert("music".to_string(), files.len() - before_music);
    Ok(BackupPayload { files, area_counts })
}

fn estimate_backup_at(library: &Path, include_music: bool) -> Result<BackupEstimate, String> {
    let files = collect_backup_payload(library, include_music)?.files;
    let music_source_files = if include_music {
        files.clone()
    } else {
        collect_backup_payload(library, true)?.files
    };
    let mut size_bytes = fs::metadata(database_path(library)).map_err(message)?.len();
    for (path, _) in &files {
        let size = fs::metadata(path).map_err(message)?.len();
        size_bytes = size_bytes
            .checked_add(size)
            .ok_or_else(|| "备份预计大小溢出".to_string())?;
    }
    let music_files = music_source_files
        .iter()
        .filter(|(_, relative)| {
            relative.starts_with("music/") || relative.starts_with("trash/music/")
        })
        .collect::<Vec<_>>();
    let music_file_count = music_files.len();
    let music_size_bytes = music_files.iter().try_fold(0u64, |total, (path, _)| {
        total
            .checked_add(fs::metadata(path).map_err(message)?.len())
            .ok_or_else(|| "音乐预计大小溢出".to_string())
    })?;
    Ok(BackupEstimate {
        include_music,
        file_count: files.len() + 2,
        size_bytes,
        music_file_count,
        music_size_bytes,
    })
}

fn export_backup_at(
    library: &Path,
    destination: &Path,
    include_music: bool,
) -> Result<BackupReport, String> {
    if !destination.is_dir() {
        return Err("请选择一个存在的备份保存文件夹".to_string());
    }
    let timestamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let mut file_name = format!("PretendsNote-backup-{timestamp}.zip");
    if destination.join(&file_name).exists() {
        file_name = format!(
            "PretendsNote-backup-{timestamp}-{}.zip",
            &Uuid::new_v4().to_string()[..8]
        );
    }
    let target = destination.join(file_name);
    let temporary = destination.join(format!(".pretends-note-backup-{}.tmp", Uuid::new_v4()));
    let snapshot = library
        .join("backups")
        .join(format!(".export-snapshot-{}.db", Uuid::new_v4()));
    let connection = open_database(library)?;
    connection
        .execute("VACUUM INTO ?1", [snapshot.to_string_lossy().as_ref()])
        .map_err(message)?;
    drop(connection);
    if !include_music {
        let snapshot_connection = Connection::open(&snapshot).map_err(message)?;
        snapshot_connection
            .execute_batch(
                "PRAGMA foreign_keys = ON;
                 DELETE FROM music_playlist_tracks;
                 DELETE FROM music_playlists;
                 DELETE FROM music_tracks;
                 VACUUM;",
            )
            .map_err(message)?;
    }

    let result = (|| -> Result<BackupReport, String> {
        let BackupPayload {
            mut files,
            mut area_counts,
        } = collect_backup_payload(library, include_music)?;
        files.push((snapshot.clone(), "database/pretend-note.db".to_string()));
        area_counts.insert("database".to_string(), 1);
        let manifest = serde_json::to_vec_pretty(&serde_json::json!({
            "formatVersion": 1,
            "application": "Pretend's Note",
            "applicationVersion": env!("CARGO_PKG_VERSION"),
            "createdAt": chrono::Local::now().to_rfc3339(),
            "libraryName": library.file_name().and_then(|value| value.to_str()).unwrap_or(LIBRARY_NAME),
            "fileCount": files.len() + 1,
            "areas": area_counts,
            "musicIncluded": include_music,
        }))
        .map_err(message)?;
        let output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(message)?;
        let mut archive = ZipWriter::new(output);
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .large_file(true);
        archive
            .start_file("manifest.json", options)
            .map_err(message)?;
        archive.write_all(&manifest).map_err(message)?;
        for (path, relative) in &files {
            archive.start_file(relative, options).map_err(message)?;
            let mut input = fs::File::open(path).map_err(message)?;
            std::io::copy(&mut input, &mut archive).map_err(message)?;
        }
        let output = archive.finish().map_err(message)?;
        output.sync_all().map_err(message)?;
        let verification = fs::File::open(&temporary).map_err(message)?;
        let mut verification = ZipArchive::new(verification).map_err(message)?;
        verification.by_name("manifest.json").map_err(message)?;
        if verification.len() != files.len() + 1 {
            return Err("备份校验失败：ZIP 文件数量不一致".to_string());
        }
        drop(verification);
        fs::rename(&temporary, &target).map_err(message)?;
        let size_bytes = fs::metadata(&target).map_err(message)?.len();
        Ok(BackupReport {
            path: target.to_string_lossy().to_string(),
            file_count: files.len() + 1,
            size_bytes,
            area_counts,
            music_included: include_music,
        })
    })();
    let _ = fs::remove_file(&snapshot);
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

fn checked_backup_entry_path(name: &str) -> Result<PathBuf, String> {
    if name.contains('\\') {
        return Err(format!("备份包含非标准路径分隔符：{name}"));
    }
    let path = Path::new(name);
    if path.is_absolute()
        || path.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err(format!("备份包含不安全路径：{name}"));
    }
    let first = path
        .components()
        .next()
        .and_then(|component| match component {
            Component::Normal(value) => value.to_str(),
            _ => None,
        })
        .ok_or_else(|| "备份包含空路径".to_string())?;
    if name != "manifest.json"
        && !matches!(
            first,
            "notes"
                | "galgames"
                | "templates"
                | "themes"
                | "config"
                | "trash"
                | "database"
                | "music"
                | "bookmarks"
        )
    {
        return Err(format!("备份包含未知顶层区域：{first}"));
    }
    if first == "database"
        && name.trim_end_matches('/') != "database"
        && name != "database/pretend-note.db"
    {
        return Err(format!("备份数据库区域包含未知文件：{name}"));
    }
    Ok(path.to_path_buf())
}

fn inspect_backup_at(path: &Path) -> Result<BackupInspection, String> {
    const MAX_ENTRIES: usize = 200_000;
    const MAX_UNCOMPRESSED_BYTES: u64 = 50 * 1024 * 1024 * 1024;
    if !path.is_file()
        || !path
            .extension()
            .and_then(|value| value.to_str())
            .is_some_and(|value| value.eq_ignore_ascii_case("zip"))
    {
        return Err("请选择 Pretend's Note 导出的 ZIP 备份".to_string());
    }
    let source = fs::File::open(path).map_err(message)?;
    let mut archive = ZipArchive::new(source).map_err(|error| format!("ZIP 无法读取：{error}"))?;
    if archive.is_empty() || archive.len() > MAX_ENTRIES {
        return Err("备份文件数量异常，已停止检查".to_string());
    }
    let mut seen = HashSet::new();
    let mut total = 0u64;
    let mut has_database = false;
    let mut has_music_files = false;
    for index in 0..archive.len() {
        let entry = archive.by_index(index).map_err(message)?;
        let name = entry.name().to_string();
        checked_backup_entry_path(&name)?;
        let normalized = name.trim_end_matches('/').to_lowercase();
        if !seen.insert(normalized) {
            return Err(format!("备份包含重复路径：{name}"));
        }
        if entry
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err(format!("备份包含不允许的符号链接：{name}"));
        }
        total = total
            .checked_add(entry.size())
            .ok_or_else(|| "备份声明大小溢出".to_string())?;
        if total > MAX_UNCOMPRESSED_BYTES {
            return Err("备份解压后超过 50 GB 安全限制".to_string());
        }
        if name == "database/pretend-note.db" && !entry.is_dir() {
            has_database = true;
        }
        if !entry.is_dir() && (name.starts_with("music/") || name.starts_with("trash/music/")) {
            has_music_files = true;
        }
    }
    if !has_database {
        return Err("备份缺少 database/pretend-note.db".to_string());
    }
    let archive_len = archive.len();
    let mut manifest_file = archive
        .by_name("manifest.json")
        .map_err(|_| "备份缺少 manifest.json".to_string())?;
    let mut manifest_content = String::new();
    manifest_file
        .read_to_string(&mut manifest_content)
        .map_err(message)?;
    drop(manifest_file);
    if manifest_content.len() > 1024 * 1024 {
        return Err("备份清单大小异常".to_string());
    }
    let manifest: serde_json::Value = serde_json::from_str(&manifest_content)
        .map_err(|error| format!("备份清单格式无效：{error}"))?;
    let format_version = manifest
        .get("formatVersion")
        .and_then(serde_json::Value::as_u64)
        .ok_or_else(|| "备份清单缺少格式版本".to_string())?;
    if format_version != 1 {
        return Err(format!("暂不支持备份格式 v{format_version}"));
    }
    if manifest
        .get("application")
        .and_then(serde_json::Value::as_str)
        != Some("Pretend's Note")
    {
        return Err("该 ZIP 不是 Pretend's Note 完整备份".to_string());
    }
    let manifest_count = manifest
        .get("fileCount")
        .and_then(serde_json::Value::as_u64)
        .ok_or_else(|| "备份清单缺少文件数量".to_string())? as usize;
    if manifest_count != archive_len {
        return Err("备份文件数量与清单不一致，文件可能不完整".to_string());
    }
    let music_included = manifest
        .get("musicIncluded")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    if has_music_files && !music_included {
        return Err("备份清单声明不包含音乐，但 ZIP 中存在音乐文件".to_string());
    }
    let area_counts = manifest
        .get("areas")
        .and_then(serde_json::Value::as_object)
        .map(|areas| {
            areas
                .iter()
                .filter_map(|(name, value)| {
                    value.as_u64().map(|count| (name.clone(), count as usize))
                })
                .collect::<BTreeMap<_, _>>()
        })
        .unwrap_or_default();
    Ok(BackupInspection {
        path: path.to_string_lossy().to_string(),
        format_version,
        application_version: manifest
            .get("applicationVersion")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("未知")
            .to_string(),
        created_at: manifest
            .get("createdAt")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("未知")
            .to_string(),
        file_count: archive_len,
        uncompressed_bytes: total,
        area_counts,
        music_included,
    })
}

fn restored_directory_name(destination: &Path) -> PathBuf {
    let timestamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let initial = destination.join(format!("PretendsNoteLibrary-Restored-{timestamp}"));
    if !initial.exists() {
        initial
    } else {
        destination.join(format!(
            "PretendsNoteLibrary-Restored-{timestamp}-{}",
            &Uuid::new_v4().to_string()[..8]
        ))
    }
}

fn validate_restored_music_files(library: &Path, connection: &Connection) -> Result<(), String> {
    let mut statement = connection
        .prepare("SELECT id,audio_relative_path,lyrics_relative_path,deleted_at FROM music_tracks")
        .map_err(message)?;
    let tracks = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<i64>>(3)?,
            ))
        })
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    for (id, audio_relative, lyrics_relative, deleted_at) in tracks {
        let prefix = format!("music/tracks/{id}/");
        let audio_normalized = audio_relative.replace('\\', "/");
        if !audio_normalized.starts_with(&prefix) {
            return Err(format!("音乐备份包含无效歌曲路径：{audio_relative}"));
        }
        let directory = if deleted_at.is_some() {
            trash_music_directory(library, &id)?
        } else {
            music_track_directory(library, &id)?
        };
        let audio_name = Path::new(&audio_relative)
            .file_name()
            .ok_or_else(|| format!("歌曲 {id} 缺少音频文件名"))?;
        if !directory.join(audio_name).is_file() {
            return Err(format!("音乐备份缺少歌曲 {id} 的音频文件"));
        }
        if !directory.join("track.json").is_file() {
            return Err(format!("音乐备份缺少歌曲 {id} 的元数据"));
        }
        if let Some(lyrics_relative) = lyrics_relative {
            let lyrics_normalized = lyrics_relative.replace('\\', "/");
            if !lyrics_normalized.starts_with(&prefix) {
                return Err(format!("音乐备份包含无效歌词路径：{lyrics_relative}"));
            }
            let lyrics_name = Path::new(&lyrics_relative)
                .file_name()
                .ok_or_else(|| format!("歌曲 {id} 缺少歌词文件名"))?;
            if !directory.join(lyrics_name).is_file() {
                return Err(format!("音乐备份缺少歌曲 {id} 的歌词文件"));
            }
        }
    }
    Ok(())
}

fn extract_backup_to_new_library(
    current_library: &Path,
    backup: &Path,
    destination: &Path,
) -> Result<(PathBuf, BackupInspection), String> {
    let inspection = inspect_backup_at(backup)?;
    if !destination.is_dir() {
        return Err("请选择一个存在的恢复父目录".to_string());
    }
    let destination = destination.canonicalize().map_err(message)?;
    let current_root = current_library.canonicalize().map_err(message)?;
    if destination.starts_with(&current_root) {
        return Err("恢复位置不能位于当前资料库内部".to_string());
    }
    let final_directory = restored_directory_name(&destination);
    let temporary = destination.join(format!(".pretends-note-restore-{}.tmp", Uuid::new_v4()));
    fs::create_dir(&temporary).map_err(message)?;

    let extraction = (|| -> Result<(), String> {
        let source = fs::File::open(backup).map_err(message)?;
        let mut archive = ZipArchive::new(source).map_err(message)?;
        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).map_err(message)?;
            let relative = checked_backup_entry_path(entry.name())?;
            if entry
                .unix_mode()
                .is_some_and(|mode| mode & 0o170000 == 0o120000)
            {
                return Err(format!("备份包含不允许的符号链接：{}", entry.name()));
            }
            let target = temporary.join(relative);
            if entry.is_dir() {
                fs::create_dir_all(&target).map_err(message)?;
                continue;
            }
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(message)?;
            }
            let mut output = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&target)
                .map_err(message)?;
            std::io::copy(&mut entry, &mut output).map_err(message)?;
            output.flush().map_err(message)?;
        }
        for directory in [
            "notes",
            "galgames",
            "templates",
            "themes",
            "backups",
            "trash",
            "database",
            "config",
            "music/tracks",
            "trash/music",
        ] {
            fs::create_dir_all(temporary.join(directory)).map_err(message)?;
        }
        if !database_path(&temporary).is_file() {
            return Err("恢复内容缺少数据库".to_string());
        }
        let connection = open_database(&temporary)?;
        connection
            .query_row("PRAGMA integrity_check", [], |row| row.get::<_, String>(0))
            .map_err(message)
            .and_then(|result| {
                if result == "ok" {
                    Ok(())
                } else {
                    Err(format!("恢复数据库完整性检查失败：{result}"))
                }
            })?;
        validate_restored_music_files(&temporary, &connection)?;
        drop(connection);
        fs::rename(&temporary, &final_directory).map_err(message)?;
        Ok(())
    })();

    if let Err(error) = extraction {
        if temporary.exists() {
            let _ = fs::remove_dir_all(&temporary);
        }
        if final_directory.exists() {
            let _ = fs::remove_dir_all(&final_directory);
        }
        return Err(error);
    }
    Ok((final_directory, inspection))
}

fn restore_backup_at(
    app: &tauri::AppHandle,
    current_library: &Path,
    input: RestoreBackupInput,
) -> Result<RestoreBackupReport, String> {
    let (final_directory, inspection) = extract_backup_to_new_library(
        current_library,
        Path::new(&input.backup_path),
        Path::new(&input.destination_path),
    )?;
    let switched = allow_library_assets(app, &final_directory).and_then(|_| {
        write_app_settings(
            app,
            &AppSettings {
                library_path: Some(final_directory.to_string_lossy().to_string()),
            },
        )
    });
    if let Err(error) = switched {
        let _ = fs::remove_dir_all(&final_directory);
        return Err(format!("备份已验证，但切换资料库失败：{error}"));
    }
    Ok(RestoreBackupReport {
        library_path: final_directory.to_string_lossy().to_string(),
        file_count: inspection.file_count,
    })
}

fn supported_audio(path: &Path) -> Result<bool, String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !matches!(extension.as_str(), "mp3" | "flac" | "m4a" | "ogg" | "wav") {
        return Ok(false);
    }
    let mut file = fs::File::open(path).map_err(message)?;
    let mut head = [0u8; 16];
    let count = file.read(&mut head).map_err(message)?;
    let valid = match extension.as_str() {
        "mp3" => {
            count >= 3 && (&head[..3] == b"ID3" || (head[0] == 0xff && head[1] & 0xe0 == 0xe0))
        }
        "flac" => count >= 4 && &head[..4] == b"fLaC",
        "ogg" => count >= 4 && &head[..4] == b"OggS",
        "wav" => count >= 12 && &head[..4] == b"RIFF" && &head[8..12] == b"WAVE",
        "m4a" => count >= 12 && &head[4..8] == b"ftyp",
        _ => false,
    };
    Ok(valid)
}

fn music_file_hash(path: &Path) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(message)?;
    let mut hasher = DefaultHasher::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = file.read(&mut buffer).map_err(message)?;
        if count == 0 {
            break;
        }
        hasher.write(&buffer[..count]);
    }
    Ok(format!("{:016x}", hasher.finish()))
}

fn decode_id3_text(bytes: &[u8]) -> String {
    if bytes.is_empty() {
        return String::new();
    }
    let encoding = bytes[0];
    let value = &bytes[1..];
    let text = match encoding {
        1 if value.len() >= 2 => {
            let little = value.starts_with(&[0xff, 0xfe]);
            let start = if value.starts_with(&[0xff, 0xfe]) || value.starts_with(&[0xfe, 0xff]) {
                2
            } else {
                0
            };
            let units: Vec<u16> = value[start..]
                .chunks_exact(2)
                .map(|chunk| {
                    if little {
                        u16::from_le_bytes([chunk[0], chunk[1]])
                    } else {
                        u16::from_be_bytes([chunk[0], chunk[1]])
                    }
                })
                .collect();
            String::from_utf16_lossy(&units)
        }
        2 => {
            let units: Vec<u16> = value
                .chunks_exact(2)
                .map(|chunk| u16::from_be_bytes([chunk[0], chunk[1]]))
                .collect();
            String::from_utf16_lossy(&units)
        }
        3 => String::from_utf8_lossy(value).into_owned(),
        _ => value.iter().map(|byte| char::from(*byte)).collect(),
    };
    text.trim_matches('\0').trim().to_string()
}

fn id3_synchsafe(bytes: &[u8]) -> usize {
    bytes.iter().fold(0usize, |value, byte| {
        (value << 7) | usize::from(byte & 0x7f)
    })
}

type Mp3Metadata = (
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
);

fn read_mp3_metadata(path: &Path) -> Result<Mp3Metadata, String> {
    let mut file = fs::File::open(path).map_err(message)?;
    let mut header = [0u8; 10];
    if file.read_exact(&mut header).is_err() || &header[..3] != b"ID3" {
        return Ok((None, None, None, None));
    }
    let version = header[3];
    if !matches!(version, 3 | 4) {
        return Ok((None, None, None, None));
    }
    let size = id3_synchsafe(&header[6..10]).min(16 * 1024 * 1024);
    let mut tag = vec![0u8; size];
    file.read_exact(&mut tag).map_err(message)?;
    let mut title = None;
    let mut artist = None;
    let mut album = None;
    let mut lyrics = None;
    let mut offset = 0usize;
    while offset + 10 <= tag.len() {
        let id = String::from_utf8_lossy(&tag[offset..offset + 4]).to_string();
        if !id
            .bytes()
            .all(|byte| byte.is_ascii_uppercase() || byte.is_ascii_digit())
        {
            break;
        }
        let frame_size = if version == 4 {
            id3_synchsafe(&tag[offset + 4..offset + 8])
        } else {
            u32::from_be_bytes(tag[offset + 4..offset + 8].try_into().unwrap_or([0; 4])) as usize
        };
        offset += 10;
        if frame_size == 0 || offset + frame_size > tag.len() {
            break;
        }
        let data = &tag[offset..offset + frame_size];
        match id.as_str() {
            "TIT2" => title = Some(decode_id3_text(data)),
            "TPE1" => artist = Some(decode_id3_text(data)),
            "TALB" => album = Some(decode_id3_text(data)),
            "USLT" if data.len() > 4 => {
                let encoding = data[0];
                let content = if encoding == 0 || encoding == 3 {
                    let rest = &data[4..];
                    let description_end = rest
                        .iter()
                        .position(|byte| *byte == 0)
                        .map(|value| value + 1)
                        .unwrap_or(0);
                    let mut payload = vec![encoding];
                    payload.extend_from_slice(&rest[description_end..]);
                    decode_id3_text(&payload)
                } else {
                    String::new()
                };
                if !content.is_empty() {
                    lyrics = Some(content);
                }
            }
            _ => {}
        }
        offset += frame_size;
    }
    Ok((
        title.filter(|v| !v.is_empty()),
        artist.filter(|v| !v.is_empty()),
        album.filter(|v| !v.is_empty()),
        lyrics,
    ))
}

fn infer_music_name(path: &Path) -> (String, String) {
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("未命名歌曲")
        .trim();
    if let Some((title, artist)) = stem.rsplit_once(" - ") {
        if !title.trim().is_empty() && !artist.trim().is_empty() {
            return (title.trim().to_string(), artist.trim().to_string());
        }
    }
    (stem.to_string(), "未知歌手".to_string())
}

fn read_lyrics_file(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(message)?;
    if bytes.len() > 2 * 1024 * 1024 {
        return Err("LRC 歌词文件不能超过 2 MB".to_string());
    }
    String::from_utf8(bytes).map_err(|_| "LRC 歌词必须使用 UTF-8 编码".to_string())
}

fn copy_music_file(source: &Path, destination: &Path) -> Result<(), String> {
    let parent = destination
        .parent()
        .ok_or_else(|| "音乐目标路径无效".to_string())?;
    fs::create_dir_all(parent).map_err(message)?;
    let temporary = parent.join(format!(".{}.tmp", Uuid::new_v4()));
    let result = (|| -> Result<(), String> {
        let mut input = fs::File::open(source).map_err(message)?;
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(message)?;
        std::io::copy(&mut input, &mut output).map_err(message)?;
        output.flush().map_err(message)?;
        fs::rename(&temporary, destination).map_err(message)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

fn music_track_from_row(
    library: &Path,
    row: (
        String,
        String,
        String,
        String,
        String,
        Option<String>,
        i64,
        Option<i64>,
    ),
) -> MusicTrack {
    let lyrics = row
        .5
        .as_ref()
        .and_then(|relative| fs::read_to_string(library.join(relative)).ok());
    MusicTrack {
        id: row.0,
        title: row.1,
        artist: row.2,
        album: row.3,
        audio_path: library.join(row.4).to_string_lossy().to_string(),
        lyrics,
        created_at: row.6,
        last_played_at: row.7,
    }
}

fn list_music_tracks_at(library: &Path) -> Result<Vec<MusicTrack>, String> {
    let connection = open_database(library)?;
    let mut statement = connection.prepare(
        "SELECT id, title, artist, album, audio_relative_path, lyrics_relative_path, created_at, last_played_at
         FROM music_tracks WHERE deleted_at IS NULL ORDER BY created_at DESC, id",
    ).map_err(message)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
                row.get(7)?,
            ))
        })
        .map_err(message)?;
    let stored = rows.collect::<Result<Vec<_>, _>>().map_err(message)?;
    Ok(stored
        .into_iter()
        .map(|row| music_track_from_row(library, row))
        .collect())
}

fn get_active_music_track_at(library: &Path, id: &str) -> Result<MusicTrack, String> {
    list_music_tracks_at(library)?
        .into_iter()
        .find(|track| track.id == id)
        .ok_or_else(|| "歌曲不存在或已经进入回收站".to_string())
}

fn music_track_directory(library: &Path, id: &str) -> Result<PathBuf, String> {
    Uuid::parse_str(id).map_err(|_| "歌曲标识无效".to_string())?;
    Ok(library.join("music").join("tracks").join(id))
}

fn trash_music_directory(library: &Path, id: &str) -> Result<PathBuf, String> {
    Uuid::parse_str(id).map_err(|_| "歌曲标识无效".to_string())?;
    Ok(library.join("trash").join("music").join(id))
}

fn write_music_manifest(
    directory: &Path,
    id: &str,
    title: &str,
    artist: &str,
    album: &str,
    audio_relative_path: &str,
    lyrics_relative_path: Option<&str>,
) -> Result<(), String> {
    let value = serde_json::json!({
        "version": 1,
        "id": id,
        "title": title,
        "artist": artist,
        "album": album,
        "audio": audio_relative_path,
        "lyrics": lyrics_relative_path,
    });
    atomic_write(
        &directory.join("track.json"),
        serde_json::to_string_pretty(&value)
            .map_err(message)?
            .as_bytes(),
    )
}

fn update_music_metadata_at(
    library: &Path,
    input: UpdateMusicMetadataInput,
) -> Result<MusicTrack, String> {
    let title: String = input.title.trim().chars().take(160).collect();
    let artist: String = input.artist.trim().chars().take(160).collect();
    let album: String = input.album.trim().chars().take(160).collect();
    if title.is_empty() {
        return Err("歌曲名称不能为空".to_string());
    }
    let connection = open_database(library)?;
    let (audio, lyrics, old_title, old_artist, old_album): (
        String,
        Option<String>,
        String,
        String,
        String,
    ) = connection
        .query_row(
            "SELECT audio_relative_path,lyrics_relative_path,title,artist,album
             FROM music_tracks WHERE id=?1 AND deleted_at IS NULL",
            [&input.id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .map_err(|_| "歌曲不存在或已经进入回收站".to_string())?;
    let directory = music_track_directory(library, &input.id)?;
    write_music_manifest(
        &directory,
        &input.id,
        &title,
        &artist,
        &album,
        &audio,
        lyrics.as_deref(),
    )?;
    if let Err(error) = connection.execute(
        "UPDATE music_tracks SET title=?2,artist=?3,album=?4,updated_at=?5
         WHERE id=?1 AND deleted_at IS NULL",
        params![input.id, title, artist, album, now_millis()?],
    ) {
        let _ = write_music_manifest(
            &directory,
            &input.id,
            &old_title,
            &old_artist,
            &old_album,
            &audio,
            lyrics.as_deref(),
        );
        return Err(message(error));
    }
    get_active_music_track_at(library, &input.id)
}

fn clear_music_lyrics_at(library: &Path, track_id: &str) -> Result<MusicTrack, String> {
    let connection = open_database(library)?;
    let (title, artist, album, audio, lyrics): (String, String, String, String, Option<String>) =
        connection
            .query_row(
                "SELECT title,artist,album,audio_relative_path,lyrics_relative_path
             FROM music_tracks WHERE id=?1 AND deleted_at IS NULL",
                [track_id],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .map_err(|_| "歌曲不存在或已经进入回收站".to_string())?;
    let Some(relative_lyrics) = lyrics else {
        return get_active_music_track_at(library, track_id);
    };
    let directory = music_track_directory(library, track_id)?;
    let source = library.join(&relative_lyrics);
    let staging = directory.join(format!(".lyrics-removing-{}", Uuid::new_v4()));
    if source.exists() {
        fs::rename(&source, &staging).map_err(message)?;
    }
    if let Err(error) =
        write_music_manifest(&directory, track_id, &title, &artist, &album, &audio, None)
    {
        if staging.exists() {
            let _ = fs::rename(&staging, &source);
        }
        return Err(error);
    }
    if let Err(error) = connection.execute(
        "UPDATE music_tracks SET lyrics_relative_path=NULL,updated_at=?2
         WHERE id=?1 AND deleted_at IS NULL",
        params![track_id, now_millis()?],
    ) {
        let _ = write_music_manifest(
            &directory,
            track_id,
            &title,
            &artist,
            &album,
            &audio,
            Some(&relative_lyrics),
        );
        if staging.exists() {
            let _ = fs::rename(&staging, &source);
        }
        return Err(message(error));
    }
    if staging.exists() {
        fs::remove_file(staging).map_err(message)?;
    }
    get_active_music_track_at(library, track_id)
}

fn move_music_to_trash_at(library: &Path, track_id: &str) -> Result<(), String> {
    let source = music_track_directory(library, track_id)?;
    let destination = trash_music_directory(library, track_id)?;
    if !source.is_dir() {
        return Err("歌曲文件目录不存在，未执行删除".to_string());
    }
    if destination.exists() {
        return Err("回收站中已经存在同一歌曲目录".to_string());
    }
    fs::create_dir_all(
        destination
            .parent()
            .ok_or_else(|| "音乐回收站目录无效".to_string())?,
    )
    .map_err(message)?;
    fs::rename(&source, &destination).map_err(message)?;
    let mut connection = open_database(library)?;
    let result = (|| -> Result<(), String> {
        let transaction = connection.transaction().map_err(message)?;
        let changed = transaction
            .execute(
                "UPDATE music_tracks SET deleted_at=?2,updated_at=?2
                 WHERE id=?1 AND deleted_at IS NULL",
                params![track_id, now_millis()?],
            )
            .map_err(message)?;
        if changed != 1 {
            return Err("歌曲不存在或已经进入回收站".to_string());
        }
        transaction
            .execute(
                "DELETE FROM music_playlist_tracks WHERE track_id=?1",
                [track_id],
            )
            .map_err(message)?;
        transaction.commit().map_err(message)
    })();
    if let Err(error) = result {
        if let Err(rollback) = fs::rename(&destination, &source) {
            return Err(format!(
                "歌曲索引更新失败，且目录回滚失败：{error}；{rollback}"
            ));
        }
        return Err(error);
    }
    Ok(())
}

fn list_trashed_music_at(library: &Path) -> Result<Vec<TrashedMusicTrack>, String> {
    cleanup_expired_trash_at(library)?;
    let now = now_millis()?;
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare(
            "SELECT id,title,artist,album,deleted_at FROM music_tracks
             WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC",
        )
        .map_err(message)?;
    let rows = statement
        .query_map([], |row| {
            let deleted_at: i64 = row.get(4)?;
            let elapsed = now.saturating_sub(deleted_at);
            let remaining = TRASH_RETENTION_MILLIS.saturating_sub(elapsed);
            Ok(TrashedMusicTrack {
                id: row.get(0)?,
                title: row.get(1)?,
                artist: row.get(2)?,
                album: row.get(3)?,
                deleted_at,
                days_remaining: ((remaining + 86_400_000 - 1) / 86_400_000).max(0),
            })
        })
        .map_err(message)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(message)
}

fn restore_music_at(library: &Path, track_id: &str) -> Result<MusicTrack, String> {
    let source = trash_music_directory(library, track_id)?;
    let destination = music_track_directory(library, track_id)?;
    if !source.is_dir() {
        return Err("回收站中的歌曲目录不存在，无法恢复".to_string());
    }
    if destination.exists() {
        return Err("原位置已经存在同一歌曲目录，未执行覆盖".to_string());
    }
    fs::create_dir_all(
        destination
            .parent()
            .ok_or_else(|| "歌曲目录无效".to_string())?,
    )
    .map_err(message)?;
    fs::rename(&source, &destination).map_err(message)?;
    let connection = open_database(library)?;
    let changed = connection.execute(
        "UPDATE music_tracks SET deleted_at=NULL,updated_at=?2
         WHERE id=?1 AND deleted_at IS NOT NULL",
        params![track_id, now_millis()?],
    );
    match changed {
        Ok(1) => get_active_music_track_at(library, track_id),
        Ok(_) => {
            let _ = fs::rename(&destination, &source);
            Err("歌曲不在回收站中".to_string())
        }
        Err(error) => {
            if let Err(rollback) = fs::rename(&destination, &source) {
                return Err(format!(
                    "歌曲索引恢复失败，且目录回滚失败：{error}；{rollback}"
                ));
            }
            Err(message(error))
        }
    }
}

fn permanently_delete_music_at(library: &Path, track_id: &str) -> Result<(), String> {
    let source = trash_music_directory(library, track_id)?;
    let connection = open_database(library)?;
    let exists: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM music_tracks WHERE id=?1 AND deleted_at IS NOT NULL)",
            [track_id],
            |row| row.get(0),
        )
        .map_err(message)?;
    if !exists {
        return Err("歌曲不在回收站中".to_string());
    }
    if source.exists() {
        let staging = source
            .parent()
            .ok_or_else(|| "音乐回收站目录无效".to_string())?
            .join(format!(".purging-{}", Uuid::new_v4()));
        fs::rename(&source, &staging).map_err(message)?;
        if let Err(error) = connection.execute("DELETE FROM music_tracks WHERE id=?1", [track_id]) {
            let _ = fs::rename(&staging, &source);
            return Err(message(error));
        }
        fs::remove_dir_all(&staging)
            .map_err(|error| format!("歌曲索引已删除，但临时清理目录失败：{error}"))?;
    } else {
        connection
            .execute("DELETE FROM music_tracks WHERE id=?1", [track_id])
            .map_err(message)?;
    }
    Ok(())
}

fn import_music_at(library: &Path, input: ImportMusicInput) -> Result<MusicImportReport, String> {
    if input.audio_paths.is_empty() {
        return Err("请至少选择一首歌曲".to_string());
    }
    let mut lyric_candidates: HashMap<String, Vec<PathBuf>> = HashMap::new();
    for value in &input.lyric_paths {
        let path = PathBuf::from(value);
        if path.is_file()
            && path
                .extension()
                .and_then(|v| v.to_str())
                .is_some_and(|v| v.eq_ignore_ascii_case("lrc"))
        {
            let key = path
                .file_stem()
                .and_then(|v| v.to_str())
                .unwrap_or_default()
                .to_lowercase();
            lyric_candidates.entry(key).or_default().push(path);
        }
    }
    let connection = open_database(library)?;
    let mut report = MusicImportReport {
        imported: Vec::new(),
        skipped: Vec::new(),
        warnings: Vec::new(),
    };
    let mut used_lyrics = HashSet::new();
    for value in input.audio_paths {
        let source = PathBuf::from(&value);
        let display = source
            .file_name()
            .and_then(|v| v.to_str())
            .unwrap_or(&value)
            .to_string();
        if !source.is_file() || !supported_audio(&source)? {
            report
                .skipped
                .push(format!("{display}：不是受支持或有效的音频文件"));
            continue;
        }
        let hash = music_file_hash(&source)?;
        let duplicate = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM music_tracks WHERE source_hash = ?1)",
                [&hash],
                |row| row.get::<_, bool>(0),
            )
            .map_err(message)?;
        if duplicate {
            report.skipped.push(format!("{display}：歌曲已经导入"));
            continue;
        }
        let inferred = infer_music_name(&source);
        let metadata = if source
            .extension()
            .and_then(|v| v.to_str())
            .is_some_and(|v| v.eq_ignore_ascii_case("mp3"))
        {
            read_mp3_metadata(&source)?
        } else {
            (None, None, None, None)
        };
        let title = metadata.0.unwrap_or(inferred.0);
        let artist = metadata.1.unwrap_or(inferred.1);
        let album = metadata.2.unwrap_or_default();
        let id = Uuid::new_v4().to_string();
        let extension = source
            .extension()
            .and_then(|v| v.to_str())
            .unwrap_or("mp3")
            .to_ascii_lowercase();
        let relative_audio = format!("music/tracks/{id}/audio.{extension}");
        let directory = library.join("music").join("tracks").join(&id);
        copy_music_file(&source, &library.join(&relative_audio))?;
        let stem = source
            .file_stem()
            .and_then(|v| v.to_str())
            .unwrap_or_default()
            .to_lowercase();
        let candidates = lyric_candidates.get(&stem).cloned().unwrap_or_default();
        let mut relative_lyrics = None;
        let mut lyrics_text = metadata.3;
        if candidates.len() == 1 {
            let lrc = &candidates[0];
            match read_lyrics_file(lrc) {
                Ok(text) => {
                    copy_music_file(lrc, &directory.join("lyrics.lrc"))?;
                    relative_lyrics = Some(format!("music/tracks/{id}/lyrics.lrc"));
                    lyrics_text = Some(text);
                    used_lyrics.insert(lrc.to_string_lossy().to_lowercase());
                }
                Err(error) => report
                    .warnings
                    .push(format!("{display}：同名歌词未导入，{error}")),
            }
        } else if candidates.len() > 1 {
            report
                .warnings
                .push(format!("{display}：发现多个同名 LRC，未自动选择"));
        } else if lyrics_text.is_none() {
            report
                .warnings
                .push(format!("{display}：没有找到同名 LRC 歌词"));
        }
        if relative_lyrics.is_none() {
            if let Some(text) = lyrics_text.as_ref() {
                atomic_write(&directory.join("lyrics.lrc"), text.as_bytes())?;
                relative_lyrics = Some(format!("music/tracks/{id}/lyrics.lrc"));
            }
        }
        let now = now_millis()?;
        let track_json = serde_json::json!({"version":1,"id":id,"title":title,"artist":artist,"album":album,"audio":relative_audio,"lyrics":relative_lyrics});
        atomic_write(
            &directory.join("track.json"),
            serde_json::to_string_pretty(&track_json)
                .map_err(message)?
                .as_bytes(),
        )?;
        if let Err(error) = connection.execute(
            "INSERT INTO music_tracks(id,title,artist,album,audio_relative_path,lyrics_relative_path,source_hash,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?8)",
            params![id, title, artist, album, relative_audio, relative_lyrics, hash, now],
        ) {
            let _ = fs::remove_dir_all(&directory);
            return Err(message(error));
        }
        report.imported.push(MusicTrack {
            id,
            title,
            artist,
            album,
            audio_path: library.join(relative_audio).to_string_lossy().to_string(),
            lyrics: lyrics_text,
            created_at: now,
            last_played_at: None,
        });
    }
    for candidates in lyric_candidates.values() {
        for path in candidates {
            if !used_lyrics.contains(&path.to_string_lossy().to_lowercase()) {
                report.warnings.push(format!(
                    "{}：没有匹配到同名音频",
                    path.file_name()
                        .and_then(|v| v.to_str())
                        .unwrap_or("歌词文件")
                ));
            }
        }
    }
    Ok(report)
}

fn replace_music_lyrics_at(
    library: &Path,
    track_id: &str,
    source: &Path,
) -> Result<MusicTrack, String> {
    if !source.is_file()
        || !source
            .extension()
            .and_then(|v| v.to_str())
            .is_some_and(|v| v.eq_ignore_ascii_case("lrc"))
    {
        return Err("请选择有效的 LRC 文件".to_string());
    }
    let text = read_lyrics_file(source)?;
    let connection = open_database(library)?;
    let (relative_audio, title, artist, album): (String, String, String, String) = connection
        .query_row(
            "SELECT audio_relative_path,title,artist,album FROM music_tracks
             WHERE id=?1 AND deleted_at IS NULL",
            [track_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .map_err(|_| "歌曲不存在".to_string())?;
    let directory = library
        .join(&relative_audio)
        .parent()
        .ok_or_else(|| "歌曲目录无效".to_string())?
        .to_path_buf();
    atomic_write(&directory.join("lyrics.lrc"), text.as_bytes())?;
    let relative = format!("music/tracks/{track_id}/lyrics.lrc");
    connection
        .execute(
            "UPDATE music_tracks SET lyrics_relative_path=?2,updated_at=?3 WHERE id=?1",
            params![track_id, relative, now_millis()?],
        )
        .map_err(message)?;
    write_music_manifest(
        &directory,
        track_id,
        &title,
        &artist,
        &album,
        &relative_audio,
        Some(&relative),
    )?;
    list_music_tracks_at(library)?
        .into_iter()
        .find(|track| track.id == track_id)
        .ok_or_else(|| "歌曲不存在".to_string())
        .map(|mut track| {
            track.lyrics = Some(text);
            track
        })
}

fn list_music_playlists_at(library: &Path) -> Result<Vec<MusicPlaylist>, String> {
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare("SELECT id,name,created_at FROM music_playlists ORDER BY created_at,id")
        .map_err(message)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?,
            ))
        })
        .map_err(message)?;
    let base = rows.collect::<Result<Vec<_>, _>>().map_err(message)?;
    let mut output = Vec::new();
    for (id, name, created_at) in base {
        let mut tracks = connection.prepare("SELECT track_id FROM music_playlist_tracks WHERE playlist_id=?1 ORDER BY position,added_at").map_err(message)?;
        let track_ids = tracks
            .query_map([&id], |row| row.get(0))
            .map_err(message)?
            .collect::<Result<Vec<String>, _>>()
            .map_err(message)?;
        output.push(MusicPlaylist {
            id,
            name,
            track_ids,
            created_at,
        });
    }
    Ok(output)
}

fn create_music_playlist_at(library: &Path, name: &str) -> Result<Vec<MusicPlaylist>, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 48 {
        return Err("歌单名称应为 1～48 个字符".to_string());
    }
    let connection = open_database(library)?;
    let now = now_millis()?;
    connection
        .execute(
            "INSERT INTO music_playlists(id,name,created_at,updated_at) VALUES(?1,?2,?3,?3)",
            params![Uuid::new_v4().to_string(), name, now],
        )
        .map_err(|error| {
            if error.to_string().contains("UNIQUE") {
                "已经存在同名歌单".to_string()
            } else {
                message(error)
            }
        })?;
    list_music_playlists_at(library)
}

fn rename_music_playlist_at(
    library: &Path,
    id: &str,
    name: &str,
) -> Result<Vec<MusicPlaylist>, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 48 {
        return Err("歌单名称应为 1～48 个字符".to_string());
    }
    let connection = open_database(library)?;
    connection
        .execute(
            "UPDATE music_playlists SET name=?2,updated_at=?3 WHERE id=?1",
            params![id, name, now_millis()?],
        )
        .map_err(message)?;
    list_music_playlists_at(library)
}

fn delete_music_playlist_at(library: &Path, id: &str) -> Result<Vec<MusicPlaylist>, String> {
    let connection = open_database(library)?;
    connection
        .execute("DELETE FROM music_playlists WHERE id=?1", [id])
        .map_err(message)?;
    list_music_playlists_at(library)
}

fn set_music_playlist_track_at(
    library: &Path,
    playlist_id: &str,
    track_id: &str,
    included: bool,
) -> Result<Vec<MusicPlaylist>, String> {
    let connection = open_database(library)?;
    if included {
        let position: i64 = connection.query_row("SELECT COALESCE(MAX(position),-1)+1 FROM music_playlist_tracks WHERE playlist_id=?1", [playlist_id], |row| row.get(0)).map_err(message)?;
        connection.execute("INSERT OR IGNORE INTO music_playlist_tracks(playlist_id,track_id,position,added_at) VALUES(?1,?2,?3,?4)", params![playlist_id, track_id, position, now_millis()?]).map_err(message)?;
    } else {
        connection
            .execute(
                "DELETE FROM music_playlist_tracks WHERE playlist_id=?1 AND track_id=?2",
                params![playlist_id, track_id],
            )
            .map_err(message)?;
    }
    list_music_playlists_at(library)
}

fn mark_music_played_at(library: &Path, id: &str) -> Result<(), String> {
    open_database(library)?
        .execute(
            "UPDATE music_tracks SET last_played_at=?2 WHERE id=?1 AND deleted_at IS NULL",
            params![id, now_millis()?],
        )
        .map_err(message)?;
    Ok(())
}

#[tauri::command]
fn get_app_state(app: tauri::AppHandle) -> Result<AppState, String> {
    let settings = read_app_settings(&app)?;
    let initialized = settings
        .library_path
        .as_ref()
        .is_some_and(|path| database_path(Path::new(path)).is_file());
    if let Some(path) = settings.library_path.as_ref().filter(|_| initialized) {
        allow_library_assets(&app, Path::new(path))?;
    }
    Ok(AppState {
        initialized,
        library_path: settings.library_path,
    })
}

#[tauri::command]
fn initialize_library(app: tauri::AppHandle, base_path: String) -> Result<AppState, String> {
    let library = initialize_library_at(Path::new(&base_path))?;
    allow_library_assets(&app, &library)?;
    let library_string = library.to_string_lossy().to_string();
    write_app_settings(
        &app,
        &AppSettings {
            library_path: Some(library_string.clone()),
        },
    )?;
    Ok(AppState {
        initialized: true,
        library_path: Some(library_string),
    })
}

#[tauri::command]
fn switch_library(app: tauri::AppHandle, selected_path: String) -> Result<AppState, String> {
    let library = validate_existing_library_at(Path::new(&selected_path))?;
    allow_library_assets(&app, &library)?;
    let library_string = library.to_string_lossy().to_string();
    write_app_settings(
        &app,
        &AppSettings {
            library_path: Some(library_string.clone()),
        },
    )?;
    Ok(AppState {
        initialized: true,
        library_path: Some(library_string),
    })
}

#[tauri::command]
fn list_notes(app: tauri::AppHandle) -> Result<Vec<NoteSummary>, String> {
    list_notes_at(&library_path(&app)?)
}

#[tauri::command]
fn create_note(app: tauri::AppHandle, input: CreateNoteInput) -> Result<NoteDocument, String> {
    create_note_at(&library_path(&app)?, input)
}

#[tauri::command]
fn get_note(app: tauri::AppHandle, id: String) -> Result<NoteDocument, String> {
    get_note_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn get_note_annotations(
    app: tauri::AppHandle,
    note_id: String,
) -> Result<ReaderAnnotationDocument, String> {
    get_note_annotations_at(&library_path(&app)?, &note_id)
}

#[tauri::command]
fn save_note_annotations(
    app: tauri::AppHandle,
    input: SaveReaderAnnotationsInput,
) -> Result<ReaderAnnotationDocument, String> {
    save_note_annotations_at(&library_path(&app)?, input)
}

#[tauri::command]
fn get_note_disk_snapshot(app: tauri::AppHandle, id: String) -> Result<NoteDiskSnapshot, String> {
    note_disk_snapshot_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn accept_external_note(app: tauri::AppHandle, id: String) -> Result<ExternalNoteResult, String> {
    accept_external_note_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn save_note(app: tauri::AppHandle, input: SaveNoteInput) -> Result<NoteDocument, String> {
    save_note_at(&library_path(&app)?, input)
}

#[tauri::command]
fn move_note_location(
    app: tauri::AppHandle,
    note_id: String,
    notebook: String,
    category: String,
) -> Result<NoteDocument, String> {
    move_note_location_at(&library_path(&app)?, &note_id, &notebook, &category)
}

#[tauri::command]
fn attach_note_image(
    app: tauri::AppHandle,
    note_id: String,
    source_path: String,
) -> Result<AttachmentResult, String> {
    attach_note_image_at(&library_path(&app)?, &note_id, Path::new(&source_path))
}

#[tauri::command]
fn attach_note_clipboard_image(
    app: tauri::AppHandle,
    note_id: String,
    bytes: Vec<u8>,
    mime_type: String,
) -> Result<AttachmentResult, String> {
    attach_note_clipboard_image_at(&library_path(&app)?, &note_id, &bytes, &mime_type)
}

#[tauri::command]
fn set_note_cover(
    app: tauri::AppHandle,
    note_id: String,
    source_path: String,
) -> Result<NoteDocument, String> {
    set_note_cover_at(&library_path(&app)?, &note_id, Path::new(&source_path))
}

#[tauri::command]
fn update_note_cover_crop(
    app: tauri::AppHandle,
    note_id: String,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<NoteDocument, String> {
    update_note_cover_crop_at(&library_path(&app)?, &note_id, focus_x, focus_y, zoom)
}

#[tauri::command]
fn clear_note_cover(app: tauri::AppHandle, note_id: String) -> Result<NoteDocument, String> {
    clear_note_cover_at(&library_path(&app)?, &note_id)
}

#[tauri::command]
fn move_note_to_trash(app: tauri::AppHandle, note_id: String) -> Result<(), String> {
    move_note_to_trash_at(&library_path(&app)?, &note_id)
}

#[tauri::command]
fn list_trashed_notes(app: tauri::AppHandle) -> Result<Vec<TrashedNote>, String> {
    list_trashed_notes_at(&library_path(&app)?)
}

#[tauri::command]
fn restore_note(app: tauri::AppHandle, note_id: String) -> Result<NoteDocument, String> {
    restore_note_at(&library_path(&app)?, &note_id)
}

#[tauri::command]
fn permanently_delete_note(app: tauri::AppHandle, note_id: String) -> Result<(), String> {
    permanently_delete_note_at(&library_path(&app)?, &note_id)
}

#[tauri::command]
fn get_page_backgrounds(app: tauri::AppHandle) -> Result<PageBackgrounds, String> {
    get_page_backgrounds_at(&library_path(&app)?)
}

#[tauri::command]
fn set_page_background(
    app: tauri::AppHandle,
    kind: String,
    source_path: Option<String>,
) -> Result<PageBackgrounds, String> {
    set_page_background_at(
        &library_path(&app)?,
        &kind,
        source_path.as_deref().map(Path::new),
    )
}

#[tauri::command]
fn get_music_visual_settings(app: tauri::AppHandle) -> Result<MusicVisualSettings, String> {
    get_music_visual_settings_at(&library_path(&app)?)
}

#[tauri::command]
fn save_music_disc(
    app: tauri::AppHandle,
    source_path: Option<String>,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<MusicVisualSettings, String> {
    save_music_disc_at(
        &library_path(&app)?,
        source_path.as_deref().map(Path::new),
        focus_x,
        focus_y,
        zoom,
    )
}

#[tauri::command]
fn clear_music_disc(app: tauri::AppHandle) -> Result<MusicVisualSettings, String> {
    clear_music_disc_at(&library_path(&app)?)
}

#[tauri::command]
fn get_profile_settings(app: tauri::AppHandle) -> Result<ProfileSettings, String> {
    get_profile_settings_at(&library_path(&app)?)
}

#[tauri::command]
fn save_profile_settings(
    app: tauri::AppHandle,
    nickname: String,
    avatar_source_path: Option<String>,
    clear_avatar: bool,
) -> Result<ProfileSettings, String> {
    save_profile_settings_at(
        &library_path(&app)?,
        &nickname,
        avatar_source_path.as_deref().map(Path::new),
        clear_avatar,
    )
}

#[tauri::command]
fn get_shortcut_settings(app: tauri::AppHandle) -> Result<ShortcutSettings, String> {
    get_shortcut_settings_at(&library_path(&app)?)
}

#[tauri::command]
fn save_shortcut_settings(
    app: tauri::AppHandle,
    input: ShortcutSettings,
) -> Result<ShortcutSettings, String> {
    save_shortcut_settings_at(&library_path(&app)?, input)
}

#[tauri::command]
fn get_appearance_settings(app: tauri::AppHandle) -> Result<AppearanceSettings, String> {
    get_appearance_settings_at(&library_path(&app)?)
}

#[tauri::command]
fn save_appearance_settings(
    app: tauri::AppHandle,
    input: AppearanceSettings,
) -> Result<AppearanceSettings, String> {
    save_appearance_settings_at(&library_path(&app)?, input)
}

#[tauri::command]
fn get_reader_settings(app: tauri::AppHandle) -> Result<ReaderSettings, String> {
    get_reader_settings_at(&library_path(&app)?)
}

#[tauri::command]
fn save_reader_settings(
    app: tauri::AppHandle,
    input: ReaderSettings,
) -> Result<ReaderSettings, String> {
    save_reader_settings_at(&library_path(&app)?, input)
}

#[tauri::command]
fn get_assistant_settings(app: tauri::AppHandle) -> Result<AssistantSettings, String> {
    get_assistant_settings_at(&library_path(&app)?)
}

#[tauri::command]
fn save_assistant_settings(
    app: tauri::AppHandle,
    input: AssistantSettings,
) -> Result<AssistantSettings, String> {
    save_assistant_settings_at(&library_path(&app)?, input)
}

#[tauri::command]
fn get_reading_progress(
    app: tauri::AppHandle,
    note_id: String,
) -> Result<Option<ReadingProgress>, String> {
    get_reading_progress_at(&library_path(&app)?, &note_id)
}

#[tauri::command]
fn save_reading_progress(
    app: tauri::AppHandle,
    note_id: String,
    ratio: f64,
) -> Result<ReadingProgress, String> {
    save_reading_progress_at(&library_path(&app)?, &note_id, ratio)
}

#[tauri::command]
fn list_templates(app: tauri::AppHandle) -> Result<Vec<NoteTemplate>, String> {
    list_templates_at(&library_path(&app)?)
}

#[tauri::command]
fn save_template(app: tauri::AppHandle, input: SaveTemplateInput) -> Result<NoteTemplate, String> {
    save_template_at(&library_path(&app)?, input)
}

#[tauri::command]
fn delete_template(app: tauri::AppHandle, id: String) -> Result<Vec<NoteTemplate>, String> {
    delete_template_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn create_note_from_template(
    app: tauri::AppHandle,
    input: CreateFromTemplateInput,
) -> Result<NoteDocument, String> {
    create_note_from_template_at(&library_path(&app)?, input)
}

#[tauri::command]
fn preview_markdown_import(source_path: String) -> Result<ImportPreview, String> {
    preview_markdown_import_at(Path::new(&source_path))
}

#[tauri::command]
fn import_markdown(
    app: tauri::AppHandle,
    input: ImportMarkdownInput,
) -> Result<ImportReport, String> {
    import_markdown_at(&library_path(&app)?, input)
}

#[tauri::command]
fn estimate_backup(app: tauri::AppHandle, include_music: bool) -> Result<BackupEstimate, String> {
    estimate_backup_at(&library_path(&app)?, include_music)
}

#[tauri::command]
fn export_backup(
    app: tauri::AppHandle,
    destination_path: String,
    include_music: bool,
) -> Result<BackupReport, String> {
    export_backup_at(
        &library_path(&app)?,
        Path::new(&destination_path),
        include_music,
    )
}

#[tauri::command]
fn inspect_backup(backup_path: String) -> Result<BackupInspection, String> {
    inspect_backup_at(Path::new(&backup_path))
}

#[tauri::command]
fn restore_backup(
    app: tauri::AppHandle,
    input: RestoreBackupInput,
) -> Result<RestoreBackupReport, String> {
    let current = library_path(&app)?;
    restore_backup_at(&app, &current, input)
}

#[tauri::command]
fn list_music_tracks(app: tauri::AppHandle) -> Result<Vec<MusicTrack>, String> {
    list_music_tracks_at(&library_path(&app)?)
}

#[tauri::command]
fn import_music(
    app: tauri::AppHandle,
    input: ImportMusicInput,
) -> Result<MusicImportReport, String> {
    import_music_at(&library_path(&app)?, input)
}

#[tauri::command]
fn replace_music_lyrics(
    app: tauri::AppHandle,
    track_id: String,
    source_path: String,
) -> Result<MusicTrack, String> {
    replace_music_lyrics_at(&library_path(&app)?, &track_id, Path::new(&source_path))
}

#[tauri::command]
fn update_music_metadata(
    app: tauri::AppHandle,
    input: UpdateMusicMetadataInput,
) -> Result<MusicTrack, String> {
    update_music_metadata_at(&library_path(&app)?, input)
}

#[tauri::command]
fn clear_music_lyrics(app: tauri::AppHandle, track_id: String) -> Result<MusicTrack, String> {
    clear_music_lyrics_at(&library_path(&app)?, &track_id)
}

#[tauri::command]
fn move_music_to_trash(app: tauri::AppHandle, track_id: String) -> Result<(), String> {
    move_music_to_trash_at(&library_path(&app)?, &track_id)
}

#[tauri::command]
fn list_trashed_music(app: tauri::AppHandle) -> Result<Vec<TrashedMusicTrack>, String> {
    list_trashed_music_at(&library_path(&app)?)
}

#[tauri::command]
fn restore_music(app: tauri::AppHandle, track_id: String) -> Result<MusicTrack, String> {
    restore_music_at(&library_path(&app)?, &track_id)
}

#[tauri::command]
fn permanently_delete_music(app: tauri::AppHandle, track_id: String) -> Result<(), String> {
    permanently_delete_music_at(&library_path(&app)?, &track_id)
}

#[tauri::command]
fn list_music_playlists(app: tauri::AppHandle) -> Result<Vec<MusicPlaylist>, String> {
    list_music_playlists_at(&library_path(&app)?)
}

#[tauri::command]
fn create_music_playlist(
    app: tauri::AppHandle,
    name: String,
) -> Result<Vec<MusicPlaylist>, String> {
    create_music_playlist_at(&library_path(&app)?, &name)
}

#[tauri::command]
fn rename_music_playlist(
    app: tauri::AppHandle,
    id: String,
    name: String,
) -> Result<Vec<MusicPlaylist>, String> {
    rename_music_playlist_at(&library_path(&app)?, &id, &name)
}

#[tauri::command]
fn delete_music_playlist(app: tauri::AppHandle, id: String) -> Result<Vec<MusicPlaylist>, String> {
    delete_music_playlist_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn set_music_playlist_track(
    app: tauri::AppHandle,
    playlist_id: String,
    track_id: String,
    included: bool,
) -> Result<Vec<MusicPlaylist>, String> {
    set_music_playlist_track_at(&library_path(&app)?, &playlist_id, &track_id, included)
}

#[tauri::command]
fn mark_music_played(app: tauri::AppHandle, id: String) -> Result<(), String> {
    mark_music_played_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn list_galgames(app: tauri::AppHandle) -> Result<Vec<GalgameSummary>, String> {
    list_galgames_at(&library_path(&app)?)
}

#[tauri::command]
fn get_galgame(app: tauri::AppHandle, id: String) -> Result<GalgameDocument, String> {
    get_galgame_at(&library_path(&app)?, &id)
}

static GALGAME_WRITE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn galgame_draft_folder(library: &Path, key: &str) -> Result<PathBuf, String> {
    let key = if key == "new" {
        key.to_string()
    } else {
        Uuid::parse_str(key).map_err(|_| "档案草稿标识无效".to_string())?.to_string()
    };
    Ok(library.join("drafts").join("galgames").join(key))
}

#[tauri::command]
fn read_galgame_draft(app: tauri::AppHandle, key: String) -> Result<Option<serde_json::Value>, String> {
    let path = galgame_draft_folder(&library_path(&app)?, &key)?.join("draft.json");
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map(Some).map_err(message),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(message(error)),
    }
}

#[tauri::command]
fn write_galgame_draft(app: tauri::AppHandle, key: String, draft: serde_json::Value) -> Result<(), String> {
    let directory = galgame_draft_folder(&library_path(&app)?, &key)?;
    let bytes = serde_json::to_vec(&draft).map_err(message)?;
    fs::create_dir_all(&directory).map_err(message)?;
    atomic_write(&directory.join("draft.json"), &bytes)
}

fn stage_galgame_draft_image_at(library: &Path, key: &str, source: &Path) -> Result<PathBuf, String> {
    let directory = galgame_draft_folder(library, key)?;
    fs::create_dir_all(&directory).map_err(message)?;
    let name = atomic_copy_image(source, &directory, &Uuid::new_v4().to_string())
        .map_err(|error| format!("{}：{error}", source.file_name().unwrap_or_default().to_string_lossy()))?;
    Ok(directory.join(name))
}

#[tauri::command]
fn stage_galgame_draft_image(app: tauri::AppHandle, key: String, source: String) -> Result<String, String> {
    stage_galgame_draft_image_at(&library_path(&app)?, &key, Path::new(&source))
        .map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
fn clear_galgame_draft(app: tauri::AppHandle, key: String) -> Result<(), String> {
    let directory = galgame_draft_folder(&library_path(&app)?, &key)?;
    let draft = directory.join("draft.json");
    if draft.is_file() {
        fs::remove_file(draft).map_err(message)?;
    }
    if directory.is_dir() {
        for entry in fs::read_dir(&directory).map_err(message)? {
            let entry = entry.map_err(message)?;
            let path = entry.path();
            if entry.file_type().map_err(message)?.is_file()
                && path.file_stem().and_then(|stem| stem.to_str()).is_some_and(|stem| Uuid::parse_str(stem).is_ok())
            {
                let _ = fs::remove_file(path);
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn save_galgame(app: tauri::AppHandle, input: SaveGalgameInput) -> Result<GalgameDocument, String> {
    let _guard = GALGAME_WRITE_LOCK.lock().map_err(message)?;
    save_galgame_at(&library_path(&app)?, input)
}

#[tauri::command]
fn list_favorite_galgame_screenshots(
    app: tauri::AppHandle,
) -> Result<Vec<FavoriteGalgameScreenshot>, String> {
    list_favorite_galgame_screenshots_at(&library_path(&app)?)
}

#[tauri::command]
fn set_galgame_screenshot_favorite(
    app: tauri::AppHandle,
    galgame_id: String,
    screenshot_id: String,
    favorite: bool,
) -> Result<GalgameDocument, String> {
    let _guard = GALGAME_WRITE_LOCK.lock().map_err(message)?;
    set_galgame_screenshot_favorite_at(
        &library_path(&app)?,
        &galgame_id,
        &screenshot_id,
        favorite,
    )
}

#[tauri::command]
fn preview_local_image(source_path: String) -> Result<String, String> {
    local_image_preview_at(Path::new(&source_path))
}

#[tauri::command]
fn get_check_ins(app: tauri::AppHandle) -> Result<CheckInState, String> {
    get_check_ins_at(&library_path(&app)?)
}

#[tauri::command]
fn set_check_in(
    app: tauri::AppHandle,
    date: String,
    checked: bool,
) -> Result<CheckInState, String> {
    set_check_in_at(&library_path(&app)?, &date, checked)
}

#[tauri::command]
fn get_daily_tasks(app: tauri::AppHandle, date: String) -> Result<Vec<DailyTask>, String> {
    get_daily_tasks_at(&library_path(&app)?, &date)
}

#[tauri::command]
fn create_daily_task(
    app: tauri::AppHandle,
    date: String,
    title: String,
) -> Result<Vec<DailyTask>, String> {
    create_daily_task_at(&library_path(&app)?, &date, &title)
}

#[tauri::command]
fn update_daily_task(
    app: tauri::AppHandle,
    id: String,
    title: String,
    completed: bool,
) -> Result<Vec<DailyTask>, String> {
    update_daily_task_at(&library_path(&app)?, &id, &title, completed)
}

#[tauri::command]
fn increment_daily_task_pomodoro(
    app: tauri::AppHandle,
    id: String,
) -> Result<Vec<DailyTask>, String> {
    increment_daily_task_pomodoro_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn delete_daily_task(app: tauri::AppHandle, id: String) -> Result<Vec<DailyTask>, String> {
    delete_daily_task_at(&library_path(&app)?, &id)
}

#[tauri::command]
fn get_organization(app: tauri::AppHandle) -> Result<OrganizationIndex, String> {
    organization_index_at(&library_path(&app)?)
}

#[tauri::command]
fn create_notebook(app: tauri::AppHandle, name: String) -> Result<OrganizationIndex, String> {
    create_notebook_at(&library_path(&app)?, &name)
}

#[tauri::command]
fn create_category(
    app: tauri::AppHandle,
    notebook: String,
    name: String,
) -> Result<OrganizationIndex, String> {
    create_category_at(&library_path(&app)?, &notebook, &name)
}

#[tauri::command]
fn rename_notebook(
    app: tauri::AppHandle,
    current_name: String,
    requested_name: String,
) -> Result<OrganizationIndex, String> {
    rename_notebook_at(&library_path(&app)?, &current_name, &requested_name)
}

#[tauri::command]
fn rename_category(
    app: tauri::AppHandle,
    notebook: String,
    current_name: String,
    requested_name: String,
) -> Result<OrganizationIndex, String> {
    rename_category_at(
        &library_path(&app)?,
        &notebook,
        &current_name,
        &requested_name,
    )
}

#[tauri::command]
fn delete_empty_notebook(
    app: tauri::AppHandle,
    notebook: String,
) -> Result<OrganizationIndex, String> {
    delete_empty_directory_at(&library_path(&app)?, &notebook, None)
}

#[tauri::command]
fn delete_empty_category(
    app: tauri::AppHandle,
    notebook: String,
    category: String,
) -> Result<OrganizationIndex, String> {
    delete_empty_directory_at(&library_path(&app)?, &notebook, Some(&category))
}

#[tauri::command]
fn set_notebook_cover(
    app: tauri::AppHandle,
    notebook: String,
    source_path: String,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<OrganizationIndex, String> {
    set_notebook_cover_at(
        &library_path(&app)?,
        &notebook,
        Path::new(&source_path),
        focus_x,
        focus_y,
        zoom,
    )
}

#[tauri::command]
fn update_notebook_cover_crop(
    app: tauri::AppHandle,
    notebook: String,
    focus_x: f64,
    focus_y: f64,
    zoom: f64,
) -> Result<OrganizationIndex, String> {
    update_notebook_cover_crop_at(&library_path(&app)?, &notebook, focus_x, focus_y, zoom)
}

#[tauri::command]
fn clear_notebook_cover(
    app: tauri::AppHandle,
    notebook: String,
) -> Result<OrganizationIndex, String> {
    clear_notebook_cover_at(&library_path(&app)?, &notebook)
}

// Tauri keeps the public entry point at the bottom so the command registry remains easy to audit.
#[allow(clippy::items_after_test_module)]
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_windows_path_segments() {
        assert_eq!(safe_segment(" Java: 并发? ", "fallback"), "Java- 并发");
        assert_eq!(safe_segment("...", "fallback"), "fallback");
        assert_eq!(normalized_zoom(0.2), 1.0);
        assert_eq!(normalized_zoom(2.4), 2.0);
    }

    #[test]
    fn creates_reads_and_saves_unicode_note() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("面试：并发基础".into()),
                notebook: Some("学习笔记".into()),
                category: Some("Rust".into()),
                content: Some("# 所有权\n\n第一版内容".into()),
            },
        )
        .unwrap();
        assert!(library.join(&note.summary.relative_path).is_file());
        let updated = save_note_at(
            &library,
            SaveNoteInput {
                id: note.summary.id.clone(),
                title: "面试：并发基础（修订）".into(),
                content: "# 所有权\n\n第二版中文内容".into(),
                tags: vec![" Rust ".into(), "#面试".into(), "Rust".into()],
            },
        )
        .unwrap();
        assert_eq!(updated.content, "# 所有权\n\n第二版中文内容");
        assert_eq!(updated.summary.tags, vec!["Rust", "面试"]);
        assert_eq!(updated.summary.notebook, "学习笔记");
        assert_eq!(updated.summary.category, "Rust");
        let moved =
            move_note_location_at(&library, &updated.summary.id, "面试笔记", "并发").unwrap();
        assert_eq!(moved.summary.notebook, "面试笔记");
        assert_eq!(moved.summary.category, "并发");
        assert!(moved
            .summary
            .relative_path
            .starts_with("notes/面试笔记/并发/"));
        assert!(library.join(&moved.summary.relative_path).is_file());
        assert_eq!(list_notes_at(&library).unwrap().len(), 1);
    }

    #[test]
    fn saves_annotations_with_note_moves_trash_and_backup() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("批注测试".into()),
                notebook: Some("阅读".into()),
                category: Some("摘录".into()),
                content: Some("# 标题\n\n需要圈出的正文".into()),
            },
        )
        .unwrap();
        let timestamp = now_millis().unwrap();
        let annotation = ReaderAnnotation {
            id: Uuid::new_v4().to_string(),
            kind: "marker".into(),
            anchor: "p-test-0".into(),
            anchor_quote: "需要圈出的正文".into(),
            color: "#d85b8c".into(),
            width: 20.0,
            points: vec![
                ReaderAnnotationPoint { x: 0.1, y: 0.5 },
                ReaderAnnotationPoint { x: 0.8, y: 0.5 },
            ],
            text_anchor: None,
            comment: None,
            created_at: timestamp,
            updated_at: timestamp,
        };
        save_note_annotations_at(
            &library,
            SaveReaderAnnotationsInput {
                note_id: note.summary.id.clone(),
                annotations: vec![annotation.clone()],
            },
        )
        .unwrap();
        assert_eq!(
            get_note_annotations_at(&library, &note.summary.id)
                .unwrap()
                .annotations,
            vec![annotation]
        );

        let moved = move_note_location_at(&library, &note.summary.id, "新笔记本", "新分类").unwrap();
        let moved_directory = library.join(Path::new(&moved.summary.relative_path).parent().unwrap());
        assert!(moved_directory.join("annotations.json").is_file());
        assert!(collect_backup_payload(&library, false)
            .unwrap()
            .files
            .iter()
            .any(|(_, relative)| relative.ends_with("/annotations.json")));

        move_note_to_trash_at(&library, &note.summary.id).unwrap();
        assert!(trash_note_directory(&library, &note.summary.id)
            .unwrap()
            .join("annotations.json")
            .is_file());
        restore_note_at(&library, &note.summary.id).unwrap();
        assert_eq!(get_note_annotations_at(&library, &note.summary.id).unwrap().annotations.len(), 1);
    }

    #[test]
    fn detects_accepts_and_never_recreates_external_note_changes() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("外部修改测试".into()),
                notebook: None,
                category: None,
                content: Some("# aa".into()),
            },
        )
        .unwrap();
        let path = library.join(&note.summary.relative_path);
        let before = note_disk_snapshot_at(&library, &note.summary.id).unwrap();
        fs::write(&path, "# bb").unwrap();
        let changed = note_disk_snapshot_at(&library, &note.summary.id).unwrap();
        assert_ne!(changed.revision, before.revision);
        assert_eq!(changed.content.len(), before.content.len());

        let accepted = accept_external_note_at(&library, &note.summary.id).unwrap();
        assert_eq!(accepted.note.content, "# bb");
        assert_eq!(accepted.snapshot.revision, changed.revision);

        fs::remove_file(&path).unwrap();
        let error = note_disk_snapshot_at(&library, &note.summary.id).unwrap_err();
        assert!(error.contains("删除或移动"));
        assert!(!path.exists());
    }

    #[test]
    fn copies_valid_image_without_overwriting_source() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("图片笔记".into()),
                notebook: None,
                category: None,
                content: None,
            },
        )
        .unwrap();
        let source = root.path().join("测试图片.png");
        fs::write(&source, [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]).unwrap();
        let attachment = attach_note_image_at(&library, &note.summary.id, &source).unwrap();
        assert_eq!(attachment.markdown_path, "assets/测试图片.png");
        assert!(Path::new(&attachment.absolute_path).is_file());
        assert!(source.is_file());
        let second = attach_note_image_at(&library, &note.summary.id, &source).unwrap();
        assert_ne!(attachment.file_name, second.file_name);
        let updated = save_note_at(
            &library,
            SaveNoteInput {
                id: note.summary.id,
                title: "图片笔记".into(),
                content: format!("![封面]({})", attachment.markdown_path),
                tags: vec![],
            },
        )
        .unwrap();
        let updated =
            move_note_location_at(&library, &updated.summary.id, "图文笔记", "素材").unwrap();
        assert!(!Path::new(&attachment.absolute_path).exists());
        assert!(updated
            .summary
            .cover_path
            .as_ref()
            .is_some_and(|path| Path::new(path).is_file()));
        let manual = set_note_cover_at(&library, &updated.summary.id, &source).unwrap();
        assert!(manual.summary.has_manual_cover);
        let cropped =
            update_note_cover_crop_at(&library, &updated.summary.id, 24.0, 76.0, 1.45).unwrap();
        assert_eq!(cropped.summary.cover_focus_x, 24.0);
        assert_eq!(cropped.summary.cover_focus_y, 76.0);
        assert_eq!(cropped.summary.cover_zoom, 1.45);
        let fallback = clear_note_cover_at(&library, &updated.summary.id).unwrap();
        assert!(!fallback.summary.has_manual_cover);
        assert!(fallback.summary.cover_path.is_some());
    }

    #[test]
    fn saves_clipboard_image_bytes_as_note_attachment() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: None,
                notebook: None,
                category: None,
                content: None,
            },
        )
        .unwrap();
        let png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0];
        let attachment = attach_note_clipboard_image_at(
            &library,
            &note.summary.id,
            &png,
            "image/png",
        )
        .unwrap();
        assert!(attachment.markdown_path.starts_with("assets/pretends-note-"));
        assert!(Path::new(&attachment.absolute_path).is_file());
        assert_eq!(fs::read(&attachment.absolute_path).unwrap(), png);
        assert!(attach_note_clipboard_image_at(
            &library,
            &note.summary.id,
            &png,
            "image/svg+xml",
        )
        .is_err());
    }

    #[test]
    fn creates_and_updates_portable_galgame_record() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let (legacy_front_matter, _) = split_galgame_record(
            "---\nid: old-id\nname: 旧档案\noriginal_name: ''\nstatus: 想玩\nstart_date: null\ncompletion_date: null\nplaytime_hours: null\nscore: null\ncover: null\nbackground: null\ncreated_at: 1\nupdated_at: 1\n---\n\n旧版长评",
        )
        .unwrap();
        assert!(legacy_front_matter.characters.is_empty());
        assert!(legacy_front_matter.screenshots.is_empty());
        let cover_source = root.path().join("封面.png");
        fs::write(&cover_source, [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]).unwrap();
        let created = save_galgame_at(
            &library,
            SaveGalgameInput {
                id: None,
                name: "Summer Pockets".into(),
                original_name: "サマーポケッツ".into(),
                publisher: "Key".into(),
                status: "游玩中".into(),
                start_date: Some("2026-07-10".into()),
                completion_date: None,
                playtime_hours: Some(24.5),
                score: Some(8.7),
                review: "# 关于这个夏天\n\n第一版感想。".into(),
                cover_source_path: Some(cover_source.to_string_lossy().to_string()),
                background_source_path: None,
                cover_focus_x: 42.0,
                cover_focus_y: 58.0,
                cover_zoom: 1.4,
                characters: vec![SaveGalgameCharacterInput {
                    id: None,
                    name: "鸣濑白羽".into(),
                    level: "本命".into(),
                    comment: "很喜欢她安静但坚定的部分。".into(),
                    avatar_source_path: Some(cover_source.to_string_lossy().to_string()),
                    avatar_focus_x: 35.0,
                    avatar_focus_y: 61.0,
                    avatar_zoom: 1.7,
                }],
                screenshot_ids: vec![],
                new_screenshot_source_paths: vec![cover_source.to_string_lossy().to_string()],
            },
        )
        .unwrap();
        assert_eq!(created.summary.name, "Summer Pockets");
        assert_eq!(created.summary.publisher, "Key");
        assert_eq!(created.summary.cover_zoom, 1.4);
        assert_eq!(created.summary.status, "游玩中");
        assert!(created.summary.cover_path.is_some());
        assert_eq!(created.characters.len(), 1);
        assert_eq!(created.characters[0].avatar_focus_x, 35.0);
        assert_eq!(created.characters[0].avatar_zoom, 1.7);
        assert_eq!(created.screenshots.len(), 1);
        assert!(!created.screenshots[0].favorite);
        let favorite = set_galgame_screenshot_favorite_at(
            &library,
            &created.summary.id,
            &created.screenshots[0].id,
            true,
        )
        .unwrap();
        assert!(favorite.screenshots[0].favorite);
        let featured = list_favorite_galgame_screenshots_at(&library).unwrap();
        assert_eq!(featured.len(), 1);
        assert_eq!(featured[0].galgame_id, created.summary.id);
        assert!(list_favorite_galgame_screenshots_at(&library).unwrap()[0].favorite);
        assert!(created.characters[0]
            .avatar_path
            .as_ref()
            .is_some_and(|path| Path::new(path).is_file()));
        assert!(Path::new(&created.screenshots[0].path).is_file());
        assert!(Path::new(&created.directory_path)
            .join("characters")
            .is_dir());
        assert!(Path::new(&created.directory_path)
            .join("screenshots")
            .is_dir());
        let record = fs::read_to_string(library.join(&created.summary.relative_path)).unwrap();
        assert!(record.starts_with("---\n"));
        assert!(record.contains("name: Summer Pockets"));
        assert!(record.contains("# 关于这个夏天"));

        let updated = save_galgame_at(
            &library,
            SaveGalgameInput {
                id: Some(created.summary.id.clone()),
                name: "Summer Pockets REFLECTION BLUE".into(),
                original_name: "サマーポケッツ REFLECTION BLUE".into(),
                publisher: "Key / Visual Arts".into(),
                status: "已通关".into(),
                start_date: Some("2026-07-10".into()),
                completion_date: Some("2026-08-03".into()),
                playtime_hours: Some(42.0),
                score: Some(9.2),
                review: "# 完整长评\n\n已经通关。".into(),
                cover_source_path: None,
                background_source_path: None,
                cover_focus_x: created.summary.cover_focus_x,
                cover_focus_y: created.summary.cover_focus_y,
                cover_zoom: created.summary.cover_zoom,
                characters: vec![SaveGalgameCharacterInput {
                    id: Some(created.characters[0].id.clone()),
                    name: "鸣濑白羽".into(),
                    level: "本命".into(),
                    comment: "更新后的角色评价。".into(),
                    avatar_source_path: None,
                    avatar_focus_x: created.characters[0].avatar_focus_x,
                    avatar_focus_y: created.characters[0].avatar_focus_y,
                    avatar_zoom: created.characters[0].avatar_zoom,
                }],
                screenshot_ids: vec![created.screenshots[0].id.clone()],
                new_screenshot_source_paths: vec![],
            },
        )
        .unwrap();
        assert_eq!(updated.summary.status, "已通关");
        assert_eq!(updated.review, "# 完整长评\n\n已经通关。");
        assert_eq!(updated.characters[0].comment, "更新后的角色评价。");
        assert_eq!(updated.screenshots[0].id, created.screenshots[0].id);
        assert_eq!(updated.summary.relative_path, created.summary.relative_path);
        let avatar_path = updated.characters[0].avatar_path.clone().unwrap();
        let screenshot_path = updated.screenshots[0].path.clone();
        let references_removed = save_galgame_at(
            &library,
            SaveGalgameInput {
                id: Some(updated.summary.id.clone()),
                name: updated.summary.name.clone(),
                original_name: updated.summary.original_name.clone(),
                publisher: updated.summary.publisher.clone(),
                status: updated.summary.status.clone(),
                start_date: updated.summary.start_date.clone(),
                completion_date: updated.summary.completion_date.clone(),
                playtime_hours: updated.summary.playtime_hours,
                score: updated.summary.score,
                review: updated.review.clone(),
                cover_source_path: None,
                background_source_path: None,
                cover_focus_x: updated.summary.cover_focus_x,
                cover_focus_y: updated.summary.cover_focus_y,
                cover_zoom: updated.summary.cover_zoom,
                characters: vec![],
                screenshot_ids: vec![],
                new_screenshot_source_paths: vec![],
            },
        )
        .unwrap();
        assert!(references_removed.characters.is_empty());
        assert!(references_removed.screenshots.is_empty());
        assert!(Path::new(&avatar_path).is_file());
        assert!(Path::new(&screenshot_path).is_file());
        assert_eq!(list_galgames_at(&library).unwrap().len(), 1);
    }

    #[test]
    fn galgame_failure_preserves_record_assets_and_index() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let first = root.path().join("first.png");
        let second = root.path().join("second.png");
        let missing = root.path().join("missing.png");
        fs::write(&first, [137, 80, 78, 71, 13, 10, 26, 10, 1]).unwrap();
        fs::write(&second, [137, 80, 78, 71, 13, 10, 26, 10, 2]).unwrap();
        let fields = |name: &str, image: &Path| SaveGalgameInput {
            id: None,
            name: name.into(),
            original_name: String::new(),
            publisher: String::new(),
            status: "想玩".into(),
            start_date: None,
            completion_date: None,
            playtime_hours: None,
            score: None,
            review: name.into(),
            cover_source_path: Some(image.to_string_lossy().into_owned()),
            background_source_path: None,
            cover_focus_x: 50.0,
            cover_focus_y: 50.0,
            cover_zoom: 1.0,
            characters: vec![],
            screenshot_ids: vec![],
            new_screenshot_source_paths: vec![],
        };
        let original = save_galgame_at(&library, fields("旧版本", &first)).unwrap();
        let record_path = library.join(&original.summary.relative_path);
        let cover_path = Path::new(original.summary.cover_path.as_deref().unwrap());
        let original_bytes = fs::read(&record_path).unwrap();
        let asset_count = || fs::read_dir(&original.directory_path).unwrap().count();
        let original_count = asset_count();
        let update = || {
            let mut value = fields("新版本", &second);
            value.id = Some(original.summary.id.clone());
            value
        };
        let mut invalid = update();
        invalid.new_screenshot_source_paths.push(missing.to_string_lossy().into_owned());
        assert!(save_galgame_at(&library, invalid).unwrap_err().contains("missing.png"));
        assert_eq!(asset_count(), original_count);

        let db = open_database(&library).unwrap();
        db.execute_batch("CREATE TRIGGER reject_galgame BEFORE UPDATE ON galgames BEGIN SELECT RAISE(ABORT, 'fake index failure'); END;").unwrap();
        assert!(save_galgame_at(&library, update()).unwrap_err().contains("fake index failure"));
        assert_eq!(fs::read(&record_path).unwrap(), original_bytes);
        assert_eq!(fs::read(cover_path).unwrap(), fs::read(&first).unwrap());
        assert_eq!(asset_count(), original_count);
        assert_eq!(list_galgames_at(&library).unwrap()[0].name, "旧版本");
        db.execute_batch("DROP TRIGGER reject_galgame").unwrap();

        let staged = stage_galgame_draft_image_at(&library, &original.summary.id, &second).unwrap();
        let mut retry = update();
        retry.cover_source_path = Some(staged.to_string_lossy().into_owned());
        fs::rename(&second, root.path().join("moved.png")).unwrap();
        retry.characters.push(SaveGalgameCharacterInput {
            id: None, name: "角色".into(), level: "喜欢".into(), comment: String::new(),
            avatar_source_path: Some(staged.to_string_lossy().into_owned()),
            avatar_focus_x: 32.0, avatar_focus_y: 67.0, avatar_zoom: -0.75,
        });
        let saved = save_galgame_at(&library, retry).unwrap();
        let reloaded = get_galgame_at(&library, &saved.summary.id).unwrap();
        assert_eq!(reloaded.summary.name, "新版本");
        assert_eq!(reloaded.characters[0].avatar_zoom, -0.75);
        assert_eq!(reloaded.characters[0].avatar_focus_y, 67.0);
        assert_eq!(fs::read(cover_path).unwrap(), fs::read(&first).unwrap());
    }

    #[test]
    fn backs_up_and_migrates_v1_database() {
        let root = tempfile::tempdir().unwrap();
        let library = root.path().join(LIBRARY_NAME);
        fs::create_dir_all(library.join("database")).unwrap();
        fs::create_dir_all(library.join("backups")).unwrap();
        let database = database_path(&library);
        let connection = Connection::open(&database).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE notes (
                    id TEXT PRIMARY KEY, title TEXT NOT NULL, notebook TEXT NOT NULL,
                    category TEXT NOT NULL, tags_json TEXT NOT NULL DEFAULT '[]',
                    excerpt TEXT NOT NULL DEFAULT '', relative_path TEXT NOT NULL UNIQUE,
                    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
                );",
            )
            .unwrap();
        drop(connection);
        let migrated = open_database(&library).unwrap();
        let columns: Vec<String> = migrated
            .prepare("PRAGMA table_info(notes)")
            .unwrap()
            .query_map([], |row| row.get(1))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert!(columns.contains(&"manual_cover_path".to_string()));
        assert!(columns.contains(&"cover_zoom".to_string()));
        let backups: Vec<_> = fs::read_dir(library.join("backups"))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().to_string())
            .collect();
        assert!(backups
            .iter()
            .any(|name| name.starts_with("database-before-v2-")));
        assert!(backups
            .iter()
            .any(|name| name.starts_with("database-before-v3-")));
        let has_galgames: bool = migrated
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'galgames')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(has_galgames);
    }

    #[test]
    fn backs_up_and_migrates_v3_galgame_columns() {
        let root = tempfile::tempdir().unwrap();
        let library = root.path().join(LIBRARY_NAME);
        fs::create_dir_all(library.join("database")).unwrap();
        fs::create_dir_all(library.join("backups")).unwrap();
        let database = database_path(&library);
        let connection = Connection::open(&database).unwrap();
        connection.execute_batch(
            "CREATE TABLE galgames (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, original_name TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL, start_date TEXT, completion_date TEXT, playtime_hours REAL,
                score REAL, relative_path TEXT NOT NULL UNIQUE, cover_path TEXT, background_path TEXT,
                created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
            );
            INSERT INTO galgames
                (id,name,original_name,status,relative_path,created_at,updated_at)
            VALUES ('legacy-game','旧游戏','','想玩','galgames/legacy/record.md',1,2);",
        ).unwrap();
        drop(connection);

        let migrated = open_database(&library).unwrap();
        let (publisher, focus_x, focus_y, zoom): (String, f64, f64, f64) = migrated
            .query_row(
                "SELECT publisher, cover_focus_x, cover_focus_y, cover_zoom FROM galgames WHERE id='legacy-game'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(publisher, "");
        assert_eq!((focus_x, focus_y, zoom), (50.0, 50.0, 1.0));
        let backups: Vec<_> = fs::read_dir(library.join("backups"))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(
            backups
                .iter()
                .filter(|name| name.starts_with("database-before-v4-"))
                .count(),
            1
        );
        assert_eq!(
            backups
                .iter()
                .filter(|name| name.starts_with("database-before-v5-"))
                .count(),
            1
        );
        assert_eq!(
            backups
                .iter()
                .filter(|name| name.starts_with("database-before-v6-"))
                .count(),
            1
        );
        let has_check_ins: bool = migrated
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='check_ins')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(has_check_ins);
        let has_daily_tasks: bool = migrated
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='daily_tasks')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(has_daily_tasks);
    }

    #[test]
    fn backs_up_and_migrates_v7_music_trash_column() {
        let root = tempfile::tempdir().unwrap();
        let library = root.path().join(LIBRARY_NAME);
        fs::create_dir_all(library.join("database")).unwrap();
        fs::create_dir_all(library.join("backups")).unwrap();
        let connection = Connection::open(database_path(&library)).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE music_tracks (
                    id TEXT PRIMARY KEY,title TEXT NOT NULL,artist TEXT NOT NULL DEFAULT '',
                    album TEXT NOT NULL DEFAULT '',audio_relative_path TEXT NOT NULL UNIQUE,
                    lyrics_relative_path TEXT,source_hash TEXT NOT NULL UNIQUE,
                    created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,last_played_at INTEGER
                );",
            )
            .unwrap();
        drop(connection);

        let migrated = open_database(&library).unwrap();
        let columns = migrated
            .prepare("PRAGMA table_info(music_tracks)")
            .unwrap()
            .query_map([], |row| row.get::<_, String>(1))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert!(columns.contains(&"deleted_at".to_string()));
        assert!(fs::read_dir(library.join("backups"))
            .unwrap()
            .filter_map(Result::ok)
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("database-before-v8-")));
    }

    #[test]
    fn creates_and_toggles_check_ins() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        assert!(get_check_ins_at(&library).unwrap().dates.is_empty());
        let checked = set_check_in_at(&library, "2026-08-09", true).unwrap();
        assert_eq!(checked.dates, vec!["2026-08-09"]);
        let duplicate = set_check_in_at(&library, "2026-08-09", true).unwrap();
        assert_eq!(duplicate.dates.len(), 1);
        assert!(set_check_in_at(&library, "2026-02-29", true).is_err());
        assert!(set_check_in_at(&library, "日期无效", true).is_err());
        assert!(set_check_in_at(&library, "2024-02-29", true).is_ok());
        let cleared = set_check_in_at(&library, "2026-08-09", false).unwrap();
        assert_eq!(cleared.dates, vec!["2024-02-29"]);
    }

    #[test]
    fn creates_updates_and_deletes_daily_tasks() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        assert!(get_daily_tasks_at(&library, "2026-08-09")
            .unwrap()
            .is_empty());
        let tasks = create_daily_task_at(&library, "2026-08-09", "  复习 Java 并发  ").unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].title, "复习 Java 并发");
        assert!(!tasks[0].completed);
        assert_eq!(tasks[0].pomodoro_count, 0);
        let focused = increment_daily_task_pomodoro_at(&library, &tasks[0].id).unwrap();
        assert_eq!(focused[0].pomodoro_count, 1);
        let focused = increment_daily_task_pomodoro_at(&library, &tasks[0].id).unwrap();
        assert_eq!(focused[0].pomodoro_count, 2);
        let updated = update_daily_task_at(&library, &tasks[0].id, "整理面试题", true).unwrap();
        assert_eq!(updated[0].title, "整理面试题");
        assert!(updated[0].completed);
        assert_eq!(updated[0].pomodoro_count, 2);
        assert!(create_daily_task_at(&library, "2026-02-29", "无效日期").is_err());
        assert!(create_daily_task_at(&library, "2026-08-09", "   ").is_err());
        assert!(create_daily_task_at(&library, "2026-08-09", &"长".repeat(121)).is_err());
        assert!(get_daily_tasks_at(&library, "2026-08-10")
            .unwrap()
            .is_empty());
        let cleared = delete_daily_task_at(&library, &tasks[0].id).unwrap();
        assert!(cleared.is_empty());
    }

    #[test]
    fn backs_up_and_migrates_daily_task_pomodoro_count() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let connection = open_database(&library).unwrap();
        connection
            .execute("ALTER TABLE daily_tasks DROP COLUMN pomodoro_count", [])
            .unwrap();
        connection
            .execute("DELETE FROM schema_migrations WHERE version = 10", [])
            .unwrap();
        migrate_v10(&connection).unwrap();
        let columns = connection
            .prepare("PRAGMA table_info(daily_tasks)")
            .unwrap()
            .query_map([], |row| row.get::<_, String>(1))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert!(columns.iter().any(|column| column == "pomodoro_count"));
        assert!(library
            .join("backups")
            .read_dir()
            .unwrap()
            .any(|entry| entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with("database-before-v10-")));
    }

    #[test]
    fn moves_restores_and_permanently_deletes_notes() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("待删除笔记".into()),
                notebook: Some("学习笔记".into()),
                category: Some("测试".into()),
                content: Some("# 仍可恢复".into()),
            },
        )
        .unwrap();
        let original = library.join(Path::new(&note.summary.relative_path).parent().unwrap());
        move_note_to_trash_at(&library, &note.summary.id).unwrap();
        assert!(!original.exists());
        assert!(trash_note_directory(&library, &note.summary.id)
            .unwrap()
            .is_dir());
        assert!(list_notes_at(&library).unwrap().is_empty());
        let trash = list_trashed_notes_at(&library).unwrap();
        assert_eq!(trash.len(), 1);
        assert_eq!(trash[0].title, "待删除笔记");
        assert_eq!(trash[0].days_remaining, 30);

        let restored = restore_note_at(&library, &note.summary.id).unwrap();
        assert_eq!(restored.content, "# 仍可恢复");
        assert!(original.is_dir());
        assert!(list_trashed_notes_at(&library).unwrap().is_empty());

        move_note_to_trash_at(&library, &note.summary.id).unwrap();
        permanently_delete_note_at(&library, &note.summary.id).unwrap();
        assert!(!trash_note_directory(&library, &note.summary.id)
            .unwrap()
            .exists());
        let connection = open_database(&library).unwrap();
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1)",
                [&note.summary.id],
                |row| row.get(0),
            )
            .unwrap();
        assert!(!exists);
    }

    #[test]
    fn cleans_only_expired_trash() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let expired = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("到期".into()),
                notebook: None,
                category: None,
                content: None,
            },
        )
        .unwrap();
        let recent = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("未到期".into()),
                notebook: None,
                category: None,
                content: None,
            },
        )
        .unwrap();
        move_note_to_trash_at(&library, &expired.summary.id).unwrap();
        move_note_to_trash_at(&library, &recent.summary.id).unwrap();
        let connection = open_database(&library).unwrap();
        connection
            .execute(
                "UPDATE notes SET deleted_at = ?1 WHERE id = ?2",
                params![
                    now_millis().unwrap() - TRASH_RETENTION_MILLIS - 1,
                    expired.summary.id
                ],
            )
            .unwrap();
        drop(connection);
        cleanup_expired_trash_at(&library).unwrap();
        let trash = list_trashed_notes_at(&library).unwrap();
        assert_eq!(trash.len(), 1);
        assert_eq!(trash[0].id, recent.summary.id);
    }

    #[test]
    fn stores_page_backgrounds_inside_library() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let source = root.path().join("背景.png");
        fs::write(&source, [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]).unwrap();
        let saved = set_page_background_at(&library, "checkIn", Some(&source)).unwrap();
        assert!(saved
            .check_in
            .as_ref()
            .is_some_and(|path| Path::new(path).is_file()));
        assert!(source.is_file());
        let settings = fs::read_to_string(library_settings_path(&library)).unwrap();
        assert!(settings.contains("themes/backgrounds/checkin-"));
        let reset = set_page_background_at(&library, "checkIn", None).unwrap();
        assert!(reset.check_in.is_none());
        let shelf = set_page_background_at(&library, "bookshelf", Some(&source)).unwrap();
        assert!(shelf
            .bookshelf
            .as_ref()
            .is_some_and(|path| Path::new(path).is_file()));
        assert!(set_page_background_at(&library, "bookshelf", None)
            .unwrap()
            .bookshelf
            .is_none());
        assert!(set_page_background_at(&library, "unknown", Some(&source)).is_err());
    }

    #[test]
    fn stores_profile_name_and_avatar_inside_library() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        assert_eq!(
            get_profile_settings_at(&library).unwrap().nickname,
            "Pretend"
        );
        let source = root.path().join("头像.png");
        let bytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0];
        fs::write(&source, bytes).unwrap();
        let saved = save_profile_settings_at(&library, "星野", Some(&source), false).unwrap();
        assert_eq!(saved.nickname, "星野");
        assert!(saved
            .avatar_path
            .as_ref()
            .is_some_and(|path| Path::new(path).is_file()));
        assert_eq!(fs::read(source).unwrap(), bytes);
        let reset = save_profile_settings_at(&library, "Pretend", None, true).unwrap();
        assert!(reset.avatar_path.is_none());
        assert!(save_profile_settings_at(&library, "   ", None, false).is_err());
    }

    #[test]
    fn stores_shortcuts_and_rejects_conflicts_or_system_keys() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        assert!(get_shortcut_settings_at(&library)
            .unwrap()
            .bindings
            .is_empty());
        let mut bindings = BTreeMap::from([
            ("newNote".into(), "Ctrl+N".into()),
            ("saveNote".into(), "Ctrl+S".into()),
            ("quickOpen".into(), "Ctrl+P".into()),
            ("findNote".into(), "Ctrl+F".into()),
            ("commandPalette".into(), "Ctrl+Shift+P".into()),
            ("openSettings".into(), "Ctrl+,".into()),
            ("togglePlayback".into(), "Ctrl+Alt+Space".into()),
            ("previousTrack".into(), "Ctrl+Alt+←".into()),
            ("nextTrack".into(), "Ctrl+Alt+→".into()),
            ("bold".into(), "Ctrl+B".into()),
            ("italic".into(), "Ctrl+I".into()),
            ("link".into(), "Ctrl+K".into()),
            ("strikethrough".into(), "Ctrl+Shift+X".into()),
            ("inlineCode".into(), "Ctrl+Alt+C".into()),
            ("heading1".into(), "Ctrl+Alt+1".into()),
            ("heading2".into(), "Ctrl+Alt+2".into()),
            ("heading3".into(), "Ctrl+Alt+3".into()),
            ("quote".into(), "Ctrl+Shift+.".into()),
            ("bulletList".into(), "Ctrl+Shift+8".into()),
            ("orderedList".into(), "Ctrl+Shift+7".into()),
            ("taskList".into(), "Ctrl+Alt+L".into()),
            ("codeBlock".into(), "Ctrl+Shift+C".into()),
            ("horizontalRule".into(), "Ctrl+Alt+H".into()),
            ("table".into(), "Ctrl+Alt+T".into()),
        ]);
        let saved = save_shortcut_settings_at(
            &library,
            ShortcutSettings {
                bindings: bindings.clone(),
            },
        )
        .unwrap();
        assert_eq!(
            saved.bindings.get("quickOpen").map(String::as_str),
            Some("Ctrl+P")
        );
        assert_eq!(
            get_profile_settings_at(&library).unwrap().nickname,
            "Pretend"
        );

        bindings.insert("link".into(), "Ctrl+P".into());
        assert!(save_shortcut_settings_at(
            &library,
            ShortcutSettings {
                bindings: bindings.clone()
            }
        )
        .unwrap_err()
        .contains("冲突"));
        bindings.insert("link".into(), "Alt+F4".into());
        assert!(
            save_shortcut_settings_at(&library, ShortcutSettings { bindings })
                .unwrap_err()
                .contains("Alt+F4")
        );
    }

    #[test]
    fn manages_portable_templates_and_creates_tagged_notes() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let initial = list_templates_at(&library).unwrap();
        assert_eq!(initial.len(), 5);
        assert!(initial.iter().all(|item| item.built_in));
        assert!(fs::read_dir(library.join("templates"))
            .unwrap()
            .next()
            .is_none());

        let saved = save_template_at(
            &library,
            SaveTemplateInput {
                id: None,
                name: "算法复习".into(),
                description: "记录题型和错因".into(),
                notebook: Some("学习笔记".into()),
                category: Some("算法".into()),
                tags: vec!["复习".into(), "复习".into()],
                content: "# 算法复习\n\n## 题型".into(),
            },
        )
        .unwrap();
        assert!(!saved.built_in);
        assert_eq!(saved.tags, vec!["复习"]);
        let record = library
            .join("templates")
            .join(&saved.id)
            .join("template.md");
        let text = fs::read_to_string(&record).unwrap();
        assert!(text.contains("name: 算法复习"));
        assert!(text.contains("# 算法复习"));

        let note = create_note_from_template_at(
            &library,
            CreateFromTemplateInput {
                template_id: saved.id.clone(),
                notebook: Some("当前笔记本".into()),
                category: Some("当前分类".into()),
            },
        )
        .unwrap();
        assert_eq!(note.summary.notebook, "当前笔记本");
        assert_eq!(note.summary.category, "当前分类");
        assert_eq!(note.summary.tags, vec!["复习"]);
        assert!(note.content.contains("## 题型"));

        let created_at = saved.created_at;
        let updated = save_template_at(
            &library,
            SaveTemplateInput {
                id: Some(saved.id.clone()),
                name: "算法复习 2".into(),
                description: "".into(),
                notebook: None,
                category: None,
                tags: vec![],
                content: "# 更新".into(),
            },
        )
        .unwrap();
        assert_eq!(updated.created_at, created_at);
        assert_eq!(
            get_template_at(&library, &saved.id).unwrap().name,
            "算法复习 2"
        );
        let remaining = delete_template_at(&library, &saved.id).unwrap();
        assert_eq!(remaining.len(), 5);
        assert!(!record.exists());
        assert!(delete_template_at(&library, "builtin-study").is_err());
    }

    #[test]
    fn manages_notebook_and_category_directories_safely() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("所有权".into()),
                notebook: Some("学习笔记".into()),
                category: Some("Rust".into()),
                content: Some("# 所有权".into()),
            },
        )
        .unwrap();
        assert!(delete_empty_directory_at(&library, "学习笔记", None).is_err());
        rename_category_at(&library, "学习笔记", "Rust", "系统编程").unwrap();
        rename_notebook_at(&library, "学习笔记", "技术书架").unwrap();
        let moved = get_note_at(&library, &note.summary.id).unwrap();
        assert_eq!(moved.summary.notebook, "技术书架");
        assert_eq!(moved.summary.category, "系统编程");
        assert!(moved
            .summary
            .relative_path
            .starts_with("notes/技术书架/系统编程/"));
        assert!(library.join(&moved.summary.relative_path).is_file());

        create_notebook_at(&library, "空书架").unwrap();
        create_category_at(&library, "空书架", "待读").unwrap();
        delete_empty_directory_at(&library, "空书架", None).unwrap();
        assert!(!library.join("notes").join("空书架").exists());
        assert!(organization_name("CON", "笔记本").is_err());
        assert!(rename_notebook_at(&library, "技术书架", "技术:书架").is_err());
    }

    #[test]
    fn manages_notebook_cover_metadata_without_touching_legacy_notebooks() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        create_notebook_at(&library, "旧笔记本").unwrap();
        let directory = library.join("notes").join("旧笔记本");
        let legacy = organization_index_at(&library).unwrap();
        assert!(legacy.notebooks[0].cover_path.is_none());
        assert!(!directory.join("notebook.json").exists());

        let source = root.path().join("书封.png");
        let source_bytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0];
        fs::write(&source, source_bytes).unwrap();
        let covered =
            set_notebook_cover_at(&library, "旧笔记本", &source, 23.0, 68.0, 1.35).unwrap();
        let cover = covered.notebooks[0].cover_path.clone().unwrap();
        assert!(Path::new(&cover).is_file());
        assert_eq!(fs::read(&source).unwrap(), source_bytes);
        assert_eq!(covered.notebooks[0].cover_focus_x, 23.0);
        assert_eq!(covered.notebooks[0].cover_zoom, 1.35);

        let cropped = update_notebook_cover_crop_at(&library, "旧笔记本", 40.0, 60.0, -0.75).unwrap();
        assert_eq!(cropped.notebooks[0].cover_focus_y, 60.0);
        assert_eq!(organization_index_at(&library).unwrap().notebooks[0].cover_zoom, -0.75);
        rename_notebook_at(&library, "旧笔记本", "新笔记本").unwrap();
        assert!(Path::new(
            &organization_index_at(&library).unwrap().notebooks[0]
                .cover_path
                .clone()
                .unwrap()
        )
        .is_file());
        let cleared = clear_notebook_cover_at(&library, "新笔记本").unwrap();
        assert!(cleared.notebooks[0].cover_path.is_none());
        assert!(
            Path::new(&cover).exists()
                || library
                    .join("notes")
                    .join("新笔记本")
                    .read_dir()
                    .unwrap()
                    .any(|entry| entry
                        .unwrap()
                        .file_name()
                        .to_string_lossy()
                        .starts_with("cover-"))
        );
        delete_empty_directory_at(&library, "新笔记本", None).unwrap();
        assert!(!library.join("notes").join("新笔记本").exists());

        create_notebook_at(&library, "受保护").unwrap();
        fs::write(
            library.join("notes").join("受保护").join("unknown.txt"),
            b"keep",
        )
        .unwrap();
        assert!(delete_empty_directory_at(&library, "受保护", None).is_err());
    }

    #[test]
    fn previews_and_imports_markdown_folder_without_touching_sources() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let source = root.path().join("旧笔记");
        let nested = source.join("面试").join("网络");
        fs::create_dir_all(&nested).unwrap();
        let image = source.join("cover.png");
        fs::write(&image, [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]).unwrap();
        let root_note = source.join("学习.md");
        fs::write(&root_note, "# 学习记录\n\n![封面](cover.png)\n\n正文").unwrap();
        fs::write(
            nested.join("HTTP.md"),
            "# HTTP 面试\n\n![越界](../outside.png)\n\n内容",
        )
        .unwrap();

        let preview = preview_markdown_import_at(&source).unwrap();
        assert_eq!(preview.note_count, 2);
        assert_eq!(preview.image_count, 1);
        assert!(preview
            .items
            .iter()
            .any(|item| item.category == "面试 - 网络"));
        assert!(preview.warning_count >= 1);

        let report = import_markdown_at(
            &library,
            ImportMarkdownInput {
                source_path: source.to_string_lossy().to_string(),
                notebook: "迁入笔记".into(),
                category: None,
            },
        )
        .unwrap();
        assert_eq!(report.success_count, 2);
        assert_eq!(report.failure_count, 0);
        let notes = list_notes_at(&library).unwrap();
        assert_eq!(notes.len(), 2);
        let imported = notes.iter().find(|note| note.title == "学习记录").unwrap();
        let document = get_note_at(&library, &imported.id).unwrap();
        assert!(!document.content.starts_with("# 学习记录"));
        assert!(document.content.contains("assets/cover.png"));
        assert!(Path::new(&document.asset_base_path)
            .join("cover.png")
            .is_file());
        assert_eq!(
            fs::read_to_string(&root_note).unwrap(),
            "# 学习记录\n\n![封面](cover.png)\n\n正文"
        );

        let second = import_markdown_at(
            &library,
            ImportMarkdownInput {
                source_path: source.to_string_lossy().to_string(),
                notebook: "迁入笔记".into(),
                category: None,
            },
        )
        .unwrap();
        assert_eq!(second.success_count, 2);
        assert_eq!(list_notes_at(&library).unwrap().len(), 4);
    }

    #[test]
    fn exports_verified_zip_without_nested_backups_or_temporary_files() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        create_note_at(
            &library,
            CreateNoteInput {
                title: Some("备份测试".into()),
                notebook: Some("默认笔记本".into()),
                category: Some("未分类".into()),
                content: Some("备份正文".into()),
            },
        )
        .unwrap();
        fs::write(library.join("backups").join("old.zip"), b"old").unwrap();
        fs::write(library.join("themes").join("ignored.tmp"), b"temp").unwrap();
        let destination = root.path().join("exports");
        fs::create_dir_all(&destination).unwrap();
        let report = export_backup_at(&library, &destination, false).unwrap();
        assert!(Path::new(&report.path).is_file());
        assert!(report.file_count >= 4);

        let file = fs::File::open(&report.path).unwrap();
        let mut archive = ZipArchive::new(file).unwrap();
        let names = (0..archive.len())
            .map(|index| archive.by_index(index).unwrap().name().to_string())
            .collect::<Vec<_>>();
        assert!(names.contains(&"manifest.json".to_string()));
        assert!(names.contains(&"database/pretend-note.db".to_string()));
        assert!(names.iter().any(|name| name.ends_with("/note.md")));
        assert!(!names.iter().any(|name| name.starts_with("backups/")));
        assert!(!names.iter().any(|name| name.ends_with(".tmp")));
        let manifest: serde_json::Value =
            serde_json::from_reader(archive.by_name("manifest.json").unwrap()).unwrap();
        assert_eq!(manifest["formatVersion"], 1);
        assert_eq!(manifest["musicIncluded"], false);
        assert!(!names.iter().any(|name| name.starts_with("music/")));
        drop(archive);

        let inspection = inspect_backup_at(Path::new(&report.path)).unwrap();
        assert_eq!(inspection.format_version, 1);
        assert_eq!(inspection.file_count, report.file_count);
        let (restored, restored_inspection) =
            extract_backup_to_new_library(&library, Path::new(&report.path), &destination).unwrap();
        assert_ne!(restored, library);
        assert_eq!(restored_inspection.file_count, report.file_count);
        assert_eq!(list_notes_at(&restored).unwrap().len(), 1);
        assert_eq!(list_notes_at(&library).unwrap().len(), 1);
    }

    #[test]
    fn rejects_backup_with_path_traversal() {
        let root = tempfile::tempdir().unwrap();
        let archive_path = root.path().join("unsafe.zip");
        let output = fs::File::create(&archive_path).unwrap();
        let mut writer = ZipWriter::new(output);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        writer.start_file("../outside.txt", options).unwrap();
        writer.write_all(b"unsafe").unwrap();
        writer.finish().unwrap();
        let error = inspect_backup_at(&archive_path).unwrap_err();
        assert!(error.contains("不安全路径"));
    }

    #[test]
    fn rejects_music_files_when_manifest_declares_lightweight_backup() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let archive_path = root.path().join("mismatched-music.zip");
        let output = fs::File::create(&archive_path).unwrap();
        let mut writer = ZipWriter::new(output);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        writer.start_file("manifest.json", options).unwrap();
        writer
            .write_all(
                serde_json::to_string(&serde_json::json!({
                    "formatVersion": 1,
                    "application": "Pretend's Note",
                    "applicationVersion": "0.1.0",
                    "createdAt": chrono::Local::now().to_rfc3339(),
                    "fileCount": 3,
                    "areas": {"database": 1, "music": 1},
                    "musicIncluded": false
                }))
                .unwrap()
                .as_bytes(),
            )
            .unwrap();
        writer
            .start_file("database/pretend-note.db", options)
            .unwrap();
        let mut database = fs::File::open(database_path(&library)).unwrap();
        std::io::copy(&mut database, &mut writer).unwrap();
        writer
            .start_file("music/tracks/fake/audio.mp3", options)
            .unwrap();
        writer.write_all(b"fake-audio").unwrap();
        writer.finish().unwrap();
        let error = inspect_backup_at(&archive_path).unwrap_err();
        assert!(error.contains("清单声明不包含音乐"));
    }

    #[test]
    fn saves_valid_appearance_without_overwriting_other_settings() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let defaults = get_appearance_settings_at(&library).unwrap();
        assert_eq!(defaults, default_appearance_settings());

        let mut input = defaults;
        input.accent_color = "#6FAFC6".into();
        input.density = "compact".into();
        input.scenes.home.blur = 8.0;
        input.scenes.home.fit = "contain".into();
        input.scenes.home.focus_x = 28.0;
        input.scenes.home.focus_y = 64.0;
        input.scenes.home.zoom = 1.45;
        let saved = save_appearance_settings_at(&library, input.clone()).unwrap();
        assert_eq!(saved, input);

        let settings = read_library_settings(&library).unwrap();
        assert_eq!(settings["nickname"], "Pretend");
        assert_eq!(settings["appearance"]["accentColor"], "#6FAFC6");
        assert_eq!(settings["appearance"]["scenes"]["home"]["blur"], 8.0);
        assert_eq!(settings["appearance"]["scenes"]["home"]["focusX"], 28.0);
        assert_eq!(settings["appearance"]["scenes"]["home"]["zoom"], 1.45);
    }

    #[test]
    fn rejects_invalid_appearance_without_changing_saved_value() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let valid = default_appearance_settings();
        save_appearance_settings_at(&library, valid.clone()).unwrap();

        let mut invalid = valid.clone();
        invalid.scenes.galgame.opacity = 101.0;
        assert!(save_appearance_settings_at(&library, invalid).is_err());
        let mut invalid_crop = valid.clone();
        invalid_crop.scenes.galgame.zoom = 2.1;
        assert!(save_appearance_settings_at(&library, invalid_crop).is_err());
        assert_eq!(get_appearance_settings_at(&library).unwrap(), valid);
    }

    #[test]
    fn reads_legacy_scene_appearance_with_default_crop() {
        let mut value = serde_json::to_value(default_appearance_settings()).unwrap();
        let home = value["scenes"]["home"].as_object_mut().unwrap();
        home.remove("focusX");
        home.remove("focusY");
        home.remove("zoom");
        let parsed: AppearanceSettings = serde_json::from_value(value).unwrap();
        assert_eq!(parsed.scenes.home.focus_x, 50.0);
        assert_eq!(parsed.scenes.home.focus_y, 50.0);
        assert_eq!(parsed.scenes.home.zoom, 1.0);
    }

    #[test]
    fn saves_reader_settings_and_preserves_appearance() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let appearance = default_appearance_settings();
        save_appearance_settings_at(&library, appearance.clone()).unwrap();

        let input = ReaderSettings {
            font_size: 19.0,
            line_height: 2.1,
            content_width: 860.0,
            paper_tone: "warm".into(),
        };
        assert_eq!(
            save_reader_settings_at(&library, input.clone()).unwrap(),
            input
        );
        assert_eq!(get_appearance_settings_at(&library).unwrap(), appearance);
    }

    #[test]
    fn rejects_invalid_reader_settings_without_overwriting_saved_value() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let valid = default_reader_settings();
        save_reader_settings_at(&library, valid.clone()).unwrap();
        let mut invalid = valid.clone();
        invalid.content_width = 1200.0;
        assert!(save_reader_settings_at(&library, invalid).is_err());
        assert_eq!(get_reader_settings_at(&library).unwrap(), valid);
    }

    #[test]
    fn saves_and_validates_assistant_settings_without_overwriting_other_preferences() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let appearance = default_appearance_settings();
        save_appearance_settings_at(&library, appearance.clone()).unwrap();

        let mut input = default_assistant_settings();
        input.side = "left".into();
        input.mode = "draggable".into();
        input.size = "large".into();
        input.bubble_duration = 6200.0;
        input.position_x = Some(12.0);
        input.position_y = Some(180.0);
        assert_eq!(save_assistant_settings_at(&library, input.clone()).unwrap(), input);
        assert_eq!(get_appearance_settings_at(&library).unwrap(), appearance);

        let mut invalid = input.clone();
        invalid.bubble_duration = 900.0;
        assert!(save_assistant_settings_at(&library, invalid).is_err());
        assert_eq!(get_assistant_settings_at(&library).unwrap(), input);
    }

    #[test]
    fn migrates_legacy_assistant_settings_with_new_mascot_defaults() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let mut settings = read_library_settings(&library).unwrap();
        settings.as_object_mut().unwrap().insert("assistant".into(), serde_json::json!({
            "enabled": true,
            "side": "right",
            "mode": "draggable",
            "size": "small",
            "eyeTracking": true,
            "clickDialog": true,
            "launchDialog": true,
            "pageDialog": true,
            "autoCollapseInFocus": true,
            "bubbleDuration": 4500.0,
            "collapsed": false,
            "positionX": null,
            "positionY": null
        }));
        write_library_settings(&library, &settings).unwrap();
        let migrated = get_assistant_settings_at(&library).unwrap();
        assert_eq!(migrated.side, "right");
        assert_eq!(migrated.size, "small");
        assert_eq!(migrated.placement, "docked");
        assert_eq!(migrated.eye_tracking_strength, 70.0);
        assert!(!migrated.wake_lines.is_empty());
    }

    #[test]
    fn migrates_legacy_edge_coordinates_to_bottom_dock() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let mut settings = read_library_settings(&library).unwrap();
        let mut old = serde_json::to_value(default_assistant_settings()).unwrap();
        let object = old.as_object_mut().unwrap();
        object.remove("placement");
        object.insert("positionX".into(), serde_json::json!(0.0));
        object.insert("positionY".into(), serde_json::json!(471.0));
        settings.as_object_mut().unwrap().insert("assistant".into(), old);
        write_library_settings(&library, &settings).unwrap();
        let migrated = get_assistant_settings_at(&library).unwrap();
        assert_eq!(migrated.placement, "docked");
        assert_eq!(migrated.position_x, None);
        assert_eq!(migrated.position_y, None);
    }

    #[test]
    fn stores_reading_progress_separately_and_rejects_invalid_values() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note_id = Uuid::new_v4().to_string();
        assert!(get_reading_progress_at(&library, &note_id)
            .unwrap()
            .is_none());
        let saved = save_reading_progress_at(&library, &note_id, 0.42).unwrap();
        assert_eq!(saved.ratio, 0.42);
        assert_eq!(
            get_reading_progress_at(&library, &note_id).unwrap(),
            Some(saved)
        );
        assert!(reading_progress_path(&library).is_file());
        assert!(save_reading_progress_at(&library, &note_id, 1.2).is_err());
        assert_eq!(
            get_reading_progress_at(&library, &note_id)
                .unwrap()
                .unwrap()
                .ratio,
            0.42
        );
    }

    #[test]
    fn imports_batch_music_with_matching_lrc_and_manages_playlists() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let source = root.path().join("最好的我 - 房祖名.mp3");
        let lyrics = root.path().join("最好的我 - 房祖名.lrc");
        fs::write(&source, b"ID3\x04\x00\x00\x00\x00\x00\x00audio-data").unwrap();
        fs::write(&lyrics, "[00:01.00]第一句\n[00:02.50]第二句").unwrap();

        let report = import_music_at(
            &library,
            ImportMusicInput {
                audio_paths: vec![source.to_string_lossy().to_string()],
                lyric_paths: vec![lyrics.to_string_lossy().to_string()],
            },
        )
        .unwrap();
        assert_eq!(report.imported.len(), 1);
        assert_eq!(report.imported[0].title, "最好的我");
        assert_eq!(report.imported[0].artist, "房祖名");
        assert!(report.imported[0]
            .lyrics
            .as_deref()
            .unwrap()
            .contains("第二句"));
        assert!(source.is_file());
        assert!(lyrics.is_file());

        let playlists = create_music_playlist_at(&library, "常听").unwrap();
        let playlist_id = playlists[0].id.clone();
        let updated =
            set_music_playlist_track_at(&library, &playlist_id, &report.imported[0].id, true)
                .unwrap();
        assert_eq!(updated[0].track_ids, vec![report.imported[0].id.clone()]);
        let after_delete = delete_music_playlist_at(&library, &playlist_id).unwrap();
        assert!(after_delete.is_empty());
        assert_eq!(list_music_tracks_at(&library).unwrap().len(), 1);
    }

    #[test]
    fn optionally_backs_up_and_restores_music_library() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let active_source = root.path().join("活动歌曲 - 歌手.mp3");
        let trashed_source = root.path().join("回收歌曲 - 歌手.mp3");
        fs::write(
            &active_source,
            b"ID3\x04\x00\x00\x00\x00\x00\x00active-audio",
        )
        .unwrap();
        fs::write(
            &trashed_source,
            b"ID3\x04\x00\x00\x00\x00\x00\x00trashed-audio",
        )
        .unwrap();
        let imported = import_music_at(
            &library,
            ImportMusicInput {
                audio_paths: vec![
                    active_source.to_string_lossy().to_string(),
                    trashed_source.to_string_lossy().to_string(),
                ],
                lyric_paths: Vec::new(),
            },
        )
        .unwrap()
        .imported;
        let playlists = create_music_playlist_at(&library, "备份歌单").unwrap();
        set_music_playlist_track_at(&library, &playlists[0].id, &imported[0].id, true).unwrap();
        move_music_to_trash_at(&library, &imported[1].id).unwrap();

        let without_music = estimate_backup_at(&library, false).unwrap();
        let with_music = estimate_backup_at(&library, true).unwrap();
        assert!(without_music.music_file_count >= 4);
        assert_eq!(without_music.music_file_count, with_music.music_file_count);
        assert!(with_music.music_file_count >= 4);
        assert!(with_music.music_size_bytes > 0);
        assert!(with_music.file_count > without_music.file_count);

        let destination = root.path().join("music-exports");
        fs::create_dir_all(&destination).unwrap();
        let plain_report = export_backup_at(&library, &destination, false).unwrap();
        let (plain_restored, plain_inspection) =
            extract_backup_to_new_library(&library, Path::new(&plain_report.path), &destination)
                .unwrap();
        assert!(!plain_inspection.music_included);
        assert!(list_music_tracks_at(&plain_restored).unwrap().is_empty());
        assert!(list_trashed_music_at(&plain_restored).unwrap().is_empty());
        assert!(list_music_playlists_at(&plain_restored).unwrap().is_empty());

        let full_report = export_backup_at(&library, &destination, true).unwrap();
        let inspection = inspect_backup_at(Path::new(&full_report.path)).unwrap();
        assert!(inspection.music_included);
        assert!(inspection.area_counts.get("music").copied().unwrap_or(0) > 0);
        let (restored, _) =
            extract_backup_to_new_library(&library, Path::new(&full_report.path), &destination)
                .unwrap();
        assert_eq!(list_music_tracks_at(&restored).unwrap().len(), 1);
        assert_eq!(list_trashed_music_at(&restored).unwrap().len(), 1);
        let restored_playlists = list_music_playlists_at(&restored).unwrap();
        assert_eq!(restored_playlists.len(), 1);
        assert_eq!(
            restored_playlists[0].track_ids,
            vec![imported[0].id.clone()]
        );
        assert!(active_source.is_file());
        assert!(trashed_source.is_file());
    }

    #[test]
    fn edits_trashes_restores_and_permanently_deletes_music() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let source = root.path().join("测试歌曲 - 测试歌手.mp3");
        let lyrics = root.path().join("测试歌曲 - 测试歌手.lrc");
        fs::write(&source, b"ID3\x04\x00\x00\x00\x00\x00\x00audio-data").unwrap();
        fs::write(&lyrics, "[00:01.00]测试歌词").unwrap();
        let report = import_music_at(
            &library,
            ImportMusicInput {
                audio_paths: vec![source.to_string_lossy().to_string()],
                lyric_paths: vec![lyrics.to_string_lossy().to_string()],
            },
        )
        .unwrap();
        let id = report.imported[0].id.clone();
        let edited = update_music_metadata_at(
            &library,
            UpdateMusicMetadataInput {
                id: id.clone(),
                title: "新歌名".into(),
                artist: "新歌手".into(),
                album: "新专辑".into(),
            },
        )
        .unwrap();
        assert_eq!(edited.title, "新歌名");
        let manifest = fs::read_to_string(
            music_track_directory(&library, &id)
                .unwrap()
                .join("track.json"),
        )
        .unwrap();
        assert!(manifest.contains("新专辑"));
        assert!(clear_music_lyrics_at(&library, &id)
            .unwrap()
            .lyrics
            .is_none());

        let playlists = create_music_playlist_at(&library, "待清理").unwrap();
        set_music_playlist_track_at(&library, &playlists[0].id, &id, true).unwrap();
        move_music_to_trash_at(&library, &id).unwrap();
        assert!(list_music_tracks_at(&library).unwrap().is_empty());
        assert!(list_music_playlists_at(&library).unwrap()[0]
            .track_ids
            .is_empty());
        assert!(trash_music_directory(&library, &id).unwrap().is_dir());
        let trash = list_trashed_music_at(&library).unwrap();
        assert_eq!(trash.len(), 1);
        assert_eq!(trash[0].title, "新歌名");
        assert_eq!(trash[0].days_remaining, 30);

        let restored = restore_music_at(&library, &id).unwrap();
        assert_eq!(restored.artist, "新歌手");
        assert!(music_track_directory(&library, &id).unwrap().is_dir());
        move_music_to_trash_at(&library, &id).unwrap();
        let report = export_backup_at(&library, root.path(), false).unwrap();
        let mut archive =
            ZipArchive::new(fs::File::open(Path::new(&report.path)).unwrap()).unwrap();
        assert!((0..archive.len()).all(|index| {
            !archive
                .by_index(index)
                .unwrap()
                .name()
                .starts_with("trash/music/")
        }));
        permanently_delete_music_at(&library, &id).unwrap();
        assert!(!trash_music_directory(&library, &id).unwrap().exists());
        let connection = open_database(&library).unwrap();
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM music_tracks WHERE id=?1)",
                [&id],
                |row| row.get(0),
            )
            .unwrap();
        assert!(!exists);
        drop(connection);
        let expired = import_music_at(
            &library,
            ImportMusicInput {
                audio_paths: vec![source.to_string_lossy().to_string()],
                lyric_paths: vec![lyrics.to_string_lossy().to_string()],
            },
        )
        .unwrap()
        .imported
        .remove(0);
        move_music_to_trash_at(&library, &expired.id).unwrap();
        open_database(&library)
            .unwrap()
            .execute(
                "UPDATE music_tracks SET deleted_at=?1 WHERE id=?2",
                params![
                    now_millis().unwrap() - TRASH_RETENTION_MILLIS - 1,
                    expired.id
                ],
            )
            .unwrap();
        cleanup_expired_trash_at(&library).unwrap();
        assert!(list_trashed_music_at(&library).unwrap().is_empty());
        assert!(source.is_file());
        assert!(lyrics.is_file());
    }

    #[test]
    fn stores_global_music_disc_without_touching_source() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let source = root.path().join("唱片.png");
        let bytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0];
        fs::write(&source, bytes).unwrap();
        let saved = save_music_disc_at(&library, Some(&source), 24.0, 71.0, 1.4).unwrap();
        assert!(saved
            .disc_path
            .as_deref()
            .is_some_and(|path| Path::new(path).is_file()));
        assert_eq!(fs::read(&source).unwrap(), bytes);
        assert_eq!(saved.disc_focus_x, 24.0);
        assert!(clear_music_disc_at(&library).unwrap().disc_path.is_none());
    }

    #[test]
    fn validates_existing_library_without_initializing_regular_folders() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        assert_eq!(
            validate_existing_library_at(&library).unwrap(),
            library.canonicalize().unwrap()
        );
        assert_eq!(
            validate_existing_library_at(root.path()).unwrap(),
            library.canonicalize().unwrap()
        );

        let regular = root.path().join("普通文件夹");
        fs::create_dir(&regular).unwrap();
        let before = fs::read_dir(&regular).unwrap().count();
        assert!(validate_existing_library_at(&regular)
            .unwrap_err()
            .contains("缺少 database/pretend-note.db"));
        assert_eq!(fs::read_dir(&regular).unwrap().count(), before);
    }

    #[test]
    fn rejects_corrupt_or_newer_existing_libraries() {
        let corrupt_root = tempfile::tempdir().unwrap();
        let corrupt = corrupt_root.path().join(LIBRARY_NAME);
        fs::create_dir_all(corrupt.join("database")).unwrap();
        fs::create_dir_all(corrupt.join("notes")).unwrap();
        fs::create_dir_all(corrupt.join("config")).unwrap();
        fs::write(database_path(&corrupt), b"not a sqlite database").unwrap();
        assert!(validate_existing_library_at(&corrupt)
            .unwrap_err()
            .contains("资料库数据库完整性检查失败"));

        let newer_root = tempfile::tempdir().unwrap();
        let newer = initialize_library_at(newer_root.path()).unwrap();
        open_database(&newer)
            .unwrap()
            .execute(
                "INSERT INTO schema_migrations(version, applied_at) VALUES(99, 0)",
                [],
            )
            .unwrap();
        assert!(validate_existing_library_at(&newer)
            .unwrap_err()
            .contains("来自更新版本"));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_state,
            initialize_library,
            switch_library,
            list_notes,
            create_note,
            get_note,
            get_note_annotations,
            save_note_annotations,
            get_note_disk_snapshot,
            accept_external_note,
            save_note,
            move_note_location,
            attach_note_image,
            attach_note_clipboard_image,
            set_note_cover,
            update_note_cover_crop,
            clear_note_cover,
            move_note_to_trash,
            list_trashed_notes,
            restore_note,
            permanently_delete_note,
            get_page_backgrounds,
            set_page_background,
            get_music_visual_settings,
            save_music_disc,
            clear_music_disc,
            get_profile_settings,
            save_profile_settings,
            get_shortcut_settings,
            save_shortcut_settings,
            get_appearance_settings,
            save_appearance_settings,
            get_reader_settings,
            save_reader_settings,
            get_assistant_settings,
            save_assistant_settings,
            get_reading_progress,
            save_reading_progress,
            list_templates,
            save_template,
            delete_template,
            create_note_from_template,
            preview_markdown_import,
            import_markdown,
            estimate_backup,
            export_backup,
            inspect_backup,
            restore_backup,
            list_music_tracks,
            import_music,
            replace_music_lyrics,
            update_music_metadata,
            clear_music_lyrics,
            move_music_to_trash,
            list_trashed_music,
            restore_music,
            permanently_delete_music,
            list_music_playlists,
            create_music_playlist,
            rename_music_playlist,
            delete_music_playlist,
            set_music_playlist_track,
            mark_music_played,
            list_galgames,
            get_galgame,
            save_galgame,
            read_galgame_draft,
            write_galgame_draft,
            stage_galgame_draft_image,
            clear_galgame_draft,
            list_favorite_galgame_screenshots,
            set_galgame_screenshot_favorite,
            preview_local_image,
            get_check_ins,
            set_check_in,
            get_daily_tasks,
            create_daily_task,
            update_daily_task,
            increment_daily_task_pomodoro,
            delete_daily_task,
            get_organization,
            create_notebook,
            create_category,
            rename_notebook,
            rename_category,
            delete_empty_notebook,
            delete_empty_category,
            set_notebook_cover,
            update_notebook_cover_crop,
            clear_notebook_cover,
            m18::search_notes,
            m18::set_note_state,
            m18::list_bookmarks,
            m18::save_bookmark,
            m18::mark_bookmark_opened,
            m18::delete_bookmark
            ,v11::get_auto_backup_settings
            ,v11::save_auto_backup_settings
            ,v11::run_auto_backup_if_due
            ,v11::run_auto_backup_now
            ,v11::inspect_library_health
            ,v11::scan_unused_resources
            ,v11::quarantine_unused_resources
            ,v11::list_quarantined_resources
            ,v11::preview_managed_resource
            ,v11::permanently_delete_quarantined_resources
            ,v11::move_galgame_to_trash
            ,v11::list_trashed_galgames
            ,v11::restore_galgame
            ,v11::permanently_delete_galgame
            ,knowledge_maps::list_knowledge_maps
            ,knowledge_maps::list_trashed_knowledge_maps
            ,knowledge_maps::create_knowledge_map
            ,knowledge_maps::get_knowledge_map
            ,knowledge_maps::save_knowledge_map
            ,knowledge_maps::snapshot_knowledge_map
            ,knowledge_maps::list_knowledge_map_snapshots
            ,knowledge_maps::restore_knowledge_map_snapshot
            ,knowledge_maps::move_knowledge_map_to_trash
            ,knowledge_maps::restore_knowledge_map
            ,knowledge_maps::permanently_delete_knowledge_map
            ,knowledge_maps::export_knowledge_map_json
            ,knowledge_maps::export_knowledge_map_png
            ,knowledge_maps::set_knowledge_map_cover
            ,knowledge_maps::update_knowledge_map_cover_crop
            ,knowledge_maps::clear_knowledge_map_cover
            ,knowledge_maps::update_knowledge_map_metadata
            ,knowledge_maps::import_knowledge_map_node_image
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
