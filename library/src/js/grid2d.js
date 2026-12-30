/**
 * Fast 2D grid fallback for `/library/` grouped by Category sections.
 */
export function renderGrid2D(container, books, { booksBaseUrl, onSelect }) {
  container.innerHTML = "";
  const groups = new Map();
  for (const book of books) {
    const cat = book.category || "General";
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(book);
  }

  const sortedCategories = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  const frag = document.createDocumentFragment();

  for (const category of sortedCategories) {
    const list = groups.get(category);
    const section = document.createElement("section");
    section.className = "cat-section";

    const header = document.createElement("div");
    header.className = "cat-section-head";
    const heading = document.createElement("h2");
    heading.textContent = category;
    const count = document.createElement("span");
    count.className = "cat-section-count";
    count.textContent = `${list.length}`;
    header.append(heading, count);
    section.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "grid-2d";

    for (const book of list) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "book-card-2d";
      card.setAttribute("aria-label", `Open ${book.title} (${category})`);

      const coverWrap = document.createElement("div");
      coverWrap.className = "book-cover-2d";

      if (book.isSynthetic || (book.features || []).includes("password_protected")) {
        const fake = document.createElement("div");
        fake.className = "book-cover-fallback";
        const isLocked = (book.features || []).includes("password_protected");
        fake.style.background = isLocked
          ? "linear-gradient(145deg, #334155, #0f172a)"
          : `linear-gradient(145deg, ${book.accent_color || "#3b82f6"}, ${book.bg_color || "#0f172a"})`;
        const catChip = document.createElement("span");
        catChip.className = "cover-cat-chip";
        catChip.textContent = isLocked ? "🔒 Protected" : category;
        const top = document.createElement("span");
        top.textContent = book.title;
        const bot = document.createElement("span");
        bot.style.opacity = "0.78";
        bot.style.fontSize = "0.72rem";
        bot.textContent = `${book.page_count} pages`;
        fake.append(catChip, top, bot);
        coverWrap.appendChild(fake);
      } else {
        const img = document.createElement("img");
        img.src = book.cover_thumb_url || `${booksBaseUrl}/${book.cover_thumb}`;
        img.alt = book.title;
        img.loading = "lazy";
        img.decoding = "async";
        coverWrap.appendChild(img);
      }

      const meta = document.createElement("div");
      meta.className = "book-meta-2d";
      const h3 = document.createElement("h3");
      h3.textContent = book.title;
      const p = document.createElement("p");
      p.textContent = `${category} · ${book.page_count} pages`;
      meta.append(h3, p);

      card.append(coverWrap, meta);
      card.addEventListener("click", () => onSelect(book));
      grid.appendChild(card);
    }

    section.appendChild(grid);
    frag.appendChild(section);
  }
  container.appendChild(frag);
}
