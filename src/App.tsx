import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { createHashRouter, createRoutesFromElements, Navigate, Route, RouterProvider } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { PreferencesProvider } from "./preferences";
import { LibraryProvider, useLibrary } from "./library";
import { OnboardingPage } from "./pages/OnboardingPage";
import { MusicPlayerProvider } from "./musicPlayer";
import { GalgameListPage } from "./pages/GalgameListPage";
import { HomePage } from "./pages/HomePage";
import { NotebookDirectoryPage } from "./pages/NotebookDirectoryPage";
import { NotebooksPage } from "./pages/NotebooksPage";
import { NotesPage } from "./pages/NotesPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";

const router = createHashRouter(createRoutesFromElements(
  <Route element={<AppShell />} hydrateFallbackElement={<div className="app-loading">正在打开页面…</div>}>
    <Route path="/" element={<HomePage />} />
    <Route path="/notes" element={<NotesPage />} />
    <Route path="/notebooks" element={<NotebooksPage />} />
    <Route path="/notebooks/:name" element={<NotebookDirectoryPage />} />
    <Route path="/bookmarks" lazy={() => import("./pages/BookmarksPage").then(module => ({ Component: module.BookmarksPage }))} />
    <Route path="/knowledge-maps" lazy={() => import("./pages/KnowledgeMapsPage").then(module => ({ Component: module.KnowledgeMapsPage }))} />
    <Route path="/knowledge-map/:id" lazy={() => import("./pages/KnowledgeMapEditorPage").then(module => ({ Component: module.KnowledgeMapEditorPage }))} />
    <Route path="/note/:id" lazy={() => import("./pages/NoteReaderPage").then(module => ({ Component: module.NoteReaderPage }))} />
    <Route path="/templates" lazy={() => import("./pages/TemplatesPage").then(module => ({ Component: module.TemplatesPage }))} />
    <Route path="/editor/:id" lazy={() => import("./pages/EditorPage").then(module => ({ Component: module.EditorPage }))} />
    <Route path="/galgames" element={<GalgameListPage />} />
    <Route path="/galgame/:id" lazy={() => import("./pages/GalgamePage").then(module => ({ Component: module.GalgamePage }))} />
    <Route path="/check-in" lazy={() => import("./pages/CheckInPage").then(module => ({ Component: module.CheckInPage }))} />
    <Route path="/music" lazy={() => import("./pages/MusicPage").then(module => ({ Component: module.MusicPage }))} />
    <Route path="/settings" lazy={() => import("./pages/SettingsPage").then(module => ({ Component: module.SettingsPage }))} />
    <Route path="/settings/backgrounds" lazy={() => import("./pages/BackgroundSettingsPage").then(module => ({ Component: module.BackgroundSettingsPage }))} />
    <Route path="/settings/shortcuts" lazy={() => import("./pages/ShortcutSettingsPage").then(module => ({ Component: module.ShortcutSettingsPage }))} />
    <Route path="/trash" lazy={() => import("./pages/TrashPage").then(module => ({ Component: module.TrashPage }))} />
    <Route path="/section/:section" element={<PlaceholderPage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route>
));

function AppContent() {
  const { loading, initialized, desktop } = useLibrary();
  useEffect(() => {
    if (desktop && initialized) void invoke("run_auto_backup_if_due").catch(() => undefined);
  }, [desktop, initialized]);
  if (loading) return <div className="app-loading">正在打开私人书房…</div>;
  if (desktop && !initialized) return <OnboardingPage />;
  return (
    <RouterProvider router={router} />
  );
}

export default function App() {
  return (
    <PreferencesProvider>
      <LibraryProvider>
        <MusicPlayerProvider>
          <AppContent />
        </MusicPlayerProvider>
      </LibraryProvider>
    </PreferencesProvider>
  );
}
