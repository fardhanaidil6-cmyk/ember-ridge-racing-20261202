// audio.js — all sound is synthesised with WebAudio, no audio files. One job:
// make speed audible (engine hum that rises with the revs) and make a drift
// or a scrape readable without looking (tyre noise), plus the countdown beeps.
//
// Nothing starts until the player presses a key or clicks (browsers require a
// gesture); M toggles mute. If WebAudio is unavailable the game is silent
// and still fully playable.

export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidGain = null;
  let skidSrc = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 900;
      engineOsc.connect(low);
      engineOsc2.connect(low);
      low.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Tyre noise: a looped white-noise buffer through a bandpass.
      const len = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buffer;
      skidSrc.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1100;
      band.Q.value = 0.8;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(band);
      band.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, when, dur = 0.12) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + dur + 0.05);
  }

  return {
    /** Call on the first user gesture; safe to call repeatedly. */
    unlock() { if (ensure() && ctx && ctx.state === 'suspended') void ctx.resume(); },
    /** Engine note follows speed (0..1) and throttle. */
    setEngine(speed01, throttle) {
      if (!ctx || muted) { if (engineGain) engineGain.gain.value = 0; return; }
      const f = 55 + speed01 * 165 + throttle * 12;
      engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(f * 1.5, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(0.045 + speed01 * 0.05, ctx.currentTime, 0.08);
    },
    /** Tyre scrape while drifting or off-track. */
    setSkid(on) {
      if (!ctx || !skidGain) return;
      skidGain.gain.setTargetAtTime(on && !muted ? 0.06 : 0, ctx.currentTime, 0.05);
    },
    countdown(final) { beep(final ? 880 : 440, 0, final ? 0.35 : 0.12); },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    get muted() { return muted; },
  };
}
