use super::*;

const AUTO_BACKUP_FILE: &str = "config/auto-backup.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AutoBackupSettings {
    enabled: bool,
    frequency: String,
    destination_path: String,
    keep_count: usize,
    include_music: bool,
    last_success_at: Option<i64>,
    last_backup_path: Option<String>,
    last_error: Option<String>,
}

impl Default for AutoBackupSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            frequency: "daily".into(),
            destination_path: String::new(),
            keep_count: 7,
            include_music: false,
            last_success_at: None,
            last_backup_path: None,
            last_error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AutoBackupRun {
    performed: bool,
    reason: String,
    settings: AutoBackupSettings,
    report: Option<BackupReport>,
    deleted_old_backups: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TrashedGalgame {
    id: String,
    name: String,
    deleted_at: i64,
    days_remaining: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UnusedResource {
    id: String,
    area: String,
    relative_path: String,
    size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ResourceScanReport {
    scanned_at: i64,
    items: Vec<UnusedResource>,
    total_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ResourceCleanupReport {
    moved_count: usize,
    moved_size_bytes: u64,
    quarantine_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ResourceDeleteReport {
    deleted_count: usize,
    deleted_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LibraryHealthReport {
    checked_at: i64,
    database_ok: bool,
    missing_core_directories: Vec<String>,
    unused_resource_count: usize,
    unused_resource_bytes: u64,
    total_file_count: usize,
    total_size_bytes: u64,
    warnings: Vec<String>,
}

fn auto_backup_path(library: &Path) -> PathBuf {
    library.join(AUTO_BACKUP_FILE)
}

fn read_auto_backup_settings_at(library: &Path) -> Result<AutoBackupSettings, String> {
    let path = auto_backup_path(library);
    if !path.is_file() {
        return Ok(AutoBackupSettings::default());
    }
    serde_json::from_str(&fs::read_to_string(path).map_err(message)?).map_err(message)
}

fn normalize_auto_backup_settings(mut input: AutoBackupSettings) -> Result<AutoBackupSettings, String> {
    if !matches!(input.frequency.as_str(), "daily" | "weekly") {
        return Err("自动备份频率无效".into());
    }
    input.keep_count = input.keep_count.clamp(1, 50);
    input.destination_path = input.destination_path.trim().to_string();
    if input.enabled {
        if input.destination_path.is_empty() {
            return Err("启用自动备份前请选择保存位置".into());
        }
        if !Path::new(&input.destination_path).is_dir() {
            return Err("自动备份保存位置不存在".into());
        }
    }
    Ok(input)
}

fn write_auto_backup_settings_at(library: &Path, settings: &AutoBackupSettings) -> Result<(), String> {
    let value = serde_json::to_vec_pretty(settings).map_err(message)?;
    atomic_write(&auto_backup_path(library), &value)
}

fn validate_backup_destination(library: &Path, settings: &AutoBackupSettings) -> Result<(), String> {
    if settings.destination_path.is_empty() { return Ok(()); }
    let destination = Path::new(&settings.destination_path).canonicalize().map_err(message)?;
    let root = library.canonicalize().map_err(message)?;
    if destination.starts_with(&root) {
        return Err("自动备份位置必须在当前资料库之外，避免备份嵌套膨胀".into());
    }
    Ok(())
}

fn rotate_auto_backups(destination: &Path, keep_count: usize) -> Result<Vec<String>, String> {
    let mut backups = fs::read_dir(destination)
        .map_err(message)?
        .filter_map(Result::ok)
        .filter(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            entry.path().is_file()
                && name.starts_with("PretendsNote-auto-backup-")
                && name.ends_with(".zip")
        })
        .collect::<Vec<_>>();
    backups.sort_by_key(|entry| entry.file_name());
    let remove_count = backups.len().saturating_sub(keep_count);
    let mut deleted = Vec::new();
    for entry in backups.into_iter().take(remove_count) {
        let path = entry.path();
        fs::remove_file(&path).map_err(message)?;
        deleted.push(path.to_string_lossy().to_string());
    }
    Ok(deleted)
}

fn run_auto_backup_at(library: &Path, force: bool) -> Result<AutoBackupRun, String> {
    let mut settings = read_auto_backup_settings_at(library)?;
    if !settings.enabled && !force {
        return Ok(AutoBackupRun { performed: false, reason: "自动备份未启用".into(), settings, report: None, deleted_old_backups: vec![] });
    }
    settings = normalize_auto_backup_settings(settings)?;
    validate_backup_destination(library, &settings)?;
    let interval = if settings.frequency == "weekly" { 7 * 24 * 60 * 60 * 1000 } else { 24 * 60 * 60 * 1000 };
    let now = now_millis()?;
    if !force && settings.last_success_at.is_some_and(|last| now.saturating_sub(last) < interval) {
        return Ok(AutoBackupRun { performed: false, reason: "尚未到下一次备份时间".into(), settings, report: None, deleted_old_backups: vec![] });
    }
    let destination = PathBuf::from(&settings.destination_path);
    match export_backup_at(library, &destination, settings.include_music) {
        Ok(mut report) => {
            inspect_backup_at(Path::new(&report.path))?;
            let old_path = PathBuf::from(&report.path);
            let base_name = old_path.file_name().and_then(|name| name.to_str()).unwrap_or("backup.zip").replacen("PretendsNote-backup-", "PretendsNote-auto-backup-", 1);
            let mut auto_path = destination.join(&base_name);
            if auto_path.exists() {
                let stem = base_name.strip_suffix(".zip").unwrap_or(&base_name);
                auto_path = destination.join(format!("{stem}-{}.zip", &Uuid::new_v4().to_string()[..8]));
            }
            fs::rename(&old_path, &auto_path).map_err(message)?;
            report.path = auto_path.to_string_lossy().to_string();
            settings.last_success_at = Some(now);
            settings.last_backup_path = Some(report.path.clone());
            settings.last_error = None;
            write_auto_backup_settings_at(library, &settings)?;
            // Only rotate after the newly-created archive has passed inspection.
            let deleted = rotate_auto_backups(&destination, settings.keep_count)?;
            Ok(AutoBackupRun { performed: true, reason: "自动备份已完成".into(), settings, report: Some(report), deleted_old_backups: deleted })
        }
        Err(error) => {
            settings.last_error = Some(error.clone());
            let _ = write_auto_backup_settings_at(library, &settings);
            Err(error)
        }
    }
}

fn galgame_trash_directory(library: &Path, id: &str) -> Result<PathBuf, String> {
    Uuid::parse_str(id).map_err(|_| "Galgame 档案标识无效".to_string())?;
    Ok(library.join("trash/galgames").join(id))
}

fn move_galgame_to_trash_at(library: &Path, id: &str) -> Result<(), String> {
    let document = get_galgame_at(library, id)?;
    let source = library.join(&document.summary.relative_path).parent().ok_or_else(|| "档案目录无效".to_string())?.to_path_buf();
    let destination = galgame_trash_directory(library, id)?;
    if destination.exists() { return Err("回收站中已存在同名档案".into()); }
    fs::create_dir_all(destination.parent().unwrap()).map_err(message)?;
    fs::rename(&source, &destination).map_err(message)?;
    let connection = open_database(library)?;
    if let Err(error) = connection.execute("UPDATE galgames SET deleted_at=?1 WHERE id=?2 AND deleted_at IS NULL", params![now_millis()?, id]) {
        let _ = fs::rename(&destination, &source);
        return Err(message(error));
    }
    Ok(())
}

fn list_trashed_galgames_at(library: &Path) -> Result<Vec<TrashedGalgame>, String> {
    cleanup_expired_galgames_at(library)?;
    let connection = open_database(library)?;
    let mut statement = connection.prepare("SELECT id,name,deleted_at FROM galgames WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC").map_err(message)?;
    let result = statement.query_map([], |row| {
        let deleted_at: i64 = row.get(2)?;
        let remaining = TRASH_RETENTION_MILLIS.saturating_sub(now_millis().unwrap_or(deleted_at).saturating_sub(deleted_at));
        Ok(TrashedGalgame { id: row.get(0)?, name: row.get(1)?, deleted_at, days_remaining: ((remaining + 86_399_999) / 86_400_000).max(0) })
    }).map_err(message)?.collect::<Result<Vec<_>, _>>().map_err(message)?;
    Ok(result)
}

fn cleanup_expired_galgames_at(library: &Path) -> Result<(), String> {
    let cutoff = now_millis()?.saturating_sub(TRASH_RETENTION_MILLIS);
    let connection = open_database(library)?;
    let mut statement = connection.prepare("SELECT id FROM galgames WHERE deleted_at IS NOT NULL AND deleted_at < ?1").map_err(message)?;
    let ids = statement.query_map([cutoff], |row| row.get::<_, String>(0)).map_err(message)?.collect::<Result<Vec<_>, _>>().map_err(message)?;
    drop(statement); drop(connection);
    for id in ids { permanently_delete_galgame_at(library, &id)?; }
    Ok(())
}

fn restore_galgame_at(library: &Path, id: &str) -> Result<(), String> {
    let connection = open_database(library)?;
    let relative: String = connection.query_row("SELECT relative_path FROM galgames WHERE id=?1 AND deleted_at IS NOT NULL", [id], |row| row.get(0)).map_err(message)?;
    let source = galgame_trash_directory(library, id)?;
    let target = library.join(relative).parent().ok_or_else(|| "档案目录无效".to_string())?.to_path_buf();
    if target.exists() { return Err("原位置已存在同名档案，无法恢复".into()); }
    fs::create_dir_all(target.parent().unwrap()).map_err(message)?;
    fs::rename(&source, &target).map_err(message)?;
    if let Err(error) = connection.execute("UPDATE galgames SET deleted_at=NULL WHERE id=?1", [id]) {
        let _ = fs::rename(&target, &source);
        return Err(message(error));
    }
    Ok(())
}

fn permanently_delete_galgame_at(library: &Path, id: &str) -> Result<(), String> {
    let directory = galgame_trash_directory(library, id)?;
    let staging = library.join("trash/galgames").join(format!(".deleting-{}", Uuid::new_v4()));
    if directory.exists() { fs::rename(&directory, &staging).map_err(message)?; }
    let connection = open_database(library)?;
    if let Err(error) = connection.execute("DELETE FROM galgames WHERE id=?1 AND deleted_at IS NOT NULL", [id]) {
        if staging.exists() { let _ = fs::rename(&staging, &directory); }
        return Err(message(error));
    }
    if staging.exists() { fs::remove_dir_all(staging).map_err(message)?; }
    Ok(())
}

fn collect_regular_files(current: &Path, output: &mut Vec<PathBuf>) -> Result<(), String> {
    if !current.is_dir() { return Ok(()); }
    for entry in fs::read_dir(current).map_err(message)? {
        let path = entry.map_err(message)?.path();
        let metadata = fs::symlink_metadata(&path).map_err(message)?;
        if metadata.file_type().is_symlink() { continue; }
        if metadata.is_dir() { collect_regular_files(&path, output)?; }
        else if metadata.is_file() { output.push(path); }
    }
    Ok(())
}

fn resource_id(relative: &str) -> String {
    let mut hasher = DefaultHasher::new(); relative.hash(&mut hasher); format!("{:016x}", hasher.finish())
}

fn scan_unused_resources_at(library: &Path) -> Result<ResourceScanReport, String> {
    let mut items = Vec::new();
    for summary in list_notes_at(library)? {
        let note_file = library.join(&summary.relative_path);
        let content = fs::read_to_string(&note_file).unwrap_or_default().replace('\\', "/");
        let mut files = Vec::new();
        if let Some(directory) = note_file.parent() { collect_regular_files(&directory.join("assets"), &mut files)?; }
        for path in files {
            let name = path.file_name().and_then(|v| v.to_str()).unwrap_or("");
            if !name.is_empty() && !content.contains(name) {
                let relative = path.strip_prefix(library).map_err(message)?.to_string_lossy().replace('\\', "/");
                items.push(UnusedResource { id: resource_id(&relative), area: "笔记附件".into(), relative_path: relative, size_bytes: fs::metadata(path).map_err(message)?.len() });
            }
        }
    }
    for summary in list_galgames_at(library)? {
        let record = library.join(&summary.relative_path);
        let content = fs::read_to_string(&record).unwrap_or_default().replace('\\', "/");
        let base = record.parent().ok_or_else(|| "档案目录无效".to_string())?;
        for (directory, area) in [("characters", "角色图片"), ("screenshots", "游戏截图")] {
            let mut files = Vec::new(); collect_regular_files(&base.join(directory), &mut files)?;
            for path in files {
                let name = path.file_name().and_then(|v| v.to_str()).unwrap_or("");
                if !name.is_empty() && !content.contains(name) {
                    let relative = path.strip_prefix(library).map_err(message)?.to_string_lossy().replace('\\', "/");
                    items.push(UnusedResource { id: resource_id(&relative), area: area.into(), relative_path: relative, size_bytes: fs::metadata(path).map_err(message)?.len() });
                }
            }
        }
    }
    items.sort_by(|a,b| a.relative_path.cmp(&b.relative_path));
    let total_size_bytes = items.iter().map(|item| item.size_bytes).sum();
    Ok(ResourceScanReport { scanned_at: now_millis()?, items, total_size_bytes })
}

fn quarantine_unused_resources_at(library: &Path, ids: &[String]) -> Result<ResourceCleanupReport, String> {
    let scan = scan_unused_resources_at(library)?;
    let selected = ids.iter().collect::<HashSet<_>>();
    let quarantine = library.join("trash/resources").join(now_millis()?.to_string());
    let mut count = 0; let mut size = 0;
    for item in scan.items.into_iter().filter(|item| selected.contains(&item.id)) {
        let source = library.join(&item.relative_path);
        let target = quarantine.join(&item.relative_path);
        if let Some(parent) = target.parent() { fs::create_dir_all(parent).map_err(message)?; }
        fs::rename(&source, &target).map_err(message)?;
        count += 1; size += item.size_bytes;
    }
    Ok(ResourceCleanupReport { moved_count: count, moved_size_bytes: size, quarantine_path: quarantine.to_string_lossy().to_string() })
}

fn list_quarantined_resources_at(library: &Path) -> Result<ResourceScanReport, String> {
    let root = library.join("trash/resources");
    let mut files = Vec::new(); collect_regular_files(&root, &mut files)?;
    let mut items = Vec::new();
    for path in files {
        let internal = path.strip_prefix(&root).map_err(message)?.to_string_lossy().replace('\\', "/");
        let display = internal.split_once('/').map(|(_, value)| value).unwrap_or(&internal).to_string();
        let size_bytes = fs::metadata(&path).map_err(message)?.len();
        items.push(UnusedResource { id: resource_id(&internal), area: "资源隔离箱".into(), relative_path: display, size_bytes });
    }
    items.sort_by(|a,b| a.relative_path.cmp(&b.relative_path));
    let total_size_bytes = items.iter().map(|item| item.size_bytes).sum();
    Ok(ResourceScanReport { scanned_at: now_millis()?, items, total_size_bytes })
}

fn quarantined_path_by_id(library: &Path, id: &str) -> Result<PathBuf, String> {
    let root = library.join("trash/resources");
    let mut files = Vec::new(); collect_regular_files(&root, &mut files)?;
    files.into_iter().find(|path| {
        path.strip_prefix(&root).ok().is_some_and(|relative| resource_id(&relative.to_string_lossy().replace('\\', "/")) == id)
    }).ok_or_else(|| "隔离箱中找不到该资源，它可能已经被删除".to_string())
}

fn preview_managed_resource_at(library: &Path, id: &str, location: &str) -> Result<String, String> {
    let path = if location == "unused" {
        let item = scan_unused_resources_at(library)?.items.into_iter().find(|item| item.id == id).ok_or_else(|| "找不到该候选资源，请重新扫描".to_string())?;
        library.join(item.relative_path)
    } else if location == "quarantine" {
        quarantined_path_by_id(library, id)?
    } else { return Err("资源位置无效".into()); };
    local_image_preview_at(&path)
}

fn remove_empty_parents(mut current: PathBuf, stop: &Path) {
    while current.starts_with(stop) && current != stop {
        if fs::read_dir(&current).ok().is_some_and(|mut entries| entries.next().is_none()) {
            if fs::remove_dir(&current).is_err() { break; }
            let Some(parent) = current.parent() else { break }; current = parent.to_path_buf();
        } else { break; }
    }
}

fn permanently_delete_quarantined_resources_at(library: &Path, ids: &[String]) -> Result<ResourceDeleteReport, String> {
    let root = library.join("trash/resources");
    let selected = ids.iter().collect::<HashSet<_>>();
    let mut files = Vec::new(); collect_regular_files(&root, &mut files)?;
    let mut deleted_count = 0; let mut deleted_size_bytes = 0;
    for path in files {
        let relative = path.strip_prefix(&root).map_err(message)?.to_string_lossy().replace('\\', "/");
        if !selected.contains(&resource_id(&relative)) { continue; }
        let size = fs::metadata(&path).map_err(message)?.len();
        fs::remove_file(&path).map_err(message)?;
        deleted_count += 1; deleted_size_bytes += size;
        if let Some(parent) = path.parent() { remove_empty_parents(parent.to_path_buf(), &root); }
    }
    Ok(ResourceDeleteReport { deleted_count, deleted_size_bytes })
}

fn inspect_library_health_at(library: &Path) -> Result<LibraryHealthReport, String> {
    let connection = open_database(library)?;
    let integrity: String = connection.query_row("PRAGMA integrity_check", [], |row| row.get(0)).map_err(message)?;
    let database_ok = integrity.eq_ignore_ascii_case("ok");
    let mut missing = Vec::new();
    for name in ["database", "notes", "galgames", "config", "trash"] { if !library.join(name).is_dir() { missing.push(name.into()); } }
    let resources = scan_unused_resources_at(library)?;
    let mut files = Vec::new(); collect_regular_files(library, &mut files)?;
    let total_size_bytes = files.iter().try_fold(0u64, |sum, path| sum.checked_add(fs::metadata(path).map_err(message)?.len()).ok_or_else(|| "资料库大小溢出".to_string()))?;
    let mut warnings = Vec::new();
    if !database_ok { warnings.push(format!("SQLite 完整性检查异常：{integrity}")); }
    if !missing.is_empty() { warnings.push("存在缺失的核心目录".into()); }
    if !resources.items.is_empty() { warnings.push(format!("发现 {} 个未引用资源", resources.items.len())); }
    Ok(LibraryHealthReport { checked_at: now_millis()?, database_ok, missing_core_directories: missing, unused_resource_count: resources.items.len(), unused_resource_bytes: resources.total_size_bytes, total_file_count: files.len(), total_size_bytes, warnings })
}

#[tauri::command] pub(crate) fn get_auto_backup_settings(app: tauri::AppHandle) -> Result<AutoBackupSettings, String> { read_auto_backup_settings_at(&library_path(&app)?) }
#[tauri::command] pub(crate) fn save_auto_backup_settings(app: tauri::AppHandle, input: AutoBackupSettings) -> Result<AutoBackupSettings, String> { let library=library_path(&app)?; let value=normalize_auto_backup_settings(input)?; validate_backup_destination(&library,&value)?; write_auto_backup_settings_at(&library,&value)?; Ok(value) }
#[tauri::command] pub(crate) fn run_auto_backup_if_due(app: tauri::AppHandle) -> Result<AutoBackupRun, String> { run_auto_backup_at(&library_path(&app)?, false) }
#[tauri::command] pub(crate) fn run_auto_backup_now(app: tauri::AppHandle) -> Result<AutoBackupRun, String> { run_auto_backup_at(&library_path(&app)?, true) }
#[tauri::command] pub(crate) fn inspect_library_health(app: tauri::AppHandle) -> Result<LibraryHealthReport, String> { inspect_library_health_at(&library_path(&app)?) }
#[tauri::command] pub(crate) fn scan_unused_resources(app: tauri::AppHandle) -> Result<ResourceScanReport, String> { scan_unused_resources_at(&library_path(&app)?) }
#[tauri::command] pub(crate) fn quarantine_unused_resources(app: tauri::AppHandle, ids: Vec<String>) -> Result<ResourceCleanupReport, String> { quarantine_unused_resources_at(&library_path(&app)?, &ids) }
#[tauri::command] pub(crate) fn list_quarantined_resources(app: tauri::AppHandle) -> Result<ResourceScanReport, String> { list_quarantined_resources_at(&library_path(&app)?) }
#[tauri::command] pub(crate) fn preview_managed_resource(app: tauri::AppHandle, id: String, location: String) -> Result<String, String> { preview_managed_resource_at(&library_path(&app)?, &id, &location) }
#[tauri::command] pub(crate) fn permanently_delete_quarantined_resources(app: tauri::AppHandle, ids: Vec<String>) -> Result<ResourceDeleteReport, String> { permanently_delete_quarantined_resources_at(&library_path(&app)?, &ids) }
#[tauri::command] pub(crate) fn move_galgame_to_trash(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let _guard = GALGAME_WRITE_LOCK.lock().map_err(message)?;
    move_galgame_to_trash_at(&library_path(&app)?, &id)
}
#[tauri::command] pub(crate) fn list_trashed_galgames(app: tauri::AppHandle) -> Result<Vec<TrashedGalgame>, String> { list_trashed_galgames_at(&library_path(&app)?) }
#[tauri::command] pub(crate) fn restore_galgame(app: tauri::AppHandle, id: String) -> Result<(), String> { restore_galgame_at(&library_path(&app)?, &id) }
#[tauri::command] pub(crate) fn permanently_delete_galgame(app: tauri::AppHandle, id: String) -> Result<(), String> { permanently_delete_galgame_at(&library_path(&app)?, &id) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn automatic_backup_keeps_galgames_and_rotates_only_automatic_archives() {
        let root=tempfile::tempdir().unwrap(); let library=initialize_library_at(root.path()).unwrap();
        save_galgame_at(&library, SaveGalgameInput { id:None,name:"测试游戏".into(),original_name:"".into(),publisher:"".into(),status:"想玩".into(),start_date:None,completion_date:None,playtime_hours:None,score:None,review:"记录".into(),cover_source_path:None,background_source_path:None,cover_focus_x:50.0,cover_focus_y:50.0,cover_zoom:1.0,characters:vec![],screenshot_ids:vec![],new_screenshot_source_paths:vec![] }).unwrap();
        let destination=root.path().join("automatic"); fs::create_dir(&destination).unwrap();
        write_auto_backup_settings_at(&library,&AutoBackupSettings{enabled:true,destination_path:destination.to_string_lossy().into(),keep_count:1,..Default::default()}).unwrap();
        let first=run_auto_backup_at(&library,true).unwrap(); assert!(first.report.unwrap().area_counts.get("galgames").copied().unwrap_or(0)>0);
        let second=run_auto_backup_at(&library,true).unwrap(); assert_eq!(second.deleted_old_backups.len(),1);
        assert_eq!(fs::read_dir(destination).unwrap().filter_map(Result::ok).count(),1);
    }

    #[test]
    fn trashes_restores_and_permanently_deletes_complete_galgame_directory() {
        let root=tempfile::tempdir().unwrap(); let library=initialize_library_at(root.path()).unwrap();
        let created=save_galgame_at(&library, SaveGalgameInput { id:None,name:"回收测试".into(),original_name:"".into(),publisher:"".into(),status:"已通关".into(),start_date:None,completion_date:None,playtime_hours:None,score:Some(9.0),review:"完整长评".into(),cover_source_path:None,background_source_path:None,cover_focus_x:50.0,cover_focus_y:50.0,cover_zoom:1.0,characters:vec![],screenshot_ids:vec![],new_screenshot_source_paths:vec![] }).unwrap();
        let id=created.summary.id; move_galgame_to_trash_at(&library,&id).unwrap();
        assert!(galgame_trash_directory(&library,&id).unwrap().join("record.md").is_file());
        assert_eq!(list_trashed_galgames_at(&library).unwrap().len(),1);
        restore_galgame_at(&library,&id).unwrap(); assert_eq!(get_galgame_at(&library,&id).unwrap().review,"完整长评");
        move_galgame_to_trash_at(&library,&id).unwrap(); permanently_delete_galgame_at(&library,&id).unwrap();
        assert!(list_trashed_galgames_at(&library).unwrap().is_empty());
    }

    #[test]
    fn previews_quarantines_and_permanently_deletes_unused_resource() {
        let root=tempfile::tempdir().unwrap(); let library=initialize_library_at(root.path()).unwrap();
        let note=create_note_at(&library,CreateNoteInput{title:Some("资源测试".into()),notebook:None,category:None,content:Some("没有图片引用".into())}).unwrap();
        let assets=library.join(note.summary.relative_path).parent().unwrap().join("assets"); fs::create_dir_all(&assets).unwrap();
        fs::write(assets.join("unused.png"),[137,80,78,71,13,10,26,10]).unwrap();
        let scan=scan_unused_resources_at(&library).unwrap(); assert_eq!(scan.items.len(),1);
        assert!(preview_managed_resource_at(&library,&scan.items[0].id,"unused").unwrap().starts_with("data:image/png;base64,"));
        quarantine_unused_resources_at(&library,&[scan.items[0].id.clone()]).unwrap();
        let isolated=list_quarantined_resources_at(&library).unwrap(); assert_eq!(isolated.items.len(),1);
        assert!(preview_managed_resource_at(&library,&isolated.items[0].id,"quarantine").unwrap().starts_with("data:image/png;base64,"));
        let deleted=permanently_delete_quarantined_resources_at(&library,&[isolated.items[0].id.clone()]).unwrap(); assert_eq!(deleted.deleted_count,1);
        assert!(list_quarantined_resources_at(&library).unwrap().items.is_empty());
    }
}
