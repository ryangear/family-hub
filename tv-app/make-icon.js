// Draws icon.png (512x423, the size Samsung TVs use) with no extra tools: a house with a sun on the hub's green.
const fs = require('fs'), zlib = require('zlib'), path = require('path');
const W = 512, H = 423, px = Buffer.alloc(W * H * 4);
const bg = [78, 140, 110], house = [248, 244, 237], door = [176, 138, 74], sun = [217, 164, 65];
function inside(x, y) {
  // Sun (top right)
  if ((x - 372) ** 2 + (y - 112) ** 2 < 44 ** 2) return sun;
  // Roof: triangle from (136,210) to (256,96) to (376,210)
  if (y >= 96 && y <= 214 && Math.abs(x - 256) <= (y - 96) * (126 / 118)) return house;
  // Walls
  if (x >= 160 && x <= 352 && y >= 200 && y <= 340) {
    if (x >= 232 && x <= 280 && y >= 262) return door;
    return house;
  }
  return bg;
}
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  // 4x4 supersampling for smooth edges
  let r = 0, g = 0, b = 0;
  for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) { const c = inside(x + (sx + .5) / 4, y + (sy + .5) / 4); r += c[0]; g += c[1]; b += c[2]; }
  const i = (y * W + x) * 4; px[i] = r / 16; px[i + 1] = g / 16; px[i + 2] = b / 16; px[i + 3] = 255;
}
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) { raw[y * (W * 4 + 1)] = 0; px.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4); }
const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
const crc = b => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(path.join(__dirname, 'icon.png'), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('icon.png written');
