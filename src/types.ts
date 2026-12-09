export type NoteSummary = {
  id: string;
  title: string;
  excerpt: string;
  notebook: string;
  category: string;
  tags: string[];
  relativePath: string;
  createdAt: number;
  updatedAt: number;
  coverPath: string | null;
  coverFocusX: number;
  coverFocusY: number;
  coverZoom: number;
  hasManualCover: boolean;
  isFavorite: boolean;
  pinnedAt: number | null;
  archivedAt: number | null;
};

export type NoteSearchHit = { id: string; snippet: string };

export type Bookmark = {
  id: string;
  url: string;
  siteTitle: string;
  customTitle: string | null;
  title: string;
  description: string;
  category: string;
  tags: string[];
  siteIconPath: string | null;
  customIconPath: string | null;
  iconPath: string | null;
  favorite: boolean;
  pinnedAt: number | null;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
};

export type SaveBookmarkInput = {
  id?: string;
  url: string;
  title: string;
  useSiteTitle: boolean;
  description: string;
  category: string;
  tags: string[];
  favorite: boolean;
  pinned: boolean;
  customIconSourcePath?: string;
  clearCustomIcon: boolean;
  refreshMetadata: boolean;
};

export type NoteDocument = NoteSummary & {
  content: string;
  assetBasePath: string;
};

export type ReaderAnnotationPoint = {
  x: number;
  y: number;
};

export type ReaderTextAnchor = {
  exact: string;
  prefix: string;
  suffix: string;
  start: number;
  end: number;
};

export type ReaderAnnotation = {
  id: string;
  kind: "pen" | "marker" | "text";
  anchor: string;
  anchorQuote: string;
  color: string;
  width: number;
  points: ReaderAnnotationPoint[];
  textAnchor: ReaderTextAnchor | null;
  comment: string | null;
  createdAt: number;
  updatedAt: number;
};

export type ReaderAnnotationDocument = {
  version: 1;
  noteId: string;
  annotations: ReaderAnnotation[];
};

export type NoteDiskSnapshot = {
  revision: string;
  content: string;
  modifiedAt: number;
};

export type ExternalNoteResult = {
  note: NoteDocument;
  snapshot: NoteDiskSnapshot;
};

export type AttachmentResult = {
  markdownPath: string;
  absolutePath: string;
  fileName: string;
};

export type ClipboardImageInput = {
  bytes: number[];
  mimeType: string;
};

export type CheckInState = {
  dates: string[];
};

export type DailyTask = {
  id: string;
  taskDate: string;
  title: string;
  completed: boolean;
  pomodoroCount: number;
  createdAt: number;
  updatedAt: number;
};

export type CategoryIndex = {
  name: string;
  noteCount: number;
};

export type NotebookIndex = {
  name: string;
  noteCount: number;
  categories: CategoryIndex[];
  coverPath: string | null;
  coverFocusX: number;
  coverFocusY: number;
  coverZoom: number;
  updatedAt: number;
};

export type OrganizationIndex = {
  notebooks: NotebookIndex[];
};

export type PageBackgrounds = {
  home: string | null;
  checkIn: string | null;
  galgame: string | null;
  bookshelf: string | null;
  music: string | null;
  bookmarks: string | null;
  knowledgeMap: string | null;
};

export type ProfileSettings = {
  nickname: string;
  avatarPath: string | null;
};

export type ShortcutSettings = {
  bindings: Record<string, string>;
};

export type AssistantSettings = {
  enabled: boolean;
  side: "left" | "right";
  mode: "fixed" | "draggable";
  size: "small" | "medium" | "large";
  eyeTracking: boolean;
  eyeTrackingStrength: number;
  headTrackingStrength: number;
  trackingSmoothing: "soft" | "standard" | "responsive";
  clickDialog: boolean;
  launchDialog: boolean;
  pageDialog: boolean;
  autoCollapseInFocus: boolean;
  bubbleDuration: number;
  collapsed: boolean;
  positionX: number | null;
  positionY: number | null;
  placement: "docked" | "free";
  rememberSleep: boolean;
  launchLines: string[];
  touchLines: string[];
  galgameLines: string[];
  wakeLines: string[];
};

export type SceneAppearance = {
  opacity: number;
  blur: number;
  brightness: number;
  maskColor: string;
  maskStrength: number;
  fit: "cover" | "contain";
  focusX: number;
  focusY: number;
  zoom: number;
};

export type AppearanceSettings = {
  accentColor: string;
  density: "comfortable" | "compact";
  scenes: {
    home: SceneAppearance;
    welcome: SceneAppearance;
    checkIn: SceneAppearance;
    galgame: SceneAppearance;
    bookshelf: SceneAppearance;
    music: SceneAppearance;
    bookmarks: SceneAppearance;
    knowledgeMap: SceneAppearance;
  };
};

export type MusicTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  audioPath: string;
  lyrics: string | null;
  createdAt: number;
  lastPlayedAt: number | null;
};

export type MusicPlaylist = {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
};

export type MusicImportReport = {
  imported: MusicTrack[];
  skipped: string[];
  warnings: string[];
};

export type TrashedMusicTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  deletedAt: number;
  daysRemaining: number;
};

export type MusicVisualSettings = {
  discPath: string | null;
  discFocusX: number;
  discFocusY: number;
  discZoom: number;
};

export type ReaderSettings = {
  fontSize: number;
  lineHeight: number;
  contentWidth: number;
  paperTone: "white" | "blush" | "warm";
};

export type ReadingProgress = {
  ratio: number;
  updatedAt: number;
};

export type NoteTemplate = {
  id: string;
  name: string;
  description: string;
  notebook: string | null;
  category: string | null;
  tags: string[];
  content: string;
  builtIn: boolean;
  createdAt: number;
  updatedAt: number;
};

export type SaveTemplateInput = {
  id?: string;
  name: string;
  description: string;
  notebook: string | null;
  category: string | null;
  tags: string[];
  content: string;
};

export type ImportPreviewItem = {
  sourcePath: string;
  relativePath: string;
  title: string;
  category: string;
  imageCount: number;
  warnings: string[];
  error: string | null;
};

export type ImportPreview = {
  sourcePath: string;
  sourceKind: "file" | "folder";
  defaultNotebook: string;
  noteCount: number;
  imageCount: number;
  skippedCount: number;
  warningCount: number;
  items: ImportPreviewItem[];
};

export type ImportReportEntry = {
  sourcePath: string;
  title: string;
  status: "success" | "warning" | "skipped" | "failed";
  message: string;
};

export type ImportReport = {
  successCount: number;
  skippedCount: number;
  failureCount: number;
  warningCount: number;
  importedNoteIds: string[];
  entries: ImportReportEntry[];
};

export type BackupReport = {
  path: string;
  fileCount: number;
  sizeBytes: number;
  areaCounts: Record<string, number>;
  musicIncluded: boolean;
};

export type BackupEstimate = {
  includeMusic: boolean;
  fileCount: number;
  sizeBytes: number;
  musicFileCount: number;
  musicSizeBytes: number;
};

export type BackupInspection = {
  path: string;
  formatVersion: number;
  applicationVersion: string;
  createdAt: string;
  fileCount: number;
  uncompressedBytes: number;
  areaCounts: Record<string, number>;
  musicIncluded: boolean;
};

export type RestoreBackupReport = {
  libraryPath: string;
  fileCount: number;
};

export type TrashedNote = {
  id: string;
  title: string;
  notebook: string;
  category: string;
  deletedAt: number;
  daysRemaining: number;
};

export type TrashedGalgame = { id: string; name: string; deletedAt: number; daysRemaining: number };
export type AutoBackupSettings = { enabled: boolean; frequency: "daily" | "weekly"; destinationPath: string; keepCount: number; includeMusic: boolean; lastSuccessAt: number | null; lastBackupPath: string | null; lastError: string | null };
export type AutoBackupRun = { performed: boolean; reason: string; settings: AutoBackupSettings; report: BackupReport | null; deletedOldBackups: string[] };
export type UnusedResource = { id: string; area: string; relativePath: string; sizeBytes: number };
export type ResourceScanReport = { scannedAt: number; items: UnusedResource[]; totalSizeBytes: number };
export type ResourceCleanupReport = { movedCount: number; movedSizeBytes: number; quarantinePath: string };
export type ResourceDeleteReport = { deletedCount: number; deletedSizeBytes: number };
export type LibraryHealthReport = { checkedAt: number; databaseOk: boolean; missingCoreDirectories: string[]; unusedResourceCount: number; unusedResourceBytes: number; totalFileCount: number; totalSizeBytes: number; warnings: string[] };

export type Character = {
  name: string;
  level: "本命" | "非常喜欢" | "喜欢" | "一般";
  comment: string;
  color: string;
};

export type GalgameSummary = {
  id: string;
  name: string;
  originalName: string;
  publisher: string;
  status: string;
  startDate: string | null;
  completionDate: string | null;
  playtimeHours: number | null;
  score: number | null;
  relativePath: string;
  createdAt: number;
  updatedAt: number;
  coverPath: string | null;
  backgroundPath: string | null;
  coverFocusX: number;
  coverFocusY: number;
  coverZoom: number;
};

export type GalgameDocument = GalgameSummary & {
  review: string;
  directoryPath: string;
  characters: GalgameCharacter[];
  screenshots: GalgameScreenshot[];
};

export type GalgameCharacter = {
  id: string;
  name: string;
  level: "本命" | "非常喜欢" | "喜欢" | "一般";
  comment: string;
  avatarPath: string | null;
  avatarFocusX: number;
  avatarFocusY: number;
  avatarZoom: number;
};

export type GalgameScreenshot = {
  id: string;
  path: string;
  favorite: boolean;
};

export type FavoriteGalgameScreenshot = GalgameScreenshot & {
  galgameId: string;
};

export type SaveGalgameCharacterInput = {
  id?: string;
  name: string;
  level: GalgameCharacter["level"];
  comment: string;
  avatarSourcePath?: string;
  avatarFocusX: number;
  avatarFocusY: number;
  avatarZoom: number;
};

export type SaveGalgameInput = {
  id?: string;
  name: string;
  originalName: string;
  publisher: string;
  status: string;
  startDate: string | null;
  completionDate: string | null;
  playtimeHours: number | null;
  score: number | null;
  review: string;
  coverSourcePath?: string;
  backgroundSourcePath?: string;
  coverFocusX: number;
  coverFocusY: number;
  coverZoom: number;
  characters: SaveGalgameCharacterInput[];
  screenshotIds: string[];
  newScreenshotSourcePaths: string[];
};
