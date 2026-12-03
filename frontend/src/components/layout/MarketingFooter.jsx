import { BrandMark } from "../ui";

export function MarketingFooter() {
  return (
    <footer className="w-full border-t border-border bg-background">
      <div className="max-w-7xl mx-auto px-md md:px-2xl py-lg flex flex-col sm:flex-row items-center justify-between gap-md">
        <BrandMark to="/" compact />
        <p className="font-body text-body-sm text-text-secondary text-center">
          Made for the curious minds behind the code.
        </p>
        <p className="font-body text-body-sm text-text-secondary">
          © 2026 AutoWiki for Git
        </p>
      </div>
    </footer>
  );
}
