// Der Originalton. Solange er läuft, ist er die Uhr des Films: Bild und Ton bleiben genau zusammen.
const Ton = {
  ctx: null, puffer: null, an: true, jetzt: null,
  async start() {
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) { }
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.laut = c.createGain(); this.laut.gain.value = .95; this.laut.connect(c.destination);
    }
    this.an = true; const wach = this.ctx.resume();
    if (!this.puffer) {
      this.laden = this.laden || fetch('ton.mp3').then(a => { if (!a.ok) throw Error(a.status); return a.arrayBuffer() }).then(b => new Promise((ok, nein) => this.ctx.decodeAudioData(b, ok, nein)));
      try { this.puffer = await this.laden } catch (e) { this.laden = null; this.an = false; throw e }
    }
    await wach;
  },
  aus() { this.an = false; this.stopp() },
  stopp(z = .04) {
    if (!this.jetzt) return; const { s, g } = this.jetzt, n = this.ctx.currentTime;
    g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + z); s.stop(n + z + .02); this.jetzt = null;
  },
  spiele(ab) {
    this.stopp(); const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), n = c.currentTime + .005;
    s.buffer = this.puffer; g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(1, n + .008); s.connect(g); g.connect(this.laut);
    s.start(n, Math.min(ab, this.puffer.duration - .01)); this.jetzt = { s, g, n, ab };
  },
  bereit() { return this.an && this.puffer && this.ctx.state === 'running' },
  uhr() { return this.jetzt.ab + Math.max(0, this.ctx.currentTime - this.jetzt.n) }
};
