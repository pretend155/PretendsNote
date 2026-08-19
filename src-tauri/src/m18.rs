use super::*;
use reqwest::blocking::Client;
use reqwest::header::CONTENT_TYPE;
use std::time::Duration;
use url::Url;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NoteSearchHit {
    id: String,
    snippet: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Bookmark {
    id: String,
    url: String,
    site_title: String,
    custom_title: Option<String>,
    title: String,
    description: String,
    category: String,
    tags: Vec<String>,
    site_icon_path: Option<String>,
    custom_icon_path: Option<String>,
    icon_path: Option<String>,
    favorite: bool,
    pinned_at: Option<i64>,
    created_at: i64,
    updated_at: i64,
    last_opened_at: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SaveBookmarkInput {
    id: Option<String>,
    url: String,
    title: String,
    use_site_title: bool,
    description: String,
    category: String,
    tags: Vec<String>,
    favorite: bool,
    pinned: bool,
    custom_icon_source_path: Option<String>,
    clear_custom_icon: bool,
    refresh_metadata: bool,
}

fn backup_before_v9(connection: &Connection) -> Result<(), String> {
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
    let backup = backup_directory.join(format!("database-before-v9-{}.db", now_millis()?));
    connection
        .execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
        .map_err(message)?;
    Ok(())
}

pub(crate) fn migrate_v9(connection: &Connection) -> Result<(), String> {
    let version: i64 = connection
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(message)?;
    let note_count: i64 = connection
        .query_row("SELECT COUNT(*) FROM notes", [], |row| row.get(0))
        .unwrap_or(0);
    if version < 9 && note_count > 0 {
        backup_before_v9(connection)?;
    }
    let columns = {
        let mut statement = connection
            .prepare("PRAGMA table_info(notes)")
            .map_err(message)?;
        let result = statement
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(message)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(message)?;
        result
    };
    for (name, sql) in [
        (
            "is_favorite",
            "ALTER TABLE notes ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0",
        ),
        (
            "pinned_at",
            "ALTER TABLE notes ADD COLUMN pinned_at INTEGER",
        ),
        (
            "archived_at",
            "ALTER TABLE notes ADD COLUMN archived_at INTEGER",
        ),
    ] {
        if !columns.iter().any(|column| column == name) {
            connection.execute(sql, []).map_err(message)?;
        }
    }
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS note_search (
                note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                body TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS bookmarks (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                site_title TEXT NOT NULL,
                custom_title TEXT,
                description TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT '未分类',
                tags_json TEXT NOT NULL DEFAULT '[]',
                site_icon_path TEXT,
                custom_icon_path TEXT,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                pinned_at INTEGER,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                last_opened_at INTEGER
            );
            CREATE INDEX IF NOT EXISTS idx_notes_archive_pin
                ON notes(archived_at, pinned_at DESC, updated_at DESC);
            CREATE INDEX IF NOT EXISTS idx_bookmarks_pin_updated
                ON bookmarks(pinned_at DESC, updated_at DESC);",
        )
        .map_err(message)?;
    if version < 9 {
        rebuild_note_search_from_connection(connection)?;
    }
    connection
        .execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (9, ?1)",
            [now_millis()?],
        )
        .map_err(message)?;
    Ok(())
}

fn library_from_connection(connection: &Connection) -> Result<PathBuf, String> {
    connection
        .path()
        .map(PathBuf::from)
        .and_then(|path| path.parent().and_then(Path::parent).map(Path::to_path_buf))
        .ok_or_else(|| "无法确定资料库路径".to_string())
}

fn rebuild_note_search_from_connection(connection: &Connection) -> Result<(), String> {
    let library = library_from_connection(connection)?;
    let mut statement = connection
        .prepare("SELECT id, title, relative_path FROM notes WHERE deleted_at IS NULL")
        .map_err(message)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    for (id, title, relative_path) in rows {
        if let Ok(body) = fs::read_to_string(library.join(relative_path)) {
            connection
                .execute(
                    "INSERT OR REPLACE INTO note_search(note_id, title, body) VALUES (?1, ?2, ?3)",
                    params![id, title, body],
                )
                .map_err(message)?;
        }
    }
    Ok(())
}

pub(crate) fn index_note(
    connection: &Connection,
    id: &str,
    title: &str,
    body: &str,
) -> Result<(), String> {
    connection
        .execute(
            "INSERT OR REPLACE INTO note_search(note_id, title, body) VALUES (?1, ?2, ?3)",
            params![id, title, body],
        )
        .map_err(message)?;
    Ok(())
}

fn matching_snippet(body: &str, query: &str) -> String {
    let compact = Regex::new(r"(?m)^[#>*`\-\d.\s]+|[`*_~\[\]()]")
        .ok()
        .map(|regex| regex.replace_all(body, " ").to_string())
        .unwrap_or_else(|| body.to_string())
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let content = compact.chars().collect::<Vec<_>>();
    let needle = query.to_lowercase().chars().collect::<Vec<_>>();
    let lower = compact.to_lowercase().chars().collect::<Vec<_>>();
    let position = if needle.is_empty() {
        0
    } else {
        lower
            .windows(needle.len())
            .position(|window| window == needle.as_slice())
            .unwrap_or(0)
    };
    let start = position.saturating_sub(34);
    let end = (position + needle.len() + 54).min(content.len());
    format!(
        "{}{}{}",
        if start > 0 { "…" } else { "" },
        content[start..end].iter().collect::<String>(),
        if end < content.len() { "…" } else { "" }
    )
}

pub(crate) fn search_notes_at(
    library: &Path,
    query: &str,
    title_only: bool,
    _archived: bool,
) -> Result<Vec<NoteSearchHit>, String> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let connection = open_database(library)?;
    let condition = if title_only {
        "lower(s.title) LIKE '%' || lower(?1) || '%'"
    } else {
        "(lower(s.title) LIKE '%' || lower(?1) || '%' OR lower(s.body) LIKE '%' || lower(?1) || '%')"
    };
    let sql = format!(
        "SELECT s.note_id, s.body FROM note_search s JOIN notes n ON n.id = s.note_id
         WHERE n.deleted_at IS NULL AND {condition}
         ORDER BY n.pinned_at IS NULL, n.pinned_at DESC, n.updated_at DESC LIMIT 200"
    );
    let mut statement = connection.prepare(&sql).map_err(message)?;
    let rows = statement
        .query_map([query], |row| {
            let body: String = row.get(1)?;
            Ok(NoteSearchHit {
                id: row.get(0)?,
                snippet: matching_snippet(&body, query),
            })
        })
        .map_err(message)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(message)
}

pub(crate) fn set_note_state_at(
    library: &Path,
    id: &str,
    favorite: Option<bool>,
    pinned: Option<bool>,
    archived: Option<bool>,
) -> Result<NoteDocument, String> {
    let connection = open_database(library)?;
    let now = now_millis()?;
    let current = connection
        .query_row(
            "SELECT is_favorite, pinned_at, archived_at FROM notes WHERE id = ?1 AND deleted_at IS NULL",
            [id],
            |row| Ok((row.get::<_, bool>(0)?, row.get::<_, Option<i64>>(1)?, row.get::<_, Option<i64>>(2)?)),
        )
        .map_err(message)?;
    connection
        .execute(
            "UPDATE notes SET is_favorite = ?1, pinned_at = ?2, archived_at = ?3
             WHERE id = ?4 AND deleted_at IS NULL",
            params![
                favorite.unwrap_or(current.0),
                pinned
                    .map(|value| value.then_some(now))
                    .unwrap_or(current.1),
                archived
                    .map(|value| value.then_some(now))
                    .unwrap_or(current.2),
                id
            ],
        )
        .map_err(message)?;
    get_note_at(library, id)
}

fn normalize_url(value: &str) -> Result<Url, String> {
    let url = Url::parse(value.trim()).map_err(|_| "请输入完整有效的网址".to_string())?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err("网址只支持 http:// 或 https://".to_string());
    }
    Ok(url)
}

fn decode_html_text(value: &str) -> String {
    Regex::new(r"(?is)<[^>]+>")
        .ok()
        .map(|regex| regex.replace_all(value, " ").to_string())
        .unwrap_or_else(|| value.to_string())
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn downloaded_image_extension(bytes: &[u8], content_type: Option<&str>) -> Option<&'static str> {
    if bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) {
        Some("png")
    } else if bytes.starts_with(&[255, 216, 255]) {
        Some("jpg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("gif")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else if bytes.starts_with(&[0, 0, 1, 0]) {
        Some("ico")
    } else if content_type.is_some_and(|value| value.contains("image/png")) {
        Some("png")
    } else {
        None
    }
}

fn fetch_site_metadata(directory: &Path, url: &Url) -> Result<(String, Option<String>), String> {
    let client = Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent("PretendsNote/0.1 bookmark metadata")
        .build()
        .map_err(message)?;
    let response = client.get(url.clone()).send().map_err(message)?;
    if !response.status().is_success() {
        return Err(format!("网站返回状态 {}", response.status()));
    }
    let final_url = response.url().clone();
    let mut html = String::new();
    response
        .take(1_500_001)
        .read_to_string(&mut html)
        .map_err(message)?;
    let html: String = html.chars().take(1_500_000).collect();
    let title = Regex::new(r"(?is)<title[^>]*>(.*?)</title>")
        .ok()
        .and_then(|regex| regex.captures(&html))
        .and_then(|captures| captures.get(1))
        .map(|value| decode_html_text(value.as_str()))
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| final_url.host_str().unwrap_or("未命名网站").to_string());
    let link_regex = Regex::new(r"(?is)<link\b[^>]*>").map_err(message)?;
    let rel_regex = Regex::new(r#"(?is)\brel\s*=\s*["']([^"']+)["']"#).map_err(message)?;
    let href_regex = Regex::new(r#"(?is)\bhref\s*=\s*["']([^"']+)["']"#).map_err(message)?;
    let declared_icon_url = link_regex.find_iter(&html).find_map(|tag| {
        let text = tag.as_str();
        let rel = rel_regex
            .captures(text)
            .and_then(|value| value.get(1))?
            .as_str()
            .to_ascii_lowercase();
        if !rel
            .split_whitespace()
            .any(|value| value == "icon" || value == "shortcut")
        {
            return None;
        }
        let href = href_regex
            .captures(text)
            .and_then(|value| value.get(1))?
            .as_str();
        final_url.join(href).ok()
    });
    let fallback_icon_url = final_url.join("/favicon.ico").ok();
    let mut icon_urls = Vec::new();
    if let Some(icon_url) = declared_icon_url {
        icon_urls.push(icon_url);
    }
    if let Some(icon_url) = fallback_icon_url {
        if !icon_urls.contains(&icon_url) {
            icon_urls.push(icon_url);
        }
    }
    let mut icon_path = None;
    for icon_url in icon_urls {
        let Ok(response) = client.get(icon_url).send() else {
            continue;
        };
        if !response.status().is_success() {
            continue;
        }
        let content_type = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .map(str::to_string);
        let mut bytes = Vec::new();
        if response
            .take(2 * 1024 * 1024 + 1)
            .read_to_end(&mut bytes)
            .is_err()
            || bytes.len() > 2 * 1024 * 1024
        {
            continue;
        }
        let Some(extension) = downloaded_image_extension(&bytes, content_type.as_deref()) else {
            continue;
        };
        let file_name = format!("site-icon.{extension}");
        atomic_write(&directory.join(&file_name), &bytes)?;
        icon_path = Some(file_name);
        break;
    }
    Ok((title.chars().take(180).collect(), icon_path))
}

fn resolved_bookmark_image(library: &Path, id: &str, relative: Option<String>) -> Option<String> {
    let relative = relative?;
    let path = library.join("bookmarks").join(id).join(relative);
    path.is_file().then(|| path.to_string_lossy().to_string())
}

fn bookmark_from_row(library: &Path, row: &rusqlite::Row<'_>) -> rusqlite::Result<Bookmark> {
    let id: String = row.get(0)?;
    let site_title: String = row.get(2)?;
    let custom_title: Option<String> = row.get(3)?;
    let site_icon_relative: Option<String> = row.get(7)?;
    let custom_icon_relative: Option<String> = row.get(8)?;
    let site_icon_path = resolved_bookmark_image(library, &id, site_icon_relative);
    let custom_icon_path = resolved_bookmark_image(library, &id, custom_icon_relative);
    Ok(Bookmark {
        id,
        url: row.get(1)?,
        title: custom_title.clone().unwrap_or_else(|| site_title.clone()),
        site_title,
        custom_title,
        description: row.get(4)?,
        category: row.get(5)?,
        tags: serde_json::from_str::<Vec<String>>(&row.get::<_, String>(6)?).unwrap_or_default(),
        icon_path: custom_icon_path.clone().or_else(|| site_icon_path.clone()),
        site_icon_path,
        custom_icon_path,
        favorite: row.get(9)?,
        pinned_at: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
        last_opened_at: row.get(13)?,
    })
}

const BOOKMARK_SELECT: &str = "SELECT id, url, site_title, custom_title, description, category,
    tags_json, site_icon_path, custom_icon_path, is_favorite, pinned_at, created_at, updated_at,
    last_opened_at FROM bookmarks";

pub(crate) fn list_bookmarks_at(library: &Path) -> Result<Vec<Bookmark>, String> {
    let connection = open_database(library)?;
    let mut statement = connection
        .prepare(&format!(
            "{BOOKMARK_SELECT} ORDER BY pinned_at IS NULL, pinned_at DESC, updated_at DESC"
        ))
        .map_err(message)?;
    let result = statement
        .query_map([], |row| bookmark_from_row(library, row))
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    Ok(result)
}

fn get_bookmark_at(library: &Path, id: &str) -> Result<Bookmark, String> {
    let connection = open_database(library)?;
    connection
        .query_row(&format!("{BOOKMARK_SELECT} WHERE id = ?1"), [id], |row| {
            bookmark_from_row(library, row)
        })
        .map_err(message)
}

pub(crate) fn save_bookmark_at(
    library: &Path,
    input: SaveBookmarkInput,
) -> Result<Bookmark, String> {
    let parsed = normalize_url(&input.url)?;
    if let Some(id) = input.id.as_deref() {
        Uuid::parse_str(id).map_err(|_| "网址收藏标识无效".to_string())?;
    }
    let normalized_url = parsed.to_string();
    let connection = open_database(library)?;
    let existing = input
        .id
        .as_deref()
        .and_then(|id| get_bookmark_at(library, id).ok());
    let id = input.id.unwrap_or_else(|| Uuid::new_v4().to_string());
    let directory = library.join("bookmarks").join(&id);
    fs::create_dir_all(&directory).map_err(message)?;
    let refresh = input.refresh_metadata || existing.is_none();
    let fetched = refresh
        .then(|| fetch_site_metadata(&directory, &parsed))
        .transpose()
        .ok()
        .flatten();
    let site_title = fetched
        .as_ref()
        .map(|value| value.0.clone())
        .or_else(|| existing.as_ref().map(|value| value.site_title.clone()))
        .unwrap_or_else(|| parsed.host_str().unwrap_or("未命名网站").to_string());
    let fetched_icon = fetched.and_then(|value| value.1);
    let site_icon_relative = fetched_icon.or_else(|| {
        existing.as_ref().and_then(|value| {
            value
                .site_icon_path
                .as_ref()
                .and_then(|path| Path::new(path).file_name()?.to_str().map(str::to_string))
        })
    });
    let custom_title = if input.use_site_title {
        None
    } else {
        let value: String = input.title.trim().chars().take(180).collect();
        (!value.is_empty() && value != site_title).then_some(value)
    };
    let custom_icon_relative = if let Some(source) = input.custom_icon_source_path.as_deref() {
        Some(atomic_copy_image(
            Path::new(source),
            &directory,
            "custom-icon",
        )?)
    } else if input.clear_custom_icon {
        None
    } else {
        existing.as_ref().and_then(|value| {
            value
                .custom_icon_path
                .as_ref()
                .and_then(|path| Path::new(path).file_name()?.to_str().map(str::to_string))
        })
    };
    let timestamp = now_millis()?;
    let created_at = existing
        .as_ref()
        .map(|value| value.created_at)
        .unwrap_or(timestamp);
    let previous_pinned = existing.as_ref().and_then(|value| value.pinned_at);
    let pinned_at = if input.pinned {
        previous_pinned.or(Some(timestamp))
    } else {
        None
    };
    let tags_json = serde_json::to_string(&normalize_tags(input.tags)).map_err(message)?;
    let category: String = input.category.trim().chars().take(80).collect();
    connection
        .execute(
            "INSERT INTO bookmarks(id, url, site_title, custom_title, description, category,
             tags_json, site_icon_path, custom_icon_path, is_favorite, pinned_at, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)
             ON CONFLICT(id) DO UPDATE SET url=excluded.url, site_title=excluded.site_title,
             custom_title=excluded.custom_title, description=excluded.description,
             category=excluded.category, tags_json=excluded.tags_json,
             site_icon_path=excluded.site_icon_path, custom_icon_path=excluded.custom_icon_path,
             is_favorite=excluded.is_favorite, pinned_at=excluded.pinned_at,
             updated_at=excluded.updated_at",
            params![
                id, normalized_url, site_title, custom_title,
                input.description.trim().chars().take(1000).collect::<String>(),
                if category.is_empty() { "未分类".to_string() } else { category },
                tags_json, site_icon_relative, custom_icon_relative, input.favorite,
                pinned_at, created_at, timestamp
            ],
        )
        .map_err(message)?;
    get_bookmark_at(library, &id)
}

pub(crate) fn mark_bookmark_opened_at(library: &Path, id: &str) -> Result<Bookmark, String> {
    Uuid::parse_str(id).map_err(|_| "网址收藏标识无效".to_string())?;
    let connection = open_database(library)?;
    connection
        .execute(
            "UPDATE bookmarks SET last_opened_at = ?1 WHERE id = ?2",
            params![now_millis()?, id],
        )
        .map_err(message)?;
    get_bookmark_at(library, id)
}

pub(crate) fn delete_bookmark_at(library: &Path, id: &str) -> Result<(), String> {
    Uuid::parse_str(id).map_err(|_| "网址收藏标识无效".to_string())?;
    let directory = library.join("bookmarks").join(id);
    let staging = library
        .join("bookmarks")
        .join(format!(".deleting-{}", Uuid::new_v4()));
    if directory.exists() {
        fs::rename(&directory, &staging).map_err(message)?;
    }
    let connection = open_database(library)?;
    if let Err(error) = connection.execute("DELETE FROM bookmarks WHERE id = ?1", [id]) {
        if staging.exists() {
            let _ = fs::rename(&staging, &directory);
        }
        return Err(message(error));
    }
    if staging.exists() {
        fs::remove_dir_all(staging).map_err(message)?;
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn search_notes(
    app: tauri::AppHandle,
    query: String,
    title_only: bool,
    archived: bool,
) -> Result<Vec<NoteSearchHit>, String> {
    search_notes_at(&library_path(&app)?, &query, title_only, archived)
}

#[tauri::command]
pub(crate) fn set_note_state(
    app: tauri::AppHandle,
    id: String,
    favorite: Option<bool>,
    pinned: Option<bool>,
    archived: Option<bool>,
) -> Result<NoteDocument, String> {
    set_note_state_at(&library_path(&app)?, &id, favorite, pinned, archived)
}

#[tauri::command]
pub(crate) fn list_bookmarks(app: tauri::AppHandle) -> Result<Vec<Bookmark>, String> {
    list_bookmarks_at(&library_path(&app)?)
}

#[tauri::command]
pub(crate) fn save_bookmark(
    app: tauri::AppHandle,
    input: SaveBookmarkInput,
) -> Result<Bookmark, String> {
    save_bookmark_at(&library_path(&app)?, input)
}

#[tauri::command]
pub(crate) fn mark_bookmark_opened(app: tauri::AppHandle, id: String) -> Result<Bookmark, String> {
    mark_bookmark_opened_at(&library_path(&app)?, &id)
}

#[tauri::command]
pub(crate) fn delete_bookmark(app: tauri::AppHandle, id: String) -> Result<(), String> {
    delete_bookmark_at(&library_path(&app)?, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn searches_chinese_markdown_and_persists_note_states() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("线程池复习".into()),
                notebook: Some("学习".into()),
                category: Some("Java".into()),
                content: Some("# 并发\n\n拒绝策略用于线程池无法接收新任务时。".into()),
            },
        )
        .unwrap();
        let hits = search_notes_at(&library, "拒绝策略", false, false).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, note.summary.id);
        assert!(hits[0].snippet.contains("拒绝策略"));

        let changed = set_note_state_at(
            &library,
            &note.summary.id,
            Some(true),
            Some(true),
            Some(true),
        )
        .unwrap();
        assert!(changed.summary.is_favorite);
        assert!(changed.summary.pinned_at.is_some());
        assert!(changed.summary.archived_at.is_some());
        assert_eq!(
            search_notes_at(&library, "拒绝策略", false, false)
                .unwrap()
                .len(),
            1
        );
    }

    #[test]
    fn saves_and_directly_deletes_bookmarks_without_path_escape() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let bookmark = save_bookmark_at(
            &library,
            SaveBookmarkInput {
                id: None,
                url: "http://127.0.0.1:9/docs".into(),
                title: "本地文档入口".into(),
                use_site_title: false,
                description: "网络失败时仍应保存".into(),
                category: "文档".into(),
                tags: vec!["测试".into()],
                favorite: true,
                pinned: true,
                custom_icon_source_path: None,
                clear_custom_icon: false,
                refresh_metadata: true,
            },
        )
        .unwrap();
        assert_eq!(bookmark.title, "本地文档入口");
        assert!(bookmark.favorite);
        assert!(bookmark.pinned_at.is_some());
        assert_eq!(list_bookmarks_at(&library).unwrap().len(), 1);
        assert!(delete_bookmark_at(&library, "../../outside").is_err());
        delete_bookmark_at(&library, &bookmark.id).unwrap();
        assert!(list_bookmarks_at(&library).unwrap().is_empty());
        assert!(!library.join("bookmarks").join(bookmark.id).exists());
    }

    #[test]
    fn backs_up_and_restores_bookmarks_with_custom_icons() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let icon = root.path().join("bookmark-icon.png");
        fs::write(&icon, [137, 80, 78, 71, 13, 10, 26, 10]).unwrap();
        let bookmark = save_bookmark_at(
            &library,
            SaveBookmarkInput {
                id: None,
                url: "http://127.0.0.1:9/backup".into(),
                title: "备份里的网址".into(),
                use_site_title: false,
                description: "网址资料应和自定义图标一起迁移".into(),
                category: "资料".into(),
                tags: vec!["备份".into()],
                favorite: false,
                pinned: false,
                custom_icon_source_path: Some(icon.to_string_lossy().to_string()),
                clear_custom_icon: false,
                refresh_metadata: false,
            },
        )
        .unwrap();
        let export_directory = root.path().join("exports");
        let restore_directory = root.path().join("restored");
        fs::create_dir_all(&export_directory).unwrap();
        fs::create_dir_all(&restore_directory).unwrap();
        let report = export_backup_at(&library, &export_directory, false).unwrap();
        let inspection = inspect_backup_at(Path::new(&report.path)).unwrap();
        assert!(
            inspection
                .area_counts
                .get("bookmarks")
                .copied()
                .unwrap_or(0)
                > 0
        );
        let (restored, _) =
            extract_backup_to_new_library(&library, Path::new(&report.path), &restore_directory)
                .unwrap();
        let restored_bookmarks = list_bookmarks_at(&restored).unwrap();
        assert_eq!(restored_bookmarks.len(), 1);
        assert_eq!(restored_bookmarks[0].title, "备份里的网址");
        let restored_icon = restored_bookmarks[0]
            .custom_icon_path
            .as_ref()
            .map(|relative| restored.join(relative))
            .unwrap();
        assert!(restored_icon.is_file());
        assert_eq!(restored_bookmarks[0].id, bookmark.id);
    }

    #[test]
    fn keeps_site_title_when_declared_icon_fails_and_uses_fallback_icon() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            for _ in 0..3 {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = [0u8; 1024];
                let length = stream.read(&mut request).unwrap();
                let request = String::from_utf8_lossy(&request[..length]);
                let path = request
                    .lines()
                    .next()
                    .and_then(|line| line.split_whitespace().nth(1))
                    .unwrap_or("/");
                let (status, content_type, body): (&str, &str, Vec<u8>) = match path {
                    "/page" => (
                        "200 OK",
                        "text/html; charset=utf-8",
                        b"<title>Local Bookmark Title</title><link rel=\"icon\" href=\"/missing.ico\">"
                            .to_vec(),
                    ),
                    "/favicon.ico" => (
                        "200 OK",
                        "image/x-icon",
                        vec![0, 0, 1, 0, 1, 0, 0, 0],
                    ),
                    _ => ("404 Not Found", "text/plain", b"missing".to_vec()),
                };
                let header = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                stream.write_all(header.as_bytes()).unwrap();
                stream.write_all(&body).unwrap();
            }
        });
        let root = tempfile::tempdir().unwrap();
        let (title, icon) = fetch_site_metadata(
            root.path(),
            &Url::parse(&format!("http://{address}/page")).unwrap(),
        )
        .unwrap();
        server.join().unwrap();
        assert_eq!(title, "Local Bookmark Title");
        assert_eq!(icon.as_deref(), Some("site-icon.ico"));
        assert!(root.path().join("site-icon.ico").is_file());
    }

    #[test]
    fn backs_up_and_rebuilds_search_when_upgrading_to_v9() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let note = create_note_at(
            &library,
            CreateNoteInput {
                title: Some("迁移检索".into()),
                notebook: None,
                category: None,
                content: Some("旧资料库中的中文正文".into()),
            },
        )
        .unwrap();
        let connection = open_database(&library).unwrap();
        connection
            .execute("DELETE FROM schema_migrations WHERE version >= 9", [])
            .unwrap();
        connection.execute("DROP TABLE note_search", []).unwrap();
        connection.execute("DROP TABLE bookmarks", []).unwrap();
        migrate_v9(&connection).unwrap();
        assert_eq!(
            search_notes_at(&library, "中文正文", false, false).unwrap()[0].id,
            note.summary.id
        );
        assert!(library
            .join("backups")
            .read_dir()
            .unwrap()
            .any(|entry| entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with("database-before-v9-")));
    }
}
