/**
 * Strips common inline Markdown syntax so heading labels and slugs stay clean.
 */
export function stripMarkdownInline(text) {
  if (!text) return "";
  return String(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim();
}

/**
 * Generates a deterministic lowercase URL slug from heading text.
 */
export function slugifyHeading(text) {
  const cleaned = stripMarkdownInline(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "section";
}

/**
 * Resolves a unique heading ID using a per-document slug occurrence map.
 */
export function allocateHeadingId(text, slugCounts) {
  const base = slugifyHeading(text);
  const nextCount = (slugCounts.get(base) || 0) + 1;
  slugCounts.set(base, nextCount);
  return nextCount === 1 ? base : `${base}-${nextCount}`;
}

/**
 * Extracts ATX Markdown headings (h1-h4) outside fenced code blocks,
 * producing IDs that match MarkdownRenderer heading elements 1-for-1.
 */
export function extractMarkdownHeadings(markdown) {
  if (!markdown) return [];

  const lines = String(markdown).split(/\r?\n/);
  const headings = [];
  const slugCounts = new Map();
  let inFence = false;
  let fenceMarker = "";

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inFence = false;
        fenceMarker = "";
      }
      continue;
    }

    if (inFence) continue;

    const match = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;

    const level = match[1].length;
    const text = stripMarkdownInline(match[2]);
    if (!text) continue;

    const id = allocateHeadingId(text, slugCounts);
    headings.push({ id, level, text });
  }

  return headings;
}
