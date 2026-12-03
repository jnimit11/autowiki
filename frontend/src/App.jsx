import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { LandingPage } from "./pages/LandingPage";
import { DashboardPage } from "./pages/DashboardPage";
import { RepositoryWorkspacePage } from "./pages/RepositoryWorkspacePage";
import { WikiDocumentationPage } from "./pages/WikiDocumentationPage";
import { AskRepositoryPage } from "./pages/AskRepositoryPage";
import { IndexedFilesPage } from "./pages/IndexedFilesPage";
import { IndexHistoryPage } from "./pages/IndexHistoryPage";
import { RepositorySettingsPage } from "./pages/RepositorySettingsPage";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />

        {/* Repository Workspace routes */}
        <Route path="/repos/:repoId" element={<RepositoryWorkspacePage />} />
        <Route path="/repos/:repoId/wiki" element={<WikiDocumentationPage />} />
        <Route path="/repos/:repoId/ask" element={<AskRepositoryPage />} />
        <Route path="/repos/:repoId/files" element={<IndexedFilesPage />} />
        <Route path="/repos/:repoId/history" element={<IndexHistoryPage />} />
        <Route path="/repos/:repoId/settings" element={<RepositorySettingsPage />} />

        {/* Direct preview aliases for the 6 workspace screens */}
        <Route path="/workspace" element={<RepositoryWorkspacePage />} />
        <Route path="/wiki" element={<WikiDocumentationPage />} />
        <Route path="/ask" element={<AskRepositoryPage />} />
        <Route path="/files" element={<IndexedFilesPage />} />
        <Route path="/history" element={<IndexHistoryPage />} />
        <Route path="/settings" element={<RepositorySettingsPage />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
