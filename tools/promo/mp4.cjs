// Writes an MP4 file from encoded H.264 frames and, if there is sound, AAC packets.
// Every sample is its own chunk, and the index comes first, so browsers can start at once.
const u32 = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
const u16 = (...n) => { const b = Buffer.alloc(n.length * 2); n.forEach((x, i) => b.writeUInt16BE(x & 0xffff, i * 2)); return b; };
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]); };
const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const SCALE = 1000; // movie time: milliseconds

function track({ id, kind, timescale, step, samples, offsets, entry, width = 0, height = 0 }) {
  const n = samples.length;
  const ms = Math.round((n * step * SCALE) / timescale);
  const sound = kind === 'soun';
  const keys = samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
  return box('trak',
    full('tkhd', 3, u32(0, 0, id, 0, ms, 0, 0), u16(0, 0, sound ? 0x100 : 0, 0), MATRIX, u32(width * 65536, height * 65536)),
    box('mdia',
      full('mdhd', 0, u32(0, 0, timescale, n * step), u16(0x55c4, 0)),
      full('hdlr', 0, u32(0), Buffer.from(kind, 'latin1'), u32(0, 0, 0), Buffer.from('\0')),
      box('minf',
        sound ? full('smhd', 0, u32(0)) : full('vmhd', 1, u32(0, 0)),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box('stbl',
          full('stsd', 0, u32(1), entry),
          full('stts', 0, u32(1, n, step)),
          ...(sound ? [] : [full('stss', 0, u32(keys.length, ...keys))]),
          full('stsc', 0, u32(1, 1, 1, 1)),
          full('stsz', 0, u32(0, n, ...samples.map((s) => s.data.length))),
          full('stco', 0, u32(n, ...offsets))))));
}

const avc1 = (width, height, config) => box('avc1', u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 0xffff), box('avcC', config));
function mp4a({ rate, channels, bitrate, config }) {
  const tag = (t, ...parts) => { const b = Buffer.concat(parts); return Buffer.concat([Buffer.from([t, b.length]), b]); };
  const es = tag(3, u16(2), Buffer.from([0]),
    tag(4, Buffer.from([0x40, 0x15, 0, 0, 0]), u32(bitrate, bitrate), tag(5, config)),
    tag(6, Buffer.from([2])));
  return box('mp4a', u32(0), u16(0, 1), u32(0, 0), u16(channels, 16, 0, 0), u32(rate * 65536), full('esds', 0, es));
}

function mp4({ width, height, fps, video, audio }) {
  const bin = (s) => ({ ...s, data: Buffer.from(s.data, 'base64') });
  const v = video.samples.map(bin);
  const a = (audio?.samples || []).map(bin);
  // In playing order, sound and picture mixed.
  const order = [...v.map((s, i) => ({ s, at: i / fps })), ...a.map((s, i) => ({ s, at: (i * 1024) / audio.rate }))].sort((x, y) => x.at - y.at);
  const ftyp = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomiso2avc1mp41'));
  const ms = Math.round((v.length * SCALE) / fps);
  const index = (start) => {
    const where = new Map();
    let at = start;
    for (const { s } of order) { where.set(s, at); at += s.data.length; }
    return box('moov',
      full('mvhd', 0, u32(0, 0, SCALE, ms, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, 3)),
      track({ id: 1, kind: 'vide', timescale: fps * 1000, step: 1000, samples: v, offsets: v.map((s) => where.get(s)), width, height, entry: avc1(width, height, Buffer.from(video.config, 'base64')) }),
      ...(a.length ? [track({ id: 2, kind: 'soun', timescale: audio.rate, step: 1024, samples: a, offsets: a.map((s) => where.get(s)), entry: mp4a({ ...audio, config: Buffer.from(audio.config, 'base64') }) })] : []));
  };
  const size = index(0).length; // the same whatever the offsets are
  return Buffer.concat([ftyp, index(ftyp.length + size + 8), box('mdat', ...order.map((o) => o.s.data))]);
}
module.exports = { mp4 };
