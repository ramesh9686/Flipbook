/**
 * Optional Module (F1): Edition Diff ("What changed") drawer.
 * Lazy-loaded ONLY when `manifest.features.edition_diff === true`.
 */
export async function loadEditionDiff({ bookUrl, embedded }) {
  if (embedded?.diff) return embedded.diff;
  const res = await fetch(`${bookUrl.replace(/\/+$/, "")}/diff.json?v=${Date.now()}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function renderDiffDrawer(container, diffData, onJumpPage) {
  container.innerHTML = "";
  const pages = Array.isArray(diffData?.pages) ? diffData.pages : [];
  const summary = document.createElement("div");
  summary.className = "diff-summary";
  summary.textContent = `Compared "${diffData.old_slug}" → "${diffData.new_slug}": ${diffData.changed_count} changed, ${diffData.added_count} added, ${diffData.removed_count} removed.`;
  container.appendChild(summary);

  const interesting = pages.filter((p) => p.status !== "unchanged");
  if (!interesting.length) {
    const ok = document.createElement("p");
    ok.className = "drawer-empty";
    ok.textContent = "No visual or text differences detected between these editions.";
    container.appendChild(ok);
    return;
  }

  for (const item of interesting) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `diff-card diff-${item.status}`;
    btn.disabled = item.status === "removed";
    if (!btn.disabled) {
      btn.addEventListener("click", () => onJumpPage(item.page));
    }

    const head = document.createElement("div");
    head.className = "diff-head";
    const title = document.createElement("strong");
    title.textContent = `Page ${item.page}`;
    const badge = document.createElement("span");
    badge.className = `diff-badge diff-badge-${item.status}`;
    badge.textContent = item.status;
    head.append(title, badge);

    const stats = document.createElement("div");
    stats.className = "diff-stats";
    stats.textContent = `Visual diff: ${Number(item.image_diff_pct || 0).toFixed(2)}% · Text match: ${Math.round(Number(item.text_similarity || 0) * 100)}%`;

    btn.append(head, stats);

    if (Array.isArray(item.text_changes) && item.text_changes.length) {
      const pre = document.createElement("div");
      pre.className = "diff-snippets";
      for (const line of item.text_changes.slice(0, 4)) {
        const div = document.createElement("div");
        div.className = line.startsWith("+") ? "diff-add" : "diff-del";
        div.textContent = line;
        pre.appendChild(div);
      }
      btn.appendChild(pre);
    }

    container.appendChild(btn);
  }
}
