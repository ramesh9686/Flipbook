/**
 * Phase C core converter: converts a PDF (via locally bundled PDF.js Web Worker)
 * or an image set into the standard Flipbook v1.1 folder structure completely
 * in-memory with zero network uploads.
 */
import { zipSync, strToU8 } from "../../vendor/fflate.mjs";

const SAFE_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);
const MIXED_SIZE_TOLERANCE_PX = 2;
const THUMB_WIDTH = 200;
const THUMB_QUALITY = 0.75;

let pdfjsPromise = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("../../vendor/pdf.min.mjs").then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL(
        "../../vendor/pdf.worker.min.mjs",
        import.meta.url
      ).href;
      return lib;
    });
  }
  return pdfjsPromise;
}

export function slugify(raw) {
  const cleaned = String(raw || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return cleaned || "browser-book";
}

function formatStem(pageNum, totalPages) {
  const digits = Math.max(3, String(Math.max(1, totalPages)).length);
  return String(pageNum).padStart(digits, "0");
}

function safeUri(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    return SAFE_SCHEMES.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

function clamp01(val) {
  return Math.max(0, Math.min(1, val));
}

function normalizeText(items) {
  const lines = [];
  let current = "";
  for (const item of items) {
    const str = String(item.str || "");
    if (!str) continue;
    current += current && !current.endsWith(" ") && !str.startsWith(" ") ? ` ${str}` : str;
    if (item.hasEOL) {
      const trimmed = current.replace(/[ \t]+/g, " ").trim();
      if (trimmed) lines.push(trimmed);
      current = "";
    }
  }
  const tail = current.replace(/[ \t]+/g, " ").trim();
  if (tail) lines.push(tail);
  return lines.join("\n").trim();
}

function canvasToWebpBytes(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error("WebP encoding is not supported by this browser."));
          return;
        }
        try {
          resolve(new Uint8Array(await blob.arrayBuffer()));
        } catch (err) {
          reject(err);
        }
      },
      "image/webp",
      quality
    );
  });
}

function uint8ToDataUri(bytes, mime = "image/webp") {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function renderThumbBytes(srcCanvas) {
  const scale = srcCanvas.width > THUMB_WIDTH ? THUMB_WIDTH / srcCanvas.width : 1;
  const thumbW = Math.max(1, Math.round(srcCanvas.width * scale));
  const thumbH = Math.max(1, Math.round(srcCanvas.height * scale));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const ctx = thumbCanvas.getContext("2d");
  ctx.drawImage(srcCanvas, 0, 0, thumbW, thumbH);
  try {
    return await canvasToWebpBytes(thumbCanvas, THUMB_QUALITY);
  } finally {
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
  }
}

async function resolveDestPage(pdf, dest) {
  try {
    let resolved = dest;
    if (typeof resolved === "string") {
      resolved = await pdf.getDestination(resolved);
    }
    if (!Array.isArray(resolved) || !resolved[0]) return null;
    const index = await pdf.getPageIndex(resolved[0]);
    return Number.isFinite(index) ? index + 1 : null;
  } catch {
    return null;
  }
}

async function extractOutline(pdf, nodes, level = 1, out = []) {
  if (!Array.isArray(nodes)) return out;
  const total = pdf.numPages;
  for (const node of nodes) {
    const title = String(node?.title || "").trim();
    const pageNum = node?.dest ? await resolveDestPage(pdf, node.dest) : null;
    if (title && pageNum && pageNum >= 1 && pageNum <= total) {
      out.push({ title, page: pageNum, level: Math.max(1, level) });
    }
    if (Array.isArray(node?.items) && node.items.length) {
      await extractOutline(pdf, node.items, level + 1, out);
    }
  }
  return out;
}

async function extractPageLinks(pdf, page, viewport, pageNum) {
  const results = [];
  const annots = await page.getAnnotations({ intent: "display" });
  const total = pdf.numPages;
  const vw = viewport.width;
  const vh = viewport.height;
  if (vw <= 0 || vh <= 0) return results;

  for (const annot of annots || []) {
    if (annot.subtype !== "Link" || !Array.isArray(annot.rect)) continue;
    const converted = viewport.convertToViewportRectangle(annot.rect);
    const x0 = clamp01(Math.min(converted[0], converted[2]) / vw);
    const y0 = clamp01(Math.min(converted[1], converted[3]) / vh);
    const x1 = clamp01(Math.max(converted[0], converted[2]) / vw);
    const y1 = clamp01(Math.max(converted[1], converted[3]) / vh);
    if (x1 <= x0 || y1 <= y0) continue;

    if (annot.url) {
      const safe = safeUri(annot.url);
      if (safe) {
        results.push({
          page: pageNum,
          type: "uri",
          rect: [round6(x0), round6(y0), round6(x1), round6(y1)],
          uri: safe,
        });
      }
    } else if (annot.dest) {
      const targetPage = await resolveDestPage(pdf, annot.dest);
      if (targetPage && targetPage >= 1 && targetPage <= total) {
        results.push({
          page: pageNum,
          type: "goto",
          rect: [round6(x0), round6(y0), round6(x1), round6(y1)],
          target_page: targetPage,
        });
      }
    }
  }
  return results;
}

function round6(num) {
  return Math.round(num * 1e6) / 1e6;
}

function buildManifest({
  slug,
  title,
  pageSizes,
  toc,
  links,
  backend,
  sourceFilename,
  includeOriginal,
  features,
}) {
  const pageCount = pageSizes.length;
  const digits = Math.max(3, String(Math.max(1, pageCount)).length);
  const firstStem = formatStem(1, pageCount);
  const baseW = pageSizes[0].w;
  const baseH = pageSizes[0].h;
  const hasMixed = pageSizes.some(
    (s) =>
      Math.abs(s.w - baseW) > MIXED_SIZE_TOLERANCE_PX ||
      Math.abs(s.h - baseH) > MIXED_SIZE_TOLERANCE_PX
  );

  const manifest = {
    schema_version: "1.1",
    slug,
    title,
    page_count: pageCount,
    page_w: baseW,
    page_h: baseH,
    created: new Date().toISOString(),
    cover: `pages/${firstStem}.webp`,
    cover_thumb: `thumbs/${firstStem}.webp`,
    page_file_digits: digits,
    has_mixed_sizes: hasMixed,
    original_pdf: includeOriginal ? "original.pdf" : null,
    backend,
    source_filename: sourceFilename,
    toc,
    links,
    branding: { logo: null, bg_color: null, accent_color: null },
  };
  if (hasMixed) manifest.page_sizes = pageSizes;
  if (features && Object.keys(features).length) manifest.features = features;
  return manifest;
}

export async function inspectPdfPageCount(file) {
  const pdfjs = await getPdfJs();
  const buf = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data: buf });
  try {
    const pdf = await task.promise;
    return pdf.numPages;
  } finally {
    if (typeof task.destroy === "function") {
      await task.destroy();
    }
  }
}

export async function convertPdfInBrowser({
  file,
  title,
  slug,
  scale = 1.5,
  quality = 0.8,
  includeOriginal = false,
  features = {},
  signal,
  onProgress = () => {},
}) {
  const t0 = performance.now();
  const pdfjs = await getPdfJs();
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data: rawBytes.slice() });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = pdf.numPages;
    if (pageCount < 1) throw new Error("PDF contains zero pages.");
    const digits = Math.max(3, String(pageCount).length);

    const zipEntries = {};
    const pagesBlobs = {};
    const thumbsBlobs = {};
    const pageSizes = [];
    const searchEntries = [];
    const allLinks = [];
    let totalBytes = 0;

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      if (signal?.aborted) {
        throw new DOMException("Conversion cancelled.", "AbortError");
      }

      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      let pageBytes;
      let thumbBytes;
      try {
        await page.render({ canvasContext: ctx, viewport }).promise;
        pageBytes = await canvasToWebpBytes(canvas, quality);
        thumbBytes = await renderThumbBytes(canvas);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }

      const textContent = await page.getTextContent();
      const text = normalizeText(textContent.items || []);
      const links = await extractPageLinks(pdf, page, viewport, pageNum);
      allLinks.push(...links);
      searchEntries.push({ page: pageNum, text });
      pageSizes.push({
        page: pageNum,
        w: Math.max(1, Math.floor(viewport.width)),
        h: Math.max(1, Math.floor(viewport.height)),
      });

      const stem = formatStem(pageNum, pageCount);
      zipEntries[`${slug}/pages/${stem}.webp`] = [pageBytes, { level: 0 }];
      zipEntries[`${slug}/thumbs/${stem}.webp`] = [thumbBytes, { level: 0 }];
      pagesBlobs[String(pageNum)] = new Blob([pageBytes], { type: "image/webp" });
      thumbsBlobs[String(pageNum)] = new Blob([thumbBytes], { type: "image/webp" });

      totalBytes += pageBytes.length + thumbBytes.length;
      page.cleanup();

      onProgress({
        pageNum,
        pageCount,
        totalBytes,
        message: `Rendered page ${pageNum} of ${pageCount}`,
      });
    }

    const outline = await pdf.getOutline().catch(() => null);
    const toc = outline ? await extractOutline(pdf, outline) : [];

    const manifest = buildManifest({
      slug,
      title,
      pageSizes,
      toc,
      links: allLinks,
      backend: "pdfjs",
      sourceFilename: file.name,
      includeOriginal,
      features,
    });

    if (includeOriginal) {
      zipEntries[`${slug}/original.pdf`] = [rawBytes, { level: 0 }];
      totalBytes += rawBytes.length;
    }
    zipEntries[`${slug}/manifest.json`] = strToU8(JSON.stringify(manifest, null, 2) + "\n");
    zipEntries[`${slug}/search.json`] = strToU8(JSON.stringify(searchEntries, null, 2) + "\n");

    const zipBytes = zipSync(zipEntries);
    const elapsedSec = (performance.now() - t0) / 1000;

    return {
      slug,
      manifest,
      search: searchEntries,
      zipBytes,
      totalBytes,
      elapsedSec,
      previewPayload: {
        slug,
        manifest: { ...manifest, original_pdf: null },
        search: searchEntries,
        pagesBlobs,
        thumbsBlobs,
      },
      digits,
    };
  } finally {
    if (typeof loadingTask.destroy === "function") {
      await loadingTask.destroy();
    }
  }
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image: ${file.name}`));
    };
    img.src = url;
  });
}

export async function convertImagesInBrowser({
  files,
  title,
  slug,
  quality = 0.8,
  features = {},
  signal,
  onProgress = () => {},
}) {
  const t0 = performance.now();
  const sorted = [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
  const pageCount = sorted.length;
  if (pageCount < 1) throw new Error("No image files selected.");

  const zipEntries = {};
  const pagesBlobs = {};
  const thumbsBlobs = {};
  const pageSizes = [];
  const searchEntries = [];
  let totalBytes = 0;

  for (let i = 0; i < pageCount; i++) {
    if (signal?.aborted) {
      throw new DOMException("Conversion cancelled.", "AbortError");
    }
    const pageNum = i + 1;
    const img = await loadImageElement(sorted[i]);
    const canvas = document.createElement("canvas");
    const maxW = 1600;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let pageBytes;
    let thumbBytes;
    try {
      pageBytes = await canvasToWebpBytes(canvas, quality);
      thumbBytes = await renderThumbBytes(canvas);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }

    const stem = formatStem(pageNum, pageCount);
    zipEntries[`${slug}/pages/${stem}.webp`] = [pageBytes, { level: 0 }];
    zipEntries[`${slug}/thumbs/${stem}.webp`] = [thumbBytes, { level: 0 }];
    pagesBlobs[String(pageNum)] = new Blob([pageBytes], { type: "image/webp" });
    thumbsBlobs[String(pageNum)] = new Blob([thumbBytes], { type: "image/webp" });
    pageSizes.push({ page: pageNum, w: img.naturalWidth, h: img.naturalHeight });
    searchEntries.push({ page: pageNum, text: "" });
    totalBytes += pageBytes.length + thumbBytes.length;

    onProgress({
      pageNum,
      pageCount,
      totalBytes,
      message: `Converted image ${pageNum} of ${pageCount}`,
    });
  }

  const manifest = buildManifest({
    slug,
    title,
    pageSizes,
    toc: [],
    links: [],
    backend: "images",
    sourceFilename: sorted[0].name,
    includeOriginal: false,
    features,
  });

  zipEntries[`${slug}/manifest.json`] = strToU8(JSON.stringify(manifest, null, 2) + "\n");
  zipEntries[`${slug}/search.json`] = strToU8(JSON.stringify(searchEntries, null, 2) + "\n");

  const zipBytes = zipSync(zipEntries);
  const elapsedSec = (performance.now() - t0) / 1000;

  return {
    slug,
    manifest,
    search: searchEntries,
    zipBytes,
    totalBytes,
    elapsedSec,
    previewPayload: {
      slug,
      manifest,
      search: searchEntries,
      pagesBlobs,
      thumbsBlobs,
    },
  };
}
