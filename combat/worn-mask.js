"use strict";
// A worn mask on a battle picture (muse-mask-anchors-spec MA2): which mask a fighter shows, and where it goes on the picture being drawn.
// Presentation: it reads worn gear, a mask put on in battle, and the measured head places (sprites/anchors.js), and changes none of them.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatWornMask = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SCALE = 1;   // times the measured head width; Mala's eye moves it

  // A mask put on during the battle (status.mask, muse-masks-and-scholar-spec) wins over gear while it is on. The account's gear is the player's.
  function wornId(unit, account) {
    return unit?.status?.mask?.id || (unit?.id === "player" ? account?.gear?.equipped?.head : null) || null;
  }
  // The head on the picture really drawn. Its file name is the key, so an alternate drawing, a stand-in or a transformation frame finds its own head.
  function headOf(src, anchors) {
    const m = /combat\/sprites\/(.+)\/([^/]+)\.\w+(?:[?#].*)?$/.exec(String(src || ""));
    return (m && anchors?.[decodeURIComponent(m[1])]?.[decodeURIComponent(m[2])]) || null;
  }
  // From picture pixels to where the picture is drawn: box = { x, y, w, h }, art and face = { w, h }. The angle is in radians, clockwise.
  function place(head, art, box, face) {
    const w = head.w * box.w / art.w * SCALE;
    return { x: box.x + head.x * box.w / art.w, y: box.y + head.y * box.h / art.h, w, h: w * face.h / face.w, angle: (head.tilt || 0) * Math.PI / 180 };
  }
  // Draws the mask in the caller's own transform, so it turns with the body. Returns the mask's id, or null when there is nothing to draw.
  // faces: the ids with art (sprite-manifest.js masks); image(id) gives the loaded picture, or null until it has loaded.
  function draw(g, { unit, account, src, art, box, anchors, faces, image }) {
    const id = wornId(unit, account); if (!id || !faces?.includes(id)) return null;
    const head = headOf(src, anchors); if (!head) return null;
    const img = image(id); if (!img) return null;
    const p = place(head, art, box, { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
    g.save(); g.translate(p.x, p.y); g.rotate(p.angle); g.drawImage(img, -p.w / 2, -p.h / 2, p.w, p.h); g.restore();
    return id;
  }
  return { SCALE, wornId, headOf, place, draw };
});
