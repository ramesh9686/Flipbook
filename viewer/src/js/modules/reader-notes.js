/**
 * Optional Module (F3): Reader notes & color highlights stored in localStorage,
 * with JSON export & import. Lazy-loaded ONLY when `manifest.features.reader_notes === true`.
 */
const COLORS = [
  { id: "yellow", label: "Yellow", hex: "#facc15" },
  { id: "blue", label: "Blue", hex: "#60a5fa" },
  { id: "green", label: "Green", hex: "#34d399" },
  { id: "pink", label: "Pink", hex: "#f472b6" },
];

export class ReaderNotesStore {
  constructor(slug) {
    this.slug = slug;
    this.key = `flipbook-reader-notes-${slug}`;
    this.items = this._load();
  }

  _load() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.key) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  _save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.items));
    } catch {
      // Ignore storage limits
    }
  }

  add({ page, text, color = "yellow" }) {
    const clean = String(text || "").trim();
    if (!clean) return null;
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      page: Number(page) || 1,
      text: clean,
      color,
      createdAt: new Date().toISOString(),
    };
    this.items.push(entry);
    this.items.sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt));
    this._save();
    return entry;
  }

  remove(id) {
    this.items = this.items.filter((n) => n.id !== id);
    this._save();
  }

  list() {
    return [...this.items];
  }

  exportJson() {
    return JSON.stringify(
      {
        schema_version: "1.0",
        slug: this.slug,
        exported: new Date().toISOString(),
        notes: this.items,
      },
      null,
      2
    );
  }

  importJson(rawText) {
    const parsed = JSON.parse(rawText);
    const incoming = Array.isArray(parsed) ? parsed : parsed?.notes;
    if (!Array.isArray(incoming)) throw new Error("Invalid notes JSON format.");

    const existingIds = new Set(this.items.map((n) => n.id));
    let added = 0;
    for (const item of incoming) {
      if (!item || typeof item !== "object" || !item.text) continue;
      const id = String(item.id || `imp-${Date.now()}-${added}`);
      if (existingIds.has(id)) continue;
      this.items.push({
        id,
        page: Math.max(1, Number(item.page) || 1),
        text: String(item.text).trim(),
        color: COLORS.some((c) => c.id === item.color) ? item.color : "yellow",
        createdAt: String(item.createdAt || new Date().toISOString()),
      });
      existingIds.add(id);
      added++;
    }
    this.items.sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt));
    this._save();
    return added;
  }
}

export function renderReaderNotesPanel(container, store, { getCurrentPage, onJumpPage, onToast }) {
  container.innerHTML = "";
  const form = document.createElement("form");
  form.className = "rnotes-form";

  const colorRow = document.createElement("div");
  colorRow.className = "rnotes-colors";
  let selectedColor = "yellow";
  for (const c of COLORS) {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = `rnotes-dot ${c.id === selectedColor ? "is-active" : ""}`;
    dot.style.background = c.hex;
    dot.setAttribute("aria-label", `Highlight color ${c.label}`);
    dot.addEventListener("click", () => {
      selectedColor = c.id;
      colorRow.querySelectorAll(".rnotes-dot").forEach((el) => el.classList.remove("is-active"));
      dot.classList.add("is-active");
    });
    colorRow.appendChild(dot);
  }

  const textarea = document.createElement("textarea");
  textarea.className = "text-field text-xs";
  textarea.rows = 3;
  textarea.placeholder = `Save a highlight or note for page ${getCurrentPage()}…`;

  const saveBtn = document.createElement("button");
  saveBtn.type = "submit";
  saveBtn.className = "primary-btn";
  saveBtn.textContent = "Add note";

  form.append(colorRow, textarea, saveBtn);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const added = store.add({
      page: getCurrentPage(),
      text: textarea.value,
      color: selectedColor,
    });
    if (!added) return;
    textarea.value = "";
    onToast(`Saved note on page ${added.page}`);
    renderReaderNotesPanel(container, store, { getCurrentPage, onJumpPage, onToast });
  });
  container.appendChild(form);

  // Export / Import controls
  const ioRow = document.createElement("div");
  ioRow.className = "rnotes-io";
  const exportBtn = document.createElement("button");
  exportBtn.type = "button";
  exportBtn.className = "secondary-btn";
  exportBtn.textContent = "Export JSON";
  exportBtn.addEventListener("click", () => {
    const blob = new Blob([store.exportJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${store.slug}-notes.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast("Exported notes JSON");
  });

  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.className = "secondary-btn";
  importBtn.textContent = "Import JSON";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "application/json,.json";
  fileInput.hidden = true;
  importBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const added = store.importJson(await file.text());
      onToast(`Imported ${added} note(s)`);
      renderReaderNotesPanel(container, store, { getCurrentPage, onJumpPage, onToast });
    } catch (err) {
      onToast(`Import failed: ${err instanceof Error ? err.message : err}`);
    }
  });
  ioRow.append(exportBtn, importBtn, fileInput);
  container.appendChild(ioRow);

  // Existing notes list
  const list = document.createElement("div");
  list.className = "rnotes-list";
  const items = store.list();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "drawer-empty";
    empty.textContent = "No notes saved yet.";
    list.appendChild(empty);
  } else {
    for (const item of items) {
      const colorHex = COLORS.find((c) => c.id === item.color)?.hex || "#facc15";
      const card = document.createElement("div");
      card.className = "rnotes-card";
      card.style.borderLeft = `4px solid ${colorHex}`;

      const jump = document.createElement("button");
      jump.type = "button";
      jump.className = "rnotes-jump";
      const head = document.createElement("strong");
      head.textContent = `Page ${item.page}`;
      const body = document.createElement("span");
      body.textContent = item.text;
      jump.append(head, body);
      jump.addEventListener("click", () => onJumpPage(item.page));

      const del = document.createElement("button");
      del.type = "button";
      del.className = "mini-icon-btn mini-icon-danger";
      del.setAttribute("aria-label", `Delete note on page ${item.page}`);
      del.textContent = "×";
      del.addEventListener("click", () => {
        store.remove(item.id);
        renderReaderNotesPanel(container, store, { getCurrentPage, onJumpPage, onToast });
      });

      card.append(jump, del);
      list.appendChild(card);
    }
  }
  container.appendChild(list);
}
