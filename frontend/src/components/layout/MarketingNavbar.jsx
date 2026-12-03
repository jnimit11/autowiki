import { useAuth } from "../../context/AuthContext";
import { BrandMark, Button, Icon } from "../ui";

export function MarketingNavbar({ onAuthAction }) {
  const { isAuthenticated, user, logout, isLoggingOut } = useAuth();

  return (
    <header className="w-full bg-background border-b border-border">
      <div className="max-w-7xl mx-auto px-md md:px-2xl py-md flex items-center justify-between gap-md">
        <BrandMark to="/" />

        <nav aria-label="Primary" className="hidden md:flex items-center gap-xl">
          <a
            href="#product"
            className="font-body text-body-sm text-text-secondary hover:text-on-surface transition-colors duration-state-change"
          >
            Product
          </a>
          <a
            href="#how-it-works"
            className="font-body text-body-sm text-text-secondary hover:text-on-surface transition-colors duration-state-change"
          >
            How it works
          </a>
          <a
            href="#features"
            className="font-body text-body-sm text-text-secondary hover:text-on-surface transition-colors duration-state-change"
          >
            Features
          </a>
        </nav>

        {isAuthenticated ? (
          <div className="flex items-center gap-sm">
            <span className="hidden sm:inline font-code text-code-sm text-text-secondary">
              @{user?.username}
            </span>
            <Button to="/dashboard" variant="secondary" size="sm">
              <span>Dashboard</span>
              <Icon name="arrow_forward" className="text-[15px]" />
            </Button>
            <Button
              variant="tertiary"
              size="sm"
              disabled={isLoggingOut}
              onClick={() => logout().catch(() => {})}
            >
              <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
            </Button>
          </div>
        ) : (
          <Button variant="secondary" size="sm" onClick={onAuthAction}>
            <span>Get early access</span>
            <Icon name="arrow_forward" className="text-[15px]" />
          </Button>
        )}
      </div>
    </header>
  );
}
