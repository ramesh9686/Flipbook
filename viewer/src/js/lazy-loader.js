/**
 * Windowed lazy loader for flipbook pages.
 * Loads only `currentPage +/- windowRadius` full-res WebP pages,
 * showing each page's low-res thumbnail placeholder immediately with a blur-up reveal.
 */
export class PageLazyLoader {
  constructor({ baseUrl, pageCount, digits, windowRadius = 3, embedded = null }) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.pageCount = pageCount;
    this.digits = digits || Math.max(3, String(pageCount).length);
    this.windowRadius = windowRadius;
    this.embedded = embedded;
    this.loadedPages = new Set();
    this.inflightPages = new Set();
  }

  stem(pageNum) {
    return String(pageNum).padStart(this.digits, "0");
  }

  pageUrl(pageNum) {
    if (this.embedded?.pages?.[String(pageNum)]) {
      return this.embedded.pages[String(pageNum)];
    }
    return `${this.baseUrl}/pages/${this.stem(pageNum)}.webp`;
  }

  thumbUrl(pageNum) {
    if (this.embedded?.thumbs?.[String(pageNum)]) {
      return this.embedded.thumbs[String(pageNum)];
    }
    return `${this.baseUrl}/thumbs/${this.stem(pageNum)}.webp`;
  }

  /**
   * Ensure thumbnails and full-res images are requested for the active window.
   * Always prioritizes the exact current page first, then neighbours outward.
   */
  loadWindow(centerPageNum, pageElements) {
    const order = [];
    for (let offset = 0; offset <= this.windowRadius; offset++) {
      if (offset === 0) {
        order.push(centerPageNum);
      } else {
        if (centerPageNum + offset <= this.pageCount) order.push(centerPageNum + offset);
        if (centerPageNum - offset >= 1) order.push(centerPageNum - offset);
      }
    }

    for (const pageNum of order) {
      const el = pageElements.get(pageNum);
      if (!el) continue;

      const thumbImg = el.querySelector("[data-role='thumb']");
      const fullImg = el.querySelector("[data-role='full']");

      // 1. Always show low-res placeholder first if not set yet
      if (thumbImg && !thumbImg.getAttribute("src")) {
        thumbImg.src = this.thumbUrl(pageNum);
        thumbImg.addEventListener(
          "load",
          () => {
            thumbImg.classList.add("is-ready");
          },
          { once: true }
        );
      }

      // 2. Load full-resolution WebP once
      if (
        fullImg &&
        !this.loadedPages.has(pageNum) &&
        !this.inflightPages.has(pageNum)
      ) {
        this.inflightPages.add(pageNum);
        const url = this.pageUrl(pageNum);
        const onLoad = () => {
          this.inflightPages.delete(pageNum);
          this.loadedPages.add(pageNum);
          fullImg.classList.add("is-loaded");
          el.classList.add("is-hi-res");
          el.classList.remove("is-loading");
        };
        const onError = () => {
          this.inflightPages.delete(pageNum);
          el.classList.remove("is-loading");
          el.classList.add("is-error");
        };
        fullImg.addEventListener("load", onLoad, { once: true });
        fullImg.addEventListener("error", onError, { once: true });
        fullImg.src = url;
      }
    }
  }
}
