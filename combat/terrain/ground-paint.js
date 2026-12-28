"use strict";
// Continuous ground for a Concept Combat arena. The tile grid stays in the data.
// Neighbouring cells of the same material and height share a surface. A line is
// drawn only where the material or the height changes. A panel outline is the
// caller's highlight, not part of the ground.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatGround = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FILL = {
    ".": "#c6b59a",
    ",": "#6e8f4e",
    m: "#8a6846",
    w: "#5f97a4",
    "~": "#1e4e64",
    h: "#6e8f4e",
    T: "#8a6846",
    "#": "#8d877c",
    "/": "#c6b59a",
    "=": "#8d877c",
    b: "#a67c52",
    "*": "#7a624c",
    "^": "#6a7040",
    f: "#bfe3ee",
  };
  const FACE = "#4a3b30";

  function hash(x, y, n) {
    let h = (x * 374761393 + y * 668265263 + n * 1274126177) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return h / 4294967296;
  }

  // What the ground is made of. A tree or hedge slot sits on mulch or turf.
  function material(ch) {
    if (ch === "T") return "m";
    if (ch === "h") return ",";
    return ch;
  }

  function paint(ctx, arena, geo) {
    const rows = arena.map.length;
    const cols = arena.map[0].length;
    const { tw, th, riseY, ox, oy } = geo;
    const heightAt = (x, y) => +arena.height[y][x];
    const at = (x, y) => [ox + x * tw, oy + y * th - heightAt(x, y) * riseY];

    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const drop = y + 1 < rows ? heightAt(x, y) - heightAt(x, y + 1) : 0;
      if (drop <= 0) continue;
      const [px, py] = at(x, y);
      ctx.fillStyle = FACE;
      ctx.fillRect(px, py + th, tw + 1, drop * riseY);
      ctx.fillStyle = "rgba(255,236,210,.28)";
      ctx.fillRect(px, py + th, tw, 2);
    }

    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const ch = material(arena.map[y][x]);
      const [px, py] = at(x, y);
      const eastSame = x + 1 < cols && material(arena.map[y][x + 1]) === ch && heightAt(x + 1, y) === heightAt(x, y);
      const southSame = y + 1 < rows && material(arena.map[y + 1][x]) === ch && heightAt(x, y + 1) === heightAt(x, y);
      ctx.fillStyle = FILL[ch] || "#6d7384";
      ctx.fillRect(px, py, tw + (eastSame ? 1 : 0), th + (southSame ? 1 : 0));
      ctx.save();
      ctx.beginPath();
      ctx.rect(px + 0.5, py + 0.5, tw - 1, th - 1);
      ctx.clip();
      if (ch === "," || ch === "m") {
        ctx.fillStyle = ch === "m" ? "rgba(58,34,18,.32)" : "rgba(255,255,255,.14)";
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.ellipse(
            px + 4 + hash(x, y, i) * (tw - 8),
            py + 4 + hash(x, y, i + 3) * (th - 8),
            ch === "m" ? 3 : 1.4,
            1.2,
            hash(x, y, i) * 3,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else if (ch === "." || ch === "/") {
        ctx.fillStyle = "rgba(255,248,230,.07)";
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(px + 6 + hash(x, y, i) * (tw - 12), py + 5 + hash(x, y, i + 2) * (th - 10), 2, 2);
        }
        if (ch === "/") {
          ctx.strokeStyle = "rgba(92,72,48,.4)";
          for (let i = 1; i <= 3; i++) {
            const yy = py + (th * i) / 4;
            ctx.beginPath();
            ctx.moveTo(px + 5, yy);
            ctx.lineTo(px + tw - 5, yy);
            ctx.stroke();
          }
        }
      } else if (ch === "w" || ch === "~") {
        ctx.strokeStyle = ch === "~" ? "rgba(186,224,232,.34)" : "rgba(226,246,250,.42)";
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 2; i++) {
          const yy = py + th * (0.35 + i * 0.28);
          ctx.beginPath();
          ctx.moveTo(px + 5, yy);
          ctx.quadraticCurveTo(px + tw * 0.5, yy - 3, px + tw - 5, yy);
          ctx.stroke();
        }
      }
      ctx.restore();

      ctx.strokeStyle = "rgba(28,22,16,.4)";
      ctx.lineWidth = 1;
      const seam = (nx, ny, x0, y0, x1, y1) => {
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) return;
        if (material(arena.map[ny][nx]) === ch && heightAt(nx, ny) === heightAt(x, y)) return;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      };
      seam(x + 1, y, px + tw, py + 1, px + tw, py + th - 1);
      seam(x, y + 1, px + 1, py + th, px + tw - 1, py + th);
    }
    return { at, cols, rows };
  }

  // Dunes on the horizon, for a desert whose sky picture has a coast in it (Desert Dunes). Three rows, far to near: each crest is
  // lit on the sun's side and falls into shade on the other. tint is the arena's night, [r, g, b] multipliers, or null by day.
  const DUNES = [
    { at: 0.64, swell: 0.035, light: [214, 180, 132], dark: [196, 158, 112], n: 5, seed: 3 },
    { at: 0.72, swell: 0.06, light: [226, 190, 134], dark: [192, 150, 100], n: 4, seed: 11 },
    { at: 0.85, swell: 0.08, light: [234, 200, 144], dark: [196, 154, 102], n: 3, seed: 23 },
  ];
  function dunes(ctx, W, H, tint) {
    const ink = (c) => `rgb(${c.map((v, i) => Math.round(v * (tint ? tint[i] : 1))).join()})`;
    ctx.save();
    for (const row of DUNES) {
      const n = Math.max(1, Math.round(row.n * Math.min(1, W / H / 1.9))), peaks = [], step = W / n;   // fewer, broader dunes on a tall phone board
      for (let i = -1; i <= n + 1; i++) peaks.push([(i + 0.3 + 0.4 * hash(i + 2, 1, row.seed)) * step, H * (row.at - row.swell * (0.5 + 0.5 * hash(i + 2, 2, row.seed)))]);
      const low = H * row.at, crest = () => { ctx.moveTo(peaks[0][0], peaks[0][1]);
        for (let i = 1; i < peaks.length; i++) { const [ax, ay] = peaks[i - 1], [bx, by] = peaks[i], dip = ax + (bx - ax) * 0.45; ctx.quadraticCurveTo(ax + (dip - ax) * 0.5, low, dip, low); ctx.bezierCurveTo(dip + (bx - dip) * 0.5, low, bx - (bx - dip) * 0.25, by + (low - by) * 0.2, bx, by); } };
      const face = ctx.createLinearGradient(0, H * (row.at - row.swell), 0, H); face.addColorStop(0, ink(row.light)); face.addColorStop(1, ink(row.dark));
      ctx.fillStyle = face; ctx.beginPath(); crest(); ctx.lineTo(W + step, H); ctx.lineTo(-step, H); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = ink(row.dark.map((v) => v * 0.84)); ctx.globalAlpha = 0.75;   // the slip face: from each crest down the side away from the sun
      for (const [x, y] of peaks) { ctx.beginPath(); ctx.moveTo(x, y - 2); ctx.bezierCurveTo(x - step * 0.02, y + (H - y) * 0.2, x - step * 0.2, y + (H - y) * 0.45, x - step * 0.12, H); ctx.lineTo(x - step * 0.62, H); ctx.quadraticCurveTo(x - step * 0.4, low, x - step * 0.3, low - 2); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    ctx.restore();
  }
  return { dunes, paint, material, FILL };
});
