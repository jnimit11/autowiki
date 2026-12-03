import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { BrandMark, Button, Card, Icon } from "../ui";

export function ProtectedRoute({ children }) {
  const { isLoading, isAuthenticated, error, refreshSession } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background text-on-background flex items-center justify-center p-md">
        <Card variant="elevated" className="p-xl max-w-sm w-full flex flex-col items-center gap-md text-center">
          <BrandMark to="/" />
          <div className="flex items-center gap-xs font-body text-body-md text-text-secondary">
            <span className="w-2 h-2 rounded-full bg-sage animate-pulse" aria-hidden="true" />
            <span>Checking your session...</span>
          </div>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background text-on-background flex items-center justify-center p-md">
        <Card variant="elevated" className="p-xl max-w-md w-full flex flex-col gap-md">
          <div className="flex items-center gap-sm text-error">
            <Icon name="error" className="text-[20px]" />
            <h1 className="font-title text-title-md text-on-surface">
              Unable to verify your session
            </h1>
          </div>
          <p className="font-body text-body-sm text-text-secondary">{error}</p>
          <div className="flex items-center gap-sm pt-xs">
            <Button variant="primary" size="sm" onClick={refreshSession}>
              Retry
            </Button>
            <Button to="/" variant="secondary" size="sm">
              Back to home
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/"
        replace
        state={{ from: location.pathname + location.search, authRequired: true }}
      />
    );
  }

  return children;
}
