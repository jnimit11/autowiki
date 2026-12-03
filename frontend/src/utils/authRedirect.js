const DEFAULT_FALLBACK_PATH = "/dashboard";
const SENTINEL_ORIGIN = "https://autowiki.local";
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const ENCODED_SLASH_PREFIX_RE = /^\/(?:%2f|%5c)/i;

function resolveValidationOrigin(explicitOrigin) {
  if (typeof explicitOrigin === "string" && explicitOrigin) {
    return explicitOrigin;
  }
  if (
    typeof window !== "undefined" &&
    window.location?.origin &&
    window.location.origin !== "null"
  ) {
    return window.location.origin;
  }
  return SENTINEL_ORIGIN;
}

/**
 * Checks whether a post-auth redirect target is a strictly same-origin relative path.
 */
export function isSafePostAuthRedirect(target, { currentOrigin } = {}) {
  if (typeof target !== "string") {
    return false;
  }

  const trimmed = target.trim();
  if (!trimmed || trimmed !== target) {
    // Reject leading/trailing whitespace tricks such as " //evil.example".
    if (!trimmed || CONTROL_CHAR_RE.test(target)) {
      return false;
    }
  }

  if (CONTROL_CHAR_RE.test(trimmed)) {
    return false;
  }

  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    ENCODED_SLASH_PREFIX_RE.test(trimmed)
  ) {
    return false;
  }

  const validationOrigin = resolveValidationOrigin(currentOrigin);

  try {
    const parsed = new URL(trimmed, validationOrigin);
    if (parsed.origin !== validationOrigin) {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
      return false;
    }

    let decodedPathname;
    try {
      decodedPathname = decodeURIComponent(parsed.pathname);
    } catch {
      return false;
    }

    if (
      !decodedPathname.startsWith("/") ||
      decodedPathname.startsWith("//") ||
      decodedPathname.includes("\\")
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Returns a validated same-origin relative path (preserving search + hash),
 * or falls back safely to "/dashboard".
 */
export function sanitizePostAuthRedirect(
  target,
  { fallback = DEFAULT_FALLBACK_PATH, currentOrigin } = {}
) {
  if (!isSafePostAuthRedirect(target, { currentOrigin })) {
    return fallback;
  }

  const validationOrigin = resolveValidationOrigin(currentOrigin);
  const parsed = new URL(target.trim(), validationOrigin);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
