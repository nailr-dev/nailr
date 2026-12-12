// Minimal pure-Node PNG reader/writer (8-bit, non-interlaced: what Chrome screenshots and pdf.py write), so the
// engine computes KEEP pictures the same way every round with no canvas and no native package.
// Decodes filter scanlines in-place on the inflated buffer with monomorphic per-type inner loops for speed.
// Anything else (16-bit, interlaced, JPEG) returns null and the caller treats the picture as unknown.
const zlib = require('zlib');

function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let pos = 8, w = 0, h = 0, depth = 0, type = -1, interlace = 0, palette = null, trns = null;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos), t = buf.toString('latin1', pos + 4, pos + 8);
    const d = buf.subarray(pos + 8, pos + 8 + len);
    if (t === 'IHDR') { if (d.length < 13) return null;   // a header cut short: unknown picture, not a crash
      w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; interlace = d[12]; }
    else if (t === 'PLTE') palette = d;
    else if (t === 'tRNS') trns = d;
    else if (t === 'IDAT') idat.push(d);
    else if (t === 'IEND') break;
    pos += 12 + len;
  }
  const ch = type === 6 ? 4 : type === 2 ? 3 : type === 4 ? 2 : (type === 0 || type === 3) ? 1 : 0;
  if (depth !== 8 || interlace || !ch || !w || !h || (type === 3 && !palette)) return null;
  let raw;
  try { raw = zlib.inflateSync(idat.length === 1 ? idat[0] : Buffer.concat(idat)); } catch { return null; }
  const stride = w * ch, rowBytes = stride + 1;
  if (raw.length < h * rowBytes) return null;
  const rgb = Buffer.allocUnsafe(w * h * 3);
  const trnsLen = trns ? trns.length : 0;

  // Unfilter in-place directly on the inflated buffer (zero per-row Buffer allocations).
  for (let y = 0; y < h; y++) {
    const base = y * rowBytes, f = raw[base], off = base + 1, prevOff = off - rowBytes;
    if (f === 1) {
      for (let i = ch; i < stride; i++) raw[off + i] = (raw[off + i] + raw[off + i - ch]) & 255;
    } else if (f === 2) {
      if (y > 0) for (let i = 0; i < stride; i++) raw[off + i] = (raw[off + i] + raw[prevOff + i]) & 255;
    } else if (f === 3) {
      if (y > 0) {
        for (let i = 0; i < ch; i++) raw[off + i] = (raw[off + i] + (raw[prevOff + i] >> 1)) & 255;
        for (let i = ch; i < stride; i++) raw[off + i] = (raw[off + i] + ((raw[off + i - ch] + raw[prevOff + i]) >> 1)) & 255;
      } else {
        for (let i = ch; i < stride; i++) raw[off + i] = (raw[off + i] + (raw[off + i - ch] >> 1)) & 255;
      }
    } else if (f === 4) {
      if (y > 0) {
        for (let i = 0; i < ch; i++) raw[off + i] = (raw[off + i] + raw[prevOff + i]) & 255;
        for (let i = ch; i < stride; i++) {
          const a = raw[off + i - ch], b = raw[prevOff + i], c = raw[prevOff + i - ch];
          const p = a + b - c, pa = p >= a ? p - a : a - p, pb = p >= b ? p - b : b - p, pc = p >= c ? p - c : c - p;
          raw[off + i] = (raw[off + i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
        }
      } else {
        for (let i = ch; i < stride; i++) raw[off + i] = (raw[off + i] + raw[off + i - ch]) & 255;
      }
    }

    // Hoisted per-color-type inner loop: every pixel lands as RGB over white.
    let o = y * w * 3;
    if (type === 6) {
      for (let p = off, end = off + stride; p < end; p += 4, o += 3) {
        const al = raw[p + 3];
        if (al === 255) { rgb[o] = raw[p]; rgb[o + 1] = raw[p + 1]; rgb[o + 2] = raw[p + 2]; }
        else if (al === 0) { rgb[o] = 255; rgb[o + 1] = 255; rgb[o + 2] = 255; }
        else { const t = al / 255, inv = 255 * (1 - t); rgb[o] = raw[p] * t + inv; rgb[o + 1] = raw[p + 1] * t + inv; rgb[o + 2] = raw[p + 2] * t + inv; }
      }
    } else if (type === 2) {
      raw.copy(rgb, o, off, off + stride);
    } else if (type === 0) {
      for (let p = off, end = off + stride; p < end; p++, o += 3) { const v = raw[p]; rgb[o] = v; rgb[o + 1] = v; rgb[o + 2] = v; }
    } else if (type === 4) {
      for (let p = off, end = off + stride; p < end; p += 2, o += 3) {
        const v = raw[p], al = raw[p + 1];
        const out = al === 255 ? v : v * (al / 255) + 255 * (1 - al / 255);
        rgb[o] = out; rgb[o + 1] = out; rgb[o + 2] = out;
      }
    } else {
      for (let p = off, end = off + stride; p < end; p++, o += 3) {
        const k = raw[p], pk = k * 3, al = k < trnsLen ? trns[k] : 255;
        if (al === 255) { rgb[o] = palette[pk]; rgb[o + 1] = palette[pk + 1]; rgb[o + 2] = palette[pk + 2]; }
        else { const t = al / 255, inv = 255 * (1 - t); rgb[o] = palette[pk] * t + inv; rgb[o + 1] = palette[pk + 1] * t + inv; rgb[o + 2] = palette[pk + 2] * t + inv; }
      }
    }
  }
  return { width: w, height: h, rgb };
}

// The smallest valid PNG writer, for tests and fixtures: RGB rows, filter 0.
function encodePng(width, height, rgb) {
  const crcTable = encodePng.t || (encodePng.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
  const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t, 'latin1'), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const stride = width * 3, raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { decodePng, encodePng };
