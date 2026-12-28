// 3D-Teil: Kalenderfeld, Leute-Feld und das drehende Display (three.js).
// Alles ist eine reine Funktion der Filmzeit t (Sekunden), die im festen Tempo läuft.
const Z = {
  k: (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  mix: (a, b, p) => a + (b - a) * p,
  out: x => 1 - Math.pow(1 - Z.k(x), 3),
  io: x => (x = Z.k(x), x * x * (3 - 2 * x)),
  in: x => Math.pow(Z.k(x), 3),
  back: x => { x = Z.k(x); const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) },
  rnd: i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) },
  // glatte Kurve durch Stützpunkte [[t, v, v, …], …] ohne Überschwingen
  spur(keys, t) {
    const n = keys.length;
    if (t <= keys[0][0]) return keys[0].slice(1);
    if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0; while (t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], s = (t - a[0]) / h, out = [];
    for (let c = 1; c < a.length; c++) {
      const d = (b[c] - a[c]) / h;
      const steig = (p, q, r) => { if (!p || !r) return 0; const d1 = (q[c] - p[c]) / (q[0] - p[0]), d2 = (r[c] - q[c]) / (r[0] - q[0]); return d1 * d2 <= 0 ? 0 : 2 * d1 * d2 / (d1 + d2) };
      const m0 = steig(keys[i - 1], a, b), m1 = steig(a, b, keys[i + 2]);
      const s2 = s * s, s3 = s2 * s;
      out.push(a[c] * (2 * s3 - 3 * s2 + 1) + h * m0 * (s3 - 2 * s2 + s) + b[c] * (3 * s2 - 2 * s3) + h * m1 * (s3 - s2));
    }
    return out;
  }
};

function baueWuerfel(canvas, D) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setClearColor(0, 0);
  const cam = new THREE.PerspectiveCamera(28.9, 16 / 9, .05, 400);
  let W = 1, H = 1, P = false;
  const hex = h => new THREE.Color().setHex(h, THREE.LinearSRGBColorSpace);
  const BLAU = hex(0x5b9bff), TIEF = hex(0x2f6fe8), WEISS = hex(0xffffff), FERN = hex(0x343b4b), NAH = hex(0x23272f);

  /* ---------- ein abgerundeter Würfel, tausendfach ---------- */
  function wuerfelGeo() {
    const R = .2, S = .44, N = 6, ring = [];
    for (let q = 0; q < 4; q++) for (let i = 0; i <= N; i++) {
      const a = (q + i / N) * Math.PI / 2, sx = [1, -1, -1, 1][q], sz = [1, 1, -1, -1][q];
      ring.push([sx * (S - R) + Math.cos(a) * R, sz * (S - R) + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
    }
    const prof = [[0, 0, 0], [0, .94, 0], [.012, .975, .5], [.035, 1, 1]], pos = [], nor = [], idx = [], L = ring.length;
    for (const [ein, y, ny] of prof) for (const [x, z, nx, nz] of ring) {
      pos.push(x - nx * ein, y, z - nz * ein); const k = Math.sqrt(1 - ny * ny); nor.push(nx * k, ny, nz * k);
    }
    for (let p = 0; p < prof.length - 1; p++) for (let i = 0; i < L; i++) {
      const j = (i + 1) % L, a = p * L + i, b = p * L + j, c = a + L, d = b + L; idx.push(a, c, b, b, c, d);
    }
    const o = pos.length / 3; pos.push(0, 1, 0); nor.push(0, 1, 0);
    for (let i = 0; i < L; i++) idx.push(o, 3 * L + (i + 1) % L, 3 * L + i);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx); return g;
  }
  const MAX = 3600;
  const aP = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aC = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const geo = wuerfelGeo(); geo.setAttribute('aP', aP); geo.setAttribute('aC', aC); geo.frustumCulled = false;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uNebel: { value: new THREE.Vector2(30, 90) }, uAuge: { value: 0 }, uCam: { value: new THREE.Vector3() }, uHell: { value: 1 } },
    vertexShader: `attribute vec4 aP;attribute vec3 aC;varying vec3 vC,vN,vW;varying vec2 vQ;varying float vY,vE;
      void main(){vec3 p=position;float h=aP.z;p.y=p.y<.5?0.:h+(p.y-1.);vQ=position.xz;vE=aP.w;vC=aC;vN=normal;vY=clamp(p.y/max(h,.2),0.,1.);if(h<.3)vY=mix(.55,1.,vY);
      p.xz+=aP.xy;vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `precision highp float;varying vec3 vC,vN,vW;varying vec2 vQ;varying float vY,vE;uniform vec2 uNebel;uniform float uAuge,uHell;uniform vec3 uCam;
      float kap(vec2 q,vec2 b){vec2 d=abs(q)-b+min(b.x,b.y);return length(max(d,0.))-min(b.x,b.y);}
      void main(){float oben=smoothstep(.35,.95,vN.y);float s=.74+.26*dot(normalize(vN.xz+1e-4),normalize(vec2(-.6,.8)));
      float g=mix(.16,.9,pow(vY,1.35))*s;vec3 c=vC*mix(g,1.,oben);
      if(vE>=0.&&vN.y>.9){float a=uAuge;vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*vQ;q.x=abs(q.x)-.118;q.y+=.06;
        float d=kap(q,vec2(.052,mix(.008,.125,vE)));float w=fwidth(d)+.002;c=mix(c,vec3(.035,.045,.07),(1.-smoothstep(-w,w,d))*mix(.55,1.,vE));}
      float f=smoothstep(uNebel.x,uNebel.y,distance(vW,uCam));c*=mix(1.,.38,f)*uHell;gl_FragColor=vec4(c,1.);}`
  });
  const feld = new THREE.Mesh(geo, mat); feld.frustumCulled = false;
  const szene = new THREE.Scene(); szene.add(feld);
  const setz = (i, x, z, h, auge, c, m = 1) => { const a = aP.array, b = aC.array; a[i * 4] = x; a[i * 4 + 1] = z; a[i * 4 + 2] = h; a[i * 4 + 3] = auge; b[i * 3] = c.r * m; b[i * 3 + 1] = c.g * m; b[i * 3 + 2] = c.b * m };
  const fertig = n => { geo.instanceCount = n; aP.needsUpdate = aC.needsUpdate = true };
  const tmp = new THREE.Color();

  /* ---------- Bilder auf den Würfeln (TAG 1, TAG 10, 2027 …) ---------- */
  const planGeo = new THREE.PlaneGeometry(.88, .88).rotateX(-Math.PI / 2);
  function karte(malen) {
    const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 8;
    const m = new THREE.Mesh(planGeo, new THREE.ShaderMaterial({ transparent: true, uniforms: { t: { value: tex }, a: { value: 1 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D t;uniform float a;varying vec2 v;void main(){gl_FragColor=texture2D(t,v);gl_FragColor.a*=a;}' }));
    m.male = f => { x.clearRect(0, 0, 1024, 1024); x.save(); x.beginPath(); x.roundRect(0, 0, 1024, 1024, 232); x.clip(); f(x); x.restore(); tex.needsUpdate = true };
    m.male(malen); m.visible = false; szene.add(m); return m;
  }
  const grund = (x, art) => {
    if (art === 'blau') { const g = x.createLinearGradient(250, 0, 750, 1024); g.addColorStop(0, '#6ba3ff'); g.addColorStop(1, '#4d8cfb'); x.fillStyle = g } else x.fillStyle = art;
    x.fillRect(0, 0, 1024, 1024);
  };
  const wort = (x, s, farbe, breite, y, m = 512) => {
    x.fillStyle = farbe; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; let g = 300;
    const f = () => { x.font = `850 ${g}px Inter, sans-serif`; try { x.letterSpacing = (-.055 * g) + 'px' } catch (e) { } }; f(); g *= breite / x.measureText(s).width; f(); x.fillText(s, m, y);
  };
  const ART = [['blau', '#0a0c12'], ['#000', '#5b9bff'], ['#f4f4f6', '#0a0c12'], ['blau', '#0a0c12'], ['#000', '#5b9bff']];
  let karten = [], karteJahr, E = {}, gemalt = {};
  // Nach dem Besuch zeigt der Würfel, was an dem Tag passiert ist
  const bilder = {}; for (const n of ['bilder/geist.webp', 'bilder/crea.webp', 'bilder/dev.webp', 'f/r24.webp']) { bilder[n] = new Image(); bilder[n].src = n }
  function erinnern(j) {
    if (gemalt[j]) return; const B = n => bilder[n].complete && bilder[n].naturalWidth ? bilder[n] : null, k = D.kapitel[j], t = D.tagWort + ' ' + k.tag; let b;
    if (j === 0 && (b = B('bilder/geist.webp'))) karten[0].male(x => { grund(x, 'blau'); wort(x, t, '#0a0c12', 830, 470); x.drawImage(b, 340, 420, 380, 362); x.fillStyle = '#0a0c12'; x.beginPath(); x.roundRect(471, 549, 37, 90, 19); x.roundRect(545, 548, 37, 90, 19); x.fill(); wort(x, k.zeile1, '#0a0c12', 330, 850, 240); wort(x, k.zeile2, '#fff', 370, 850, 760) });
    else if (j === 1 && (b = B('f/r24.webp'))) karten[1].male(x => { grund(x, '#000'); x.drawImage(b, 0, 0, 1280, 720, 0, 224, 1024, 576) });
    else if (j === 2 && (b = B('bilder/dev.webp'))) karten[2].male(x => { grund(x, 'blau'); wort(x, D.farbe3, '#fff', 880, 480); x.drawImage(b, 292, 400, 440, 440 * b.naturalHeight / b.naturalWidth) });
    else if (j === 3 && (b = B('bilder/crea.webp'))) karten[3].male(x => { grund(x, 'blau'); wort(x, t, '#0a0c12', 760, 440); x.fillStyle = '#000'; x.beginPath(); x.roundRect(430, 330, 560, 430, 26); x.fill(); x.drawImage(b, 440, 340, 540, 405); wort(x, k.zeile1, '#fff', 330, 700, 220); wort(x, k.zeile2, '#fff', 330, 780, 220) });
    else return; gemalt[j] = 1;
  }
  const zuruecksetzen = j => { if (!gemalt[j]) return; gemalt[j] = 0; const k = D.kapitel[j]; karten[j].male(x => { grund(x, ART[j][0]); wort(x, D.tagWort + ' ' + k.tag, ART[j][1], j === 1 ? 420 : 760, j === 1 ? 470 : 560, j === 1 ? 262 : 512) }) };

  function daten(neu) {
    D = neu;
    karten.forEach(m => { szene.remove(m); m.material.uniforms.t.value.dispose(); m.material.dispose() }); if (karteJahr) szene.remove(karteJahr);
    karten = D.kapitel.map((k, i) => karte(x => { grund(x, ART[i][0]); wort(x, D.tagWort + ' ' + k.tag, ART[i][1], i === 1 ? 420 : 760, i === 1 ? 470 : 560, i === 1 ? 262 : 512) }));
    gemalt = {};
    karteJahr = karte(x => { grund(x, 'blau'); wort(x, String(D.jahr), '#0a0c12', 830, 610) });
    // Kalender: das Jahr endet am 31.12., Zeilen = Wochentage (Montag oben)
    const N = Z.k(Math.round(D.andereTage), 1, 1500), eig = Z.k(Math.round(D.wirTage), 1, N);
    const letzte = (new Date(D.jahr - 1, 11, 31).getDay() + 6) % 7, erste = (((letzte - (N - 1)) % 7) + 7) % 7;
    const kEig = erste + N - eig, c0 = Math.floor(kEig / 7);
    E = { N, eig, erste, c0, spalten: Math.ceil((erste + N) / 7), ort: n => { const k = kEig + n - 1; return [Math.floor(k / 7) - c0, k % 7] } };
    E.leute = Z.k(Math.round(D.leute), 1, 3000);
  }
  daten(D);

  /* ---------- Kamera ---------- */
  // Im Hochformat wird der Blickwinkel so geweitet, dass das Motiv in die Breite passt.
  function kamera(x, y, z, gier, nick, roll = 0, { breit = .62, dx = 0, dy = 0 } = {}) {
    const ziel = Math.tan(28.9 / 2 * Math.PI / 180), a = W / H;
    const soll = a >= 16 / 9 ? ziel : ziel * Math.max(1, (16 / 9) * breit / a);
    cam.fov = 2 * Math.atan(soll) * 180 / Math.PI; cam.aspect = a; cam.near = .05; cam.far = 300;
    if (dx || dy) cam.setViewOffset(W, H, dx * W, dy * H, W, H); else cam.clearViewOffset();
    cam.position.set(x, y, z); cam.rotation.set(nick * Math.PI / 180, -gier * Math.PI / 180, roll * Math.PI / 180, 'YXZ');
    cam.updateProjectionMatrix(); mat.uniforms.uCam.value.copy(cam.position);
  }
  // Abstand, bei dem ein Würfelfeld den ganzen Bildschirm füllt
  const deckAbstand = () => .40 / (Math.tan(28.9 / 2 * Math.PI / 180) * Math.max(1, W / H)) / (W / H < 16 / 9 ? Math.max(1, (16 / 9) * .62 / (W / H)) : 1);

  /* ---------- Kalender ---------- */
  const H0 = .1, hBlau = n => .62 + .5 * Z.rnd(n * 3.1), hWeiss = (c, z, t) => .95 + .2 * Math.sin(c * .5 + t * 1.6 + z * .3) + .1 * (Z.rnd(c * 7 + z) - .5);
  // Anteil der fremden Tage, die noch stehen (2,05 s: alle, 3,7 s: keine)
  const gezaehlt = t => t < 2.05 ? 1 : Z.spur([[2.05, 1], [2.25, .97], [2.5, .865], [2.75, .71], [3, .541], [3.25, .36], [3.5, .18], [3.7, 0]], t)[0];
  function kalender(t, tau, besucht) {
    let i = 0; const nah = Z.k((t - 4.9) / 1); tmp.copy(FERN).lerp(NAH, t > 13 ? 1 : nah);
    const dunkel = tmp.clone();
    const g = E.N - E.eig;                       // so viele Tage fallen weg
    const fall = (1 - gezaehlt(t)) * (g + 22) - 14 * Z.k((2.25 - t) * 8);
    for (let c = 0; c < E.spalten; c++) for (let z = 0; z < 7; z++) {
      const tag = c * 7 + z - E.erste + 1, x = c - E.c0; let h = H0, f = dunkel, m = 1;
      if (tag >= 1 && tag <= E.N) {
        const eigen = tag > g;
        if (t < 3.95) {
          const weg = Z.io((fall - (tag + (Z.rnd(tag) - .5) * 26)) / 9);
          const hoch = hWeiss(c, z, t + tau) + .5 * Math.sin(Math.PI * Z.k((fall - tag + 16) / 20)) * (1 - weg);
          h = Z.mix(hoch, H0, eigen ? Z.io((t - 3.55) / .15) : weg); f = tmp.copy(WEISS).multiplyScalar(.93).lerp(dunkel, eigen ? Z.io((t - 3.55) / .15) : weg);
        }
        if (eigen && t >= 3.7) {
          const n = tag - g, p = Z.back((t - 3.75 - Z.rnd(n) * .2) / .35);
          h = Z.mix(H0, hBlau(n) + .035 * Math.sin((t + tau) * 2 + n * 1.7), p); f = BLAU;
          if (p < .3) f = tmp.copy(dunkel).lerp(BLAU, p / .3);
        }
      }
      setz(i++, x, z, Math.max(.05, h), -1, f, m);
    }
    fertig(i);
    karten.forEach((k, j) => { const [x, z] = E.ort(D.kapitel[j].tag); k.visible = j <= besucht; k.position.set(x, 0, z); const n = D.kapitel[j].tag; k.position.y = hBlau(n) + .035 * Math.sin((t + tau) * 2 + n * 1.7) + .004 });
    karteJahr.visible = false;
  }
  const fernBlick = [ // t, x, y, z, gier, nick (x zählt ab Spalte 0 des Jahres)
    [0, -11.6, 5.1, 13.6, 64, -5.6], [.6, -10.9, 4.8, 12.9, 64, -5.3], [1.4, -6.4, 3.6, 10.9, 63.4, -4.4], [2, -4.6, 3.16, 10.1, 63.1, -4], [3.2, -4.0, 3.05, 9.8, 64, -4.2], [4.5, -3.4, 2.99, 9.6, 64.8, -4.4]];
  function intro(t, tau) {
    const s = -E.c0; let k;
    if (t <= 4.5) { k = Z.spur(fernBlick, t); k[0] += s; k.push(0) }
    else {
      const w = fernBlick[5], [x1, z1] = E.ort(D.kapitel[0].tag), d = deckAbstand();
      k = Z.spur([[4.5, w[1] + s, w[2], w[3], 64.8, -4.4, 0], [4.85, w[1] + s + 1.5, 3.05, 9.6, 63.5, -5, 0], [5.12, Math.min(-15, (w[1] + s) * .35), 4.3, 10.3, 49, -12, 0], [5.36, -9, 5, 10.8, 34, -20, -1.2],
        [5.65, -6, 5.3, 11.1, 26, -25, -1.8], [6, -4, 5.46, 10.9, 18.9, -28, -2.4], [6.5, -1, 6.9, 10, 9, -42, -2], [6.75, -.5, 7.5, 8.6, 5.5, -48, -1], [7, .1, 8.9, 5.4, 3, -63, -.3], [7.25, -.09 + x1, 8.8, 2.7 + z1, 2, -70, 0], [7.5, x1, 6.6, z1 + .1, 0, -89, 0], [7.75, x1, 4.1, z1, 0, -90, 0], [7.88, x1, 2, z1, 0, -90, 0], [8, x1, hBlau(D.kapitel[0].tag) + d, z1, 0, -90, 0]], t);
    }
    const hoch = P ? { breit: t < 5 ? .5 : .6, dy: t < 5 ? -.1 : 0 } : {};
    kamera(...k, hoch); mat.uniforms.uNebel.value.set(28, 78); zuruecksetzen(0); kalender(t, tau, t > 7.05 ? 0 : -1);
    if (karten[0]) karten[0].material.uniforms.a.value = Z.k((t - 7.05) / .12);
    r.render(szene, cam);
  }
  // Rausziehen aus Tag a, rüberfliegen, eintauchen in Tag b. p läuft 0…1
  function reise(p, a, b, t, tau) {
    const [ax, az] = E.ort(D.kapitel[a].tag), [bx, bz] = E.ort(D.kapitel[b].tag), d = deckAbstand();
    const ha = hBlau(D.kapitel[a].tag), hb = hBlau(D.kapitel[b].tag), mx = Z.mix(ax, bx, .6) + .3, mz = (az + bz) / 2 + 5;
    kamera(...Z.spur([[0, ax, ha + d, az, 0, -90, 0], [.1, ax, ha + 2.6, az + .5, 0, -84, 0], [.24, ax + .1, 7.6, az + 3, -1, -70, -1], [.42, mx, 11.2, mz, -1.4, -60.5, -1.2], [.56, mx + .05, 11.3, mz + .35, -.6, -60, -.5], [.68, Z.mix(mx, bx, .7), 8, bz + 2.2, 0, -73, 0], [.78, bx, 4.2, bz + .25, 0, -87, 0], [.88, bx, hb + 1.5, bz, 0, -90, 0], [1, bx, hb + d, bz, 0, -90, 0]], p), { breit: .55 });
    mat.uniforms.uNebel.value.set(60, 120); kalender(t, tau, b); karten.forEach((k, j) => { k.material.uniforms.a.value = 1; j < b ? erinnern(j) : zuruecksetzen(j) }); r.render(szene, cam);
  }

  /* ---------- Leute ---------- */
  const LK0 = [[46, .084], [46.25, .119], [46.5, .157], [46.75, .197], [47, .238], [47.25, .281], [47.5, .322], [47.75, .368], [48, .411], [48.25, .457], [48.5, .5], [48.75, .547], [49, .595], [49.25, .641], [49.5, .686], [49.75, .735], [50, .784], [50.25, .83], [50.5, .878], [50.75, .927], [51, .978], [51.12, 1]];
  const LK = LK0.map(([t, v], i) => [i ? t + .1 : t, v]);
  const zahl = t => Math.round(Z.spur(LK, t)[0] * E.leute);
  const farbe = i => { const q = Z.rnd(i * 5.3 + 2); return q < .3 ? WEISS : q < .45 ? TIEF : BLAU };
  function person(j, i, x, z, n, t, tau, spalteVor) {
    const fern = FERN, a = n - i - Z.rnd(i * 3.3) * 5;           // Alter in „Personen“
    if (a <= 0) { setz(j, x, z, H0, 0, fern); return }
    const p = Z.k(a / 15), feder = Z.out(p * 2.4) * (1 + .85 * Math.sin(Math.PI * Z.k(p * 1.15)));
    const h = Z.mix(H0, (.62 + .28 * Z.rnd(i)) * feder + .05 * Math.sin((t + tau) * 2.4 + i), Z.k(p * 5));
    const zwinker = Math.sin((t + tau) * 1.1 + i * 2.7) > .985 ? .05 : 1;
    tmp.copy(fern).lerp(farbe(i), Z.k(p * 4)); setz(j, x, z, h, Z.k((p - .45) * 3) * zwinker, tmp);
  }
  function leute(t, tau) {
    const n = Z.spur(LK, t)[0] * (E.leute + 16), S = Math.ceil((E.leute + 1) / 7), voll = S * 7; let j = 0;
    karten.forEach(k => k.visible = false); karteJahr.visible = false;
    for (let i = 0; i < voll; i++) person(j++, i, Math.floor(i / 7), i % 7, n, t, tau);
    const extra = t < 48 ? 7 * 10 : 0; for (let i = 0; i < extra; i++) setz(j++, S + Math.floor(i / 7), i % 7, H0, 0, FERN);
    fertig(j);
    const front = n / 7, ende = S; let o = {};
    if (t < 48) { const q = (t - 46) / 2; kamera(front + Z.mix(-10.4, -8.4, q), 4.7, -6, 128, -21, 0, { breit: .7, dy: P ? -.16 : 0 }); mat.uniforms.uAuge.value = Math.PI; mat.uniforms.uNebel.value.set(16, 60) }
    else if (t < 50) { const q = (t - 48) / 2; kamera(front + 3.9 - q * .4, 3.7, -3.6, 242, -11, 0, { breit: .6, dy: P ? -.12 : 0 }); mat.uniforms.uAuge.value = Math.PI / 2 * 3; mat.uniforms.uNebel.value.set(16, 62) }
    else { const q = Z.out((t - 50) / 2); kamera(ende + Z.mix(6.6, 5.6, q), Z.mix(5.6, 6.2, q), Z.mix(2.6, 3.3, q), Z.mix(264, 261, q), Z.mix(-14, -15, q), 0, { breit: .6, dx: P ? 0 : -.1, dy: P ? -.12 : 0 }); mat.uniforms.uAuge.value = -Math.PI / 2; mat.uniforms.uNebel.value.set(24, 95) }
    r.render(szene, cam);
  }
  // Draufsicht: alle Felder, dann dunkel, dann das letzte Feld
  function draufsicht(t, tau) {
    const Rr = P ? 15 : 7, S = Math.ceil((E.leute + 1) / Rr), leer = S * Rr - E.leute - 1, zD = Math.floor(Rr * .6), ziel = (S - 1) * Rr + zD; let j = 0, i = 0;
    karten.forEach(k => k.visible = false);
    for (let q = 0; q < S * Rr; q++) {
      const x = Math.floor(q / Rr), z = q % Rr; if (q < leer) continue;
      if (q === ziel) { const an = Z.io((t - 54.5) / .25); tmp.copy(NAH).multiplyScalar(t < 54 ? .7 : 1).lerp(BLAU, an * (.42 + .06 * Math.sin((t + tau) * 5)) + .55 * Z.k((t - 55.48) / .12)); setz(j++, x, z, .16, -1, tmp); continue }
      const n = i++, aus = Z.io((t - 53.72 - Z.rnd(n * 1.9) * .28) / .1), zw = Math.sin((t + tau) * 1.1 + n * 2.7) > .97 ? .05 : 1;
      tmp.copy(farbe(n)).lerp(NAH, aus); setz(j++, x, z, Z.mix(.3 + .12 * Z.rnd(n), .16, aus), zw * (1 - aus), tmp);
    }
    fertig(j); mat.uniforms.uAuge.value = 0; mat.uniforms.uNebel.value.set(400, 900);
    const tanV = Math.tan(28.9 / 2 * Math.PI / 180), a = W / H, weite = a >= 16 / 9 ? 1 : (16 / 9) * .62 / a, wv = tanV * Math.max(1, weite);
    const weit = (S + (P ? 1.2 : 3.6)) / (2 * wv * a), cx = (S - 1) / 2, cz = (Rr - 1) / 2, nah = 8.25 / 2 / (tanV * 1.94 * .5) * .53 / Math.max(1, weite * .75), d = deckAbstand();
    const k = Z.spur([[52, cx, weit * 1.03, cz], [53.5, cx, weit, cz], [53.75, cx, weit * .98, cz], [53.95, cx * 1.03, weit * .9, cz], [54.15, Z.mix(cx, S - 1, .5), weit * .58, Z.mix(cz, zD, .4)], [54.4, Z.mix(cx, S - 1, .93), Z.mix(weit, nah, .82), zD], [54.65, S - 1, nah * 1.06, zD], [55.35, S - 1, nah * .97, zD], [55.6, S - 1, nah * .8, zD], [55.76, S - 1, 3.1, zD], [55.9, S - 1, 1.3, zD], [56, S - 1, .16 + d, zD]], t);
    kamera(k[0], k[1], k[2], 0, -90, 0);
    karteJahr.visible = t > 55.45; karteJahr.position.set(S - 1, .165, zD); karteJahr.material.uniforms.a.value = Z.k((t - 55.47) / .1); r.render(szene, cam);
  }

  /* ---------- Das Display in drei Farben ---------- */
  let pro;
  function produktBauen() {
    const s = new THREE.Scene(), g = new THREE.Group(); s.add(g);
    const m = new THREE.MeshStandardMaterial({ color: 0x4b4c52, roughness: .42, metalness: .15 });
    const eck = (w, h, rr) => { const p = new THREE.Shape(), x = w / 2, y = h / 2; p.moveTo(-x + rr, -y); p.lineTo(x - rr, -y); p.quadraticCurveTo(x, -y, x, -y + rr); p.lineTo(x, y - rr); p.quadraticCurveTo(x, y, x - rr, y); p.lineTo(-x + rr, y); p.quadraticCurveTo(-x, y, -x, y - rr); p.lineTo(-x, -y + rr); p.quadraticCurveTo(-x, -y, -x + rr, -y); return p };
    const korpus = new THREE.Mesh(new THREE.ExtrudeGeometry(eck(3.36, 2.5, .42), { depth: .22, bevelEnabled: true, bevelSize: .07, bevelThickness: .07, bevelSegments: 6, curveSegments: 20 }), m); korpus.position.z = -.22; g.add(korpus);
    const rand = new THREE.Mesh(new THREE.ExtrudeGeometry(eck(3.3, 2.44, .4), { depth: .02, bevelEnabled: true, bevelSize: .035, bevelThickness: .03, bevelSegments: 4, curveSegments: 20 }), m); rand.position.z = .055; g.add(rand);
    const tex = new THREE.TextureLoader().load('bilder/uip.webp', () => { pro.neu = true }); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const schirm = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 1.96), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); schirm.position.set(0, .1, .112); g.add(schirm);
    const led = new THREE.Mesh(new THREE.PlaneGeometry(.56, .035), new THREE.MeshBasicMaterial({ color: 0x5b9bff, toneMapped: false })); led.position.set(0, -1.09, .113); g.add(led);
    // Fuß: abgerundete Querschnitte, die nach unten breiter werden
    const stufen = [[-1.0, 2.0, .3, -.12, .1], [-1.3, 2.02, .3, -.1, .12], [-1.42, 2.08, .5, .0, .2], [-1.54, 2.24, .95, .2, .3], [-1.65, 2.5, 1.45, .36, .38], [-1.73, 2.72, 1.78, .43, .42], [-1.83, 2.8, 1.88, .45, .42], [-1.87, 2.72, 1.8, .45, .38]];
    const po = [], ix = [], NN = 12, L = 4 * (NN + 1);
    for (const [y, w, d, z0, rr] of stufen) for (let q = 0; q < 4; q++) for (let i = 0; i <= NN; i++) { const a = (q + i / NN) * Math.PI / 2; po.push([1, -1, -1, 1][q] * (w / 2 - rr) + Math.cos(a) * rr, y, z0 + [1, 1, -1, -1][q] * (d / 2 - rr) + Math.sin(a) * rr) }
    for (let k = 0; k < stufen.length - 1; k++) for (let i = 0; i < L; i++) { const j = (i + 1) % L, a = k * L + i, b = k * L + j; ix.push(a, b, a + L, b, b + L, a + L) }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(po, 3)); fg.setIndex(ix); fg.computeVertexNormals(); g.add(new THREE.Mesh(fg, m));
    s.add(new THREE.HemisphereLight(0xffffff, 0x777788, 1.5));
    const l1 = new THREE.DirectionalLight(0xffffff, 2.1); l1.position.set(-3, 6, 7); s.add(l1); const l2 = new THREE.DirectionalLight(0xbcd3ff, 1.3); l2.position.set(7, 2, 1); s.add(l2);
    // Studio-Spiegelung aus einem gemalten Panorama
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#fff'); gr.addColorStop(.45, '#b8bcc6'); gr.addColorStop(.55, '#6d7078'); gr.addColorStop(1, '#3c3e44'); x.fillStyle = gr; x.fillRect(0, 0, 256, 128); x.fillStyle = '#fff'; x.fillRect(30, 20, 40, 30); x.fillRect(150, 16, 70, 26);
    const et = new THREE.CanvasTexture(c); et.mapping = THREE.EquirectangularReflectionMapping; et.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromEquirectangular(et).texture; m.envMapIntensity = .55;
    pro = { s, g, m, neu: true };
  }
  function produkt(t, tau) {
    if (!pro) produktBauen();
    const f = t < 25 ? 0 : t < 26 ? 1 : 2, q = t - 24 - f, wach = Math.sin(tau * .8) * 1.2;
    pro.m.color.setHex([0x505157, 0xdcb68a, 0xffffff][f]); pro.m.metalness = [.35, .1, 0][f]; pro.m.roughness = [.38, .45, .5][f]; pro.m.envMapIntensity = [.6, .6, .85][f];
    pro.g.rotation.set([4, 5, 4][f] * Math.PI / 180, ([-23, 27, -17][f] + [4, -5, 5][f] * q + wach) * Math.PI / 180, 0);
    const auf = Z.mix(.88, 1, Z.back(q / .28)); pro.g.scale.setScalar(auf);
    const a = W / H; cam.fov = 24; cam.aspect = a; cam.clearViewOffset(); const dist = 14.3 * Math.max(1, P ? .56 / a : 1.3 / a);
    cam.position.set(0, dist * .2, dist * .98); cam.lookAt(0, P ? .25 : .55, 0); cam.updateProjectionMatrix(); r.render(pro.s, cam);
  }

  return {
    gezaehlt, intro, reise, leute, zahl, draufsicht, produkt, daten, get E() { return E },
    groesse(w, h, dpr) { W = w; H = h; P = w < h; r.setPixelRatio(Math.min(dpr, w * h > 1.6e6 ? 1.5 : 2)); r.setSize(w, h, false) },
    vor() { produktBauen(); produkt(24.1, 0) }
  };
}
