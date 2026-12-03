import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { LandingPage } from "./pages/LandingPage";
import { DashboardPage } from "./pages/DashboardPage";
import { RepositoryWorkspacePage } from "./pages/RepositoryWorkspacePage";
import { WikiDocumentationPage } from "./pages/WikiDocumentationPage";
import { AskRepositoryPage } from "./pages/AskRepositoryPage";
import { IndexedFilesPage } from "./pages/IndexedFilesPage";
import { IndexHistoryPage } from "./pages/IndexHistoryPage";
import { RepositorySettingsPage } from "./pages/RepositorySettingsPage";

function protect(element) {
  return <ProtectedRoute>{element}</ProtectedRoute>;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/dashboard" element={protect(<DashboardPage />)} />

          {/* Protected Repository Workspace routes */}
          <Route path="/repos/:repoId" element={protect(<RepositoryWorkspacePage />)} />
          <Route path="/repos/:repoId/wiki" element={protect(<WikiDocumentationPage />)} />
          <Route path="/repos/:repoId/ask" element={protect(<AskRepositoryPage />)} />
          <Route path="/repos/:repoId/files" element={protect(<IndexedFilesPage />)} />
          <Route path="/repos/:repoId/history" element={protect(<IndexHistoryPage />)} />
          <Route path="/repos/:repoId/settings" element={protect(<RepositorySettingsPage />)} />

          {/* Protected alias routes */}
          <Route path="/workspace" element={protect(<RepositoryWorkspacePage />)} />
          <Route path="/wiki" element={protect(<WikiDocumentationPage />)} />
          <Route path="/ask" element={protect(<AskRepositoryPage />)} />
          <Route path="/files" element={protect(<IndexedFilesPage />)} />
          <Route path="/history" element={protect(<IndexHistoryPage />)} />
          <Route path="/settings" element={protect(<RepositorySettingsPage />)} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
