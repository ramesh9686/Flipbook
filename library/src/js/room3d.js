/**
 * Phase D: Three.js 3D Library Room with shelf virtualization and InstancedMesh
 * background stacks so 1,000+ books render smoothly at 30-60+ fps.
 */
import * as THREE from "../../vendor/three.module.js";
import { OrbitControls } from "../../vendor/OrbitControls.js";

const SHELF_COLS = 10;
const SHELF_ROWS = 4;
export const BOOKS_PER_WING = SHELF_COLS * SHELF_ROWS; // 40 detailed textured books per wing

export function detectWebGLSupport() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function makeSpineTexture(title, bgHex, accentHex) {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 96, 0);
  grad.addColorStop(0, "#0b0f19");
  grad.addColorStop(0.2, bgHex || "#1e293b");
  grad.addColorStop(0.85, bgHex || "#1e293b");
  grad.addColorStop(1, "#090c14");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 512);

  // Subtle top/bottom accent bands
  ctx.fillStyle = accentHex || "#3b82f6";
  ctx.fillRect(0, 28, 96, 12);
  ctx.fillRect(0, 472, 96, 12);

  // Rotated crisp spine title
  ctx.save();
  ctx.translate(48, 256);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 22px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = title.length > 30 ? `${title.slice(0, 29)}…` : title;
  ctx.fillText(label, 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackCoverTexture(book) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 256, 360);
  grad.addColorStop(0, book.accent_color || "#3b82f6");
  grad.addColorStop(1, book.bg_color || "#0f172a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 360);

  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(24, 28, 208, 4);
  ctx.fillRect(24, 326, 208, 2);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 24px system-ui, -apple-system, sans-serif";
  const words = String(book.title || "Untitled").split(/\s+/);
  let line = "";
  let y = 110;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (test.length > 14) {
      ctx.fillText(line, 24, y);
      line = w;
      y += 30;
      if (y > 260) break;
    } else {
      line = test;
    }
  }
  if (line && y <= 280) ctx.fillText(line, 24, y);

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = "500 14px system-ui, sans-serif";
  ctx.fillText(`${book.page_count || 0} pages`, 24, 308);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class LibraryRoom3D {
  constructor({ container, booksBaseUrl, onSelectBook, onHoverBook, onFps }) {
    this.container = container;
    this.booksBaseUrl = booksBaseUrl.replace(/\/+$/, "");
    this.onSelectBook = onSelectBook;
    this.onHoverBook = onHoverBook || (() => {});
    this.onFps = onFps || (() => {});

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#0c0e14");
    this.scene.fog = new THREE.FogExp2("#0c0e14", 0.032);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.1, 100);
    this.camera.position.set(0, 2.7, 9.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 2.2, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.minPolarAngle = Math.PI * 0.2;
    this.controls.minAzimuthAngle = -Math.PI * 0.42;
    this.controls.maxAzimuthAngle = Math.PI * 0.42;
    this.controls.update();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-2, -2);
    this.textureLoader = new THREE.TextureLoader();

    this.bookGroup = new THREE.Group();
    this.instanceGroup = new THREE.Group();
    this.scene.add(this.bookGroup, this.instanceGroup);

    this.interactiveMeshes = [];
    this.hoveredMesh = null;
    this.pullingAnim = null;
    this.disposed = false;
    this.paused = false;

    this._fpsFrames = 0;
    this._fpsTime = performance.now();

    this._buildRoom();
    this._bindEvents();
    this._animate();
  }

  setTheme(theme) {
    const color = theme === "light" ? "#e8e3d9" : "#0c0e14";
    this.scene.background = new THREE.Color(color);
    this.scene.fog = new THREE.FogExp2(color, 0.032);
    if (this._floorMat) {
      this._floorMat.color.set(theme === "light" ? "#d5cec2" : "#111520");
    }
    if (this._shelfMat) {
      this._shelfMat.color.set(theme === "light" ? "#6c5238" : "#251c16");
    }
  }

  _buildRoom() {
    // Balanced warm gallery lighting
    const hemi = new THREE.HemisphereLight("#dbeafe", "#271c15", 1.15);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight("#fff7ed", 1.55);
    key.position.set(5, 9, 8);
    this.scene.add(key);

    const rim = new THREE.PointLight("#60a5fa", 1.4, 24);
    rim.position.set(-6, 5, 4);
    this.scene.add(rim);

    // Gallery floor
    const floorGeo = new THREE.PlaneGeometry(42, 42);
    this._floorMat = new THREE.MeshStandardMaterial({
      color: "#111520",
      roughness: 0.72,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(floorGeo, this._floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    this.scene.add(floor);

    // Main bookshelf frame (walnut/oak)
    this._shelfMat = new THREE.MeshStandardMaterial({
      color: "#251c16",
      roughness: 0.65,
      metalness: 0.08,
    });

    const boardGeo = new THREE.BoxGeometry(9.6, 0.12, 1.35);
    for (let r = 0; r <= SHELF_ROWS; r++) {
      const plank = new THREE.Mesh(boardGeo, this._shelfMat);
      plank.position.set(0, 0.45 + r * 1.18, -0.3);
      this.scene.add(plank);
    }

    const sideGeo = new THREE.BoxGeometry(0.18, SHELF_ROWS * 1.18 + 0.14, 1.38);
    for (const x of [-4.72, 4.72]) {
      const side = new THREE.Mesh(sideGeo, this._shelfMat);
      side.position.set(x, 0.45 + (SHELF_ROWS * 1.18) / 2, -0.3);
      this.scene.add(side);
    }

    const backGeo = new THREE.PlaneGeometry(9.4, SHELF_ROWS * 1.18 + 0.1);
    const backMat = new THREE.MeshStandardMaterial({ color: "#141824", roughness: 0.9 });
    const back = new THREE.Mesh(backGeo, backMat);
    back.position.set(0, 0.45 + (SHELF_ROWS * 1.18) / 2, -0.94);
    this.scene.add(back);
  }

  _clearGroup(group) {
    while (group.children.length) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (Array.isArray(child.material)) {
        for (const m of child.material) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      } else if (child.material) {
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    }
  }

  renderWing(wingBooks, totalLibraryCount = wingBooks.length) {
    this._clearGroup(this.bookGroup);
    this._clearGroup(this.instanceGroup);
    this.interactiveMeshes = [];
    this.hoveredMesh = null;
    this.pullingAnim = null;

    const paperMat = new THREE.MeshStandardMaterial({ color: "#f1ede4", roughness: 0.9 });

    wingBooks.forEach((book, idx) => {
      const row = SHELF_ROWS - 1 - Math.floor(idx / SHELF_COLS);
      const col = idx % SHELF_COLS;

      const aspect = (book.page_h || 842) / Math.max(1, book.page_w || 595);
      const bookH = THREE.MathUtils.clamp(0.86 + ((idx * 17) % 10) * 0.008, 0.84, 0.96);
      const bookW = THREE.MathUtils.clamp(bookH / aspect, 0.56, 0.72);
      const bookThick = THREE.MathUtils.clamp(0.11 + (book.page_count || 6) * 0.0025, 0.12, 0.24);

      const x = -4.05 + col * 0.9;
      const shelfTopY = 0.45 + row * 1.18 + 0.06;
      const y = shelfTopY + bookH / 2;
      const baseZ = -0.35;

      const spineTex = makeSpineTexture(book.title, book.bg_color, book.accent_color);
      const spineMat = new THREE.MeshStandardMaterial({ map: spineTex, roughness: 0.55 });
      const coverMat = new THREE.MeshStandardMaterial({
        map: makeFallbackCoverTexture(book),
        roughness: 0.48,
      });
      const backMat = new THREE.MeshStandardMaterial({
        color: book.bg_color || "#1e293b",
        roughness: 0.65,
      });

      // Box face order: +x (pages), -x (spine), +y (top), -y (bottom), +z (front cover), -z (back)
      const geo = new THREE.BoxGeometry(bookW, bookH, bookThick);
      const mesh = new THREE.Mesh(geo, [paperMat, spineMat, paperMat, paperMat, coverMat, backMat]);
      mesh.position.set(x, y, baseZ);
      // Angle slightly forward so both spine & crisp cover art catch the eye
      mesh.rotation.y = 0.18;
      mesh.userData = {
        book,
        basePos: mesh.position.clone(),
        baseRotY: mesh.rotation.y,
        hoverZ: baseZ + 0.28,
      };

      // Lazy-load real WebP cover texture for real & local IndexedDB books (skip encrypted stubs)
      const isLocked = (book.features || []).includes("password_protected");
      const thumbSrc = book.cover_thumb_url || (book.cover_thumb ? `${this.booksBaseUrl}/${book.cover_thumb}` : null);
      if (!book.isSynthetic && !isLocked && thumbSrc) {
        this.textureLoader.load(thumbSrc, (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          coverMat.map?.dispose();
          coverMat.map = tex;
          coverMat.needsUpdate = true;
        });
      }

      this.bookGroup.add(mesh);
      this.interactiveMeshes.push(mesh);
    });

    // InstancedMesh background archive wings (1 draw call for up to 1,000+ books!)
    const extraCount = Math.max(0, Math.min(1200, totalLibraryCount - wingBooks.length));
    if (extraCount > 0) {
      const geo = new THREE.BoxGeometry(0.14, 0.88, 0.62);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.08 });
      const inst = new THREE.InstancedMesh(geo, mat, extraCount);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      const palette = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#f43f5e", "#06b6d4", "#64748b"];

      for (let i = 0; i < extraCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const local = Math.floor(i / 2);
        const shelfIdx = Math.floor(local / 40);
        const slot = local % 40;
        const row = slot % SHELF_ROWS;
        const col = Math.floor(slot / SHELF_ROWS);
        dummy.position.set(
          side * (6.2 + shelfIdx * 1.45),
          0.95 + row * 1.18,
          -1.8 - col * 0.24
        );
        dummy.rotation.y = side === -1 ? Math.PI * 0.06 : -Math.PI * 0.06;
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.set(palette[i % palette.length]);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.instanceGroup.add(inst);
    }
  }

  _bindEvents() {
    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener("resize", this._onResize);

    this._onPointerMove = (e) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
      const next = hits[0]?.object || null;
      this.hoveredMesh = next;
      this.renderer.domElement.style.cursor = next ? "pointer" : "grab";
      this.onHoverBook(next?.userData.book || null, e.clientX, e.clientY);
    };
    this.renderer.domElement.addEventListener("pointermove", this._onPointerMove);

    this._onClick = () => {
      if (this.pullingAnim || !this.hoveredMesh) return;
      const mesh = this.hoveredMesh;
      this.pullingAnim = {
        mesh,
        start: performance.now(),
        duration: 460,
        startPos: mesh.position.clone(),
        startRotY: mesh.rotation.y,
        book: mesh.userData.book,
      };
    };
    this.renderer.domElement.addEventListener("click", this._onClick);
  }

  setPaused(paused) {
    this.paused = paused;
  }

  _animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._animate());
    if (this.paused) return;

    this.controls.update();

    for (const mesh of this.interactiveMeshes) {
      if (this.pullingAnim && this.pullingAnim.mesh === mesh) continue;
      const isHover = mesh === this.hoveredMesh;
      const targetZ = isHover ? mesh.userData.hoverZ : mesh.userData.basePos.z;
      const targetRot = isHover ? 0 : mesh.userData.baseRotY;
      mesh.position.z += (targetZ - mesh.position.z) * 0.14;
      mesh.rotation.y += (targetRot - mesh.rotation.y) * 0.14;
    }

    if (this.pullingAnim) {
      const { mesh, start, duration, startPos, startRotY, book } = this.pullingAnim;
      const t = Math.min(1, (performance.now() - start) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      mesh.position.z = startPos.z + ease * 2.4;
      mesh.position.y = startPos.y + Math.sin(ease * Math.PI) * 0.22;
      mesh.rotation.y = startRotY + (0 - startRotY) * ease;
      if (t >= 1) {
        this.pullingAnim = null;
        this.onSelectBook(book);
      }
    }

    this.renderer.render(this.scene, this.camera);

    this._fpsFrames++;
    const now = performance.now();
    if (now - this._fpsTime >= 800) {
      const fps = Math.round((this._fpsFrames * 1000) / (now - this._fpsTime));
      this.onFps(fps);
      this._fpsFrames = 0;
      this._fpsTime = now;
    }
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener("resize", this._onResize);
    this.renderer.domElement.removeEventListener("pointermove", this._onPointerMove);
    this.renderer.domElement.removeEventListener("click", this._onClick);
    this._clearGroup(this.bookGroup);
    this._clearGroup(this.instanceGroup);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
