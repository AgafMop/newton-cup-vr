// Bowling sounds, synthesized (no files): the ball's rumble follows its speed, the pin crash scales with the
// pins that fell, a thud when a ball lands, a little fanfare on a strike.
export function createBowlSound() {
  let AC = null, rumble = null;
  const ac = () => {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
    if (AC.state === 'suspended') AC.resume().catch(() => {});
    return AC;
  };
  function noiseBuf(a, secs, brown = false) {
    const b = a.createBuffer(1, a.sampleRate * secs, a.sampleRate), ch = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < ch.length; i++) { const w = Math.random() * 2 - 1; ch[i] = brown ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w; }
    return b;
  }
  function burst({ when = 0, d = 0.12, f = 2500, q = 1.2, vol = 0.2, type = 'bandpass' } = {}) {
    const a = ac(); if (!a) return;
    const s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + when;
    s.buffer = noiseBuf(a, d + 0.05); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl).connect(g).connect(a.destination); s.start(t);
  }
  function tone(f, d, when = 0, vol = 0.1, type = 'triangle') {
    const a = ac(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when;
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + 0.05);
  }
  let air = null, sky = 'clear', awake = false;
  /** Rain on the windows, or a soft wind with the snow: quiet, and only after a gesture unlocked the sound. */
  function weather(kind = sky) {
    sky = kind; if (!awake) return;
    const a = ac(); if (!a) return;
    if (!air) {
      const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      s.buffer = noiseBuf(a, 4); s.loop = true; f.type = 'lowpass'; g.gain.value = 0; s.connect(f).connect(g).connect(a.destination); s.start(); air = { f, g };
    }
    air.f.frequency.setTargetAtTime(kind === 'rain' ? 1500 : 260, a.currentTime, 0.3);
    air.g.gain.setTargetAtTime({ rain: 0.028, snow: 0.03 }[kind] ?? 0, a.currentTime, 0.6);
  }
  return {
    unlock: () => { awake = true; weather(); return ac(); },
    weather,
    /** Continuous rolling rumble; level 0..1 (call every frame while rolling, 0 to stop). */
    roll(level) {
      const a = ac(); if (!a) return;
      if (!rumble) {
        const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
        s.buffer = noiseBuf(a, 3, true); s.loop = true; f.type = 'lowpass'; f.frequency.value = 180; g.gain.value = 0;
        s.connect(f).connect(g).connect(a.destination); s.start();
        rumble = { g, f };
      }
      rumble.g.gain.setTargetAtTime(level * 0.9, a.currentTime, 0.08);
      rumble.f.frequency.setTargetAtTime(120 + level * 260, a.currentTime, 0.1);
    },
    thud(strength = 1) { burst({ d: 0.25, f: 140, q: 0.7, vol: 0.5 * strength, type: 'lowpass' }); tone(70, 0.25, 0, 0.25 * strength, 'sine'); },
    crash(pins) {
      const n = Math.max(2, pins * 3);
      for (let i = 0; i < n; i++) burst({ when: Math.random() * 0.35, d: 0.06 + Math.random() * 0.1, f: 1800 + Math.random() * 2600, q: 2, vol: 0.12 + Math.random() * 0.12 });
      burst({ d: 0.4, f: 600, q: 0.6, vol: 0.12 + pins * 0.02 });
    },
    strike() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 0.25 + i * 0.12, 0.09)); burst({ when: 0.3, d: 1.6, f: 1500, q: 0.4, vol: 0.06 }); },
    click() { tone(900, 0.05, 0, 0.05); },
  };
}
