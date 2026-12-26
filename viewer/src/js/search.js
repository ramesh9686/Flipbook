/**
 * Lightweight offline search index over `search.json`.
 * Safe HTML escaping with <mark> highlighting for matched substrings.
 */
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalize(text) {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export class BookSearchIndex {
  constructor(entries = []) {
    this.entries = entries.map((entry) => ({
      page: Number(entry.page),
      text: String(entry.text || ""),
      source: entry.source || null,
      norm: normalize(entry.text || ""),
    }));
  }

  getEntriesForPages(pageNumbers) {
    const byPage = new Map(this.entries.map((e) => [e.page, e]));
    return pageNumbers.map((p) => {
      const hit = byPage.get(p);
      return hit
        ? { page: hit.page, text: hit.text, source: hit.source }
        : { page: p, text: "", source: null };
    });
  }

  getTextForPages(pageNumbers) {
    const byPage = new Map(this.entries.map((e) => [e.page, e.text]));
    return pageNumbers
      .map((p) => {
        const text = (byPage.get(p) || "").trim();
        return text ? `— Page ${p} —\n${text}` : `— Page ${p} —\n(No selectable text found on this page.)`;
      })
      .join("\n\n");
  }

  /**
   * Search across all pages and return ranked results with safe highlighted HTML snippets.
   */
  search(rawQuery, { maxResults = 60 } = {}) {
    const query = rawQuery.trim();
    if (!query) return [];

    const normQuery = normalize(query);
    const terms = normQuery.split(/\s+/).filter(Boolean);
    if (!terms.length) return [];

    const results = [];
    for (const entry of this.entries) {
      let allMatch = true;
      let score = 0;
      let firstIdx = -1;

      if (entry.norm.includes(normQuery)) {
        score += 10;
        firstIdx = entry.norm.indexOf(normQuery);
      }

      for (const term of terms) {
        const idx = entry.norm.indexOf(term);
        if (idx === -1) {
          allMatch = false;
          break;
        }
        if (firstIdx === -1 || idx < firstIdx) firstIdx = idx;
        // Count occurrences (capped for scoring fairness)
        let pos = 0;
        let count = 0;
        while ((pos = entry.norm.indexOf(term, pos)) !== -1 && count < 10) {
          count++;
          pos += term.length;
        }
        score += count;
      }

      if (!allMatch) continue;

      results.push({
        page: entry.page,
        score,
        snippetHtml: this._buildSnippet(entry.text, terms, Math.max(0, firstIdx)),
      });
    }

    results.sort((a, b) => b.score - a.score || a.page - b.page);
    return results.slice(0, maxResults);
  }

  _buildSnippet(text, terms, matchIdx) {
    const flat = text.replace(/\s+/g, " ").trim();
    const radius = 56;
    const start = Math.max(0, matchIdx - radius);
    const end = Math.min(flat.length, matchIdx + radius + 36);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < flat.length ? "…" : "";
    const slice = flat.slice(start, end);

    const escaped = escapeHtml(slice);
    const uniqueTerms = [...new Set(terms)].sort((a, b) => b.length - a.length);
    if (!uniqueTerms.length) return `${prefix}${escaped}${suffix}`;

    const pattern = new RegExp(`(${uniqueTerms.map(escapeRegex).join("|")})`, "gi");
    const highlighted = escaped.replace(pattern, "<mark class=\"search-mark\">$1</mark>");
    return `${prefix}${highlighted}${suffix}`;
  }
}
