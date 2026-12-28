/**
 * Optional Module (F2): Presenter Mode (laser pointer, on-page drawing, timer, speaker notes).
 * Lazy-loaded ONLY when `manifest.features.presenter_mode === true`.
 */
export class PresenterController {
  constructor({ barEl, stageEl, slug, getPage }) {
    this.barEl = barEl;
    this.stageEl = stageEl;
    this.slug = slug;
    this.getPage = getPage;
    this.notesKey = `flipbook-speaker-notes-${slug}`;

    this.activeTool = "none"; // "none" | "laser" | "draw"
    this.penColor = "#ef4444";
    this.timerSec = 0;
    this.timerHandle = null;
    this.drawing = false;

    this._buildOverlays();
    this._renderBar();
    this._bindStage();
  }

  _buildOverlays() {
    this.laserDot = document.createElement("div");
    this.laserDot.className = "presenter-laser";
    this.laserDot.hidden = true;
    this.stageEl.appendChild(this.laserDot);

    this.drawCanvas = document.createElement("canvas");
    this.drawCanvas.className = "presenter-canvas";
    this.drawCanvas.hidden = true;
    this.stageEl.appendChild(this.drawCanvas);
    this.ctx = this.drawCanvas.getContext("2d");

    this._resizeCanvas();
    this._onResize = () => this._resizeCanvas();
    window.addEventListener("resize", this._onResize);
  }

  _resizeCanvas() {
    const rect = this.stageEl.getBoundingClientRect();
    this.drawCanvas.width = Math.max(1, Math.floor(rect.width));
    this.drawCanvas.height = Math.max(1, Math.floor(rect.height));
  }

  _loadNotes() {
    try {
      return JSON.parse(localStorage.getItem(this.notesKey) || "{}") || {};
    } catch {
      return {};
    }
  }

  _saveNote(page, text) {
    const notes = this._loadNotes();
    notes[String(page)] = text;
    try {
      localStorage.setItem(this.notesKey, JSON.stringify(notes));
    } catch {
      // Ignore storage limits
    }
  }

  _formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  _renderBar() {
    this.barEl.innerHTML = `
      <div class="presenter-inner" role="region" aria-label="Presenter tools">
        <div class="presenter-row">
          <span class="presenter-timer" data-p="timer">00:00</span>
          <button type="button" class="tv-chip" data-p="timer-toggle">Start</button>
          <button type="button" class="tv-chip" data-p="timer-reset">Reset</button>
          <button type="button" class="tv-chip" data-p="laser" aria-pressed="false">Laser</button>
          <button type="button" class="tv-chip" data-p="draw" aria-pressed="false">Draw</button>
          <input type="color" data-p="color" value="#ef4444" aria-label="Pen color" class="presenter-color" />
          <button type="button" class="tv-chip" data-p="clear">Clear</button>
          <button type="button" class="tv-chip" data-p="notes-toggle" aria-expanded="false">Notes</button>
          <button type="button" class="icon-btn ra-btn" data-p="close" aria-label="Close presenter bar">×</button>
        </div>
        <div class="presenter-notes" data-p="notes-wrap" hidden>
          <label class="text-xs" style="color:var(--text-muted);" data-p="notes-label">Speaker notes — Page 1</label>
          <textarea data-p="notes-input" rows="3" class="text-field text-xs" placeholder="Add presenter cues for this page (stored locally)…"></textarea>
        </div>
      </div>
    `;

    this.timerEl = this.barEl.querySelector("[data-p='timer']");
    this.timerBtn = this.barEl.querySelector("[data-p='timer-toggle']");
    this.laserBtn = this.barEl.querySelector("[data-p='laser']");
    this.drawBtn = this.barEl.querySelector("[data-p='draw']");
    this.notesWrap = this.barEl.querySelector("[data-p='notes-wrap']");
    this.notesLabel = this.barEl.querySelector("[data-p='notes-label']");
    this.notesInput = this.barEl.querySelector("[data-p='notes-input']");
    this.notesBtn = this.barEl.querySelector("[data-p='notes-toggle']");

    this.timerBtn.addEventListener("click", () => this._toggleTimer());
    this.barEl.querySelector("[data-p='timer-reset']").addEventListener("click", () => {
      this.timerSec = 0;
      this.timerEl.textContent = "00:00";
    });
    this.laserBtn.addEventListener("click", () => this.setTool(this.activeTool === "laser" ? "none" : "laser"));
    this.drawBtn.addEventListener("click", () => this.setTool(this.activeTool === "draw" ? "none" : "draw"));
    this.barEl.querySelector("[data-p='color']").addEventListener("input", (e) => {
      this.penColor = e.target.value;
    });
    this.barEl.querySelector("[data-p='clear']").addEventListener("click", () => this.clearDrawing());
    this.notesBtn.addEventListener("click", () => {
      const open = this.notesWrap.hidden;
      this.notesWrap.hidden = !open;
      this.notesBtn.setAttribute("aria-expanded", String(open));
      if (open) this.syncPage(this.getPage());
    });
    this.notesInput.addEventListener("input", () => {
      this._saveNote(this.getPage(), this.notesInput.value);
    });
    this.barEl.querySelector("[data-p='close']").addEventListener("click", () => this.close());
  }

  _toggleTimer() {
    if (this.timerHandle) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
      this.timerBtn.textContent = "Start";
      return;
    }
    this.timerBtn.textContent = "Pause";
    this.timerHandle = setInterval(() => {
      this.timerSec++;
      this.timerEl.textContent = this._formatTime(this.timerSec);
    }, 1000);
  }

  setTool(tool) {
    this.activeTool = tool;
    this.laserBtn.classList.toggle("is-active", tool === "laser");
    this.laserBtn.setAttribute("aria-pressed", String(tool === "laser"));
    this.drawBtn.classList.toggle("is-active", tool === "draw");
    this.drawBtn.setAttribute("aria-pressed", String(tool === "draw"));
    this.laserDot.hidden = tool !== "laser";
    this.drawCanvas.hidden = tool !== "draw" && !this._hasStrokes;
    this.drawCanvas.style.pointerEvents = tool === "draw" ? "auto" : "none";
  }

  clearDrawing() {
    this.ctx.clearRect(0, 0, this.drawCanvas.width, this.drawCanvas.height);
    this._hasStrokes = false;
    if (this.activeTool !== "draw") this.drawCanvas.hidden = true;
  }

  syncPage(pageNum) {
    this.notesLabel.textContent = `Speaker notes — Page ${pageNum}`;
    const notes = this._loadNotes();
    this.notesInput.value = notes[String(pageNum)] || "";
  }

  _bindStage() {
    this.stageEl.addEventListener("pointermove", (e) => {
      if (this.activeTool !== "laser") return;
      const rect = this.stageEl.getBoundingClientRect();
      this.laserDot.style.left = `${e.clientX - rect.left}px`;
      this.laserDot.style.top = `${e.clientY - rect.top}px`;
    });

    this.drawCanvas.addEventListener("pointerdown", (e) => {
      if (this.activeTool !== "draw") return;
      this.drawing = true;
      this._hasStrokes = true;
      const rect = this.drawCanvas.getBoundingClientRect();
      this.ctx.beginPath();
      this.ctx.strokeStyle = this.penColor;
      this.ctx.lineWidth = 3.2;
      this.ctx.lineCap = "round";
      this.ctx.lineJoin = "round";
      this.ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
      this.drawCanvas.setPointerCapture(e.pointerId);
    });
    this.drawCanvas.addEventListener("pointermove", (e) => {
      if (!this.drawing) return;
      const rect = this.drawCanvas.getBoundingClientRect();
      this.ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
      this.ctx.stroke();
    });
    const endDraw = () => (this.drawing = false);
    this.drawCanvas.addEventListener("pointerup", endDraw);
    this.drawCanvas.addEventListener("pointercancel", endDraw);
  }

  open() {
    this._resizeCanvas();
    this.barEl.hidden = false;
    this.syncPage(this.getPage());
  }

  close() {
    this.setTool("none");
    this.barEl.hidden = true;
    if (this.timerHandle) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
      this.timerBtn.textContent = "Start";
    }
  }
}
