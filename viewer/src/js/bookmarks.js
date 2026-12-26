/**
 * Per-book client-side bookmarks stored in localStorage.
 */
export class BookmarkStore {
  constructor(slug) {
    this.key = `flipbook-bookmarks-${slug}`;
    this.items = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(this.key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.items));
    } catch {
      // Ignore storage restrictions
    }
  }

  has(page) {
    return this.items.some((b) => b.page === page);
  }

  toggle(page, label = "") {
    if (this.has(page)) {
      this.items = this.items.filter((b) => b.page !== page);
      this._save();
      return false;
    }
    this.items.push({
      page,
      note: label.trim(),
      createdAt: new Date().toISOString(),
    });
    this.items.sort((a, b) => a.page - b.page);
    this._save();
    return true;
  }

  updateNote(page, note) {
    const target = this.items.find((b) => b.page === page);
    if (!target) return;
    target.note = note.trim();
    this._save();
  }

  remove(page) {
    this.items = this.items.filter((b) => b.page !== page);
    this._save();
  }

  list() {
    return [...this.items];
  }
}

export function renderBookmarks(container, store, lazyLoader, { onJump, onChange }) {
  container.innerHTML = "";
  const items = store.list();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "drawer-empty";
    empty.textContent = "No bookmarks yet. Click the ribbon icon (B) to save your spot.";
    container.appendChild(empty);
    return;
  }

  const list = document.createElement("div");
  list.className = "bookmark-list";
  for (const item of items) {
    const card = document.createElement("div");
    card.className = "bookmark-card";

    const main = document.createElement("button");
    main.type = "button";
    main.className = "bookmark-jump";
    main.addEventListener("click", () => onJump(item.page));

    const thumb = document.createElement("img");
    thumb.src = lazyLoader.thumbUrl(item.page);
    thumb.alt = `Page ${item.page}`;
    thumb.className = "bookmark-thumb";

    const meta = document.createElement("div");
    meta.className = "bookmark-meta";
    const title = document.createElement("span");
    title.className = "bookmark-page";
    title.textContent = `Page ${item.page}`;
    const note = document.createElement("span");
    note.className = "bookmark-note";
    note.textContent = item.note || "Saved page";
    meta.append(title, note);
    main.append(thumb, meta);

    const actions = document.createElement("div");
    actions.className = "bookmark-actions";

    const noteBtn = document.createElement("button");
    noteBtn.type = "button";
    noteBtn.className = "mini-icon-btn";
    noteBtn.title = "Edit note";
    noteBtn.setAttribute("aria-label", `Edit note for page ${item.page}`);
    noteBtn.textContent = "✎";
    noteBtn.addEventListener("click", () => {
      const next = window.prompt(`Note for page ${item.page}:`, item.note || "");
      if (next !== null) {
        store.updateNote(item.page, next);
        onChange();
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-icon-btn mini-icon-danger";
    delBtn.title = "Remove bookmark";
    delBtn.setAttribute("aria-label", `Remove bookmark on page ${item.page}`);
    delBtn.textContent = "×";
    delBtn.addEventListener("click", () => {
      store.remove(item.page);
      onChange();
    });

    actions.append(noteBtn, delBtn);
    card.append(main, actions);
    list.appendChild(card);
  }
  container.appendChild(list);
}
