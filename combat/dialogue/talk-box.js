"use strict";
// Dialogue D1 (muse-dialogue-spec): battle bubbles that grow in, type out with
// the speaker's blip, stay for the reading time, are never cut, and wait their
// turn. Pure: time goes in, bubble states come out — the battle clock never
// waits on typing. ui.js owns the canvas and the sound.
//
// Numbers (AP-overridable): grow 180 ms, type 45 chars/s, stay 1200 ms + 40 ms
// per character, two bubbles on screen at once. Reduced motion shows whole
// words immediately with no blip. No blip with sound off or a recorded voice.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatTalkBox = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const GROW_MS = 180, TYPE_CPS = 45, READ_BASE_MS = 1200, READ_PER_CHAR_MS = 40, ON_SCREEN = 2, GAP = 10;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const typeDur = (text) => (text.length / TYPE_CPS) * 1000;
  const readDur = (text) => READ_BASE_MS + text.length * READ_PER_CHAR_MS;
  // A waiting line's time starts on its turn. It starts once fewer than two are up, which also keeps the order, and once
  // its own fighter has finished: one bubble to a head. The times are set here, once, so nothing on screen moves them.
  function enqueue(queue, line) {
    const text = String(line.text ?? "").trim().replace(/\s+/g, " ");
    const b = { text, actor: line.actor, speaker: line.speaker, name: line.name, heads: line.heads, face: line.face, event: line.event, arrivedAt: line.at ?? 0 };
    const ends = queue.map((x) => x.until).sort((p, q) => q - p), own = queue.filter((x) => x.actor === b.actor).map((x) => x.until);
    b.showStart = Math.max(b.arrivedAt, ends[ON_SCREEN - 1] ?? 0, ...own);
    b.until = b.showStart + typeDur(b.text) + readDur(b.text);
    return queue.concat([b]);
  }
  // The battle was held (a narrator's scene): the bubbles' clock stood still, so every line, half said or waiting, goes on from where it was.
  const later = (queue, by) => queue.map((b) => Object.assign(b, { arrivedAt: b.arrivedAt + by, showStart: b.showStart + by, until: b.until + by }));
  function stateOf(b, now, opts) {
    const o = opts || {};
    const shown = o.reducedMotion ? b.text.length : Math.min(b.text.length, Math.floor(Math.max(0, now - b.showStart) / 1000 * TYPE_CPS));
    return { ...b, ref: b, grow: clamp01((now - b.showStart) / GROW_MS), shown, typing: shown < b.text.length };
  }
  function visible(queue, now, opts) {
    return queue.filter((b) => b.showStart <= now && now < b.until).slice(-ON_SCREEN).map((b) => stateOf(b, now, opts));
  }
  function wantsBlip(bubble, now, opts) {
    const o = opts || {};
    if (o.soundOff || o.recordedVoice || o.reducedMotion) return false;
    return stateOf(bubble, now, o).typing;
  }
  // Word wrap that never cuts: a long line takes more rows, and a word wider than the bubble is broken across rows, never dotted.
  function wrapLines(text, measure, maxWidth) {
    const lines = [];
    for (let word of String(text).split(/\s+/)) {
      const line = lines[lines.length - 1], next = line ? `${line} ${word}` : word;
      if (line && measure(next) <= maxWidth) { lines[lines.length - 1] = next; continue; }
      while (measure(word) > maxWidth && word.length > 1) { let n = word.length - 1; while (n > 1 && measure(word.slice(0, n)) > maxWidth) n--; lines.push(word.slice(0, n)); word = word.slice(n); }
      lines.push(word);
    }
    return lines.length ? lines : [""];
  }
  // The rows as typed so far. The rows are those of the whole line, so the bubble keeps one size and no word jumps to the next row.
  function typed(lines, shown, whole) {
    if (shown >= whole) return lines;
    let left = shown; return lines.map((row) => { const said = row.slice(0, Math.max(0, left)); left -= row.length + 1; return said; });
  }
  // Where a bubble stands so it covers none of those already placed: its own spot, else above them, else beside them.
  function place(box, placed, bounds) {
    const hits = (b) => placed.some((o) => b.left < o.left + o.width + GAP && o.left < b.left + b.width + GAP && b.top < o.top + o.height + GAP && o.top < b.top + b.height + GAP);
    const fits = (b) => b.left >= 8 && b.top >= 8 && b.left + b.width <= bounds.width - 8 && b.top + b.height <= bounds.height - 8;
    const tries = placed.flatMap((o) => [{ ...box, top: o.top - box.height - GAP }, { ...box, left: o.left + o.width + GAP }, { ...box, left: o.left - box.width - GAP }, { ...box, top: o.top + o.height + GAP }]);
    return !hits(box) ? box : tries.find((b) => fits(b) && !hits(b)) || box;
  }
  // One soft voice to a speaker: the same name always sounds the same.
  function pitchFor(speaker) { let h = 0; for (const c of String(speaker || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 420 + (h % 24) * 20; }
  // How loud a blip may be, 0 for silent. A battle sound is off until the player switches sound on (R-20261210-03: loci-mute is "0"),
  // and follows the effects volume; audio/sfx.js reads the same two keys and no page loads it yet.
  function volume(storage) {
    try { if (storage.getItem("loci-mute") !== "0") return 0; const v = storage.getItem("loci-sfx-vol"), n = Number(v); return v == null || v === "" || !Number.isFinite(n) ? .75 : Math.min(1, Math.max(0, n)); }
    catch { return 0; }
  }
  return { enqueue, later, visible, wantsBlip, wrapLines, typed, place, pitchFor, volume, TYPE_CPS, READ_BASE_MS, READ_PER_CHAR_MS, ON_SCREEN };
});
