import { invoke } from "@tauri-apps/api/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  AttachmentResult,
  BackupReport,
  BackupEstimate,
  BackupInspection,
  CheckInState,
  DailyTask,
  GalgameDocument,
  GalgameSummary,
  ImportPreview,
  ImportReport,
  ExternalNoteResult,
  NoteDocument,
  NoteDiskSnapshot,
  NoteSummary,
  NoteTemplate,
  NotebookIndex,
  OrganizationIndex,
  RestoreBackupReport,
  SaveGalgameInput,
  FavoriteGalgameScreenshot,
  SaveTemplateInput,
  TrashedNote,
} from "./types";
import { addLocalDays, localDateKey } from "./checkin";

type AppState = { initialized: boolean; libraryPath: string | null };
type CreateNoteInput = {
  title?: string;
  notebook?: string;
  category?: string;
  content?: string;
};

type LibraryContextValue = {
  loading: boolean;
  initialized: boolean;
  desktop: boolean;
  libraryPath: string | null;
  notes: NoteSummary[];
  trashedNotes: TrashedNote[];
  galgames: GalgameSummary[];
  checkIns: string[];
  dailyTasks: DailyTask[];
  organization: OrganizationIndex;
  templates: NoteTemplate[];
  error: string | null;
  initializeLibrary: (basePath: string) => Promise<void>;
  switchLibrary: (selectedPath: string) => Promise<void>;
  createNote: (input?: CreateNoteInput) => Promise<NoteDocument>;
  getNote: (id: string) => Promise<NoteDocument>;
  getNoteDiskSnapshot: (id: string) => Promise<NoteDiskSnapshot>;
  acceptExternalNote: (id: string) => Promise<ExternalNoteResult>;
  saveNote: (
    id: string,
    title: string,
    content: string,
    tags: string[],
  ) => Promise<NoteDocument>;
  setNoteState: (
    id: string,
    patch: { favorite?: boolean; pinned?: boolean },
  ) => Promise<NoteDocument>;
  moveNote: (
    noteId: string,
    notebook: string,
    category: string,
  ) => Promise<NoteDocument>;
  attachImage: (
    noteId: string,
    sourcePath: string,
  ) => Promise<AttachmentResult>;
  attachClipboardImage: (
    noteId: string,
    bytes: number[],
    mimeType: string,
  ) => Promise<AttachmentResult>;
  setCover: (noteId: string, sourcePath: string) => Promise<NoteDocument>;
  updateCoverCrop: (
    noteId: string,
    focusX: number,
    focusY: number,
    zoom: number,
  ) => Promise<NoteDocument>;
  clearCover: (noteId: string) => Promise<NoteDocument>;
  moveNoteToTrash: (noteId: string) => Promise<void>;
  restoreNote: (noteId: string) => Promise<void>;
  permanentlyDeleteNote: (noteId: string) => Promise<void>;
  getGalgame: (id: string) => Promise<GalgameDocument>;
  saveGalgame: (input: SaveGalgameInput) => Promise<GalgameDocument>;
  listFavoriteGalgameScreenshots: () => Promise<FavoriteGalgameScreenshot[]>;
  setGalgameScreenshotFavorite: (galgameId: string, screenshotId: string, favorite: boolean) => Promise<GalgameDocument>;
  previewLocalImage: (sourcePath: string) => Promise<string>;
  refreshNotes: () => Promise<void>;
  refreshTrash: () => Promise<void>;
  refreshGalgames: () => Promise<void>;
  refreshCheckIns: () => Promise<void>;
  toggleCheckIn: (date: string, checked: boolean) => Promise<void>;
  refreshDailyTasks: (date?: string) => Promise<void>;
  createDailyTask: (title: string) => Promise<void>;
  updateDailyTask: (
    task: DailyTask,
    title: string,
    completed: boolean,
  ) => Promise<void>;
  incrementDailyTaskPomodoro: (id: string) => Promise<void>;
  deleteDailyTask: (id: string) => Promise<void>;
  refreshOrganization: () => Promise<void>;
  createNotebook: (name: string) => Promise<void>;
  createCategory: (notebook: string, name: string) => Promise<void>;
  renameNotebook: (currentName: string, requestedName: string) => Promise<void>;
  renameCategory: (
    notebook: string,
    currentName: string,
    requestedName: string,
  ) => Promise<void>;
  deleteEmptyNotebook: (notebook: string) => Promise<void>;
  deleteEmptyCategory: (notebook: string, category: string) => Promise<void>;
  setNotebookCover: (
    notebook: string,
    sourcePath: string,
    focusX: number,
    focusY: number,
    zoom: number,
  ) => Promise<NotebookIndex>;
  updateNotebookCoverCrop: (
    notebook: string,
    focusX: number,
    focusY: number,
    zoom: number,
  ) => Promise<NotebookIndex>;
  clearNotebookCover: (notebook: string) => Promise<NotebookIndex>;
  refreshTemplates: () => Promise<void>;
  saveTemplate: (input: SaveTemplateInput) => Promise<NoteTemplate>;
  deleteTemplate: (id: string) => Promise<void>;
  createFromTemplate: (
    templateId: string,
    notebook?: string,
    category?: string,
  ) => Promise<NoteDocument>;
  previewMarkdownImport: (sourcePath: string) => Promise<ImportPreview>;
  importMarkdown: (
    sourcePath: string,
    notebook: string,
    category?: string,
  ) => Promise<ImportReport>;
  estimateBackup: (includeMusic: boolean) => Promise<BackupEstimate>;
  exportBackup: (
    destinationPath: string,
    includeMusic: boolean,
  ) => Promise<BackupReport>;
  inspectBackup: (backupPath: string) => Promise<BackupInspection>;
  restoreBackup: (
    backupPath: string,
    destinationPath: string,
  ) => Promise<RestoreBackupReport>;
};

const previewTime = Date.now();
const previewNotes: NoteDocument[] = [
  {
    id: "preview-java",
    title: "Java 并发：从线程到线程池",
    excerpt: "整理线程生命周期、锁机制与线程池参数之间的联系。",
    notebook: "学习笔记",
    category: "Java",
    tags: ["线程", "面试"],
    relativePath: "浏览器视觉预览（不会保存）",
    createdAt: previewTime - 86400000,
    updatedAt: previewTime,
    coverPath: null,
    coverFocusX: 50,
    coverFocusY: 50,
    coverZoom: 1,
    hasManualCover: false,
    isFavorite: false,
    pinnedAt: null,
    archivedAt: null,
    assetBasePath: "",
    content:
      "# Java 并发：从线程到线程池\n\n> 并发问题的核心，是在正确性、吞吐量与可维护性之间取得平衡。\n\n## 常见参数\n\n- `corePoolSize`：核心线程数\n- `maximumPoolSize`：最大线程数",
  },
  {
    id: "preview-cache",
    title: "浏览器缓存协商流程",
    excerpt: "从 Cache-Control 到 ETag，梳理一次请求的缓存判断顺序。",
    notebook: "学习笔记",
    category: "前端",
    tags: ["网络"],
    relativePath: "浏览器视觉预览（不会保存）",
    createdAt: previewTime - 172800000,
    updatedAt: previewTime - 86400000,
    coverPath: null,
    coverFocusX: 50,
    coverFocusY: 50,
    coverZoom: 1,
    hasManualCover: false,
    isFavorite: false,
    pinnedAt: null,
    archivedAt: null,
    assetBasePath: "",
    content:
      "# 浏览器缓存协商流程\n\n## 强缓存\n\nCache-Control 决定资源是否可以直接复用。",
  },
  {
    id: "preview-daily",
    title: "夏日学习记录",
    excerpt: "今天完成的内容、仍然模糊的部分，以及明天最先要做的事。",
    notebook: "日常记录",
    category: "生活",
    tags: ["日记"],
    relativePath: "浏览器视觉预览（不会保存）",
    createdAt: previewTime - 259200000,
    updatedAt: previewTime - 172800000,
    coverPath: null,
    coverFocusX: 50,
    coverFocusY: 50,
    coverZoom: 1,
    hasManualCover: false,
    isFavorite: false,
    pinnedAt: null,
    archivedAt: null,
    assetBasePath: "",
    content: "# 夏日学习记录\n\n今天把线程池的拒绝策略重新梳理了一遍。",
  },
];
const previewCheckIns = [1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 13].map((daysAgo) =>
  addLocalDays(localDateKey(), -daysAgo),
);
const previewDailyTasks: DailyTask[] = [
  {
    id: "preview-task-1",
    taskDate: localDateKey(),
    title: "复习 Java 并发中的线程池参数",
    completed: true,
    pomodoroCount: 2,
    createdAt: previewTime - 2000,
    updatedAt: previewTime - 1000,
  },
  {
    id: "preview-task-2",
    taskDate: localDateKey(),
    title: "整理今天遇到的面试问题",
    completed: false,
    pomodoroCount: 1,
    createdAt: previewTime - 1000,
    updatedAt: previewTime - 1000,
  },
];
const previewOrganization: OrganizationIndex = {
  notebooks: [
    {
      name: "学习笔记",
      noteCount: 2,
      categories: [
        { name: "Java", noteCount: 1 },
        { name: "前端", noteCount: 1 },
      ],
      coverPath: null,
      coverFocusX: 50,
      coverFocusY: 50,
      coverZoom: 1,
      updatedAt: previewTime,
    },
    {
      name: "日常记录",
      noteCount: 1,
      categories: [{ name: "生活", noteCount: 1 }],
      coverPath: null,
      coverFocusX: 50,
      coverFocusY: 50,
      coverZoom: 1,
      updatedAt: previewTime - 86400000,
    },
    {
      name: "面试整理",
      noteCount: 0,
      categories: [],
      coverPath: null,
      coverFocusX: 50,
      coverFocusY: 50,
      coverZoom: 1,
      updatedAt: 0,
    },
  ],
};
const previewTemplates: NoteTemplate[] = [
  {
    id: "builtin-blank",
    name: "空白笔记",
    description: "一张干净纸页，从任何想法开始。",
    notebook: null,
    category: null,
    tags: [],
    content: "# 未命名笔记\n\n从这里开始记录……",
    builtIn: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-study",
    name: "学习笔记",
    description: "整理概念、例子、疑问与复习线索。",
    notebook: "学习笔记",
    category: "未分类",
    tags: ["学习"],
    content: "# 学习主题\n\n## 核心概念\n\n## 示例与推导\n\n## 复习摘要",
    builtIn: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-interview",
    name: "面试知识点",
    description: "用问题、答案与追问组织面试知识。",
    notebook: "面试整理",
    category: "未分类",
    tags: ["面试"],
    content: "# 面试知识点\n\n## 问题\n\n## 核心回答\n\n## 常见追问",
    builtIn: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-daily",
    name: "每日总结",
    description: "记录今天完成的事、收获与明日重点。",
    notebook: "日常记录",
    category: "生活",
    tags: ["日记"],
    content: "# 今日总结\n\n## 今天完成\n\n## 今天学到\n\n## 明天最先做",
    builtIn: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "builtin-retro",
    name: "项目复盘",
    description: "从目标、结果和行动项回看一个项目。",
    notebook: "项目记录",
    category: "复盘",
    tags: ["复盘"],
    content: "# 项目复盘\n\n## 目标与范围\n\n## 实际结果\n\n## 后续行动",
    builtIn: true,
    createdAt: 0,
    updatedAt: 0,
  },
];

const LibraryContext = createContext<LibraryContextValue | null>(null);
const isDesktop = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const desktop = isDesktop();
  const [loading, setLoading] = useState(desktop);
  const [initialized, setInitialized] = useState(!desktop);
  const [libraryPath, setLibraryPath] = useState<string | null>(null);
  const [notes, setNotes] = useState<NoteSummary[]>(
    desktop ? [] : previewNotes,
  );
  const [trashedNotes, setTrashedNotes] = useState<TrashedNote[]>([]);
  const [galgames, setGalgames] = useState<GalgameSummary[]>([]);
  const [checkIns, setCheckIns] = useState<string[]>(
    desktop ? [] : previewCheckIns,
  );
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>(
    desktop ? [] : previewDailyTasks,
  );
  const [organization, setOrganization] = useState<OrganizationIndex>(
    desktop ? { notebooks: [] } : previewOrganization,
  );
  const [templates, setTemplates] = useState<NoteTemplate[]>(
    desktop ? [] : previewTemplates,
  );
  const [error, setError] = useState<string | null>(null);

  const refreshNotes = useCallback(async () => {
    if (!desktop) return;
    const result = await invoke<NoteSummary[]>("list_notes");
    setNotes(result);
  }, [desktop]);

  const refreshGalgames = useCallback(async () => {
    if (!desktop) return;
    setGalgames(await invoke<GalgameSummary[]>("list_galgames"));
  }, [desktop]);

  const refreshTrash = useCallback(async () => {
    if (!desktop) return;
    setTrashedNotes(await invoke<TrashedNote[]>("list_trashed_notes"));
  }, [desktop]);

  const refreshCheckIns = useCallback(async () => {
    if (!desktop) return;
    setCheckIns((await invoke<CheckInState>("get_check_ins")).dates);
  }, [desktop]);

  const refreshDailyTasks = useCallback(
    async (date = localDateKey()) => {
      if (!desktop) return;
      setDailyTasks(await invoke<DailyTask[]>("get_daily_tasks", { date }));
    },
    [desktop],
  );

  const refreshOrganization = useCallback(async () => {
    if (!desktop) return;
    setOrganization(await invoke<OrganizationIndex>("get_organization"));
  }, [desktop]);

  const refreshTemplates = useCallback(async () => {
    if (!desktop) return;
    setTemplates(await invoke<NoteTemplate[]>("list_templates"));
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return;
    void (async () => {
      try {
        const state = await invoke<AppState>("get_app_state");
        setInitialized(state.initialized);
        setLibraryPath(state.libraryPath);
        if (state.initialized)
          await Promise.all([
            refreshNotes(),
            refreshTrash(),
            refreshGalgames(),
            refreshCheckIns(),
            refreshDailyTasks(),
            refreshOrganization(),
            refreshTemplates(),
          ]);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setLoading(false);
      }
    })();
  }, [
    desktop,
    refreshCheckIns,
    refreshDailyTasks,
    refreshGalgames,
    refreshNotes,
    refreshOrganization,
    refreshTemplates,
    refreshTrash,
  ]);

  const initializeLibrary = useCallback(
    async (basePath: string) => {
      setError(null);
      const state = await invoke<AppState>("initialize_library", { basePath });
      setInitialized(state.initialized);
      setLibraryPath(state.libraryPath);
      await Promise.all([
        refreshNotes(),
        refreshTrash(),
        refreshGalgames(),
        refreshCheckIns(),
        refreshDailyTasks(),
        refreshOrganization(),
        refreshTemplates(),
      ]);
    },
    [
      refreshCheckIns,
      refreshDailyTasks,
      refreshGalgames,
      refreshNotes,
      refreshOrganization,
      refreshTemplates,
      refreshTrash,
    ],
  );

  const switchLibrary = useCallback(
    async (selectedPath: string) => {
      if (!desktop) throw new Error("浏览器预览不能切换真实资料库。");
      setError(null);
      const state = await invoke<AppState>("switch_library", { selectedPath });
      setInitialized(state.initialized);
      setLibraryPath(state.libraryPath);
    },
    [desktop],
  );

  const createNote = useCallback(
    async (input: CreateNoteInput = {}) => {
      if (!desktop)
        throw new Error("浏览器模式只用于视觉预览，请在桌面测试版中创建笔记。");
      const document = await invoke<NoteDocument>("create_note", { input });
      await refreshNotes();
      return document;
    },
    [desktop, refreshNotes],
  );

  const getNote = useCallback(
    async (id: string) => {
      if (!desktop) {
        const result = previewNotes.find((note) => note.id === id);
        if (!result) throw new Error("预览笔记不存在");
        return result;
      }
      return invoke<NoteDocument>("get_note", { id });
    },
    [desktop],
  );

  const getNoteDiskSnapshot = useCallback(
    async (id: string) => {
      if (!desktop) throw new Error("浏览器模式不能读取磁盘笔记版本。");
      return invoke<NoteDiskSnapshot>("get_note_disk_snapshot", { id });
    },
    [desktop],
  );

  const acceptExternalNote = useCallback(
    async (id: string) => {
      if (!desktop) throw new Error("浏览器模式不能载入外部笔记版本。");
      const result = await invoke<ExternalNoteResult>("accept_external_note", {
        id,
      });
      setNotes((current) =>
        current.map((note) => (note.id === id ? result.note : note)),
      );
      return result;
    },
    [desktop],
  );

  const saveNote = useCallback(
    async (id: string, title: string, content: string, tags: string[]) => {
      if (!desktop) throw new Error("浏览器模式不会保存修改。");
      const document = await invoke<NoteDocument>("save_note", {
        input: { id, title, content, tags },
      });
      setNotes((current) =>
        current.map((note) => (note.id === id ? document : note)),
      );
      return document;
    },
    [desktop],
  );

  const setNoteState = useCallback(
    async (id: string, patch: { favorite?: boolean; pinned?: boolean }) => {
      if (!desktop) throw new Error("浏览器模式不会修改笔记状态。");
      const document = await invoke<NoteDocument>("set_note_state", {
        id,
        favorite: patch.favorite ?? null,
        pinned: patch.pinned ?? null,
        archived: null,
      });
      setNotes((current) =>
        current.map((note) => (note.id === id ? document : note)),
      );
      return document;
    },
    [desktop],
  );

  const moveNote = useCallback(
    async (noteId: string, notebook: string, category: string) => {
      if (!desktop) throw new Error("浏览器模式不能移动笔记目录。");
      const document = await invoke<NoteDocument>("move_note_location", {
        noteId,
        notebook,
        category,
      });
      setNotes((current) =>
        current.map((note) => (note.id === noteId ? document : note)),
      );
      return document;
    },
    [desktop],
  );

  const attachImage = useCallback(
    async (noteId: string, sourcePath: string) => {
      if (!desktop) throw new Error("浏览器模式不能复制本地图片。");
      return invoke<AttachmentResult>("attach_note_image", {
        noteId,
        sourcePath,
      });
    },
    [desktop],
  );

  const attachClipboardImage = useCallback(
    async (noteId: string, bytes: number[], mimeType: string) => {
      if (!desktop) throw new Error("浏览器模式不能保存剪贴板图片。");
      return invoke<AttachmentResult>("attach_note_clipboard_image", {
        noteId,
        bytes,
        mimeType,
      });
    },
    [desktop],
  );

  const mergeDocument = useCallback((document: NoteDocument) => {
    setNotes((current) =>
      current.map((note) => (note.id === document.id ? document : note)),
    );
    return document;
  }, []);

  const setCover = useCallback(
    async (noteId: string, sourcePath: string) => {
      if (!desktop) throw new Error("浏览器模式不能设置本地封面。");
      return mergeDocument(
        await invoke<NoteDocument>("set_note_cover", { noteId, sourcePath }),
      );
    },
    [desktop, mergeDocument],
  );

  const updateCoverCrop = useCallback(
    async (noteId: string, focusX: number, focusY: number, zoom: number) => {
      if (!desktop) throw new Error("浏览器模式不能保存封面裁切。");
      return mergeDocument(
        await invoke<NoteDocument>("update_note_cover_crop", {
          noteId,
          focusX,
          focusY,
          zoom,
        }),
      );
    },
    [desktop, mergeDocument],
  );

  const clearCover = useCallback(
    async (noteId: string) => {
      if (!desktop) throw new Error("浏览器模式不能移除封面。");
      return mergeDocument(
        await invoke<NoteDocument>("clear_note_cover", { noteId }),
      );
    },
    [desktop, mergeDocument],
  );

  const moveNoteToTrash = useCallback(
    async (noteId: string) => {
      if (!desktop) throw new Error("浏览器模式不能删除笔记。");
      await invoke("move_note_to_trash", { noteId });
      setNotes((current) => current.filter((note) => note.id !== noteId));
      await refreshTrash();
    },
    [desktop, refreshTrash],
  );

  const restoreNote = useCallback(
    async (noteId: string) => {
      if (!desktop) throw new Error("浏览器模式不能恢复笔记。");
      await invoke<NoteDocument>("restore_note", { noteId });
      await Promise.all([refreshNotes(), refreshTrash()]);
    },
    [desktop, refreshNotes, refreshTrash],
  );

  const permanentlyDeleteNote = useCallback(
    async (noteId: string) => {
      if (!desktop) throw new Error("浏览器模式不能永久删除笔记。");
      await invoke("permanently_delete_note", { noteId });
      setTrashedNotes((current) =>
        current.filter((note) => note.id !== noteId),
      );
    },
    [desktop],
  );

  const getGalgame = useCallback(
    async (id: string) => {
      if (!desktop) throw new Error("浏览器模式没有真实 Galgame 档案。");
      return invoke<GalgameDocument>("get_galgame", { id });
    },
    [desktop],
  );

  const saveGalgame = useCallback(
    async (input: SaveGalgameInput) => {
      if (!desktop) throw new Error("浏览器模式不会保存 Galgame 档案。");
      const document = await invoke<GalgameDocument>("save_galgame", { input });
      setGalgames((current) => {
        const exists = current.some((item) => item.id === document.id);
        const next = exists
          ? current.map((item) => (item.id === document.id ? document : item))
          : [document, ...current];
        return next.sort((a, b) => b.updatedAt - a.updatedAt);
      });
      return document;
    },
    [desktop],
  );

  const listFavoriteGalgameScreenshots = useCallback(async () => {
    if (!desktop) return [];
    return invoke<FavoriteGalgameScreenshot[]>("list_favorite_galgame_screenshots");
  }, [desktop]);

  const setGalgameScreenshotFavorite = useCallback(async (galgameId: string, screenshotId: string, favorite: boolean) => {
    if (!desktop) throw new Error("浏览器模式不会保存截图喜欢状态。");
    return invoke<GalgameDocument>("set_galgame_screenshot_favorite", { galgameId, screenshotId, favorite });
  }, [desktop]);

  const previewLocalImage = useCallback(
    async (sourcePath: string) => {
      if (!desktop) throw new Error("浏览器模式不能读取本地图片。");
      return invoke<string>("preview_local_image", { sourcePath });
    },
    [desktop],
  );

  const toggleCheckIn = useCallback(
    async (date: string, checked: boolean) => {
      if (!desktop) {
        setCheckIns((current) =>
          checked
            ? Array.from(new Set([...current, date])).sort()
            : current.filter((item) => item !== date),
        );
        return;
      }
      setCheckIns(
        (await invoke<CheckInState>("set_check_in", { date, checked })).dates,
      );
    },
    [desktop],
  );

  const createDailyTask = useCallback(
    async (title: string) => {
      if (!desktop) {
        const now = Date.now();
        setDailyTasks((current) => [
          ...current,
          {
            id: `preview-${now}`,
            taskDate: localDateKey(),
            title: title.trim(),
            completed: false,
            pomodoroCount: 0,
            createdAt: now,
            updatedAt: now,
          },
        ]);
        return;
      }
      setDailyTasks(
        await invoke<DailyTask[]>("create_daily_task", {
          date: localDateKey(),
          title,
        }),
      );
    },
    [desktop],
  );

  const updateDailyTask = useCallback(
    async (task: DailyTask, title: string, completed: boolean) => {
      if (!desktop) {
        setDailyTasks((current) =>
          current.map((item) =>
            item.id === task.id
              ? {
                  ...item,
                  title: title.trim(),
                  completed,
                  updatedAt: Date.now(),
                }
              : item,
          ),
        );
        return;
      }
      setDailyTasks(
        await invoke<DailyTask[]>("update_daily_task", {
          id: task.id,
          title,
          completed,
        }),
      );
    },
    [desktop],
  );

  const deleteDailyTask = useCallback(
    async (id: string) => {
      if (!desktop) {
        setDailyTasks((current) => current.filter((item) => item.id !== id));
        return;
      }
      setDailyTasks(await invoke<DailyTask[]>("delete_daily_task", { id }));
    },
    [desktop],
  );

  const incrementDailyTaskPomodoro = useCallback(
    async (id: string) => {
      if (!desktop) {
        setDailyTasks((current) =>
          current.map((item) =>
            item.id === id
              ? {
                  ...item,
                  pomodoroCount: item.pomodoroCount + 1,
                  updatedAt: Date.now(),
                }
              : item,
          ),
        );
        return;
      }
      setDailyTasks(
        await invoke<DailyTask[]>("increment_daily_task_pomodoro", { id }),
      );
    },
    [desktop],
  );

  const createNotebook = useCallback(
    async (name: string) => {
      if (!desktop) throw new Error("浏览器模式不会创建真实笔记本。");
      setOrganization(
        await invoke<OrganizationIndex>("create_notebook", { name }),
      );
    },
    [desktop],
  );

  const createCategory = useCallback(
    async (notebook: string, name: string) => {
      if (!desktop) throw new Error("浏览器模式不会创建真实分类。");
      setOrganization(
        await invoke<OrganizationIndex>("create_category", { notebook, name }),
      );
    },
    [desktop],
  );

  const renameNotebook = useCallback(
    async (currentName: string, requestedName: string) => {
      if (!desktop) throw new Error("浏览器模式不能移动笔记目录。");
      setOrganization(
        await invoke<OrganizationIndex>("rename_notebook", {
          currentName,
          requestedName,
        }),
      );
      await refreshNotes();
    },
    [desktop, refreshNotes],
  );

  const renameCategory = useCallback(
    async (notebook: string, currentName: string, requestedName: string) => {
      if (!desktop) throw new Error("浏览器模式不能移动笔记目录。");
      setOrganization(
        await invoke<OrganizationIndex>("rename_category", {
          notebook,
          currentName,
          requestedName,
        }),
      );
      await refreshNotes();
    },
    [desktop, refreshNotes],
  );

  const deleteEmptyNotebook = useCallback(
    async (notebook: string) => {
      if (!desktop) throw new Error("浏览器模式不能删除笔记本。");
      setOrganization(
        await invoke<OrganizationIndex>("delete_empty_notebook", { notebook }),
      );
    },
    [desktop],
  );

  const deleteEmptyCategory = useCallback(
    async (notebook: string, category: string) => {
      if (!desktop) throw new Error("浏览器模式不能删除分类。");
      setOrganization(
        await invoke<OrganizationIndex>("delete_empty_category", {
          notebook,
          category,
        }),
      );
    },
    [desktop],
  );

  const setNotebookCover = useCallback(
    async (
      notebook: string,
      sourcePath: string,
      focusX: number,
      focusY: number,
      zoom: number,
    ) => {
      if (!desktop) throw new Error("浏览器模式不能设置本地封面。");
      const result = await invoke<OrganizationIndex>("set_notebook_cover", {
        notebook,
        sourcePath,
        focusX,
        focusY,
        zoom,
      });
      setOrganization(result);
      return result.notebooks.find((item) => item.name === notebook)!;
    },
    [desktop],
  );

  const updateNotebookCoverCrop = useCallback(
    async (notebook: string, focusX: number, focusY: number, zoom: number) => {
      if (!desktop) throw new Error("浏览器模式不能保存封面裁切。");
      const result = await invoke<OrganizationIndex>(
        "update_notebook_cover_crop",
        { notebook, focusX, focusY, zoom },
      );
      setOrganization(result);
      return result.notebooks.find((item) => item.name === notebook)!;
    },
    [desktop],
  );

  const clearNotebookCover = useCallback(
    async (notebook: string) => {
      if (!desktop) throw new Error("浏览器模式不能移除笔记本封面。");
      const result = await invoke<OrganizationIndex>("clear_notebook_cover", {
        notebook,
      });
      setOrganization(result);
      return result.notebooks.find((item) => item.name === notebook)!;
    },
    [desktop],
  );

  const saveTemplate = useCallback(
    async (input: SaveTemplateInput) => {
      if (!desktop) throw new Error("浏览器预览不会保存模板。");
      const result = await invoke<NoteTemplate>("save_template", { input });
      await refreshTemplates();
      return result;
    },
    [desktop, refreshTemplates],
  );

  const deleteTemplate = useCallback(
    async (id: string) => {
      if (!desktop) throw new Error("浏览器预览不会删除模板。");
      setTemplates(await invoke<NoteTemplate[]>("delete_template", { id }));
    },
    [desktop],
  );

  const createFromTemplate = useCallback(
    async (templateId: string, notebook?: string, category?: string) => {
      if (!desktop) throw new Error("浏览器预览不会创建真实笔记。");
      const document = await invoke<NoteDocument>("create_note_from_template", {
        input: {
          templateId,
          notebook: notebook || null,
          category: category || null,
        },
      });
      await Promise.all([refreshNotes(), refreshOrganization()]);
      return document;
    },
    [desktop, refreshNotes, refreshOrganization],
  );

  const previewMarkdownImport = useCallback(
    async (sourcePath: string) => {
      if (!desktop) throw new Error("浏览器预览不能读取本地 Markdown。");
      return invoke<ImportPreview>("preview_markdown_import", { sourcePath });
    },
    [desktop],
  );

  const importMarkdown = useCallback(
    async (sourcePath: string, notebook: string, category?: string) => {
      if (!desktop) throw new Error("浏览器预览不会导入真实文件。");
      const report = await invoke<ImportReport>("import_markdown", {
        input: {
          sourcePath,
          notebook,
          category: category || null,
        },
      });
      await Promise.all([refreshNotes(), refreshOrganization()]);
      return report;
    },
    [desktop, refreshNotes, refreshOrganization],
  );

  const estimateBackup = useCallback(
    async (includeMusic: boolean) => {
      if (!desktop) throw new Error("浏览器预览不会读取真实备份大小。");
      return invoke<BackupEstimate>("estimate_backup", { includeMusic });
    },
    [desktop],
  );

  const exportBackup = useCallback(
    async (destinationPath: string, includeMusic: boolean) => {
      if (!desktop) throw new Error("浏览器预览不会导出真实备份。");
      return invoke<BackupReport>("export_backup", {
        destinationPath,
        includeMusic,
      });
    },
    [desktop],
  );

  const inspectBackup = useCallback(
    async (backupPath: string) => {
      if (!desktop) throw new Error("浏览器预览不能检查本地备份。");
      return invoke<BackupInspection>("inspect_backup", { backupPath });
    },
    [desktop],
  );

  const restoreBackup = useCallback(
    async (backupPath: string, destinationPath: string) => {
      if (!desktop) throw new Error("浏览器预览不会恢复真实资料库。");
      return invoke<RestoreBackupReport>("restore_backup", {
        input: { backupPath, destinationPath },
      });
    },
    [desktop],
  );

  const value = useMemo(
    () => ({
      loading,
      initialized,
      desktop,
      libraryPath,
      notes,
      trashedNotes,
      galgames,
      checkIns,
      dailyTasks,
      organization,
      templates,
      error,
      initializeLibrary,
      switchLibrary,
      createNote,
      getNote,
      getNoteDiskSnapshot,
      acceptExternalNote,
      saveNote,
      setNoteState,
      moveNote,
      attachImage,
      attachClipboardImage,
      setCover,
      updateCoverCrop,
      clearCover,
      moveNoteToTrash,
      restoreNote,
      permanentlyDeleteNote,
      getGalgame,
      saveGalgame,
      listFavoriteGalgameScreenshots,
      setGalgameScreenshotFavorite,
      previewLocalImage,
      refreshNotes,
      refreshTrash,
      refreshGalgames,
      refreshCheckIns,
      toggleCheckIn,
      refreshDailyTasks,
      createDailyTask,
      updateDailyTask,
      incrementDailyTaskPomodoro,
      deleteDailyTask,
      refreshOrganization,
      createNotebook,
      createCategory,
      renameNotebook,
      renameCategory,
      deleteEmptyNotebook,
      deleteEmptyCategory,
      setNotebookCover,
      updateNotebookCoverCrop,
      clearNotebookCover,
      refreshTemplates,
      saveTemplate,
      deleteTemplate,
      createFromTemplate,
      previewMarkdownImport,
      importMarkdown,
      estimateBackup,
      exportBackup,
      inspectBackup,
      restoreBackup,
    }),
    [
      loading,
      initialized,
      desktop,
      libraryPath,
      notes,
      trashedNotes,
      galgames,
      checkIns,
      dailyTasks,
      organization,
      templates,
      error,
      initializeLibrary,
      switchLibrary,
      createNote,
      getNote,
      getNoteDiskSnapshot,
      acceptExternalNote,
      saveNote,
      setNoteState,
      moveNote,
      attachImage,
      attachClipboardImage,
      setCover,
      updateCoverCrop,
      clearCover,
      moveNoteToTrash,
      restoreNote,
      permanentlyDeleteNote,
      getGalgame,
      saveGalgame,
      listFavoriteGalgameScreenshots,
      setGalgameScreenshotFavorite,
      previewLocalImage,
      refreshNotes,
      refreshTrash,
      refreshGalgames,
      refreshCheckIns,
      toggleCheckIn,
      refreshDailyTasks,
      createDailyTask,
      updateDailyTask,
      incrementDailyTaskPomodoro,
      deleteDailyTask,
      refreshOrganization,
      createNotebook,
      createCategory,
      renameNotebook,
      renameCategory,
      deleteEmptyNotebook,
      deleteEmptyCategory,
      setNotebookCover,
      updateNotebookCoverCrop,
      clearNotebookCover,
      refreshTemplates,
      saveTemplate,
      deleteTemplate,
      createFromTemplate,
      previewMarkdownImport,
      importMarkdown,
      estimateBackup,
      exportBackup,
      inspectBackup,
      restoreBackup,
    ],
  );
  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  );
}

export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibrary 必须在 LibraryProvider 中使用");
  return value;
}
