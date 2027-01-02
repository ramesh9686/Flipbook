/**
 * UI controller for `/make/` zero-upload in-browser flipbook converter.
 */
import { saveLocalPreview } from "../../../viewer/src/js/modules/local-preview.js";
import { runVenomThemeTransition } from "../../../viewer/src/js/theme-transition.js";
import {
  convertImagesInBrowser,
  convertPdfInBrowser,
  inspectPdfPageCount,
  slugify,
} from "./converter.js";

const OFFICE_EXTS = new Set([".docx", ".doc", ".pptx", ".ppt", ".xlsx", ".xls", ".odt", ".odp", ".ods"]);
const WARN_PAGE_COUNT = 150;
const HARD_WARN_PAGE_COUNT = 300;

const el = {
  themeBtn: document.getElementById("btn-theme"),
  officeNotice: document.getElementById("office-notice"),
  officeCmd: document.getElementById("office-cmd"),
  dismissOffice: document.getElementById("btn-dismiss-office"),
  errorBanner: document.getElementById("error-banner"),
  errorText: document.getElementById("error-text"),
  dismissError: document.getElementById("btn-dismiss-error"),
  dropzone: document.getElementById("dropzone"),
  fileInput: document.getElementById("file-input"),
  dropTitle: document.getElementById("drop-title"),
  dropSub: document.getElementById("drop-sub"),
  optTitle: document.getElementById("opt-title"),
  optSlug: document.getElementById("opt-slug"),
  optScale: document.getElementById("opt-scale"),
  optQuality: document.getElementById("opt-quality"),
  qualityVal: document.getElementById("quality-val"),
  featReadAloud: document.getElementById("feat-read-aloud"),
  featTextView: document.getElementById("feat-text-view"),
  featQr: document.getElementById("feat-qr"),
  optIncludePdf: document.getElementById("opt-include-pdf"),
  largeWarning: document.getElementById("large-warning"),
  largeWarningText: document.getElementById("large-warning-text"),
  fileSummary: document.getElementById("file-summary"),
  btnClear: document.getElementById("btn-clear"),
  btnConvert: document.getElementById("btn-convert"),
  progressCard: document.getElementById("progress-card"),
  progressTitle: document.getElementById("progress-title"),
  progressDetail: document.getElementById("progress-detail"),
  progressWrap: document.getElementById("progress-bar-wrap"),
  progressFill: document.getElementById("progress-fill"),
  progressPages: document.getElementById("progress-pages"),
  progressBytes: document.getElementById("progress-bytes"),
  btnCancel: document.getElementById("btn-cancel"),
  resultCard: document.getElementById("result-card"),
  resultTitle: document.getElementById("result-title"),
  resultSummary: document.getElementById("result-summary"),
  btnOpenMemory: document.getElementById("btn-open-memory"),
  btnDownloadZip: document.getElementById("btn-download-zip"),
  btnNew: document.getElementById("btn-new"),
};

let selectedMode = null; // "pdf" | "images" | null
let selectedFiles = [];
let abortController = null;
let lastResult = null;
let slugEditedManually = false;

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function fileExt(name) {
  const idx = name.lastIndexOf(".");
  return idx === -1 ? "" : name.slice(idx).toLowerCase();
}

function showError(msg) {
  el.errorText.textContent = msg;
  el.errorBanner.hidden = false;
}

function clearSelection() {
  selectedMode = null;
  selectedFiles = [];
  el.fileInput.value = "";
  el.dropTitle.textContent = "Drop a PDF or images here";
  el.dropSub.textContent =
    "PDF (text, outline & links extracted) or PNG / JPG / WebP image sets. Max recommended: 150 pages.";
  el.fileSummary.textContent = "No files selected yet.";
  el.btnConvert.disabled = true;
  el.btnClear.hidden = true;
  el.largeWarning.hidden = true;
  el.optIncludePdf.disabled = false;
  slugEditedManually = false;
}

async function handleFiles(fileList) {
  el.errorBanner.hidden = true;
  el.officeNotice.hidden = true;
  el.largeWarning.hidden = true;
  el.resultCard.hidden = true;

  const files = [...fileList];
  if (!files.length) return;

  const officeFile = files.find((f) => OFFICE_EXTS.has(fileExt(f.name)));
  if (officeFile) {
    el.officeCmd.textContent = `flipbook build "${officeFile.name}" --slug ${slugify(officeFile.name.replace(/\.[^.]+$/, ""))}`;
    el.officeNotice.hidden = false;
    return;
  }

  const pdfFiles = files.filter((f) => fileExt(f.name) === ".pdf" || f.type === "application/pdf");
  const imgFiles = files.filter((f) => f.type.startsWith("image/"));

  if (pdfFiles.length >= 1) {
    const file = pdfFiles[0];
    selectedMode = "pdf";
    selectedFiles = [file];
    const base = file.name.replace(/\.pdf$/i, "");
    if (!el.optTitle.value.trim()) el.optTitle.value = base;
    if (!slugEditedManually) el.optSlug.value = slugify(base);

    el.dropTitle.textContent = file.name;
    el.dropSub.textContent = `PDF selected (${formatBytes(file.size)})`;
    el.fileSummary.textContent = "Inspecting PDF pages…";
    el.btnClear.hidden = false;
    el.optIncludePdf.disabled = false;

    try {
      const count = await inspectPdfPageCount(file);
      el.fileSummary.textContent = `${count} pages ready for local conversion.`;
      if (count > HARD_WARN_PAGE_COUNT) {
        el.largeWarningText.textContent = `This PDF has ${count} pages (> ${HARD_WARN_PAGE_COUNT}). Browser conversion may use substantial RAM — consider using the local Python CLI (\`flipbook build\`) for best performance.`;
        el.largeWarning.hidden = false;
      } else if (count > WARN_PAGE_COUNT) {
        el.largeWarningText.textContent = `Large PDF (${count} pages). Tip: lower render scale to 1.0× or quality to 70 to keep memory and ZIP size compact.`;
        el.largeWarning.hidden = false;
      }
      el.btnConvert.disabled = false;
    } catch (err) {
      showError(`Could not open PDF locally: ${err instanceof Error ? err.message : String(err)}`);
      clearSelection();
    }
    return;
  }

  if (imgFiles.length >= 1) {
    selectedMode = "images";
    selectedFiles = imgFiles;
    const base = imgFiles[0].name.replace(/\.[^.]+$/, "");
    if (!el.optTitle.value.trim()) el.optTitle.value = base;
    if (!slugEditedManually) el.optSlug.value = slugify(base);
    el.dropTitle.textContent = `${imgFiles.length} image(s) selected`;
    el.dropSub.textContent = "Sorted naturally by filename (1, 2, 10).";
    el.fileSummary.textContent = `${imgFiles.length} image(s) ready.`;
    el.btnClear.hidden = false;
    el.optIncludePdf.checked = false;
    el.optIncludePdf.disabled = true;
    el.btnConvert.disabled = false;
    return;
  }

  showError("Unsupported file type. Please choose a PDF or image files (PNG, JPG, WebP).");
}

function downloadZip(result) {
  const blob = new Blob([result.zipBytes], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${result.slug}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function runConversion() {
  if (!selectedMode || !selectedFiles.length) return;
  el.errorBanner.hidden = true;
  el.resultCard.hidden = true;
  el.progressCard.hidden = false;
  el.btnConvert.disabled = true;
  el.btnClear.disabled = true;

  const title = el.optTitle.value.trim() || selectedFiles[0].name.replace(/\.[^.]+$/, "");
  const slug = slugify(el.optSlug.value.trim() || title);
  el.optSlug.value = slug;
  const scale = Number(el.optScale.value) || 1.5;
  const quality = Math.max(0.5, Math.min(0.95, Number(el.optQuality.value) / 100));

  const features = {};
  if (el.featReadAloud.checked) features.read_aloud = true;
  if (el.featTextView.checked) features.text_view = true;
  if (el.featQr.checked) features.qr = true;

  abortController = new AbortController();
  const onProgress = ({ pageNum, pageCount, totalBytes, message }) => {
    const pct = Math.round((pageNum / Math.max(1, pageCount)) * 100);
    el.progressFill.style.width = `${pct}%`;
    el.progressWrap.setAttribute("aria-valuenow", String(pct));
    el.progressTitle.textContent = `Converting… ${pct}%`;
    el.progressDetail.textContent = message;
    el.progressPages.textContent = `${pageNum} / ${pageCount} pages`;
    el.progressBytes.textContent = `${formatBytes(totalBytes)} encoded`;
  };

  try {
    el.progressFill.style.width = "0%";
    el.progressTitle.textContent = "Starting local conversion…";
    lastResult =
      selectedMode === "pdf"
        ? await convertPdfInBrowser({
            file: selectedFiles[0],
            title,
            slug,
            scale,
            quality,
            includeOriginal: el.optIncludePdf.checked,
            features,
            signal: abortController.signal,
            onProgress,
          })
        : await convertImagesInBrowser({
            files: selectedFiles,
            title,
            slug,
            quality,
            features,
            signal: abortController.signal,
            onProgress,
          });

    // Auto-save into browser IndexedDB so the book appears right inside `/library/` on this device!
    saveLocalPreview(lastResult.previewPayload).catch(() => {});

    el.progressCard.hidden = true;
    el.resultTitle.textContent = `"${lastResult.manifest.title}" is ready!`;
    el.resultSummary.textContent = `${lastResult.manifest.page_count} pages · ${formatBytes(lastResult.zipBytes.length)} ZIP · Saved to your browser Library · ${lastResult.elapsedSec.toFixed(1)}s`;
    el.resultCard.hidden = false;
  } catch (err) {
    el.progressCard.hidden = true;
    if (err?.name === "AbortError") {
      showError("Conversion cancelled. Memory has been freed.");
    } else {
      showError(`Conversion failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  } finally {
    abortController = null;
    el.btnConvert.disabled = !selectedFiles.length;
    el.btnClear.disabled = false;
  }
}

// Theme toggle
(() => {
  const saved = localStorage.getItem("flipbook-theme");
  document.documentElement.dataset.theme = saved === "light" ? "light" : "dark";
  el.themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    runVenomThemeTransition(next, el.themeBtn, (theme) => {
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("flipbook-theme", theme);
    });
  });
})();

el.optQuality.addEventListener("input", () => {
  el.qualityVal.textContent = el.optQuality.value;
});
el.optSlug.addEventListener("input", () => {
  slugEditedManually = Boolean(el.optSlug.value.trim());
});
el.optTitle.addEventListener("input", () => {
  if (!slugEditedManually && el.optTitle.value.trim()) {
    el.optSlug.value = slugify(el.optTitle.value);
  }
});

el.dropzone.addEventListener("click", () => el.fileInput.click());
el.dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    el.fileInput.click();
  }
});
el.fileInput.addEventListener("change", () => handleFiles(el.fileInput.files));
el.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  el.dropzone.classList.add("is-dragover");
});
el.dropzone.addEventListener("dragleave", () => el.dropzone.classList.remove("is-dragover"));
el.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  el.dropzone.classList.remove("is-dragover");
  handleFiles(e.dataTransfer.files);
});

el.dismissOffice.addEventListener("click", () => (el.officeNotice.hidden = true));
el.dismissError.addEventListener("click", () => (el.errorBanner.hidden = true));
el.btnClear.addEventListener("click", () => clearSelection());
el.btnConvert.addEventListener("click", () => runConversion());
el.btnCancel.addEventListener("click", () => abortController?.abort());
el.btnDownloadZip.addEventListener("click", () => lastResult && downloadZip(lastResult));
el.btnOpenMemory.addEventListener("click", async () => {
  if (!lastResult) return;
  try {
    await saveLocalPreview(lastResult.previewPayload);
    window.location.href = "../viewer/?preview=local";
  } catch (err) {
    showError(`Could not open from memory: ${err instanceof Error ? err.message : String(err)}`);
  }
});
el.btnNew.addEventListener("click", () => {
  el.resultCard.hidden = true;
  el.optTitle.value = "";
  el.optSlug.value = "";
  clearSelection();
});
