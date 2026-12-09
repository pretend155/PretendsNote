use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use std::{collections::HashSet, fs, path::Path};
use uuid::Uuid;

use super::{library_path, message, now_millis, open_database, supported_image};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeMapSummary {
    id: String,
    title: String,
    description: String,
    favorite: bool,
    node_count: i64,
    note_count: i64,
    created_at: i64,
    updated_at: i64,
    deleted_at: Option<i64>,
    cover_path: Option<String>,
    cover_focus_x: f64,
    cover_focus_y: f64,
    cover_zoom: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeMapDocument {
    #[serde(flatten)]
    summary: KnowledgeMapSummary,
    document_json: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeNodeImage {
    relative_path: String,
    absolute_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeMapSnapshotSummary {
    id: String,
    reason: String,
    created_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveKnowledgeMapInput {
    id: String,
    title: String,
    description: String,
    favorite: bool,
    node_count: i64,
    note_count: i64,
    document_json: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateKnowledgeMapInput {
    title: String,
    description: String,
    template: String,
}

fn summary_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<KnowledgeMapSummary> {
    Ok(KnowledgeMapSummary {
        id: row.get(0)?,
        title: row.get(1)?,
        description: row.get(2)?,
        favorite: row.get::<_, i64>(3)? != 0,
        node_count: row.get(4)?,
        note_count: row.get(5)?,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
        deleted_at: row.get(8)?,
        cover_path: row.get(9)?,
        cover_focus_x: row.get(10)?,
        cover_focus_y: row.get(11)?,
        cover_zoom: row.get(12)?,
    })
}

pub fn migrate(connection: &Connection) -> Result<(), String> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS knowledge_maps (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            favorite INTEGER NOT NULL DEFAULT 0,
            node_count INTEGER NOT NULL DEFAULT 0,
            note_count INTEGER NOT NULL DEFAULT 0,
            document_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            deleted_at INTEGER,
            cover_relative_path TEXT,
            cover_focus_x REAL NOT NULL DEFAULT 50.0,
            cover_focus_y REAL NOT NULL DEFAULT 50.0,
            cover_zoom REAL NOT NULL DEFAULT 1.0
        );
        CREATE INDEX IF NOT EXISTS idx_knowledge_maps_recent
            ON knowledge_maps(deleted_at, updated_at DESC);
        CREATE TABLE IF NOT EXISTS knowledge_map_snapshots (
            id TEXT PRIMARY KEY,
            map_id TEXT NOT NULL REFERENCES knowledge_maps(id) ON DELETE CASCADE,
            reason TEXT NOT NULL,
            document_json TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_knowledge_snapshots_map
            ON knowledge_map_snapshots(map_id, created_at DESC);"
    ).map_err(message)?;
    let columns = connection.prepare("PRAGMA table_info(knowledge_maps)").map_err(message)?
        .query_map([], |row| row.get::<_, String>(1)).map_err(message)?
        .collect::<Result<Vec<_>, _>>().map_err(message)?;
    if !columns.iter().any(|value| value == "cover_relative_path") { connection.execute("ALTER TABLE knowledge_maps ADD COLUMN cover_relative_path TEXT", []).map_err(message)?; }
    if !columns.iter().any(|value| value == "cover_focus_x") { connection.execute("ALTER TABLE knowledge_maps ADD COLUMN cover_focus_x REAL NOT NULL DEFAULT 50.0", []).map_err(message)?; }
    if !columns.iter().any(|value| value == "cover_focus_y") { connection.execute("ALTER TABLE knowledge_maps ADD COLUMN cover_focus_y REAL NOT NULL DEFAULT 50.0", []).map_err(message)?; }
    if !columns.iter().any(|value| value == "cover_zoom") { connection.execute("ALTER TABLE knowledge_maps ADD COLUMN cover_zoom REAL NOT NULL DEFAULT 1.0", []).map_err(message)?; }
    connection.execute(
        "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (11, ?1)",
        [now_millis()?],
    ).map_err(message)?;
    Ok(())
}

fn default_document(template: &str) -> String {
    let (nodes, edges, groups) = match template {
        "course" => (
            serde_json::json!([
                {"id":"root","type":"knowledge","position":{"x":80,"y":210},"data":{"title":"课程主题","summary":"从这里建立章节与概念","body":"","displayMode":"compact","color":"rose","noteIds":[],"collapsed":false}},
                {"id":"chapter","type":"knowledge","position":{"x":390,"y":120},"data":{"title":"第一章","summary":"整理核心概念","body":"","displayMode":"compact","color":"violet","noteIds":[],"collapsed":false}},
                {"id":"practice","type":"knowledge","position":{"x":390,"y":310},"data":{"title":"练习与复盘","summary":"关联习题和复盘笔记","body":"","displayMode":"compact","color":"blue","noteIds":[],"collapsed":false}}
            ]),
            serde_json::json!([
                {"id":"e-root-chapter","source":"root","target":"chapter","type":"knowledge","data":{"label":"包含","relationType":"contains","direction":"forward","lineStyle":"solid"}},
                {"id":"e-root-practice","source":"root","target":"practice","type":"knowledge","data":{"label":"延伸","relationType":"extends","direction":"forward","lineStyle":"dashed"}}
            ]),
            serde_json::json!([]),
        ),
        "system" => (
            serde_json::json!([
                {"id":"core","type":"knowledge","position":{"x":330,"y":210},"data":{"title":"系统核心","summary":"描述系统职责与边界","body":"","displayMode":"compact","color":"rose","noteIds":[],"collapsed":false}},
                {"id":"input","type":"knowledge","position":{"x":40,"y":100},"data":{"title":"输入层","summary":"入口与校验","body":"","displayMode":"compact","color":"blue","noteIds":[],"collapsed":false}},
                {"id":"storage","type":"knowledge","position":{"x":650,"y":310},"data":{"title":"数据层","summary":"存储与一致性","body":"","displayMode":"compact","color":"violet","noteIds":[],"collapsed":false}}
            ]),
            serde_json::json!([
                {"id":"e-input-core","source":"input","target":"core","type":"knowledge","data":{"label":"前置","relationType":"prerequisite","direction":"forward","lineStyle":"solid"}},
                {"id":"e-core-storage","source":"core","target":"storage","type":"knowledge","data":{"label":"依赖","relationType":"depends","direction":"forward","lineStyle":"solid"}}
            ]),
            serde_json::json!([]),
        ),
        "troubleshoot" => (
            serde_json::json!([
                {"id":"question","type":"knowledge","position":{"x":40,"y":190},"data":{"title":"问题现象","summary":"准确记录错误与发生条件","body":"","displayMode":"compact","color":"rose","noteIds":[],"collapsed":false}},
                {"id":"check","type":"knowledge","position":{"x":350,"y":90},"data":{"title":"检查路径","summary":"从最可能的原因开始","body":"","displayMode":"compact","color":"violet","noteIds":[],"collapsed":false}},
                {"id":"solution","type":"knowledge","position":{"x":660,"y":190},"data":{"title":"解决与验证","summary":"记录修复步骤和验证结果","body":"","displayMode":"compact","color":"blue","noteIds":[],"collapsed":false}}
            ]),
            serde_json::json!([
                {"id":"e-question-check","source":"question","target":"check","type":"knowledge","data":{"label":"排查","relationType":"因果","direction":"forward","lineStyle":"solid"}},
                {"id":"e-check-solution","source":"check","target":"solution","type":"knowledge","data":{"label":"验证","relationType":"保障","direction":"forward","lineStyle":"solid"}}
            ]), serde_json::json!([]),
        ),
        "compare" => (
            serde_json::json!([
                {"id":"topic","type":"knowledge","position":{"x":360,"y":40},"data":{"title":"比较主题","summary":"先写下共同问题","body":"","displayMode":"compact","color":"rose","noteIds":[],"collapsed":false}},
                {"id":"left","type":"knowledge","position":{"x":80,"y":260},"data":{"title":"方案 A","summary":"优势、限制与适用场景","body":"## 方案 A\n\n- 优势\n- 限制\n- 适用场景","displayMode":"long","color":"violet","noteIds":[],"collapsed":false},"style":{"width":320,"height":220}},
                {"id":"right","type":"knowledge","position":{"x":610,"y":260},"data":{"title":"方案 B","summary":"优势、限制与适用场景","body":"## 方案 B\n\n- 优势\n- 限制\n- 适用场景","displayMode":"long","color":"blue","noteIds":[],"collapsed":false},"style":{"width":320,"height":220}}
            ]),
            serde_json::json!([
                {"id":"e-topic-left","source":"topic","target":"left","type":"knowledge","data":{"label":"对比","relationType":"对比","direction":"both","lineStyle":"dashed"}},
                {"id":"e-topic-right","source":"topic","target":"right","type":"knowledge","data":{"label":"对比","relationType":"对比","direction":"both","lineStyle":"dashed"}}
            ]), serde_json::json!([]),
        ),
        _ => (serde_json::json!([]), serde_json::json!([]), serde_json::json!([])),
    };
    serde_json::json!({
        "version": 1,
        "nodes": nodes,
        "edges": edges,
        "groups": groups,
        "viewport": {"x": 0, "y": 0, "zoom": 1}
    }).to_string()
}

fn list_at(library: &Path, trashed: bool) -> Result<Vec<KnowledgeMapSummary>, String> {
    let connection = open_database(library)?;
    let sql = if trashed {
        "SELECT id,title,description,favorite,node_count,note_count,created_at,updated_at,deleted_at,cover_relative_path,cover_focus_x,cover_focus_y,cover_zoom FROM knowledge_maps WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC"
    } else {
        "SELECT id,title,description,favorite,node_count,note_count,created_at,updated_at,deleted_at,cover_relative_path,cover_focus_x,cover_focus_y,cover_zoom FROM knowledge_maps WHERE deleted_at IS NULL ORDER BY favorite DESC,updated_at DESC"
    };
    let mut statement = connection.prepare(sql).map_err(message)?;
    let output = statement.query_map([], summary_from_row).map_err(message)?
        .collect::<Result<Vec<_>, _>>().map_err(message)?;
    Ok(output.into_iter().map(|mut summary| { summary.cover_path = cover_path(library, summary.cover_path); summary }).collect())
}

#[tauri::command]
pub fn list_knowledge_maps(app: tauri::AppHandle) -> Result<Vec<KnowledgeMapSummary>, String> {
    list_at(&library_path(&app)?, false)
}

#[tauri::command]
pub fn list_trashed_knowledge_maps(app: tauri::AppHandle) -> Result<Vec<KnowledgeMapSummary>, String> {
    let library = library_path(&app)?;
    let cutoff = now_millis()?.saturating_sub(30 * 86_400_000);
    open_database(&library)?.execute("DELETE FROM knowledge_maps WHERE deleted_at IS NOT NULL AND deleted_at<=?1", [cutoff]).map_err(message)?;
    list_at(&library, true)
}

#[tauri::command]
pub fn create_knowledge_map(app: tauri::AppHandle, input: CreateKnowledgeMapInput) -> Result<KnowledgeMapDocument, String> {
    let library = library_path(&app)?;
    let connection = open_database(&library)?;
    let id = Uuid::new_v4().to_string();
    let title: String = input.title.trim().chars().take(80).collect();
    if title.is_empty() { return Err("地图名称不能为空".into()); }
    let description: String = input.description.trim().chars().take(240).collect();
    let document = default_document(&input.template);
    let value: serde_json::Value = serde_json::from_str(&document).map_err(message)?;
    let node_count = value["nodes"].as_array().map_or(0, |items| items.len()) as i64;
    let now = now_millis()?;
    connection.execute(
        "INSERT INTO knowledge_maps(id,title,description,favorite,node_count,note_count,document_json,created_at,updated_at) VALUES(?1,?2,?3,0,?4,0,?5,?6,?6)",
        params![id, title, description, node_count, document, now],
    ).map_err(message)?;
    get_at(&library, &id)
}

fn get_at(library: &Path, id: &str) -> Result<KnowledgeMapDocument, String> {
    let connection = open_database(library)?;
    let document = connection.query_row(
        "SELECT id,title,description,favorite,node_count,note_count,created_at,updated_at,deleted_at,cover_relative_path,cover_focus_x,cover_focus_y,cover_zoom,document_json FROM knowledge_maps WHERE id=?1 AND deleted_at IS NULL",
        [id],
        |row| Ok(KnowledgeMapDocument { summary: summary_from_row(row)?, document_json: row.get(13)? }),
    ).map_err(|_| "知识地图不存在或已进入回收站".to_string())?;
    let mut document = hydrate_cover(library, document);
    if let Ok(mut value) = serde_json::from_str::<serde_json::Value>(&document.document_json) {
        if let Some(nodes) = value.get_mut("nodes").and_then(|item| item.as_array_mut()) {
            for node in nodes {
                if let Some(data) = node.get_mut("data").and_then(|item| item.as_object_mut()) {
                    if let Some(relative) = data.get("imagePath").and_then(|item| item.as_str()) {
                        let absolute = library.join(relative);
                        if absolute.is_file() { data.insert("imageAbsolutePath".into(), serde_json::Value::String(absolute.to_string_lossy().to_string())); }
                    }
                }
            }
        }
        document.document_json = value.to_string();
    }
    Ok(document)
}

#[tauri::command]
pub fn import_knowledge_map_node_image(app: tauri::AppHandle, map_id: String, node_id: String, source_path: String) -> Result<KnowledgeNodeImage, String> {
    let library = library_path(&app)?;
    import_node_image_at(&library, &map_id, &node_id, Path::new(&source_path))
}

fn import_node_image_at(library: &Path, map_id: &str, node_id: &str, source: &Path) -> Result<KnowledgeNodeImage, String> {
    get_at(&library, &map_id)?;
    if !source.is_file() || !supported_image(source)? { return Err("请选择有效的图片".into()); }
    let safe_node: String = node_id.chars().filter(|value| value.is_ascii_alphanumeric() || *value == '-' || *value == '_').take(80).collect();
    let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("png").to_ascii_lowercase();
    let directory = library.join("knowledge-maps").join(&map_id).join("images");
    fs::create_dir_all(&directory).map_err(message)?;
    let file_name = format!("{}-{}.{}", if safe_node.is_empty() { "photo" } else { &safe_node }, Uuid::new_v4(), extension);
    let absolute = directory.join(&file_name);
    fs::copy(source, &absolute).map_err(message)?;
    let relative = format!("knowledge-maps/{map_id}/images/{file_name}");
    Ok(KnowledgeNodeImage { relative_path: relative, absolute_path: absolute.to_string_lossy().to_string() })
}

#[tauri::command]
pub fn get_knowledge_map(app: tauri::AppHandle, id: String) -> Result<KnowledgeMapDocument, String> {
    get_at(&library_path(&app)?, &id)
}

#[tauri::command]
pub fn save_knowledge_map(app: tauri::AppHandle, input: SaveKnowledgeMapInput) -> Result<KnowledgeMapDocument, String> {
    serde_json::from_str::<serde_json::Value>(&input.document_json).map_err(|_| "地图数据无效".to_string())?;
    let title: String = input.title.trim().chars().take(80).collect();
    if title.is_empty() { return Err("地图名称不能为空".into()); }
    let description: String = input.description.trim().chars().take(240).collect();
    let library = library_path(&app)?;
    let connection = open_database(&library)?;
    let changed = connection.execute(
        "UPDATE knowledge_maps SET title=?2,description=?3,favorite=?4,node_count=?5,note_count=?6,document_json=?7,updated_at=?8 WHERE id=?1 AND deleted_at IS NULL",
        params![input.id, title, description, input.favorite as i64, input.node_count.max(0), input.note_count.max(0), input.document_json, now_millis()?],
    ).map_err(message)?;
    if changed != 1 { return Err("知识地图不存在或已进入回收站".into()); }
    get_at(&library, &input.id)
}

#[tauri::command]
pub fn snapshot_knowledge_map(app: tauri::AppHandle, id: String, reason: String) -> Result<(), String> {
    let library = library_path(&app)?;
    let mut connection = open_database(&library)?;
    let document: String = connection.query_row("SELECT document_json FROM knowledge_maps WHERE id=?1 AND deleted_at IS NULL", [&id], |row| row.get(0)).map_err(|_| "知识地图不存在".to_string())?;
    let transaction = connection.transaction().map_err(message)?;
    transaction.execute("INSERT INTO knowledge_map_snapshots(id,map_id,reason,document_json,created_at) VALUES(?1,?2,?3,?4,?5)", params![Uuid::new_v4().to_string(), id, reason.chars().take(80).collect::<String>(), document, now_millis()?]).map_err(message)?;
    transaction.execute("DELETE FROM knowledge_map_snapshots WHERE map_id=?1 AND id NOT IN (SELECT id FROM knowledge_map_snapshots WHERE map_id=?1 ORDER BY created_at DESC LIMIT 20)", [&id]).map_err(message)?;
    transaction.commit().map_err(message)
}

#[tauri::command]
pub fn list_knowledge_map_snapshots(app: tauri::AppHandle, id: String) -> Result<Vec<KnowledgeMapSnapshotSummary>, String> {
    let connection = open_database(&library_path(&app)?)?;
    let mut statement = connection
        .prepare("SELECT id,reason,created_at FROM knowledge_map_snapshots WHERE map_id=?1 ORDER BY created_at DESC LIMIT 20")
        .map_err(message)?;
    let snapshots = statement
        .query_map([id], |row| Ok(KnowledgeMapSnapshotSummary { id: row.get(0)?, reason: row.get(1)?, created_at: row.get(2)? }))
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    Ok(snapshots)
}

#[tauri::command]
pub fn restore_knowledge_map_snapshot(app: tauri::AppHandle, map_id: String, snapshot_id: String) -> Result<KnowledgeMapDocument, String> {
    let library = library_path(&app)?;
    restore_snapshot_at(&library, &map_id, &snapshot_id)
}

fn restore_snapshot_at(library: &Path, map_id: &str, snapshot_id: &str) -> Result<KnowledgeMapDocument, String> {
    let mut connection = open_database(&library)?;
    let current: String = connection
        .query_row("SELECT document_json FROM knowledge_maps WHERE id=?1 AND deleted_at IS NULL", [&map_id], |row| row.get(0))
        .map_err(|_| "知识地图不存在".to_string())?;
    let restored: String = connection
        .query_row(
            "SELECT document_json FROM knowledge_map_snapshots WHERE id=?1 AND map_id=?2",
            params![snapshot_id, map_id],
            |row| row.get(0),
        )
        .map_err(|_| "历史版本不存在".to_string())?;
    let value: serde_json::Value = serde_json::from_str(&restored).map_err(|_| "历史版本数据已损坏".to_string())?;
    let nodes = value.get("nodes").and_then(|item| item.as_array()).ok_or_else(|| "历史版本缺少节点数据".to_string())?;
    let edges_valid = value.get("edges").and_then(|item| item.as_array()).is_some();
    if !edges_valid { return Err("历史版本缺少关系数据".to_string()); }
    let node_count = nodes.iter().filter(|node| !node.get("data").and_then(|data| data.get("group")).and_then(|item| item.as_bool()).unwrap_or(false)).count() as i64;
    let note_ids = nodes.iter().flat_map(|node| {
        node.get("data")
            .and_then(|data| data.get("noteIds"))
            .and_then(|item| item.as_array())
            .into_iter()
            .flatten()
            .filter_map(|item| item.as_str().map(ToOwned::to_owned))
    }).collect::<HashSet<_>>();
    let now = now_millis()?;
    let transaction = connection.transaction().map_err(message)?;
    transaction.execute(
        "INSERT INTO knowledge_map_snapshots(id,map_id,reason,document_json,created_at) VALUES(?1,?2,'恢复历史版本前',?3,?4)",
        params![Uuid::new_v4().to_string(), map_id, current, now],
    ).map_err(message)?;
    let changed = transaction.execute(
        "UPDATE knowledge_maps SET document_json=?2,node_count=?3,note_count=?4,updated_at=?5 WHERE id=?1 AND deleted_at IS NULL",
        params![map_id, restored, node_count, note_ids.len() as i64, now],
    ).map_err(message)?;
    if changed != 1 { return Err("知识地图不存在".to_string()); }
    transaction.execute(
        "DELETE FROM knowledge_map_snapshots WHERE map_id=?1 AND id NOT IN (SELECT id FROM knowledge_map_snapshots WHERE map_id=?1 ORDER BY created_at DESC LIMIT 20)",
        [map_id],
    ).map_err(message)?;
    transaction.commit().map_err(message)?;
    get_at(library, map_id)
}

#[tauri::command]
pub fn move_knowledge_map_to_trash(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let changed = open_database(&library_path(&app)?)?.execute("UPDATE knowledge_maps SET deleted_at=?2,updated_at=?2 WHERE id=?1 AND deleted_at IS NULL", params![id, now_millis()?]).map_err(message)?;
    if changed == 1 { Ok(()) } else { Err("知识地图不存在或已经进入回收站".into()) }
}

#[tauri::command]
pub fn restore_knowledge_map(app: tauri::AppHandle, id: String) -> Result<KnowledgeMapDocument, String> {
    let library = library_path(&app)?;
    let connection = open_database(&library)?;
    let changed = connection.execute("UPDATE knowledge_maps SET deleted_at=NULL,updated_at=?2 WHERE id=?1 AND deleted_at IS NOT NULL", params![id, now_millis()?]).map_err(message)?;
    if changed != 1 { return Err("知识地图不在回收站中".into()); }
    get_at(&library, &id)
}

#[tauri::command]
pub fn permanently_delete_knowledge_map(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let library = library_path(&app)?;
    let connection = open_database(&library)?;
    let cover: Option<String> = connection.query_row("SELECT cover_relative_path FROM knowledge_maps WHERE id=?1 AND deleted_at IS NOT NULL", [&id], |row| row.get(0)).unwrap_or(None);
    let changed = connection.execute("DELETE FROM knowledge_maps WHERE id=?1 AND deleted_at IS NOT NULL", [&id]).map_err(message)?;
    if changed == 1 { if let Some(relative) = cover { let _ = fs::remove_file(library.join(relative)); } let _ = fs::remove_dir_all(library.join("knowledge-maps").join(&id)); }
    if changed == 1 { Ok(()) } else { Err("知识地图不在回收站中".into()) }
}

fn cover_path(library: &Path, relative: Option<String>) -> Option<String> {
    let path = library.join(relative?);
    path.is_file().then(|| path.to_string_lossy().to_string())
}

fn hydrate_cover(library: &Path, mut document: KnowledgeMapDocument) -> KnowledgeMapDocument {
    document.summary.cover_path = cover_path(library, document.summary.cover_path);
    document
}

#[tauri::command]
pub fn set_knowledge_map_cover(app: tauri::AppHandle, id: String, source_path: String, focus_x: f64, focus_y: f64, zoom: f64) -> Result<KnowledgeMapDocument, String> {
    set_cover_at(&library_path(&app)?, &id, Path::new(&source_path), focus_x, focus_y, zoom)
}

fn set_cover_at(library: &Path, id: &str, source: &Path, focus_x: f64, focus_y: f64, zoom: f64) -> Result<KnowledgeMapDocument, String> {
    if !source.is_file() || !supported_image(source)? { return Err("请选择有效的图片".into()); }
    let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("png").to_ascii_lowercase();
    let directory = library.join("themes").join("knowledge-maps"); fs::create_dir_all(&directory).map_err(message)?;
    let relative = format!("themes/knowledge-maps/{id}-{}.{}", Uuid::new_v4(), extension);
    fs::copy(source, library.join(&relative)).map_err(message)?;
    let connection = open_database(&library)?;
    let previous: Option<String> = connection.query_row("SELECT cover_relative_path FROM knowledge_maps WHERE id=?1", [id], |row| row.get(0)).unwrap_or(None);
    let changed = connection.execute("UPDATE knowledge_maps SET cover_relative_path=?2,cover_focus_x=?3,cover_focus_y=?4,cover_zoom=?5,updated_at=?6 WHERE id=?1 AND deleted_at IS NULL", params![id, relative, focus_x.clamp(0.0,100.0), focus_y.clamp(0.0,100.0), zoom.clamp(1.0,2.0), now_millis()?]).map_err(message)?;
    if changed != 1 { let _ = fs::remove_file(library.join(&relative)); return Err("知识地图不存在".into()); }
    if let Some(old) = previous { let _ = fs::remove_file(library.join(old)); }
    get_at(library, id)
}

#[tauri::command]
pub fn update_knowledge_map_cover_crop(app: tauri::AppHandle, id: String, focus_x: f64, focus_y: f64, zoom: f64) -> Result<KnowledgeMapDocument, String> {
    let library = library_path(&app)?;
    open_database(&library)?.execute("UPDATE knowledge_maps SET cover_focus_x=?2,cover_focus_y=?3,cover_zoom=?4,updated_at=?5 WHERE id=?1 AND deleted_at IS NULL AND cover_relative_path IS NOT NULL", params![id, focus_x.clamp(0.0,100.0), focus_y.clamp(0.0,100.0), zoom.clamp(1.0,2.0), now_millis()?]).map_err(message)?;
    get_at(&library, &id)
}

#[tauri::command]
pub fn clear_knowledge_map_cover(app: tauri::AppHandle, id: String) -> Result<KnowledgeMapDocument, String> {
    let library = library_path(&app)?; let connection = open_database(&library)?;
    let previous: Option<String> = connection.query_row("SELECT cover_relative_path FROM knowledge_maps WHERE id=?1", [&id], |row| row.get(0)).unwrap_or(None);
    connection.execute("UPDATE knowledge_maps SET cover_relative_path=NULL,cover_focus_x=50,cover_focus_y=50,cover_zoom=1,updated_at=?2 WHERE id=?1 AND deleted_at IS NULL", params![id, now_millis()?]).map_err(message)?;
    if let Some(old) = previous { let _ = fs::remove_file(library.join(old)); }
    get_at(&library, &id)
}

#[tauri::command]
pub fn update_knowledge_map_metadata(app: tauri::AppHandle, id: String, title: String, description: String) -> Result<KnowledgeMapDocument, String> {
    let title: String = title.trim().chars().take(80).collect();
    if title.is_empty() { return Err("地图名称不能为空".into()); }
    let description: String = description.trim().chars().take(240).collect();
    let library = library_path(&app)?;
    let changed = open_database(&library)?.execute(
        "UPDATE knowledge_maps SET title=?2,description=?3,updated_at=?4 WHERE id=?1 AND deleted_at IS NULL",
        params![id, title, description, now_millis()?],
    ).map_err(message)?;
    if changed != 1 { return Err("知识地图不存在或已进入回收站".into()); }
    get_at(&library, &id)
}

#[tauri::command]
pub fn export_knowledge_map_json(app: tauri::AppHandle, id: String, destination_path: String) -> Result<String, String> {
    let document = get_at(&library_path(&app)?, &id)?;
    let destination = Path::new(&destination_path);
    if let Some(parent) = destination.parent() { fs::create_dir_all(parent).map_err(message)?; }
    let payload = serde_json::json!({"version":1,"map":document.summary,"document":serde_json::from_str::<serde_json::Value>(&document.document_json).map_err(message)?});
    fs::write(destination, serde_json::to_vec_pretty(&payload).map_err(message)?).map_err(message)?;
    Ok(destination.to_string_lossy().to_string())
}

#[tauri::command]
pub fn export_knowledge_map_png(destination_path: String, data_url: String) -> Result<String, String> {
    let encoded = data_url.split_once(',').map(|(_, value)| value).ok_or_else(|| "PNG 数据无效".to_string())?;
    let bytes = BASE64.decode(encoded).map_err(message)?;
    if !bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) { return Err("导出内容不是有效 PNG".into()); }
    let destination = Path::new(&destination_path);
    if let Some(parent) = destination.parent() { fs::create_dir_all(parent).map_err(message)?; }
    fs::write(destination, bytes).map_err(message)?;
    Ok(destination.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::initialize_library_at;

    #[test]
    fn migrates_and_round_trips_a_unicode_map() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let connection = open_database(&library).unwrap();
        let id = Uuid::new_v4().to_string();
        let now = now_millis().unwrap();
        let document = default_document("course");
        connection.execute(
            "INSERT INTO knowledge_maps(id,title,description,favorite,node_count,note_count,document_json,created_at,updated_at) VALUES(?1,'消息可靠性','中文知识地图',1,3,2,?2,?3,?3)",
            params![id, document, now],
        ).unwrap();
        drop(connection);
        let stored = get_at(&library, &id).unwrap();
        assert_eq!(stored.summary.title, "消息可靠性");
        assert_eq!(stored.summary.node_count, 3);
        assert_eq!(list_at(&library, false).unwrap().len(), 1);
    }

    #[test]
    fn rejects_non_png_export_payloads() {
        let target = tempfile::tempdir().unwrap().path().join("bad.png");
        assert!(export_knowledge_map_png(target.to_string_lossy().to_string(), "data:image/png;base64,SGVsbG8=".into()).is_err());
    }

    #[test]
    fn stores_and_hydrates_a_map_cover() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let connection = open_database(&library).unwrap();
        let id = Uuid::new_v4().to_string();
        let now = now_millis().unwrap();
        connection.execute(
            "INSERT INTO knowledge_maps(id,title,description,favorite,node_count,note_count,document_json,created_at,updated_at) VALUES(?1,'封面测试','',0,0,0,?2,?3,?3)",
            params![id, default_document("blank"), now],
        ).unwrap();
        drop(connection);
        let source = root.path().join("cover.png");
        fs::write(&source, BASE64.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=").unwrap()).unwrap();
        let stored = set_cover_at(&library, &id, &source, 38.0, 62.0, 1.35).unwrap();
        assert!(stored.summary.cover_path.as_ref().is_some_and(|path| Path::new(path).is_file()));
        assert_eq!(stored.summary.cover_focus_x, 38.0);
        assert_eq!(stored.summary.cover_focus_y, 62.0);
        assert_eq!(stored.summary.cover_zoom, 1.35);
    }

    #[test]
    fn imports_a_managed_photo_node_image() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let id = Uuid::new_v4().to_string();
        let now = now_millis().unwrap();
        open_database(&library).unwrap().execute(
            "INSERT INTO knowledge_maps(id,title,description,favorite,node_count,note_count,document_json,created_at,updated_at) VALUES(?1,'照片地图','',0,0,0,?2,?3,?3)",
            params![id, default_document("blank"), now],
        ).unwrap();
        let source = root.path().join("photo.png");
        fs::write(&source, BASE64.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=").unwrap()).unwrap();
        let image = import_node_image_at(&library, &id, "node-1", &source).unwrap();
        assert!(Path::new(&image.absolute_path).is_file());
        assert!(image.relative_path.starts_with(&format!("knowledge-maps/{id}/images/")));
    }

    #[test]
    fn restores_a_snapshot_without_losing_the_current_version() {
        let root = tempfile::tempdir().unwrap();
        let library = initialize_library_at(root.path()).unwrap();
        let id = Uuid::new_v4().to_string();
        let snapshot_id = Uuid::new_v4().to_string();
        let now = now_millis().unwrap();
        let old = default_document("course");
        let current = default_document("system");
        let connection = open_database(&library).unwrap();
        connection.execute(
            "INSERT INTO knowledge_maps(id,title,description,favorite,node_count,note_count,document_json,created_at,updated_at) VALUES(?1,'恢复测试','',0,3,0,?2,?3,?3)",
            params![id, current, now],
        ).unwrap();
        connection.execute(
            "INSERT INTO knowledge_map_snapshots(id,map_id,reason,document_json,created_at) VALUES(?1,?2,'测试版本',?3,?4)",
            params![snapshot_id, id, old, now - 1],
        ).unwrap();
        drop(connection);

        let restored = restore_snapshot_at(&library, &id, &snapshot_id).unwrap();
        assert_eq!(restored.document_json, old);
        let connection = open_database(&library).unwrap();
        let backup_count: i64 = connection.query_row(
            "SELECT COUNT(*) FROM knowledge_map_snapshots WHERE map_id=?1 AND reason='恢复历史版本前' AND document_json=?2",
            params![id, current],
            |row| row.get(0),
        ).unwrap();
        assert_eq!(backup_count, 1);
    }
}
