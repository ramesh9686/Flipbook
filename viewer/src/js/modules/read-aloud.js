/**
 * Optional Module (B1): Accessible Read-Aloud powered by the Web Speech API.
 * Lazy-loaded ONLY when `manifest.features.read_aloud === true`.
 *
 * Highlight strategy:
 *   1. Word-level via `utterance.onboundary` (`charIndex` / `charLength`) when supported.
 *   2. Graceful sentence-level fallback when no boundary events fire after speaking begins.
 *   3. Page-level status fallback when synthesis lacks reliable timing events.
 */
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function splitSentences(text) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  if (!flat) return [];
  const matches = flat.match(/[^.!?]+[.!?]*/g) || [flat];
  return matches.map((s) => s.trim()).filter(Boolean);
}

export class ReadAloudController {
  constructor({ barEl, getPageText, onTurnNext, onStatus }) {
    this.barEl = barEl;
    this.getPageText = getPageText;
    this.onTurnNext = onTurnNext;
    this.onStatus = onStatus || (() => {});

    this.synth = window.speechSynthesis || null;
    this.supported = Boolean(this.synth && typeof window.SpeechSynthesisUtterance === "function");

    this.speaking = false;
    this.paused = false;
    this.autoTurn = true;
    this.rate = 1.0;
    this.voiceURI = "";
    this.boundarySeen = false;
    this.currentText = "";
    this.currentPage = 1;
    this.sentenceQueue = [];
    this.sentenceIdx = 0;
    this.fallbackTimer = null;
    this.mode = "word"; // "word" | "sentence" | "page"

    this._renderBar();
    this._bindVoices();
  }

  _renderBar() {
    this.barEl.innerHTML = `
      <div class="ra-inner" role="region" aria-label="Read aloud controls">
        <div class="ra-controls">
          <button type="button" class="icon-btn ra-btn" data-ra="play" aria-label="Play read aloud" title="Play / Pause">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-ra-icon="play">
              <polygon points="7 5 19 12 7 19 7 5" />
            </svg>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-ra-icon="pause" hidden>
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
          <button type="button" class="icon-btn ra-btn" data-ra="stop" aria-label="Stop read aloud" title="Stop">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="6" y="6" width="12" height="12" rx="1.5" />
            </svg>
          </button>
          <select class="ra-select" data-ra="rate" aria-label="Reading speed">
            <option value="0.75">0.75×</option>
            <option value="1" selected>1×</option>
            <option value="1.25">1.25×</option>
            <option value="1.5">1.5×</option>
            <option value="2">2×</option>
          </select>
          <select class="ra-select ra-voice" data-ra="voice" aria-label="Speech voice">
            <option value="">Default voice</option>
          </select>
          <label class="ra-auto-label">
            <input type="checkbox" data-ra="autoturn" checked />
            <span>Auto-turn</span>
          </label>
          <button type="button" class="icon-btn ra-btn" data-ra="close" aria-label="Close read aloud bar" title="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div class="ra-caption" data-ra="caption" aria-live="polite">Ready to read aloud.</div>
      </div>
    `;

    this.playBtn = this.barEl.querySelector("[data-ra='play']");
    this.playIcon = this.barEl.querySelector("[data-ra-icon='play']");
    this.pauseIcon = this.barEl.querySelector("[data-ra-icon='pause']");
    this.stopBtn = this.barEl.querySelector("[data-ra='stop']");
    this.rateSel = this.barEl.querySelector("[data-ra='rate']");
    this.voiceSel = this.barEl.querySelector("[data-ra='voice']");
    this.autoChk = this.barEl.querySelector("[data-ra='autoturn']");
    this.closeBtn = this.barEl.querySelector("[data-ra='close']");
    this.captionEl = this.barEl.querySelector("[data-ra='caption']");

    if (!this.supported) {
      this.playBtn.disabled = true;
      this.captionEl.textContent = "Read-aloud is not supported in this browser (Web Speech API unavailable).";
    }

    this.playBtn.addEventListener("click", () => this.togglePlayPause());
    this.stopBtn.addEventListener("click", () => this.stop());
    this.closeBtn.addEventListener("click", () => {
      this.stop();
      this.barEl.hidden = true;
    });
    this.rateSel.addEventListener("change", () => {
      this.rate = Number(this.rateSel.value) || 1;
      if (this.speaking) this.startPage(this.currentPage);
    });
    this.voiceSel.addEventListener("change", () => {
      this.voiceURI = this.voiceSel.value;
      if (this.speaking) this.startPage(this.currentPage);
    });
    this.autoChk.addEventListener("change", () => {
      this.autoTurn = this.autoChk.checked;
    });
  }

  _bindVoices() {
    if (!this.synth) return;
    const populate = () => {
      const voices = this.synth.getVoices() || [];
      const current = this.voiceURI;
      this.voiceSel.innerHTML = '<option value="">Default voice</option>';
      for (const v of voices) {
        const opt = document.createElement("option");
        opt.value = v.voiceURI;
        opt.textContent = `${v.name} (${v.lang})`;
        if (v.voiceURI === current) opt.selected = true;
        this.voiceSel.appendChild(opt);
      }
    };
    populate();
    if ("onvoiceschanged" in this.synth) {
      this.synth.addEventListener("voiceschanged", populate);
    }
  }

  open(pageNum) {
    this.currentPage = pageNum;
    this.barEl.hidden = false;
    this.startPage(pageNum);
  }

  togglePlayPause() {
    if (!this.supported) return;
    if (!this.speaking) {
      this.startPage(this.currentPage);
      return;
    }
    if (this.paused) {
      this.synth.resume();
      this.paused = false;
      this._syncPlayIcon();
    } else {
      this.synth.pause();
      this.paused = true;
      this._syncPlayIcon();
    }
  }

  _syncPlayIcon() {
    const active = this.speaking && !this.paused;
    this.playIcon.hidden = active;
    this.pauseIcon.hidden = !active;
    this.playBtn.setAttribute("aria-label", active ? "Pause read aloud" : "Play read aloud");
    document.body.classList.toggle("is-reading-aloud", active);
  }

  _renderWordHighlight(text, charIndex, charLength) {
    const start = Math.max(0, Math.min(text.length, charIndex));
    let end = start + (charLength > 0 ? charLength : 0);
    if (end <= start) {
      const nextSpace = text.indexOf(" ", start);
      end = nextSpace === -1 ? text.length : nextSpace;
    }
    const windowStart = Math.max(0, start - 50);
    const windowEnd = Math.min(text.length, end + 70);
    const prefix = windowStart > 0 ? "…" : "";
    const suffix = windowEnd < text.length ? "…" : "";
    this.captionEl.innerHTML =
      `${prefix}${escapeHtml(text.slice(windowStart, start))}` +
      `<mark class="ra-word">${escapeHtml(text.slice(start, end))}</mark>` +
      `${escapeHtml(text.slice(end, windowEnd))}${suffix}`;
  }

  async startPage(pageNum) {
    if (!this.supported) return;
    this.stop(false);
    this.currentPage = pageNum;
    const raw = (await this.getPageText(pageNum)) || "";
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) {
      this.captionEl.textContent = `No readable text on page ${pageNum}.`;
      this.onStatus(`No readable text on page ${pageNum}`);
      return;
    }

    this.currentText = clean;
    this.boundarySeen = false;
    this.sentenceQueue = splitSentences(clean);
    this.sentenceIdx = 0;
    this.mode = "word";

    const utterance = new window.SpeechSynthesisUtterance(clean);
    utterance.rate = this.rate;
    const voices = this.synth.getVoices() || [];
    const chosen = voices.find((v) => v.voiceURI === this.voiceURI);
    if (chosen) utterance.voice = chosen;

    this.captionEl.innerHTML = `<mark class="ra-page">Page ${pageNum}:</mark> ${escapeHtml(clean.slice(0, 140))}${clean.length > 140 ? "…" : ""}`;

    utterance.onboundary = (event) => {
      if (typeof event.charIndex === "number") {
        this.boundarySeen = true;
        clearTimeout(this.fallbackTimer);
        this.mode = "word";
        this._renderWordHighlight(clean, event.charIndex, event.charLength || 0);
      }
    };

    utterance.onend = () => {
      clearTimeout(this.fallbackTimer);
      if (!this.speaking) return;
      this._handlePageFinished();
    };

    utterance.onerror = () => {
      clearTimeout(this.fallbackTimer);
      this.speaking = false;
      this.paused = false;
      this._syncPlayIcon();
    };

    // Graceful degradation: if no boundary event arrives, highlight sentence-by-sentence
    this.fallbackTimer = setTimeout(() => {
      if (!this.speaking || this.boundarySeen || this.sentenceQueue.length <= 1) {
        if (!this.boundarySeen) this.mode = "page";
        return;
      }
      this.mode = "sentence";
      this._startSentenceHighlightFallback();
    }, 650);

    this.speaking = true;
    this.paused = false;
    this._syncPlayIcon();
    this.synth.speak(utterance);
  }

  _startSentenceHighlightFallback() {
    if (!this.speaking || this.boundarySeen) return;
    const sent = this.sentenceQueue[this.sentenceIdx];
    if (!sent) return;
    this.captionEl.innerHTML = `<mark class="ra-sentence">${escapeHtml(sent)}</mark>`;
    const estMs = Math.max(1200, (sent.length / 13 / this.rate) * 1000);
    this.fallbackTimer = setTimeout(() => {
      this.sentenceIdx++;
      if (this.speaking && this.sentenceIdx < this.sentenceQueue.length) {
        this._startSentenceHighlightFallback();
      }
    }, estMs);
  }

  _handlePageFinished() {
    this.speaking = false;
    this.paused = false;
    this._syncPlayIcon();
    if (this.autoTurn && typeof this.onTurnNext === "function") {
      const nextPage = this.onTurnNext();
      if (nextPage) {
        setTimeout(() => this.startPage(nextPage), 450);
      }
    } else {
      this.captionEl.textContent = `Finished reading page ${this.currentPage}.`;
    }
  }

  stop(clearCaption = true) {
    clearTimeout(this.fallbackTimer);
    this.speaking = false;
    this.paused = false;
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    this._syncPlayIcon();
    if (clearCaption) this.captionEl.textContent = `Paused on page ${this.currentPage}.`;
  }
}
