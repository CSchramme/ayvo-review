// Regie: Scrollposition -> Filmzeit (0–62 s) -> jede Szene zeichnet genau diesen Moment.
// Texte und Zahlen stehen in daten.json.
(async () => {
const $ = id => document.getElementById(id), DAUER = 62, TEMPO = .42;   // 1 Filmsekunde = 42 % Bildschirmhöhe
const bild = (n, s = 22, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;
$('losTon').innerHTML = bild('volume-2', 22, 2.4) + '<span style="all:unset">Mit Ton starten</span>'; $('kFilm').innerHTML = bild('play'); $('kTon').innerHTML = bild('volume-x'); $('kDaten').innerHTML = bild('pencil', 20);

let D = await fetch('daten.json', { cache: 'no-cache' }).then(r => r.json());
await Promise.race([Promise.all([document.fonts.load('870 100px Inter'), document.fonts.load('850 100px Inter')]), new Promise(r => setTimeout(r, 4000))]);

const welt = $('welt'), stage = $('stage'), bg = $('bg'), gl = $('gl'), film = $('film'), fx = film.getContext('2d');
let W, H, s, vw, vh, P;         // Bildschirm, Maßstab, Bühne in Einheiten, Hochformat
let wurf = null; try { wurf = baueWuerfel(gl, D) } catch (e) { console.warn('Kein WebGL', e) }
const GR = { blau: 'linear-gradient(168deg,#6ba3ff 0%,#5b9bff 38%,#4d8cfb 100%)', hell: '#f4f4f6', schwarz: '#000' };

/* ---------- Bausteine ---------- */
const el = (c, eltern, html = '') => { const e = document.createElement('div'); e.className = c; e.innerHTML = html; eltern.append(e); return e };
const mess = el('zeile', document.body); mess.style.cssText = 'position:fixed;visibility:hidden;font-size:1000px;left:0;top:0;contain:layout;pointer-events:none;width:max-content;height:0;overflow:hidden';
// Unterschneidung von Hand, weil jeder Buchstabe einzeln fliegt
const breiten = {}, breite = z => breiten[z] ??= (mess.textContent = z.replace(/ /g, '\u00a0'), mess.getBoundingClientRect().width / 1000), kern = (a, b) => a === ' ' || b === ' ' ? 0 : breite(a + b) - breite(a) - breite(b);
class Zeile {
  constructor(eltern, text, farbe, klein) { this.e = el('zeile' + (klein ? ' klein' : ''), eltern); this.klein = klein; this.e.style.color = farbe; this.set(text) }
  set(text) {
    if (text === this.text) return; this.text = text = String(text); this.e.textContent = ''; this.c = [...text].map(z => { const i = document.createElement('i'); i.textContent = z === ' ' ? '\u00a0' : z; this.e.append(i); return i });
    this.b = 0; const z = [...text]; this.c.forEach((c, i) => { const k = i ? kern(z[i - 1], z[i]) : 0; c.style.marginLeft = k ? k.toFixed(4) + 'em' : ''; this.b += k + breite(z[i]) }); if (this.klein) this.b += .022 * z.length; this.b = this.b || 1;
  }
  // x = linke Kante (oder Mitte/rechts), y = Grundlinie, g = Schriftgröße, alles in Bühneneinheiten
  pos(x, y, g, ank = 0, extra = '') { if (g !== this.g) { this.e.style.fontSize = g + 'px'; this.g = g } this.e.style.transform = `translate(${x - ank * this.b * g}px,${y - .864 * g}px)` + extra; return this }
  passt(breite, max = 1e9) { return Math.min(breite / this.b, max) }
  // Buchstaben steigen nacheinander auf und verschwinden nach oben
  auf(t, t0, t1 = 1e9, st = .022) { this.c.forEach((c, i) => { const p = Z.out((t - t0 - i * st) / .34), q = Z.in((t - t1 - i * .006) / .17); c.style.transform = p >= 1 && q <= 0 ? '' : `translateY(${(1 - p) * 118 - q * 112}%) rotate(${(1 - p) * 9}deg)` }); return this }
  sicht(a) { this.e.style.opacity = a; return this }
}
class Geist {
  constructor(eltern, froh) { this.e = el('geist' + (froh ? ' froh' : ''), eltern, '<img src="bilder/geist.webp" alt=""><b></b><b></b>'); this.b = this.e.querySelectorAll('b'); this.froh = froh }
  // x,y = Mitte unten, b = Breite; stauch = Verformung; blick = Augen seitlich
  pos(x, y, b, { stauch = 0, blick = 0, dreh = 0, zu = 0 } = {}) {
    const k = b / 640; this.e.style.transform = `translate(${x - 320}px,${y - 610}px) rotate(${dreh}deg) scale(${k * (1 + stauch * .5)},${k * (1 - stauch)})`;
    if (!this.froh) this.b.forEach(a => a.style.transform = `translateX(${blick * 34}px) scaleY(${1 - .9 * zu})`);
  }
}
class Geraet {
  constructor(eltern, src) { this.e = el('geraet', eltern, `<div><img src="bilder/${src}.webp" alt=""></div>`); this.i = this.e.querySelector('img') }
  pos(x, y, b, h, dreh, scroll = 0) { const e = this.e.style; e.width = b + 'px'; e.height = h + 'px'; e.transform = `translate(${x - b / 2}px,${y - h / 2}px) perspective(${b * 2.3}px) ${dreh}`; this.i.style.transform = `translateY(${-scroll * (b - 26) / 1280}px)` }
}
const blinz = u => { const q = u % 3.4; return q < .16 ? Math.sin(q / .16 * Math.PI) : 0 };

/* ---------- Filmbilder (TikToks und Hausbau) ---------- */
const FILM = { r: { n: 102, ab: 14 }, h: { n: 160, ab: 38 } }, lager = {}, fertig = new Map(); let laeuft = 0; const schlange = [];
// Je vier Bilder liegen als 2×2-Bogen in einer Datei
const name = (k, i) => k + String(i >> 2).padStart(2, '0');
function holen(n) { if (lager[n]) return; lager[n] = 1; schlange.push(n); pumpe() }
function pumpe() { while (laeuft < 5 && schlange.length) { const n = schlange.shift(); laeuft++; fetch('f/' + n + '.webp').then(r => { if (!r.ok) throw 0; return r.blob() }).then(b => { lager[n] = b }).catch(() => { lager[n] = 0 }).finally(() => { laeuft--; pumpe() }) } }
const deko = new Set();
function dekodiere(n) { if (fertig.has(n)) { const b = fertig.get(n); fertig.delete(n); fertig.set(n, b); return b } if (lager[n] instanceof Blob && !deko.has(n)) { deko.add(n); createImageBitmap(lager[n]).then(b => { deko.delete(n); fertig.set(n, b); while (fertig.size > 5) { const [k, v] = fertig.entries().next().value; fertig.delete(k); v.close && v.close() } neu = true }).catch(() => deko.delete(n)) } return null }
let letztes = '', neu = true;
function filmbild(k, t, richtung) {
  const f = FILM[k], i = Z.k(Math.floor((t - f.ab) * 20 + .001), 0, f.n - 1);
  let b = dekodiere(name(k, i)), da = i; for (const q of [4, 8]) { const j = i + q * richtung; if (j >= 0 && j < f.n) dekodiere(name(k, j)) }
  if (!b) for (let q = 1; q < 24 && !b; q++) for (const j of [i - q, i + q]) { const v = fertig.get(name(k, j)); if (v) { b = v; da = j; break } }
  if (!b) { if (letztes[0] !== k) { fx.clearRect(0, 0, film.width, film.height); letztes = '' } holen(name(k, i)); return }
  const schl = k + da + '_' + film.width + 'x' + film.height; if (schl === letztes) return; letztes = schl;
  const w = film.width, h = film.height, a = w / h, qx = (da & 1) * 1280, qy = (da >> 1 & 1) * 720; let bw, bh, x, y;
  if (!P) { const m = k === 'r' ? Math.min(Math.max(w / 1280, h / 720), w / 1280 * 1.15) : Math.max(w / 1280, h / 720); bw = 1280 * m; bh = 720 * m; x = w - bw; y = (h - bh) / 2; if (k === 'h' && a > 16 / 9) y = h - bh }
  else { const links = k === 'r' ? (t < 18 ? .44 : Z.mix(.44, .2, Z.io((t - 18) / .4))) : .29, breite = k === 'r' ? .56 : .70; bw = w / breite; bh = bw * 9 / 16; x = -links * bw; y = k === 'r' ? h * .40 : h - bh - h * .07 }
  fx.imageSmoothingQuality = 'high';
  if (k === 'r') { fx.fillStyle = '#000'; fx.fillRect(0, 0, w, h) }
  else { // Hintergrund nach oben und unten fortsetzen
    if (y > 0) fx.drawImage(b, qx + 2, qy + 2, 8, 2, 0, 0, w, y + 2);
    if (y + bh < h) fx.drawImage(b, qx + 2, qy + 714, 8, 2, 0, y + bh - 2, w, h - y - bh + 4);
  }
  fx.drawImage(b, qx, qy, 1280, 720, x, y, bw, bh);
  if (P && k === 'h') { const g = fx.createLinearGradient(0, y, 0, y + bh * .1), [r0, g0, b0] = farbeBei(b, qx, qy + 4); g.addColorStop(0, `rgb(${r0},${g0},${b0})`); g.addColorStop(1, `rgba(${r0},${g0},${b0},0)`); fx.fillStyle = g; fx.fillRect(0, y, w, bh * .1);
    // unten: Wiese weich auslaufen lassen
    const u = fx.createLinearGradient(0, y + bh * .93, 0, y + bh), [r1, g1, b1] = farbeBei(b, qx, qy + 710); u.addColorStop(0, `rgba(${r1},${g1},${b1},0)`); u.addColorStop(1, `rgb(${r1},${g1},${b1})`); fx.fillStyle = u; fx.fillRect(0, y + bh * .93, w, bh * .07 + 1); fx.fillStyle = `rgb(${r1},${g1},${b1})`; fx.fillRect(0, y + bh, w, h) }
}
const mini = document.createElement('canvas'); mini.width = mini.height = 1; const mx = mini.getContext('2d', { willReadFrequently: true });
function farbeBei(b, x, y) { mx.drawImage(b, x + 10, y, 4, 4, 0, 0, 1, 1); return mx.getImageData(0, 0, 1, 1).data }

/* ---------- Szenen ---------- */
let Sz = [];
function bauen() {
  welt.textContent = ''; Sz = []; const T = D.tagWort + ' ', K = D.kapitel;
  const szene = (von, bis, grund, ebene, f) => { const e = el('szene', welt); const z = f(e); Sz.push({ von, bis, grund, ebene, e, z }) };
  const lo = 'var(--tinte)', we = '#fff', bl = 'var(--blau)';
  // Titel oben, der erst groß in der Mitte steht und dann hochrutscht
  const titel = (zl, t, t0, mitte, oben, breite, dauer = .22) => { const p = Z.io((t - t0 - .06) / dauer), g = zl.passt(breite, P ? 560 : 500) * (1 + .012 * (t - t0)), y = Z.mix(mitte, oben, p); zl.pos(vw / 2, y + g * .727, g, .5) };
  // Bildunterschrift links unten in zwei Zeilen
  const unter = (a, b, t, t0, t1, g) => { g = Math.min(g, a.passt(vw * .84), b.passt(vw * .84)); const y = vh - (P ? 270 : 88); a.pos(P ? 76 : 96, y - g * 1.06, g).auf(t, t0, t1); b.pos(P ? 76 : 96, y, g).auf(t, t0 + .13, t1 + .03) };

  szene(0, 8, 'schwarz', 'gl', e => {
    const a = new Zeile(e, D.andereVor, we, 1), b = new Zeile(e, D.andereTage + ' ' + D.tageWort, we), c = new Zeile(e, D.wirVor, we, 1), d = new Zeile(e, D.wirTage + ' ' + D.tageWort, bl);
    return (t, u) => {
      wurf && wurf.intro(t, u); const x = P ? 76 : 96, o = P ? 330 : 190, k = P ? 104 : 118;
      const z = Math.round((wurf ? wurf.gezaehlt(t) : t < 3 ? 1 : 0) * (D.andereTage - D.wirTage) + D.wirTage);
      a.pos(x, o, Math.min(k, a.passt(vw * .8))).auf(t, -2, 3.42); b.set(z + ' ' + D.tageWort); b.pos(x - 4, o + (P ? 215 : 250), Math.min(P ? 222 : 300, 6.2 * (P ? 34 : 50))).sicht(t < 3.68 ? 1 : 0);
      c.pos(x, o, Math.min(k, c.passt(vw * .8))).auf(t, 3.95, 5.42).sicht(t > 3.9 ? 1 : 0);
      const p = Z.back((t - 3.68) / .4), weg = Z.in((t - 5.42) / .22), g = Math.min(d.passt(vw * (P ? .84 : .67)), P ? 262 : 356) * Z.mix(.82, 1, p) * (1 + .012 * Z.k(t - 4, 0, 2));
      d.pos(x - 6 - weg * vw * .8, o + (P ? 255 : 300), g).sicht(t > 3.68 && weg < 1 ? 1 : 0);
    }
  });
  szene(8, 13.04, 'blau', '', e => {
    const a = new Zeile(e, T + K[0].tag, lo), g = new Geist(e), b = new Zeile(e, K[0].zeile1, lo, 1), c = new Zeile(e, K[0].zeile2, we, 1);
    return (t, u) => {
      const p = Z.io((t - 9.8) / .25), gr = a.passt(vw * (P ? .86 : .765) * (1 + .013 * (t - 8)), 660), y = P ? vh * .3 : Z.mix(180, 66, p);
      a.pos(vw / 2 + (P ? 0 : 12), y + gr * .727 - (P ? 40 * p : 0), gr, .5);
      const f = Z.k((t - 8.02) / .2), l = t - 8.22, w = l > 0 ? Math.exp(-l * 6) * Math.sin(l * 22) * .17 : -.12 * f, boden = P ? vh * .3 + gr * .727 + 560 : 1024 + (vh - 1080) * .6, blick = Z.io((t - 10.7) / .15) * -.9 + Z.io((t - 11.35) / .15) * 1.9 - Z.io((t - 12) / .2);
      g.pos(vw / 2 + (P ? 0 : 4), Z.mix(-40, boden, Z.in(f)) + Math.sin((t + u) * 2.2) * 5 * Z.k(l), P ? 640 : 604, { stauch: w + .012 * Math.sin((t + u) * 2.2), blick, zu: Z.k(blinz(t + u + 1.5)), dreh: blick * 2 });
      const k = P ? 128 : 126, gb = Math.min(k, b.passt(vw * .8)), gc = Math.min(k, c.passt(vw * .8)), yb = vh - (P ? 330 : 86);
      b.pos(P ? 76 : 96, yb, gb).auf(t, 9.85); if (P) c.pos(vw - 76, yb + 150, gc, 1).auf(t, 11.86); else c.pos(vw - 100, yb, gc, 1).auf(t, 11.86);
    }
  });
  const flug = (von, a, b) => szene(von, von + .96, 'schwarz', 'gl', e => { const z = new Zeile(e, T + '00', we);
    return (t, u) => { const p = (t - von) / .96; wurf && wurf.reise(p, a, b, t, u); z.set(T + Math.round(Z.mix(K[a].tag, K[b].tag, Z.io((p - .12) / .48)))); z.pos(vw / 2, vh - (P ? 300 : 90), P ? 190 : 172, .5).sicht(Z.k((p - .08) * 12) * (1 - Z.k((p - .7) * 12))) } });
  flug(13.04, 0, 1);
  szene(14, 19.04, 'schwarz', 'film', e => {
    const a = new Zeile(e, T + K[1].tag, bl), b = new Zeile(e, K[1].zeile1, we, 1), c = new Zeile(e, K[1].zeile2, we, 1); let vor = 14;
    return t => {
      filmbild('r', t, t < vor ? -1 : 1); vor = t; const weg = Z.in((t - 17.9) / .22) * vw * .9, x = (P ? 76 : 92) - weg, m = P ? vh * .17 : 430 + (vh - 1080) / 2;
      a.pos(x, m, P ? a.passt(vw * .8, 300) : 224); const k = P ? 128 : 134; b.pos(x + 4, m + (P ? 165 : 172), Math.min(k, b.passt(vw * (P ? .8 : .36)))).auf(t, 15.62, 17.84); c.pos(x + 4, m + (P ? 300 : 314), Math.min(k, c.passt(vw * (P ? .8 : .36)))).auf(t, 15.8, 17.88);
    }
  });
  flug(19.04, 1, 2);
  // Seiten auf dem Gerät: Tag 11 (Shop) und Tag 20 (Website) scrollen, Tag 14 bekommt Besuch
  const seite = (von, bis, grund, farbe, i, src, ratio, scr, weg, f1, f2, dreh) => szene(von, bis, grund, '', e => {
    const a = new Zeile(e, T + K[i].tag, farbe), gst = i === 3 ? new Geist(e) : null, d = new Geraet(e, src), b = new Zeile(e, K[i].zeile1, f1, 1), c = new Zeile(e, K[i].zeile2, f2, 1);
    return (t, u) => {
      const q = t - von; titel(a, t, von, P ? vh * .36 : vh * .27, P ? vh * .1 : 66, vw * (P ? .86 : .9));
      const p = Z.k((q - .07) / .2), fe = q > .27 ? Math.exp(-(q - .27) * 7) * Math.sin((q - .27) * 20) * 16 : 0, breit = P ? (i === 3 ? 900 : 1060) : i === 3 ? 1060 : 1165, h = breit / ratio;
      let x = P ? vw / 2 + (i === 3 ? 0 : 78) : vw - breit / 2 + (i === 3 ? -52 : 2), y = P ? vh * .1 + 330 + h / 2 : Math.max(vh - h / 2 - (i === 3 ? 8 : 28), vh * .5 + 100); if (P) y = Math.max(y, vh * .47);
      const raus = Z.in((t - weg[0]) / .24); let dx = 0, dy = 0; if (weg[1] === 'x') dx = raus * vw * 1.1; else if (weg[1] === 'y') dy = -raus * vh * 1.3;
      d.pos(x + dx, y + Z.mix(vh * .75, 0, Z.out(p)) - fe + dy + Math.sin((t + u) * 1.3) * 4, breit, h, `rotateY(${dreh[0] + .5 * Math.sin(q * .9)}deg) rotateX(${dreh[1]}deg) rotateZ(${dreh[2]}deg)`, scr ? Z.io((t - scr[0]) / (scr[1] - scr[0])) * scr[2] : 0);
      if (gst) { const r = Z.k((t - 29.86) / .16), l = Z.k((t - 30.02) / .2); gst.pos(x + breit * .34, y - h / 2 + Z.mix(420, 20, Z.out(r)) + Z.io(l) * 190 + Math.sin((t + u) * 2) * 4, P ? 300 : 320, { stauch: -.1 * Math.sin(r * Math.PI), dreh: 7, zu: Z.k(blinz(t + u)) }); gst.e.style.opacity = t > 29.84 ? 1 : 0 }
      unter(b, c, t, von + (i === 3 ? .72 : i === 4 ? .7 : 1.68), i === 3 ? 1e9 : weg[0] - .05, P ? 128 : 132);
    }
  });
  seite(20, 24, 'hell', lo, 2, 'shop', 1.68, [21.95, 23.3, 680], [23.62, 'x'], lo, '#2f6fe8', [-13, 3, -1.8]);
  [[24, 'hell', D.farbe1, lo], [25, 'schwarz', D.farbe2, '#c0a176'], [26, 'blau', D.farbe3, we]].forEach(([von, gr, w, f], i) => szene(von, von + (i < 2 ? 1 : 1.04), gr, 'vorn', e => { const a = new Zeile(e, w, f);
    return (t, u) => { const g = a.passt(vw * (P ? .9 : .925) * (1 + .02 * (t - von)), P ? 520 : 640), oben = P ? vh * .2 : i ? 70 : 66; a.pos(vw / 2, oben + g * .727 + (1 - Z.out((t - von) / .18)) * -60, g, .5); wurf && wurf.produkt(t, u) } }));
  flug(27.04, 2, 3);
  seite(28, 31.04, 'blau', lo, 3, 'crea', 1.36, null, [99, ''], we, we, [9, 3, 1]);
  flug(31.04, 3, 4);
  seite(32, 35, 'schwarz', bl, 4, 'web', 1.6, [33.4, 34.25, 740], [34.62, 'y'], we, we, [-12, 3, -1.6]);
  szene(35, 38, 'blau', '', e => {
    const a = new Zeile(e, D.marktTitel, lo), farb = [['#ffa04d', '#e0671c'], ['#3dc173', '#15843f'], ['#5b9bff', '#2f6fe8'], ['#9a7bff', '#6a45dc'], ['#35c0c4', '#128089'], ['#ff72a8', '#dd3f7e']], ic = ['lightbulb', 'zap', 'thermometer', 'shield-check', 'palette', 'calendar'];
    const ks = D.apps.map((p, i) => { const k = el('app', e, `<div class="s" style="background:linear-gradient(150deg,${farb[i % 6][0]},${farb[i % 6][1]})">${bild(ic[i % 6], 50, 1.8)}</div><div><h3></h3><p></p><small></small></div><em></em>`); k.querySelector('h3').textContent = p.name; k.querySelector('p').textContent = p.text; k.querySelector('small').textContent = p.art; k.querySelector('em').textContent = p.knopf; return k });
    return (t, u) => {
      const g = a.passt(vw * .925 * (.985 + .005 * (t - 35)), 420); a.pos(vw / 2, (P ? vh * .16 : 150 + (vh - 1080) * .3) + g * .727, g, .5);
      ks.forEach((k, i) => {
        const t0 = 35.13 + i * .25, p = Z.k((t - t0) / .16), l = t - t0 - .12, f = l > 0 ? Math.exp(-l * 5) * Math.cos(l * 16) : 1, dir = i % 2 ? 1 : -1, sp = P ? 1 : 3;
        const x = P ? vw / 2 : vw / 2 + (i % 3 - 1) * 612, y = P ? vh * .30 + i * 236 + 100 : 655 + (vh - 1080) * .5 + Math.floor(i / 3) * 275, m = P ? 1.42 : 1; const yy = P ? vh * .27 + i * Math.min(300, vh * .62 / 6) + 120 : y;
        k.style.opacity = t > t0 ? 1 : 0; const gr = P ? Math.min(m, Math.min(300, vh * .62 / 6) / 224) : 1;
        k.style.transform = `translate(${x - 280 - dir * f * 60}px,${yy - 100 + (1 - Z.out(p)) * 320 + Math.sin((t + u) * 1.6 + i) * 4}px) perspective(1400px) rotateY(${dir * f * 26 + 5 * Math.sin((t + u) * .9 + i * 2)}deg) rotateZ(${dir * f * 9 * p}deg) scale(${gr})`;
      });
    }
  });
  szene(38, 46, 'schwarz', 'film', e => {
    const a = new Zeile(e, D.ideeVor, we, 1), b = new Zeile(e, D.idee1, we, 1), c = new Zeile(e, D.idee2, we, 1), d = new Zeile(e, D.licht1, we, 1), f = new Zeile(e, D.licht2, '#ffc887', 1); let vor = 38;
    return t => {
      filmbild('h', t, t < vor ? -1 : 1); vor = t; const x = P ? 76 : 96, m = P ? vh * .12 : 0, g = P ? 150 : 130, br = vw * (P ? .84 : .37), gg = Math.min(g, b.passt(br), c.passt(br));
      a.pos(x, P ? m : 252, Math.min(P ? 104 : 112, a.passt(br))).auf(t, 37.95, 43.3); b.pos(x, P ? m + 190 : 420, gg).auf(t, 38.88, 43.36); c.pos(x, P ? m + 345 : 550, gg).auf(t, 39.02, 43.4);
      const k = P ? 270 : 236, gk = Math.min(k, d.passt(br), f.passt(br)); d.pos(x, P ? m + 90 : 464, gk).auf(t, 43.6); f.pos(x, P ? m + 355 : 694, gk).auf(t, 43.84);
    }
  });
  szene(46, 52, 'schwarz', 'gl', e => {
    const a = new Zeile(e, '0', we), b = new Zeile(e, D.leuteWort, we, 1);
    return (t, u) => { wurf && wurf.leute(t, u); const n = wurf ? wurf.zahl(t) : D.leute; a.set(n); const g = P ? 330 : 306, x = P ? 70 : 92, y = P ? 400 : 300; a.pos(x, y, g); b.pos(P ? x + 8 : x + a.b * g + 48, P ? y + 150 : y, P ? 128 : 116).auf(t, 46.32) }
  });
  szene(52, 56, 'schwarz', 'gl', e => {
    const a = new Zeile(e, D.leute + ' ' + D.leuteWort, we, 1), b = new Zeile(e, D.leuteSatz, bl, 1), c = new Zeile(e, D.feldSatz, we, 1), d = new Zeile(e, D.feldDatum, bl, 1);
    return (t, u) => { wurf && wurf.draufsicht(t, u); const o = P ? vh * .17 : 330 + (vh - 1080) * .3, un = P ? vh * .80 : 880 + (vh - 1080) * .6;
      const p = Z.out((t - 52) / .25); a.pos(vw / 2, o, a.passt(vw * (P ? .86 : .72), 306) * Z.mix(1.12, 1, p), .5).auf(t, -9, 53.98); b.pos(vw / 2, un, b.passt(vw * (P ? .86 : .735), 130), .5).auf(t, 52.2, 53.8);
      c.pos(vw / 2, P ? vh * .15 : 206 + (vh - 1080) * .2, c.passt(vw * (P ? .86 : .585), 130), .5).auf(t, 54.04, 55.5, .01); d.pos(vw / 2, P ? vh * .84 : 954 + (vh - 1080) * .7, P ? 170 : 158, .5).auf(t, 54.66, 55.54) }
  });
  szene(56, 60, 'blau', '', e => {
    const a = new Zeile(e, D.jahr, lo), kl = [], AU = '<svg viewBox="0 0 76 34" fill="none" stroke="#0a0c12" stroke-width="9"><path d="M5 30a12.5 12.5 0 0 1 25 0M46 30a12.5 12.5 0 0 1 25 0"/></svg>', hint = el('', e), gru = el('gruss', e), gz = new Zeile(gru, D.gruss, we, 1);
    const n = Math.ceil(vw / 140) + 2; const reihen = P ? 5 : 2; for (let r = 0; r < reihen; r++) for (let i = 0; i < n; i++) { const k = el('klotz', hint, AU), z = Z.rnd(i * 9 + r * 31 + 3); k.style.background = z < .12 ? '#2f6fe8' : z < .25 ? '#eef0f5' : '#fff'; kl.push([k, r, i]) }
    const g = new Geist(e, true); hint.style.cssText = 'position:absolute;inset:0'; e.append(gru);
    return (t, u) => {
      const p = Z.io((t - 56.04) / .22), gr = a.passt(vw * (P ? .92 : .85) * (1 + .018 * (t - 56)), 780), oben = P ? vh * .34 : Z.mix(260, 256, p) + (vh - 1080) * .3; a.pos(vw / 2, oben + gr * .727, gr, .5);
      kl.forEach(([k, r, i]) => { const s0 = i * 12 + r * 77, t0 = 56.04 + .4 * Z.rnd(s0), f = Z.k((t - t0) / .24), l = t - t0 - .24, hup = l > 0 ? Math.sin(l * 10) * Math.exp(-l * 5) * 70 : 0, wogen = Math.max(0, Math.sin((t + u) * Math.PI * 2 + i * .5)) * 12 * Z.k((t - 57) * 2);
        const zx = (i - .5 + (r % 2 ? .5 : 0)) * 140 - 70, x = zx + (1 - Z.k((t - t0) / .55)) * (Z.rnd(s0 + 5) - .5) * 260, y = vh - (P ? 610 : 186) + r * 118; k.style.transform = `translate(${x}px,${Z.mix(vh + 160, y - 40 * Math.sin(f * Math.PI), Z.out(f)) - hup - wogen}px) rotate(${(1 - f) * (Z.rnd(s0 + 1) - .5) * 60}deg)` });
      const w = Z.k((t - 56.16) / .24), l = t - 56.4; g.pos(vw / 2 - 2, (P ? vh * .34 + gr * .727 + 330 : vh - 118) + Z.mix(520, 0, Z.out(w)) - Math.abs(Math.sin((t + u) * Math.PI)) * 26 * Z.k(l * 2), P ? 520 : 408, { stauch: l > 0 ? Math.exp(-l * 5) * Math.sin(l * 18) * .12 : -.1, dreh: Math.sin((t + u) * Math.PI) * 3 });
      const gg = Math.min(118, gz.passt(vw * .78)), b = gz.b * gg + 112, q = Z.back((t - 57.86) / .28); gz.pos(56, 32 + gg * .864, gg); gru.style.cssText = `width:${b}px;height:${gg + 66}px;opacity:${t > 57.86 ? 1 : 0};transform:translate(${vw / 2 - b / 2}px,${P ? vh * .2 : 42 + (vh - 1080) * .15}px) scale(${Z.mix(.4, 1, q)}) rotate(${(1 - q) * -6}deg)`;
    }
  });
  szene(60, 63, 'hell', '', e => {
    const g = new Geist(e), a = new Zeile(e, D.marke, lo), b = new Zeile(e, D.claim, lo, 1);
    return (t, u) => { const gr = a.passt(vw * (P ? .9 : .88), 660), oben = P ? vh * .46 : 466 + (vh - 1080) / 2; a.pos(vw / 2, oben + gr * .727, gr, .5); const p = Z.k((t - 60.2) / .2), br = P ? 380 : 400;
      g.pos(vw / 2 + (P ? -20 : -4), oben + Z.mix(320, -70, Z.out(p)) + Z.io((t - 60.5) / .35) * 102 + Math.sin((t + u) * 2) * 5, br, { stauch: -.08 * Math.sin(p * Math.PI) + .012 * Math.sin((t + u) * 2), zu: Z.k(blinz(t + u)), blick: .3 * Math.sin(u * .5) });
      b.pos(vw / 2, oben + gr * .727 + (P ? 130 : 96), Math.min(P ? 66 : 60, b.passt(vw * .86)), .5).auf(t, 60.4, 1e9, .012) }
  });
  // Lesefassung für Screenreader und Suche
  $('text').innerHTML = ''; [`${D.andereVor} ${D.andereTage} ${D.tageWort} ${D.wirVor} ${D.wirTage} ${D.tageWort}`, ...K.map(k => `${T}${k.tag}: ${k.zeile1} ${k.zeile2}`), `${D.marktTitel}: ${D.apps.map(a => a.name + ' – ' + a.text).join(' ')}`, `${D.ideeVor} ${D.idee1} ${D.idee2} ${D.licht1} ${D.licht2}`, `${D.leute} ${D.leuteWort} ${D.leuteSatz}`, `${D.feldSatz} ${D.feldDatum} ${D.jahr}. ${D.gruss}`, `${D.marke}. ${D.claim}`].forEach((z, i) => { const p = document.createElement(i ? 'p' : 'h1'); p.textContent = z; $('text').append(p) });
}

/* ---------- Größe ---------- */
let altB = 0, altH = 0;
function groesse(zwang) {
  const w = innerWidth, h = stage.offsetHeight; if (!zwang && w === altB && Math.abs(h - altH) < 2) return;
  const t = altB ? zeitScroll() : 0; altB = w; altH = h; W = w; H = h; P = W < H; s = P ? W / 1080 : Math.min(W / 1920, H / 1080); vw = W / s; vh = H / s;
  welt.style.width = vw + 'px'; welt.style.height = vh + 'px'; welt.style.transform = `scale(${s})`;
  const d = Math.min(devicePixelRatio || 1, 2); film.width = Math.min(W * d, 1920); film.height = film.width * H / W; letztes = '';
  wurf && wurf.groesse(W, H, d); $('lauf').style.height = DAUER * H * TEMPO + innerHeight + 'px'; bauen(); aktiv = null; if (!zwang && t) scrollTo(0, t * H * TEMPO); neu = true;
}
const zeitScroll = () => Z.k(scrollY / (altH * TEMPO), 0, DAUER);

/* ---------- Takt ---------- */
let T = 0, aktiv = null, frei = false, freiAb = 0, freiVon = 0, uhr = 0, still = 0, u = 0, letzteT = -1, erw = -1;
const wenig = matchMedia('(prefers-reduced-motion:reduce)').matches;
function zeichne(t) {
  let z = Sz.find(q => t >= q.von && t < q.bis) || Sz[Sz.length - 1];
  if (z !== aktiv) { if (aktiv) aktiv.e.style.display = 'none'; z.e.style.display = 'block'; aktiv = z; bg.style.background = GR[z.grund]; gl.style.display = z.ebene === 'gl' || z.ebene === 'vorn' ? 'block' : 'none'; film.style.display = z.ebene === 'film' ? 'block' : 'none'; gl.style.zIndex = z.ebene === 'vorn' ? 2 : 0; welt.style.zIndex = 1; letztes = '' }
  z.z(t, u);
}
function frame(ms) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (ms - uhr) / 1000 || 0); uhr = ms; if (document.hidden) return;
  let ziel;
  if (frei) {
    const k = Ton.an && Ton.frei ? Ton.uhr() : null; ziel = k ?? freiVon + (ms - freiAb) / 1000; if (k != null) { freiVon = k; freiAb = ms }
    if (ziel >= DAUER - .05) { ziel = DAUER; stoppen() } T = ziel; erw = Math.round(T * altH * TEMPO); scrollTo(0, erw);
  } else { ziel = zeitScroll(); const d = ziel - T; T = Math.abs(d) > 9 || wenig ? ziel : T + d * (1 - Math.exp(-dt * 11)); if (Math.abs(ziel - T) < .002) T = ziel }
  const bewegt = Math.abs(T - letzteT) > .0015; still = bewegt ? 0 : still + dt; if (!wenig && !frei) u += dt * Z.k(still * 3) ;
  Ton.takt(T, bewegt, frei);
  if (bewegt || neu || (!wenig && still < 90)) { neu = false; zeichne(T); $('balken').style.transform = `scaleX(${T / DAUER})` }
  letzteT = T; $('knoepfe').classList.toggle('ruhig', T > .4 && still < 1.2); if (T > 1.4) $('start').classList.add('weg');
}

/* ---------- Bedienung ---------- */
const zeigTon = () => { $('kTon').innerHTML = bild(Ton.an ? 'volume-2' : 'volume-x'); $('kTon').setAttribute('aria-label', Ton.an ? 'Ton ausschalten' : 'Ton einschalten') };
async function tonAn() { try { const p = Ton.start(); zeigTon(); await p } catch (e) { console.warn('Ton', e) } zeigTon() }
$('losTon').onclick = async () => { await tonAn(); $('losTon').lastChild.textContent = Ton.an ? 'Ton läuft' : 'Ton nicht verfügbar'; setTimeout(() => $('start').classList.add('weg'), 1800) };
$('kTon').onclick = () => { if (Ton.an) { Ton.aus(); Ton.frei = false; zeigTon() } else tonAn() };
function starten() { if (T >= DAUER - .3) { T = 0; scrollTo(0, 0) } frei = true; freiVon = T; freiAb = performance.now(); $('kFilm').innerHTML = bild('pause'); $('kFilm').setAttribute('aria-label', 'Anhalten'); $('start').classList.add('weg') }
function stoppen() { if (!frei) return; frei = false; $('kFilm').innerHTML = bild(T >= DAUER - .3 ? 'rotate-ccw' : 'play'); $('kFilm').setAttribute('aria-label', 'Von selbst abspielen') }
$('kFilm').onclick = () => frei ? stoppen() : starten();
for (const e of ['wheel', 'touchmove']) addEventListener(e, () => stoppen(), { passive: true });
addEventListener('keydown', e => { if (!$('daten').hidden || e.target.closest('input,button')) return; if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) stoppen() });
document.addEventListener('visibilitychange', () => { if (document.hidden) { stoppen(); Ton.ctx && Ton.ctx.suspend() } else if (Ton.an) Ton.ctx.resume() });
addEventListener('resize', () => groesse());

/* ---------- Daten ändern (nur für den Besitzer sichtbar, oder mit #daten in der Adresse) ---------- */
const NAMEN = { jahr: 'Neues Jahr', andereVor: 'Zeile davor', andereTage: 'Tage der anderen', wirVor: 'Zeile davor', wirTage: 'Unsere Tage', tageWort: 'Wort nach der Zahl', tagWort: 'Wort vor der Tagesnummer', tag: 'Tag Nr.', zeile1: 'Zeile 1', zeile2: 'Zeile 2', farbe1: 'Farbe 1', farbe2: 'Farbe 2', farbe3: 'Farbe 3', marktTitel: 'Überschrift', name: 'App', text: 'Text', art: 'Kategorie', knopf: 'Knopf', ideeVor: 'Zeile davor', idee1: 'Zeile 1', idee2: 'Zeile 2', licht1: 'Nacht, Zeile 1', licht2: 'Nacht, Zeile 2', leute: 'Anzahl Leute', leuteWort: 'Wort nach der Zahl', leuteSatz: 'Satz darunter', feldSatz: 'Satz zum letzten Feld', feldDatum: 'Datum', gruss: 'Gruß', marke: 'Name', claim: 'Claim' };
const GRUPPEN = [['Anfang', ['andereVor', 'andereTage', 'wirVor', 'wirTage', 'tageWort', 'tagWort']], ['Die Tage', ['kapitel']], ['Display-Farben', ['farbe1', 'farbe2', 'farbe3']], ['Marketplace', ['marktTitel', 'apps']], ['Bauplan', ['ideeVor', 'idee1', 'idee2', 'licht1', 'licht2']], ['Leute', ['leute', 'leuteWort', 'leuteSatz']], ['Neujahr und Schluss', ['feldSatz', 'feldDatum', 'jahr', 'gruss', 'marke', 'claim']]];
let kunst = null;
function editor() {
  stoppen(); const box = $('daten'); box.hidden = false; box.textContent = ''; const f = document.createElement('form'), neuD = JSON.parse(JSON.stringify(D)); f.innerHTML = '<h2>Daten ändern</h2><p>Zahlen steuern auch die Animation: So viele Würfel klappen um, leuchten und bekommen Augen.</p>';
  const feld = (o, k, id) => { const l = document.createElement('label'), i = document.createElement('input'); l.append(NAMEN[k] || k, i); i.id = 'd-' + id; i.value = o[k]; if (typeof o[k] === 'number') { i.type = 'number'; i.inputMode = 'numeric'; i.min = 1; i.max = k === 'jahr' ? 2100 : k === 'andereTage' ? 1500 : 3000 } i.oninput = () => { if (typeof o[k] === 'number') { const n = parseInt(i.value, 10); if (n > 0) o[k] = Z.k(n, +i.min, +i.max) } else o[k] = i.value }; return l };
  for (const [t, ks] of GRUPPEN) { const h = document.createElement('h3'); h.textContent = t; f.append(h); let r = el('r', f); for (const k of ks) { if (Array.isArray(neuD[k])) neuD[k].forEach((o, i) => { r = el('r', f); r.style.marginTop = '12px'; Object.keys(o).forEach(q => r.append(feld(o, q, k + i + q))) }); else r.append(feld(neuD, k, k)) } }
  const fu = document.createElement('footer'); fu.innerHTML = '<div id="meldung" role="status"></div><button type="submit" class="haupt">Speichern</button><button type="button" id="dKop">Als JSON kopieren</button><button type="button" id="dZu">Schließen</button>'; f.append(fu); box.append(f); box.scrollTop = 0;
  const sag = s => $('meldung').textContent = s, uebernehmen = () => { neuD.wirTage = Math.min(neuD.wirTage, neuD.andereTage); D = JSON.parse(JSON.stringify(neuD)); wurf && wurf.daten(D); bauen(); aktiv = null; neu = true };
  $('dZu').onclick = () => { box.hidden = true };
  $('dKop').onclick = () => { uebernehmen(); navigator.clipboard.writeText(JSON.stringify(D, null, 1)).then(() => sag('Kopiert. In daten.json einfügen.'), () => sag('Kopieren wurde vom Browser abgelehnt.')) };
  f.onsubmit = async e => { e.preventDefault(); uebernehmen(); if (!kunst) { sag('Hier in der Vorschau übernommen. Zum Speichern „Als JSON kopieren“ und in daten.json einfügen.'); return } sag('Speichert …');
    try { await kunst.publish({ 'daten.json': JSON.stringify(D, null, 1) + '\n' }); sag('Gespeichert. Alle sehen jetzt den neuen Stand.') } catch (x) { sag(x && x.code === 'conflict' ? 'Jemand hat gerade eine neuere Fassung gespeichert. Seite neu laden und noch einmal versuchen.' : 'Speichern geht hier gerade nicht. Kopiere die Daten als JSON, dann gehen sie nicht verloren.') } };
}
$('kDaten').onclick = editor; if (location.hash === '#daten') { $('kDaten').hidden = false; editor() }
if (window.claude && claude.use) (async () => { const [us, ar] = await Promise.all([claude.use('user'), claude.use('artifact')]); if (us && ar && await us.isOwner()) { kunst = ar; $('kDaten').hidden = false } })().catch(() => { });

/* ---------- Los ---------- */
history.scrollRestoration = 'manual'; groesse(true); if (!location.hash) scrollTo(0, 0); T = zeitScroll();
window.__film = t => { T = t; u = 0; zeichne(t) };                       // zum Prüfen einzelner Momente
if (!/[?&]pruefen/.test(location.search)) requestAnimationFrame(frame);
setTimeout(() => { wurf && wurf.vor(); aktiv = null; neu = true }, 300);
// Filmbilder im Hintergrund: erst grob, dann fein
for (const st of [16, 8, 4]) for (const k of ['r', 'h']) for (let i = 0; i < FILM[k].n; i += st) holen(name(k, i));
for (const n of ['shop', 'crea', 'web']) new Image().src = `bilder/${n}.webp`;
window.__bereit = () => Object.values(lager).filter(b => b instanceof Blob).length;
})();
