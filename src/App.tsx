import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { PreferencesProvider } from "./preferences";
import { HomePage } from "./pages/HomePage";
import { NotesPage } from "./pages/NotesPage";
import { EditorPage } from "./pages/EditorPage";
import { GalgamePage } from "./pages/GalgamePage";
import { GalgameListPage } from "./pages/GalgameListPage";
import { SettingsPage } from "./pages/SettingsPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { LibraryProvider, useLibrary } from "./library";
import { OnboardingPage } from "./pages/OnboardingPage";
import { CheckInPage } from "./pages/CheckInPage";
import { TrashPage } from "./pages/TrashPage";
import { NotebooksPage } from "./pages/NotebooksPage";
import { NotebookDirectoryPage } from "./pages/NotebookDirectoryPage";
import { NoteReaderPage } from "./pages/NoteReaderPage";
import { TemplatesPage } from "./pages/TemplatesPage";
import { BackgroundSettingsPage } from "./pages/BackgroundSettingsPage";
import { ShortcutSettingsPage } from "./pages/ShortcutSettingsPage";
import { MusicPage } from "./pages/MusicPage";
import { MusicPlayerProvider } from "./musicPlayer";

function AppContent() {
  const { loading, initialized, desktop } = useLibrary();
  if (loading) return <div className="app-loading">正在打开私人书房…</div>;
  if (desktop && !initialized) return <OnboardingPage />;
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/notebooks" element={<NotebooksPage />} />
          <Route path="/notebooks/:name" element={<NotebookDirectoryPage />} />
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
      </Routes>
    </HashRouter>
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
