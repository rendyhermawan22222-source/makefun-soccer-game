// Synthesised sound: no audio files, everything is WebAudio oscillators and
// filtered noise, so the game stays offline and self-contained.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let crowdGain = null;
  let crowdSource = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      // A looping crowd bed: brown-ish noise through a low-pass, kept quiet.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 2.2;
      }
      crowdSource = ctx.createBufferSource();
      crowdSource.buffer = buffer;
      crowdSource.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      crowdGain = ctx.createGain();
      crowdGain.gain.value = 0.0;
      crowdSource.connect(filter).connect(crowdGain).connect(ctx.destination);
      crowdSource.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted || !ensure()) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch { /* audio is decoration; never break the game */ }
  }

  function noiseBurst(dur, vol, freq) {
    if (muted || !ensure()) return;
    try {
      const len = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq || 900;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
    } catch { /* ignore */ }
  }

  return {
    unlock() { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); },
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    kick(power) { tone(140, 0.12, 'sine', 0.25 + power * 0.3, 55); noiseBurst(0.06, 0.12, 500); },
    whistle(long) {
      tone(2350, long ? 0.7 : 0.25, 'square', 0.08);
      tone(2450, long ? 0.7 : 0.25, 'square', 0.05);
    },
    goalCheer() {
      if (!ensure() || muted) return;
      noiseBurst(1.4, 0.5, 1100);
      tone(392, 0.5, 'sawtooth', 0.12, 523);
      tone(523, 0.6, 'sawtooth', 0.10, 659);
      if (crowdGain) {
        crowdGain.gain.cancelScheduledValues(ctx.currentTime);
        crowdGain.gain.setValueAtTime(0.16, ctx.currentTime);
        crowdGain.gain.linearRampToValueAtTime(0.03, ctx.currentTime + 2.5);
      }
    },
    click() { tone(660, 0.05, 'square', 0.06); },
    crowd(level) {
      if (!ensure() || muted) return;
      if (crowdGain) crowdGain.gain.value = level;
    },
    setCrowd(level) {
      if (!ensure()) return;
      if (crowdGain) crowdGain.gain.value = muted ? 0 : level;
    },
  };
}
