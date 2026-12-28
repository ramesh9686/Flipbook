/**
 * Fast 2D grid fallback for `/library/` (used when WebGL is unavailable,
 * prefers-reduced-motion is active, or the user chooses 2D mode).
 */
export function renderGrid2D(container, books, { booksBaseUrl, onSelect }) {
  container.innerHTML = "";
  const frag = document.createDocumentFragment();

  for (const book of books) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "book-card-2d";
    card.setAttribute("aria-label", `Open ${book.title}`);

    const coverWrap = document.createElement("div");
    coverWrap.className = "book-cover-2d";

    if (book.isSynthetic) {
      coverWrap.innerHTML = "";
      const fake = document.createElement("div");
      fake.className = "book-cover-fallback";
      fake.style.background = `linear-gradient(145deg, ${book.accent_color || "#3b82f6"}, ${book.bg_color || "#0f172a"})`;
      const top = document.createElement("span");
      top.textContent = book.title;
      const bot = document.createElement("span");
      bot.style.opacity = "0.75";
      bot.style.fontSize = "0.72rem";
      bot.textContent = `${book.page_count} pages`;
      fake.append(top, bot);
      coverWrap.appendChild(fake);
    } else {
      const img = document.createElement("img");
      img.src = `${booksBaseUrl}/${book.cover_thumb}`;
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
    p.textContent = `${book.page_count} pages · ${(book.tags || []).join(", ")}`;
    meta.append(h3, p);

    card.append(coverWrap, meta);
    card.addEventListener("click", () => onSelect(book));
    frag.appendChild(card);
  }
  container.appendChild(frag);
}
