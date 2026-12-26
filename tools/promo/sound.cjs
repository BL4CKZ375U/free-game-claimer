// The soundtrack, made in code: an own tune (no samples, no licences) and the effects for the
// scene's events. Runs in the page: OfflineAudioContext makes it, AudioEncoder turns it into AAC.
async function soundtrack({ duration, events, calm }) {
  const rate = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -14; master.ratio.value = 5;
  const end = ctx.createGain(); end.gain.setValueAtTime(0.9, 0); end.gain.setValueAtTime(0.9, duration - 1.6); end.gain.linearRampToValueAtTime(0, duration - 0.05);
  master.connect(end).connect(ctx.destination);
  const music = ctx.createGain(); music.gain.value = calm ? 0.34 : 0.6; music.connect(master);
  const fx = ctx.createGain(); fx.gain.value = calm ? 0.45 : 0.75; fx.connect(master);
  // A short room for the plucks and bells.
  const room = ctx.createConvolver(); const ir = ctx.createBuffer(2, rate * 1.4, rate);
  let seed = 7; const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
  for (const c of [0, 1]) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = noise() * (1 - i / d.length) ** 3.2; }
  room.buffer = ir; const wet = ctx.createGain(); wet.gain.value = 0.22; room.connect(wet).connect(master);
  const hiss = ctx.createBuffer(1, rate, rate); { const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = noise(); }

  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const note = (type, f, t, len, vol, to, { attack = 0.005, cut, echo } = {}) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    let last = o; if (cut) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(cut / 4, t + len); o.connect(l); last = l; }
    last.connect(g).connect(to); if (echo) g.connect(room);
    o.start(t); o.stop(t + len + 0.02); return o;
  };
  const wind = (t, len, from, too, vol, to, type = 'bandpass') => {
    const s = ctx.createBufferSource(); s.buffer = hiss; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = 0.9;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(too, t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(vol, t + len * 0.45); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(f).connect(g).connect(to); s.start(t); s.stop(t + len);
  };
  const kick = (t, v = 0.9) => { const o = note('sine', 150, t, 0.32, v, music); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); };

  // 120 bpm in C: C G Am F, two seconds a chord. Calm at first, full once the magpie lands (6.5 s).
  const chords = [[60, 64, 67], [55, 62, 67, 71], [57, 60, 64, 69], [53, 60, 65, 69]];
  const DROP = calm ? Infinity : 6.5; const LAST = 21.7; // calm (the guide): no drums
  for (let bar = 0, t = 0.5; t < duration - 0.5; bar++, t += 2) {
    const c = chords[bar % 4]; const loud = t >= DROP - 0.01;
    for (const m of c) for (const d of [-4, 4]) { const o = note('sawtooth', hz(m), t, 2.3, loud ? 0.05 : 0.035, music, { attack: 0.25, cut: loud ? 2200 : 900 }); o.detune.value = d; }
    note('triangle', hz(c[0] - 24), t, 1.9, 0.32, music);
    for (let s = 0; s < 8; s++) {
      const at = t + s * 0.25; if (!loud && s % 2) continue;
      note('triangle', hz(c[(s * 2 + (s > 3 ? 1 : 0)) % c.length] + 12 + (s % 3 === 2 ? 12 : 0)), at, 0.45, loud ? 0.17 : 0.1, music, { echo: true });
    }
    if (loud && t < LAST) for (let b = 0; b < 4; b++) {
      kick(t + b * 0.5); wind(t + b * 0.5 + 0.25, 0.06, 9000, 7000, 0.12, music, 'highpass');
      if (b % 2) wind(t + b * 0.5, 0.14, 2400, 1500, 0.3, music);
    }
  }
  const FX = {
    pop: (t) => { const o = note('sine', 420, t, 0.12, 0.4, fx); o.frequency.exponentialRampToValueAtTime(980, t + 0.07); },
    down: (t) => { const o = note('triangle', 520, t, 1, 0.22, fx, { echo: true }); o.frequency.exponentialRampToValueAtTime(130, t + 0.95); },
    whoosh: (t) => wind(t, 0.65, 350, 3800, 0.55, fx),
    hit: (t) => { const o = note('sine', 120, t, 0.9, 0.9, fx); o.frequency.exponentialRampToValueAtTime(34, t + 0.5); wind(t, 0.9, 7000, 900, 0.22, fx, 'highpass'); [72, 76, 79, 84].forEach((m, i) => note('sine', hz(m + 12), t + i * 0.06, 1.3, 0.12, fx, { echo: true })); },
    click: (t) => { note('square', 1900, t, 0.03, 0.2, fx); note('square', 1200, t + 0.07, 0.03, 0.12, fx); },
    ding: (t, i) => { const m = 84 + [0, 2, 4, 7, 9, 12][i % 6]; note('sine', hz(m), t, 0.7, 0.24, fx, { echo: true }); note('sine', hz(m + 12), t, 0.35, 0.08, fx, { echo: true }); },
  };
  let dings = 0;
  for (const [name, t] of events) FX[name](t, name === 'ding' ? dings++ : 0);

  const buf = await ctx.startRendering();
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
  const samples = []; let config; const bitrate = 160000;
  const enc = new AudioEncoder({
    output: (c, meta) => { if (meta?.decoderConfig?.description) config = b64(new Uint8Array(meta.decoderConfig.description)); const u = new Uint8Array(c.byteLength); c.copyTo(u); samples.push({ data: b64(u) }); },
    error: (e) => { throw e; },
  });
  enc.configure({ codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate });
  let peak = 0;
  for (let at = 0; at < buf.length; at += 1024) {
    const n = Math.min(1024, buf.length - at); const d = new Float32Array(2048);
    for (const c of [0, 1]) { const ch = buf.getChannelData(c).subarray(at, at + n); d.set(ch, c * 1024); for (const x of ch) peak = Math.max(peak, Math.abs(x)); }
    const a = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: 1024, numberOfChannels: 2, timestamp: Math.round((at * 1e6) / rate), data: d });
    enc.encode(a); a.close();
  }
  await enc.flush();
  return { samples, config, rate, channels: 2, bitrate, peak };
}
module.exports = { soundtrack };
