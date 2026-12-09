import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { createHashRouter, createRoutesFromElements, Navigate, Route, RouterProvider } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { PreferencesProvider } from "./preferences";
import { LibraryProvider, useLibrary } from "./library";
import { OnboardingPage } from "./pages/OnboardingPage";
import { MusicPlayerProvider } from "./musicPlayer";
import { BackgroundSettingsPage } from "./pages/BackgroundSettingsPage";
import { CheckInPage } from "./pages/CheckInPage";
import { EditorPage } from "./pages/EditorPage";
import { GalgameListPage } from "./pages/GalgameListPage";
import { GalgamePage } from "./pages/GalgamePage";
import { HomePage } from "./pages/HomePage";
import { MusicPage } from "./pages/MusicPage";
import { NotebookDirectoryPage } from "./pages/NotebookDirectoryPage";
import { NotebooksPage } from "./pages/NotebooksPage";
import { NoteReaderPage } from "./pages/NoteReaderPage";
import { NotesPage } from "./pages/NotesPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShortcutSettingsPage } from "./pages/ShortcutSettingsPage";
import { TemplatesPage } from "./pages/TemplatesPage";
import { TrashPage } from "./pages/TrashPage";
import { BookmarksPage } from "./pages/BookmarksPage";
import { KnowledgeMapsPage } from "./pages/KnowledgeMapsPage";
import { KnowledgeMapEditorPage } from "./pages/KnowledgeMapEditorPage";

const router = createHashRouter(createRoutesFromElements(
  <Route element={<AppShell />}>
    <Route path="/" element={<HomePage />} />
    <Route path="/notes" element={<NotesPage />} />
    <Route path="/notebooks" element={<NotebooksPage />} />
    <Route path="/notebooks/:name" element={<NotebookDirectoryPage />} />
    <Route path="/bookmarks" element={<BookmarksPage />} />
    <Route path="/knowledge-maps" element={<KnowledgeMapsPage />} />
    <Route path="/knowledge-map/:id" element={<KnowledgeMapEditorPage />} />
    <Route path="/note/:id" element={<NoteReaderPage />} />
    <Route path="/templates" element={<TemplatesPage />} />
    <Route path="/editor/:id" element={<EditorPage />} />
    <Route path="/galgames" element={<GalgameListPage />} />
    <Route path="/galgame/:id" element={<GalgamePage />} />
    <Route path="/check-in" element={<CheckInPage />} />
    <Route path="/music" element={<MusicPage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="/settings/backgrounds" element={<BackgroundSettingsPage />} />
    <Route path="/settings/shortcuts" element={<ShortcutSettingsPage />} />
    <Route path="/trash" element={<TrashPage />} />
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
