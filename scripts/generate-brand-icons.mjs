// Makes every PNG/ICO icon (web, desktop, Android) from the SVG files in public/brand.
// Run after changing the logo: node scripts/generate-brand-icons.mjs
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const BG = "#08090A";
const LIGHT = "#F7F8F8";
// Everything inside the mark's <svg>, without the file's metadata.
const mark = readFileSync("public/brand/operon-icon.svg", "utf8")
  .replace(/^[\s\S]*?<svg[^>]*>/, "")
  .replace(/<metadata>[\s\S]*$/, "")
  .replaceAll("#08090A", LIGHT);

/** The mark centred on a canvas. `size` is its share of the shorter side, `radius` the corner share. */
function icon(w, h, { size, radius = 0, background = BG }) {
  const side = Math.min(w, h) * size;
  const plate = background
    ? `<rect width="${w}" height="${h}" rx="${Math.min(w, h) * radius}" fill="${background}"/>`
    : "";
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${plate}` +
      `<g transform="translate(${(w - side) / 2} ${(h - side) / 2}) scale(${side / 96})">${mark}</g></svg>`,
  );
}
const png = (w, h, options) =>
  sharp(icon(w, h, options))
    .png()
    .toBuffer();
const save = async (path, w, h, options) => writeFileSync(path, await png(w, h, options));

const APP = { size: 0.5625, radius: 0.2266 }; // same proportions as operon-app-icon.svg
const FULL = { size: 0.5625 }; // the system cuts the corners
const TINY = { size: 0.84, radius: 0.2 };

// Web
copyFileSync("public/brand/operon-favicon.svg", "public/favicon.svg");
for (const n of [16, 32, 48]) await save(`public/favicon-${n}.png`, n, n, TINY);
for (const n of [192, 512]) {
  await save(`public/icon-${n}.png`, n, n, APP);
  await save(`public/icon-maskable-${n}.png`, n, n, FULL);
}
await save("public/apple-touch-icon.png", 180, 180, FULL);

// Desktop. An .ico file is a small directory followed by the PNG files.
await save("desktop/build/icon.png", 512, 512, APP);
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = await Promise.all(sizes.map((n) => png(n, n, n < 48 ? TINY : APP)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((n, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(n % 256, at);
  head.writeUInt8(n % 256, at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(images[i].length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync("desktop/build/icon.ico", Buffer.concat([head, ...images]));

// Android
const res = "mobile/android/app/src/main/res";
const density = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, k] of Object.entries(density)) {
  await save(`${res}/mipmap-${name}/ic_launcher.png`, 48 * k, 48 * k, APP);
  await save(`${res}/mipmap-${name}/ic_launcher_round.png`, 48 * k, 48 * k, {
    size: 0.56,
    radius: 0.5,
  });
  await save(`${res}/mipmap-${name}/ic_launcher_foreground.png`, 108 * k, 108 * k, {
    size: 0.42,
    background: null,
  });
  await save(`${res}/drawable-${name}/ic_stat_operon.png`, 24 * k, 24 * k, {
    size: 0.92,
    background: null,
  });
}
const splash = {
  mdpi: [480, 320],
  hdpi: [800, 480],
  xhdpi: [1280, 720],
  xxhdpi: [1600, 960],
  xxxhdpi: [1920, 1280],
};
for (const [name, [w, h]] of Object.entries(splash)) {
  await save(`${res}/drawable-land-${name}/splash.png`, w, h, { size: 0.3 });
  await save(`${res}/drawable-port-${name}/splash.png`, h, w, { size: 0.3 });
}
await save(`${res}/drawable/splash.png`, 480, 320, { size: 0.3 });
console.log("Icons written.");
