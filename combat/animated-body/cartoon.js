"use strict";
// Animated Body AB1b (codex-animated-body-trait-spec, R-20261122-42): cached Canvas cartoon adapter.
// Inked alpha-edge outline, 5-band cel colour, squash/stretch around the feet. Presentation only: the
// engine already owns Toon Durability and Snap Back. Cache key is original image + pose + style.
//
//   bodyStyle(a, hasTrait)                 -> "cartoon" or null
//   styleSprite(img, { pose, reduced })    -> cached canvas (or a pixel buffer in Node)
//   squashPulse(a, now, pose, reduced)     -> { sx, sy } around the feet anchor
//   applyPortrait(imgEl, srcImg, reduced)  -> swap a DOM portrait onto the styled texture
//   clearCache()
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCartoon = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const cache = new Map();
  const MAX = 48;
  const INK = [20, 16, 28];
  const AB = () => (typeof module === "object" && module.exports
    ? (() => { try { return require("./animated-body.js"); } catch { return null; } })()
    : (typeof globalThis !== "undefined" ? globalThis.ConceptCombatAnimatedBody : null));

  function bodyStyle(a, hasTrait) {
    const mod = AB();
    if (mod && typeof mod.carries === "function") return mod.carries(a, hasTrait) ? "cartoon" : null;
    const id = (mod && mod.ID) || "animatedBody";
    return a && (a.traits || []).some((t) => ((t && t.id) || t) === id) ? "cartoon" : null;
  }

  function processPixels(src, w, h) {
    const out = new Uint8ClampedArray(src);
    for (let i = 0; i < src.length; i += 4) {
      if (src[i + 3] < 8) { out[i + 3] = 0; continue; }
      out[i] = Math.round(src[i] / 51) * 51;
      out[i + 1] = Math.round(src[i + 1] / 51) * 51;
      out[i + 2] = Math.round(src[i + 2] / 51) * 51;
      out[i + 3] = src[i + 3];
    }
    const aAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : src[(y * w + x) * 4 + 3];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3] < 8) continue;
      if (aAt(x - 1, y) < 8 || aAt(x + 1, y) < 8 || aAt(x, y - 1) < 8 || aAt(x, y + 1) < 8) {
        out[i] = INK[0]; out[i + 1] = INK[1]; out[i + 2] = INK[2]; out[i + 3] = 255;
      }
    }
    return out;
  }

  function makeCanvas(w, h) {
    // Prefer an HTMLCanvasElement so portraits can use toDataURL. Setting canvas.width
    // after a putImageData would wipe the pixels, so size is set here only.
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      return c;
    }
    if (typeof OffscreenCanvas !== "undefined") {
      try { const c = new OffscreenCanvas(w, h); if (c.getContext("2d")) return c; } catch { /* Node without a 2d backend */ }
    }
    return null;
  }

  function remember(key, value) {
    if (cache.size >= MAX) cache.delete(cache.keys().next().value);
    cache.set(key, value);
    return value;
  }

  function stampSize(obj, w, h) {
    try { Object.defineProperty(obj, "naturalWidth", { value: w, configurable: true }); Object.defineProperty(obj, "naturalHeight", { value: h, configurable: true }); }
    catch { obj.naturalWidth = w; obj.naturalHeight = h; }
    return obj;
  }

  function styleSprite(img, { pose = "idle", reduced = false } = {}) {
    if (!img) return img;
    const w = img.naturalWidth || img.width || 0, h = img.naturalHeight || img.height || 0;
    if (!(w > 0 && h > 0)) return img;
    const key = `${img.src || img}|${w}x${h}|${pose}|cartoon`;
    if (cache.has(key)) return cache.get(key);
    const canvas = makeCanvas(w, h);
    if (canvas) {
      try {
        const g = canvas.getContext("2d");
        g.imageSmoothingEnabled = false;
        g.drawImage(img, 0, 0);
        const im = g.getImageData(0, 0, w, h);
        im.data.set(processPixels(im.data, w, h));
        g.putImageData(im, 0, 0);
        return remember(key, stampSize(canvas, w, h));
      } catch {
        /* Tainted canvas (file:// without --allow-file-access-from-files): keep the original. */
      }
    }
    if (img._data) {
      const buf = { src: key, complete: true, _data: processPixels(img._data, w, h), width: w, height: h };
      return remember(key, stampSize(buf, w, h));
    }
    return img;
  }

  function squashPulse(a, now, pose, reduced) {
    if (reduced) return { sx: 1, sy: 1 };
    const hit = pose === "hurt" || pose === "knockback" || pose === "hit";
    const atk = pose === "punch" || pose === "cast" || pose === "cast-off" || pose === "attack";
    if (hit) return { sx: 1.18, sy: 0.72 };
    if (atk) return { sx: 0.86, sy: 1.16 };
    return { sx: 1, sy: 1 };
  }

  function applyPortrait(imgEl, srcImg, reduced) {
    if (!imgEl) return;
    const styled = styleSprite(srcImg || imgEl, { pose: "idle", reduced: !!reduced });
    imgEl.classList.add("cc-cartoon-body");
    imgEl.dataset.bodyStyle = "cartoon";
    if (styled && typeof styled.toDataURL === "function") imgEl.src = styled.toDataURL("image/png");
    else if (styled && styled !== imgEl && styled.src) imgEl.src = styled.src;
  }

  function clearCache() { cache.clear(); }

  return { bodyStyle, styleSprite, squashPulse, applyPortrait, clearCache, processPixels };
});
