import { lazy } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { PreferencesProvider } from "./preferences";
import { LibraryProvider, useLibrary } from "./library";
import { OnboardingPage } from "./pages/OnboardingPage";
import { MusicPlayerProvider } from "./musicPlayer";

const HomePage = lazy(() => import("./pages/HomePage").then((module) => ({ default: module.HomePage })));
const NotesPage = lazy(() => import("./pages/NotesPage").then((module) => ({ default: module.NotesPage })));
const EditorPage = lazy(() => import("./pages/EditorPage").then((module) => ({ default: module.EditorPage })));
const GalgamePage = lazy(() => import("./pages/GalgamePage").then((module) => ({ default: module.GalgamePage })));
const GalgameListPage = lazy(() => import("./pages/GalgameListPage").then((module) => ({ default: module.GalgameListPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((module) => ({ default: module.SettingsPage })));
const PlaceholderPage = lazy(() => import("./pages/PlaceholderPage").then((module) => ({ default: module.PlaceholderPage })));
const CheckInPage = lazy(() => import("./pages/CheckInPage").then((module) => ({ default: module.CheckInPage })));
const TrashPage = lazy(() => import("./pages/TrashPage").then((module) => ({ default: module.TrashPage })));
const NotebooksPage = lazy(() => import("./pages/NotebooksPage").then((module) => ({ default: module.NotebooksPage })));
const NotebookDirectoryPage = lazy(() => import("./pages/NotebookDirectoryPage").then((module) => ({ default: module.NotebookDirectoryPage })));
const NoteReaderPage = lazy(() => import("./pages/NoteReaderPage").then((module) => ({ default: module.NoteReaderPage })));
const TemplatesPage = lazy(() => import("./pages/TemplatesPage").then((module) => ({ default: module.TemplatesPage })));
const BackgroundSettingsPage = lazy(() => import("./pages/BackgroundSettingsPage").then((module) => ({ default: module.BackgroundSettingsPage })));
const ShortcutSettingsPage = lazy(() => import("./pages/ShortcutSettingsPage").then((module) => ({ default: module.ShortcutSettingsPage })));
const MusicPage = lazy(() => import("./pages/MusicPage").then((module) => ({ default: module.MusicPage })));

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
