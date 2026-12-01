// Formant synthesiser: lets you literally hear an NPC's voice (sawtooth source -> two band-pass formants + breath noise).
(function (G) {
  const FORM = { pitchHz: p => 80 * Math.pow(5, p), f1Hz: f => 250 + f * 600, f2Hz: f => 700 + f * 2000 };   // pitch and vowel-formant ranges
  class VoiceSynth {
    constructor() {
      const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC();
      const c = this.ctx; this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
      this.osc = c.createOscillator(); this.osc.type = 'sawtooth'; this.osc.frequency.value = 150;
      this.f1 = c.createBiquadFilter(); this.f2 = c.createBiquadFilter();
      [this.f1, this.f2].forEach(f => { f.type = 'bandpass'; f.Q.value = 7; });
      this.g1 = c.createGain(); this.g2 = c.createGain(); this.g1.gain.value = 1; this.g2.gain.value = 0.7;
      this.osc.connect(this.f1); this.osc.connect(this.f2); this.f1.connect(this.g1); this.f2.connect(this.g2); this.g1.connect(this.master); this.g2.connect(this.master);
      const buf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = c.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500; this.ng = c.createGain(); this.ng.gain.value = 0;
      this.noise.connect(hp); hp.connect(this.ng); this.ng.connect(c.destination);
      this.osc.start(); this.noise.start();
    }
    set(v) {
      const t = this.ctx.currentTime, S = FORM;
      this.osc.frequency.setTargetAtTime(S.pitchHz(v.p), t, 0.03);
      this.f1.frequency.setTargetAtTime(S.f1Hz(v.f1), t, 0.03); this.f2.frequency.setTargetAtTime(S.f2Hz(v.f2), t, 0.03);
      this.master.gain.setTargetAtTime(v.v * v.v * 0.5 * (1 - v.b * 0.7), t, 0.03);
      this.ng.gain.setTargetAtTime(v.b * v.v * 0.25, t, 0.03);
    }
    silence() { const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(0, t, 0.05); this.ng.gain.setTargetAtTime(0, t, 0.05); }
    resume() { if (this.ctx.state === 'suspended') this.ctx.resume(); }
  }
  G.VoiceSynth = VoiceSynth;
})(window);
