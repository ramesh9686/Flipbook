/**
 * Optional Module (A2): Per-page QR code generator for Share modal.
 * Lazy-loaded ONLY when `manifest.features.qr === true`.
 * Uses MIT `qrcode-generator` bundled locally in `viewer/vendor/qrcode.mjs`.
 */
function buildQrSvg(url) {
  return window.__QR_LIB__ ? window.__QR_LIB__ : null;
}

export async function renderQrIntoModal({ container, url, pageNum, slug, downloadBtnSvg, downloadBtnPng }) {
  let qrcode = buildQrSvg(url);
  if (!qrcode) {
    const mod = await import("../../vendor/qrcode.mjs");
    qrcode = mod.default || mod;
  }

  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();

  const svgMarkup = qr.createSvgTag({ scalable: true, margin: 2 });
  container.innerHTML = svgMarkup;
  const svgEl = container.querySelector("svg");
  if (svgEl) {
    svgEl.setAttribute("role", "img");
    svgEl.setAttribute("aria-label", `QR code linking to page ${pageNum}`);
    svgEl.style.width = "148px";
    svgEl.style.height = "148px";
    svgEl.style.display = "block";
    svgEl.style.borderRadius = "8px";
    svgEl.style.background = "#ffffff";
  }

  if (downloadBtnSvg) {
    downloadBtnSvg.onclick = () => {
      const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `${slug}-page-${pageNum}.svg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    };
  }

  if (downloadBtnPng) {
    downloadBtnPng.onclick = () => {
      const dataUrl = qr.createDataURL(8, 2);
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${slug}-page-${pageNum}.gif`;
      // Convert cleanly to crisp PNG via canvas
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 512;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, size, size);
        const pngUrl = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = pngUrl;
        link.download = `${slug}-page-${pageNum}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      };
      img.src = dataUrl;
    };
  }
}
