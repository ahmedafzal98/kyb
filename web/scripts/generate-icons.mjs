// The site's icons, from one description of the "G" mark. No dependencies:
// shapes are drawn with 4x4 supersampling, PNGs are written with node:zlib, and the ICO holds
// PNG images (supported by every current browser).
//
//   node scripts/generate-icons.mjs            write every icon
//   node scripts/generate-icons.mjs --preview DIR   also write enlarged 16px and 32px previews
//
// Writes: src/app/icon.svg, src/app/favicon.ico (16, 32, 48), src/app/apple-icon.png (180),
// public/icons/icon-192.png, icon-512.png and maskable-512.png.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** A brand colour from globals.css, where the colours are defined once. */
function cssColour(name) {
  const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(css);
  if (!match) throw new Error(`--${name} is not defined in globals.css`);
  return match[1].toUpperCase();
}

/** The mark, on a 64-unit grid: a Signal Blue rounded square with a white "G" (an open ring
 * and a bar). src/components/Logo.tsx draws the same shapes inline. */
export const MARK = {
  size: 64,
  radius: 14,
  background: cssColour("signal"),
  ink: "#FFFFFF",
  width: 6,
  /** The ring: centre, radius, and the open gap in degrees (screen angles, 0 = right, up positive). */
  ring: { cx: 32, cy: 32, r: 14, gapDegrees: 35 },
  /** The bar of the G, from the end of the ring inwards. */
  bar: [46, 32, 33, 32],
  /** Where the ring starts: the round cap sits here and at the bar's ends. */
  start: [43.5, 24],
};

export function markSvg() {
  const { size, radius, background, ink, width, ring, bar, start } = MARK;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">`
    + `<rect width="${size}" height="${size}" rx="${radius}" fill="${background}"/>`
    + `<path d="M${start[0]} ${start[1]}A${ring.r} ${ring.r} 0 1 0 ${bar[0]} ${bar[1]}H${bar[2]}" fill="none" stroke="${ink}" `
    + `stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`;
}

// ---------- Drawing ----------

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function insideRoundedRect(x, y, size, r) {
  const cx = Math.min(Math.max(x, r), size - r);
  const cy = Math.min(Math.max(y, r), size - r);
  return x >= 0 && y >= 0 && x <= size && y <= size && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function distanceToSegment(x, y, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

/** The colour at a point of the 64 grid as [r, g, b], or null when transparent.
 * shape "rounded": the rounded square (transparent corners). "square": a full Midnight
 * square, with the tree scaled by `scale` around the centre (Apple and maskable icons). */
const BACKGROUND = rgb(MARK.background), INK = rgb(MARK.ink);
function onG(x, y) {
  const { ring, width, bar, start } = MARK;
  const half = width / 2;
  const dx = x - ring.cx, dy = y - ring.cy;
  const angle = ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
  if (Math.abs(Math.hypot(dx, dy) - ring.r) <= half && angle >= ring.gapDegrees) return true;
  if (distanceToSegment(x, y, bar) <= half) return true;
  return Math.hypot(x - start[0], y - start[1]) <= half;   // the round cap at the ring's start
}
function colourAt(x, y, { shape, scale }) {
  const { size, radius } = MARK;
  const inside = shape === "rounded" ? insideRoundedRect(x, y, size, radius) : x >= 0 && y >= 0 && x <= size && y <= size;
  if (!inside) return null;
  // The G, scaled around the centre of the grid
  const gx = (x - size / 2) / scale + size / 2, gy = (y - size / 2) / scale + size / 2;
  return onG(gx, gy) ? INK : BACKGROUND;
}

/** RGBA pixels, anti-aliased with 4x4 samples per pixel. */
export function render(px, options = { shape: "rounded", scale: 1 }) {
  const n = 4, out = Buffer.alloc(px * px * 4), unit = MARK.size / px;
  for (let py = 0; py < px; py++) {
    for (let pxi = 0; pxi < px; pxi++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const colour = colourAt((pxi + (sx + 0.5) / n) * unit, (py + (sy + 0.5) / n) * unit, options);
          if (!colour) continue;
          r += colour[0]; g += colour[1]; b += colour[2]; a += 1;
        }
      }
      const i = (py * px + pxi) * 4;
      if (a) { out[i] = Math.round(r / a); out[i + 1] = Math.round(g / a); out[i + 2] = Math.round(b / a); }
      out[i + 3] = Math.round((a / (n * n)) * 255);
    }
  }
  return out;
}

// ---------- PNG and ICO ----------

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function png(rgba, width, height = width) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6;   // 8 bits, RGBA
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

export function ico(images) {
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8); e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([head, ...entries, ...images.map((i) => i.data)]);
}

/** Nearest-neighbour enlargement, to look at small sizes. */
function enlarge(rgba, px, factor) {
  const big = Buffer.alloc(px * factor * px * factor * 4);
  for (let y = 0; y < px * factor; y++) {
    for (let x = 0; x < px * factor; x++) rgba.copy(big, (y * px * factor + x) * 4, (Math.floor(y / factor) * px + Math.floor(x / factor)) * 4, (Math.floor(y / factor) * px + Math.floor(x / factor)) * 4 + 4);
  }
  return big;
}

// ---------- Output ----------

export const OUTPUTS = {
  "src/app/icon.svg": () => markSvg(),
  "src/app/favicon.ico": () => ico([16, 32, 48].map((size) => ({ size, data: png(render(size), size) }))),
  // Apple fills the corners itself: a full square, the G a little smaller (padding)
  "src/app/apple-icon.png": () => png(render(180, { shape: "square", scale: 0.86 }), 180),
  "public/icons/icon-192.png": () => png(render(192), 192),
  "public/icons/icon-512.png": () => png(render(512), 512),
  // Maskable: launchers crop to any shape inside the centre circle (80%), so the G sits well inside it
  "public/icons/maskable-512.png": () => png(render(512, { shape: "square", scale: 0.78 }), 512),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [file, make] of Object.entries(OUTPUTS)) {
    const path = join(ROOT, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, make());
    console.log(`wrote ${file}`);
  }
  const at = process.argv.indexOf("--preview");
  if (at > 0) {
    const dir = process.argv[at + 1];
    for (const size of [16, 32]) {
      const factor = 256 / size;
      writeFileSync(join(dir, `preview-${size}.png`), png(enlarge(render(size), size, factor), 256));
    }
    console.log(`previews in ${dir}`);
  }
}
