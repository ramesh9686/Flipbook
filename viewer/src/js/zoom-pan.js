/**
 * Smooth zoom & pan controller for the flipbook stage.
 * Supports:
 * - Mouse wheel zoom (direct Ctrl/Meta+wheel, or wheel when already zoomed)
 * - Pinch zoom on touch devices
 * - Double-click / double-tap toggle between 1x and 2x
 * - Drag-to-pan whenever scale > 1.01
 * - Zoom in / out / reset API for toolbar buttons & shortcuts
 */
export class ZoomPanController {
  constructor({ viewport, target, onChange, onWheelFlip, getWheelMode }) {
    this.viewport = viewport;
    this.target = target;
    this.onChange = onChange || (() => {});
    this.onWheelFlip = onWheelFlip || null;
    this.getWheelMode = getWheelMode || (() => "zoom");
    this._wheelCooldown = 0;

    this.scale = 1;
    this.minScale = 1;
    this.maxScale = 3.2;
    this.tx = 0;
    this.ty = 0;

    this._dragging = false;
    this._dragStartX = 0;
    this._dragStartY = 0;
    this._dragBaseTx = 0;
    this._dragBaseTy = 0;

    this._pinching = false;
    this._pinchStartDist = 0;
    this._pinchStartScale = 1;

    this._lastTapTime = 0;
    this._lastTapX = 0;
    this._lastTapY = 0;

    this._bindEvents();
    this._apply();
  }

  get isZoomed() {
    return this.scale > 1.02;
  }

  setScale(nextScale, clientX = null, clientY = null) {
    const clamped = Math.min(this.maxScale, Math.max(this.minScale, nextScale));
    if (Math.abs(clamped - this.scale) < 0.001) return;

    if (clientX !== null && clientY !== null && clamped > 1) {
      const rect = this.viewport.getBoundingClientRect();
      const ox = clientX - (rect.left + rect.width / 2);
      const oy = clientY - (rect.top + rect.height / 2);
      const ratio = clamped / this.scale;
      this.tx = ox - (ox - this.tx) * ratio;
      this.ty = oy - (oy - this.ty) * ratio;
    }

    this.scale = clamped;
    if (this.scale <= 1.02) {
      this.scale = 1;
      this.tx = 0;
      this.ty = 0;
    } else {
      this._clampTranslation();
    }
    this._apply();
  }

  zoomIn() {
    this.setScale(this.scale * 1.28);
  }

  zoomOut() {
    this.setScale(this.scale / 1.28);
  }

  reset() {
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this._apply();
  }

  toggleDoubleZoom(clientX, clientY) {
    if (this.isZoomed) {
      this.reset();
    } else {
      this.setScale(2, clientX, clientY);
    }
  }

  _clampTranslation() {
    const rect = this.viewport.getBoundingClientRect();
    const maxTx = (rect.width * (this.scale - 1)) / 2 + 80;
    const maxTy = (rect.height * (this.scale - 1)) / 2 + 80;
    this.tx = Math.max(-maxTx, Math.min(maxTx, this.tx));
    this.ty = Math.max(-maxTy, Math.min(maxTy, this.ty));
  }

  _apply() {
    const animating = !this._dragging && !this._pinching;
    this.target.style.transition = animating
      ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
      : "none";
    this.target.style.transform = `translate3d(${this.tx.toFixed(1)}px, ${this.ty.toFixed(1)}px, 0) scale(${this.scale.toFixed(3)})`;
    this.viewport.classList.toggle("is-zoomed", this.isZoomed);
    this.viewport.classList.toggle("is-dragging", this._dragging);
    this.onChange({ scale: this.scale, isZoomed: this.isZoomed });
  }

  _bindEvents() {
    // Wheel zoom (Ctrl/Meta+wheel always zooms; plain wheel flips or zooms per setting)
    this.viewport.addEventListener(
      "wheel",
      (e) => {
        if (e.ctrlKey || e.metaKey || this.isZoomed) {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.12 : 0.89;
          this.setScale(this.scale * factor, e.clientX, e.clientY);
          return;
        }
        if (this.getWheelMode() === "flip" && this.onWheelFlip) {
          e.preventDefault();
          const now = Date.now();
          if (now - this._wheelCooldown < 380) return;
          if (Math.abs(e.deltaY) < 12 && Math.abs(e.deltaX) < 12) return;
          this._wheelCooldown = now;
          const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          this.onWheelFlip(delta > 0 ? 1 : -1);
        }
      },
      { passive: false }
    );

    // Double-click zoom on desktop (ignore interactive overlays & controls)
    this.viewport.addEventListener("dblclick", (e) => {
      if (e.target.closest("a, button, input, .pdf-link-hotspot")) return;
      this.toggleDoubleZoom(e.clientX, e.clientY);
    });

    // Pointer drag-to-pan only when zoomed (captures pointer so StPageFlip won't flip mid-pan)
    this.viewport.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.isZoomed || e.button !== 0 || e.pointerType === "touch") return;
        if (e.target.closest("a, button, input")) return;
        e.stopPropagation();
        e.preventDefault();
        this._dragging = true;
        this._dragStartX = e.clientX;
        this._dragStartY = e.clientY;
        this._dragBaseTx = this.tx;
        this._dragBaseTy = this.ty;
        this.viewport.setPointerCapture(e.pointerId);
        this._apply();
      },
      true
    );

    this.viewport.addEventListener("pointermove", (e) => {
      if (!this._dragging) return;
      this.tx = this._dragBaseTx + (e.clientX - this._dragStartX);
      this.ty = this._dragBaseTy + (e.clientY - this._dragStartY);
      this._clampTranslation();
      this._apply();
    });

    const stopDrag = () => {
      if (!this._dragging) return;
      this._dragging = false;
      this._apply();
    };
    this.viewport.addEventListener("pointerup", stopDrag);
    this.viewport.addEventListener("pointercancel", stopDrag);

    // Touch pinch zoom + single-finger pan when zoomed + double-tap
    this.viewport.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 2) {
          this._pinching = true;
          this._dragging = false;
          this._pinchStartDist = this._touchDistance(e.touches[0], e.touches[1]);
          this._pinchStartScale = this.scale;
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        if (e.touches.length === 1) {
          const touch = e.touches[0];
          const now = Date.now();
          const dist = Math.hypot(touch.clientX - this._lastTapX, touch.clientY - this._lastTapY);
          if (now - this._lastTapTime < 280 && dist < 26) {
            if (!e.target.closest("a, button, input, .pdf-link-hotspot")) {
              e.preventDefault();
              this.toggleDoubleZoom(touch.clientX, touch.clientY);
              this._lastTapTime = 0;
              return;
            }
          }
          this._lastTapTime = now;
          this._lastTapX = touch.clientX;
          this._lastTapY = touch.clientY;

          if (this.isZoomed && !e.target.closest("a, button, input")) {
            this._dragging = true;
            this._dragStartX = touch.clientX;
            this._dragStartY = touch.clientY;
            this._dragBaseTx = this.tx;
            this._dragBaseTy = this.ty;
            e.stopPropagation();
          }
        }
      },
      { passive: false, capture: true }
    );

    this.viewport.addEventListener(
      "touchmove",
      (e) => {
        if (this._pinching && e.touches.length === 2) {
          e.stopPropagation();
          e.preventDefault();
          const dist = this._touchDistance(e.touches[0], e.touches[1]);
          const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
          const ratio = dist / Math.max(1, this._pinchStartDist);
          this.setScale(this._pinchStartScale * ratio, midX, midY);
          return;
        }
        if (this._dragging && e.touches.length === 1) {
          e.stopPropagation();
          e.preventDefault();
          const touch = e.touches[0];
          this.tx = this._dragBaseTx + (touch.clientX - this._dragStartX);
          this.ty = this._dragBaseTy + (touch.clientY - this._dragStartY);
          this._clampTranslation();
          this._apply();
        }
      },
      { passive: false, capture: true }
    );

    const endTouch = (e) => {
      if (e.touches.length < 2) this._pinching = false;
      if (e.touches.length === 0) {
        this._dragging = false;
        this._apply();
      }
    };
    this.viewport.addEventListener("touchend", endTouch);
    this.viewport.addEventListener("touchcancel", endTouch);
  }

  _touchDistance(t1, t2) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }
}
