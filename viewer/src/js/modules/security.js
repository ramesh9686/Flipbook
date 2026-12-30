/**
 * Optional Module (Phase 2): Client-side security & business gates.
 *   1. AES-256-GCM Password Unlock (Web Crypto API, zero server)
 *   2. Custom Diagonal Watermark overlay
 *   3. Optional Lead Capture / Contact Gate after page N
 */

function b64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function decryptBookPayload(encryptedJson, password) {
  const { salt, iv, ciphertext, iterations } = encryptedJson;
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: b64ToBytes(salt),
      iterations: Number(iterations) || 150000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64ToBytes(iv) },
    key,
    b64ToBytes(ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

export function showPasswordUnlockModal({ bookUrl, title, onUnlocked }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "gate-backdrop";
    backdrop.innerHTML = `
      <form class="gate-card" role="dialog" aria-modal="true" aria-label="Password protected publication">
        <div class="gate-icon" aria-hidden="true">🔒</div>
        <h2>Protected Flipbook</h2>
        <p class="gate-sub" data-g="sub"></p>
        <p class="gate-hint" data-g="hint" hidden></p>
        <label class="sr-only" for="gate-pw-input">Password</label>
        <input id="gate-pw-input" type="password" class="text-field" placeholder="Enter password to unlock…" required autocomplete="current-password" />
        <p class="gate-error" data-g="err" hidden></p>
        <button type="submit" class="primary-btn w-full">Unlock Publication</button>
      </form>
    `;
    document.body.appendChild(backdrop);

    const form = backdrop.querySelector("form");
    const sub = backdrop.querySelector("[data-g='sub']");
    const hintEl = backdrop.querySelector("[data-g='hint']");
    const errEl = backdrop.querySelector("[data-g='err']");
    const input = backdrop.querySelector("#gate-pw-input");
    sub.textContent = `"${title || "This flipbook"}" is encrypted with AES-256. Decryption happens locally in your browser.`;
    setTimeout(() => input.focus(), 60);

    let cachedEnc = null;
    fetch(`${bookUrl.replace(/\/+$/, "")}/encrypted.json`, { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        cachedEnc = data;
        if (data.hint) {
          hintEl.textContent = `Hint: ${data.hint}`;
          hintEl.hidden = false;
        }
      })
      .catch((err) => {
        errEl.textContent = `Could not load encrypted bundle (${err.message}).`;
        errEl.hidden = false;
      });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!cachedEnc) return;
      errEl.hidden = true;
      const btn = form.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Decrypting…";
      try {
        const decrypted = await decryptBookPayload(cachedEnc, input.value);
        backdrop.remove();
        if (onUnlocked) onUnlocked(decrypted);
        resolve(decrypted);
      } catch {
        errEl.textContent = "Incorrect password. Please try again.";
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = "Unlock Publication";
        input.select();
      }
    });
  });
}

export function applyWatermark(stageEl, watermarkConfig) {
  const existing = stageEl.querySelector(".wm-overlay");
  if (existing) existing.remove();
  if (!watermarkConfig?.text) return;

  const overlay = document.createElement("div");
  overlay.className = "wm-overlay";
  overlay.setAttribute("aria-hidden", "true");
  const opacity = Number(watermarkConfig.opacity ?? 0.14);
  const angle = Number(watermarkConfig.angle ?? -24);
  overlay.style.opacity = String(Math.max(0.02, Math.min(0.6, opacity)));

  for (let i = 0; i < 12; i++) {
    const span = document.createElement("span");
    span.textContent = watermarkConfig.text;
    span.style.transform = `rotate(${angle}deg)`;
    overlay.appendChild(span);
  }
  stageEl.appendChild(overlay);
}

export function checkLeadGate({ slug, gateConfig, currentPage, onToast }) {
  if (!gateConfig || !gateConfig.after_page) return false;
  if (currentPage <= Number(gateConfig.after_page)) return false;

  const storageKey = `flipbook-lead-unlocked-${slug}`;
  try {
    if (localStorage.getItem(storageKey) === "1") return false;
  } catch {
    // Ignore storage limits
  }
  if (document.getElementById("lead-gate-backdrop")) return true;

  const backdrop = document.createElement("div");
  backdrop.id = "lead-gate-backdrop";
  backdrop.className = "gate-backdrop";
  backdrop.innerHTML = `
    <form class="gate-card" role="dialog" aria-modal="true" aria-label="Continue reading">
      <div class="gate-icon" aria-hidden="true">✉️</div>
      <h2>${gateConfig.title || "Keep Reading"}</h2>
      <p class="gate-sub">${gateConfig.subtitle || "Enter your email to unlock the rest of this publication."}</p>
      <label class="sr-only" for="lead-name">Your name</label>
      <input id="lead-name" type="text" class="text-field" placeholder="Your name (optional)" />
      <label class="sr-only" for="lead-email">Email address</label>
      <input id="lead-email" type="email" class="text-field" placeholder="you@company.com" required />
      <button type="submit" class="primary-btn w-full">Continue Reading →</button>
    </form>
  `;
  document.body.appendChild(backdrop);

  const form = backdrop.querySelector("form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = backdrop.querySelector("#lead-name").value.trim();
    const email = backdrop.querySelector("#lead-email").value.trim();
    if (!email) return;

    if (gateConfig.endpoint) {
      try {
        await fetch(gateConfig.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ name, email, book: slug, page: currentPage }),
        });
      } catch {
        // Don't permanently trap the reader on transient network failure
      }
    }

    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      // Ignore storage limits
    }
    backdrop.remove();
    onToast?.("Thanks! Enjoy the rest of the book.");
  });

  return true;
}
