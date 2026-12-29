"use strict";
// Mannequin recolour EB4 (claude-mantle-spec#EB4): the make-your-own person's
// key colours become the player's tones at load. Exact match only: a loose
// tolerance would tint the outline or the eyes (T14). Cached like the cartoon
// adapter (animated-body/cartoon.js): one canvas per source + tones.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatRecolour = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // The cutter's nine keys (claude-mannequin-cut, key-check.txt): three steps
  // per material, folds and shadows survive because each step maps separately.
  const KEYS = {
    skin: ["FF80FF", "FF00FF", "990099"],
    hair: ["80FF80", "00FF00", "009900"],
    clothes: ["80FFFF", "00FFFF", "009999"],
  };
  const BAND_OF = {};
  for (const band of Object.keys(KEYS)) for (const key of KEYS[band]) BAND_OF[key] = band;
  // EB4 rework 1 (exam): the three key steps are light, middle and dark. Each
  // maps to a lighter, exact or darker step of the picked tone, so folds and
  // shadows survive the recolour instead of going flat.
  // EB4 rework 2 (exam item 3, R-20261228-19): the light factor is 0.18, not 0.45. The light
  // step covers most of the face, so it must stay close to the swatch — a bigger step fades
  // deep tones to grey. 0.18 keeps every swatch's colour with a visible step up.
  const lighter = (tone) => tone.map((v) => Math.round(v + (255 - v) * 0.18));
  const darker = (tone) => tone.map((v) => Math.round(v * 0.55));
  const hex = (r, g, b) => [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  const okTone = (t) => Array.isArray(t) && t.length === 3 && t.every((v) => Number.isInteger(v) && v >= 0 && v <= 255);
  function checkTones(tones) {
    for (const band of Object.keys(KEYS)) {
      if (!tones || !okTone(tones[band])) throw new Error(`recolour: tone for ${band} must be [r, g, b] ints 0-255.`);
    }
    return tones;
  }
  // Swap only exact key pixels; every other byte (outline, shading, alpha)
  // comes back identical. Returns a new array, never mutates the source.
  function recolour(src, w, h, tones) {
    checkTones(tones);
    if (!(src instanceof Uint8ClampedArray) || src.length !== w * h * 4) throw new Error("recolour: source must be a Uint8ClampedArray of w*h*4.");
    const out = new Uint8ClampedArray(src);
    const swap = {};
    for (const band of Object.keys(KEYS)) { const [light, mid, dark] = KEYS[band]; swap[light] = lighter(tones[band]); swap[mid] = tones[band]; swap[dark] = darker(tones[band]); }
    for (let i = 0; i < src.length; i += 4) {
      if (src[i + 3] === 0) continue;
      const to = swap[hex(src[i], src[i + 1], src[i + 2])];
      if (!to) continue;
      out[i] = to[0]; out[i + 1] = to[1]; out[i + 2] = to[2];
    }
    return out;
  }
  const cache = new Map();
  const MAX = 48;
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
  function makeCanvas(w, h) {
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
  // An image recoloured into a cached canvas (browser) or a pixel buffer
  // (Node, for tests). Keyed on source + tones, so one made look pays once.
  function styleSprite(img, { tones } = {}) {
    checkTones(tones);
    if (!img) return img;
    const w = img.naturalWidth || img.width || 0, h = img.naturalHeight || img.height || 0;
    if (!(w > 0 && h > 0)) return img;
    // A sourceless pixel buffer has no identity: two poses of one size would
    // share a key, so only file-backed images use the cache.
    const key = img.src ? `${img.src}|${w}x${h}|${tones.skin}|${tones.hair}|${tones.clothes}|recolour` : null;
    if (key && cache.has(key)) return cache.get(key);
    const rememberIt = (v) => (key ? remember(key, v) : v);
    const canvas = makeCanvas(w, h);
    if (canvas) {
      try {
        const g = canvas.getContext("2d");
        g.imageSmoothingEnabled = false;
        g.drawImage(img, 0, 0);
        const im = g.getImageData(0, 0, w, h);
        im.data.set(recolour(im.data, w, h, tones));
        g.putImageData(im, 0, 0);
        return rememberIt(stampSize(canvas, w, h));
      } catch { /* tainted canvas: fall through to the pixel buffer */ }
    }
    if (img._data) {
      const buf = { src: key || "recolour-buffer", complete: true, _data: recolour(img._data, w, h, tones), width: w, height: h };
      return rememberIt(stampSize(buf, w, h));
    }
    return img;
  }
  function clearCache() { cache.clear(); }
  return { KEYS, BAND_OF, recolour, styleSprite, clearCache };
});
