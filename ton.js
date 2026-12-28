// Der Originalton, vom Scrollen gesteuert (120 BPM, 2 s = 1 Takt).
// Jede Szene startet ihren Abschnitt genau auf dem Schlag. Bleibt man stehen, läuft der letzte Takt
// als Schleife weiter und wird nach einer Weile gedämpft, bis wieder gescrollt wird.
const ABSCHNITTE = [ // [Beginn, Schleife von, Schleife bis]
  [0, 0, 2], [2, 2, 4], [4, 4, 6], [8, 10, 12], [13, 12, 14], [14, 16, 18], [19, 18, 20], [20, 22, 24], [24, 24, 25], [25, 25, 26], [26, 26, 27], [27, 27, 28],
  [28, 29, 31], [31, 31, 32], [32, 33, 35], [35, 36, 38], [38, 40, 42], [42, 42, 44], [44, 44, 45], [46, 48, 50], [50, 50, 52], [52, 52, 54], [54, 54, 55], [56, 57, 59], [60, 0, 0]];
const Ton = {
  ctx: null, puffer: null, an: false, jetzt: null, teil: -1, zuletzt: 0, sprung: 0,
  async start() {
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) { }
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 20000; this.filter.Q.value = .4;
      this.laut = c.createGain(); this.laut.gain.value = 0; this.filter.connect(this.laut); this.laut.connect(c.destination);
    }
    this.an = true; await this.ctx.resume();
    if (!this.puffer) {
      this.laden = this.laden || fetch('ton.mp3').then(a => { if (!a.ok) throw Error(a.status); return a.arrayBuffer() }).then(b => new Promise((ok, nein) => this.ctx.decodeAudioData(b, ok, nein)));
      try { this.puffer = await this.laden } catch (e) { this.laden = null; this.an = false; throw e }
    }
    this.teil = -1;
  },
  aus() { this.an = false; this.stopp(); },
  stopp(z = .03) {
    if (!this.jetzt) return; const { s, g } = this.jetzt, n = this.ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + z); s.stop(n + z + .02); this.jetzt = null;
  },
  spiele(ab, von, bis) {
    this.stopp(); const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), n = c.currentTime + .005;
    s.buffer = this.puffer; g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(1, n + .008); s.connect(g); g.connect(this.filter);
    if (bis > von) { s.loop = true; s.loopStart = von; s.loopEnd = bis }
    s.start(n, Math.min(ab, this.puffer.duration - .01)); this.jetzt = { s, g, n, ab, von, bis };
  },
  // Position im Film, solange frei (ohne Schleife) gespielt wird
  uhr() { return this.jetzt ? this.jetzt.ab + Math.max(0, this.ctx.currentTime - this.jetzt.n - (this.ctx.outputLatency || 0) * .5) : null },
  welcher(t) { let i = 0; while (i < ABSCHNITTE.length - 1 && t >= ABSCHNITTE[i + 1][0]) i++; return i },
  // frei = Film läuft von selbst; sonst bestimmt das Scrollen den Abschnitt
  takt(t, bewegt, frei) {
    if (!this.an || !this.puffer) return; const c = this.ctx, n = c.currentTime;
    if (bewegt) this.zuletzt = n;
    if (frei) { if (!this.frei) { this.frei = true; this.spiele(t, 0, 0) } this.teil = this.welcher(t) }
    else {
      const i = this.welcher(t), [ab, von, bis] = ABSCHNITTE[i];
      if (this.frei) { this.frei = false; this.teil = -1; this.spiele(t, von, t > bis ? 0 : bis); if (t > bis && bis) this.spiele(von + ((t - von) % (bis - von)), von, bis); this.teil = i }
      else if (i !== this.teil && n - this.sprung > .16) { const rueck = i < this.teil || this.teil < 0; this.teil = i; this.sprung = n; this.spiele(rueck && bis ? Math.min(Math.max(t, ab), bis - .05) : ab, von, bis) }
    }
    const ruhe = frei ? 0 : Z.k((n - this.zuletzt - 2.5) / 2);
    this.filter.frequency.setTargetAtTime(20000 * Math.pow(650 / 20000, ruhe), n, ruhe ? .4 : .05);
    this.laut.gain.setTargetAtTime(Z.mix(.95, .42, ruhe), n, ruhe ? .5 : .04);
  }
};
