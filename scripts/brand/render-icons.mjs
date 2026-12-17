// Renders the Telement raster icons from the generated SVGs (run after telement_mark.py):
//   node scripts/brand/render-icons.mjs
// Needs Playwright with Chromium (dev tooling only; not used by the app).
// - src/app/favicon.ico        16, 32 and 48 px (simplified mark, light palette)
// - src/app/apple-icon.png     180 px, mark on white (iOS rounds the corners)
// - public/brand/telement-mark-512.png / -512-dark.png   transparent PNGs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const svg = (file) => readFileSync(path.join(root, file), "utf8");

const browser = await chromium.launch();
async function render(svgText, size, { background, padding = 0 } = {}) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const inner = size - padding * 2;
  await page.setContent(
    `<html><body style="margin:0;background:${background ?? "transparent"}"><div style="width:${inner}px;height:${inner}px;margin:${padding}px">${svgText.replace("<svg ", '<svg width="100%" height="100%" ')}</div></body></html>`,
  );
  const png = await page.screenshot({ omitBackground: !background, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  return png;
}

/** ICO with PNG-encoded images (supported by every current browser and OS). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

// The favicon.ico can't follow dark mode, so it uses the light palette (browsers that support it use icon.svg instead).
const smallLight = svg("public/brand/telement-mark-small-light.svg");

const favicon = [];
for (const size of [16, 32, 48]) favicon.push({ size, png: await render(smallLight, size) });
writeFileSync(path.join(root, "src/app/favicon.ico"), ico(favicon));
writeFileSync(path.join(root, "src/app/apple-icon.png"), await render(svg("public/brand/telement-mark-light.svg"), 180, { background: "#ffffff", padding: 18 }));
writeFileSync(path.join(root, "public/brand/telement-mark-512.png"), await render(svg("public/brand/telement-mark-light.svg"), 512));
writeFileSync(path.join(root, "public/brand/telement-mark-512-dark.png"), await render(svg("public/brand/telement-mark-dark.svg"), 512));
await browser.close();
console.log("Wrote favicon.ico, apple-icon.png and public/brand PNGs");
