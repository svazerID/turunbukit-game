(() => {
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const V = window.__T.Vector3;
  const visual = window.__visual;

  const renderer = visual.renderer;
  const camera = visual.camera;

  let route, tricks = [], total = 0;
  const S_CUT = 324.6;

  // --- Sampel rute ---
  const ty = { pos: new V(), tan: new V(), left: new V(), elev: 0, grade: 0, curve: 0, tag: '' };
  function sample(s, out = ty) {
    s = clamp(s, 0, total - 0.01);
    let lo = 0, hi = route.s.length - 1;
    while (lo < hi - 1) { const mid = lo + hi >> 1; if (route.s[mid] <= s) lo = mid; else hi = mid; }
    const i = lo, span = Math.max(0.001, route.s[i + 1] - route.s[i]);
    const a = clamp((s - route.s[i]) / span, 0, 1);
    const p0 = route.pts[i], p1 = route.pts[i + 1];
    const cut = p1[3] === 'cut';
    const x = cut ? p0[0] : lerp(p0[0], p1[0], a);
    const z = cut ? p0[1] : lerp(p0[1], p1[1], a);
    const y = cut ? p0[2] : lerp(p0[2], p1[2], a);
    out.pos.set(x, y, z); out.elev = y; out.tag = p0[3];
    // Batasi sampling ke segmen kontinu (jangan menyeberang cut Lombard -> Powell)
    let segA = i, segB = i;
    while (segA > 0 && route.pts[segA][3] !== 'cut') segA--;
    while (segB < route.pts.length - 1 && route.pts[segB + 1][3] !== 'cut') segB++;
    const f = Math.max(segA, i - 2), g = Math.min(segB, i + 3);
    const pf = route.pts[f], pg = route.pts[g];
    out.tan.set(pg[0] - pf[0], 0, pg[1] - pf[1]);
    if (out.tan.lengthSq() < 1e-9) out.tan.set(1, 0, 0);
    out.tan.normalize();
    out.left.set(out.tan.z, 0, -out.tan.x);
    const y0 = route.pts[Math.max(segA, i - 4)][2], y1 = route.pts[Math.min(segB, i + 5)][2];
    const ds = Math.max(1, route.s[Math.min(segB, i + 5)] - route.s[Math.max(segA, i - 4)]);
    out.grade = clamp((y0 - y1) / ds, -0.05, 0.42);
    const b = Math.max(segA, i - 6), w = Math.min(segB, i + 7);
    const v0 = new V(route.pts[i][0] - route.pts[b][0], route.pts[i][1] - route.pts[b][1], 0);
    const v1 = new V(route.pts[w][0] - route.pts[i][0], route.pts[w][1] - route.pts[i][1], 0);
    out.curve = (v0.lengthSq() > 1e-9 && v1.lengthSq() > 1e-9)
      ? Math.acos(clamp(v0.normalize().dot(v1.normalize()), -1, 1)) / 12 : 0;
    return out;
  }
  const at = (s, lat = 0, dy = 0) => {
    const p = sample(s);
    return new V(p.pos.x + p.left.x * lat, p.elev + dy, p.pos.z + p.left.z * lat);
  };
  const atYaw = (s) => { const p = sample(s); return Math.atan2(-p.tan.z, p.tan.x); };

  // --- State ---
  const C = {
    mode: 'loading', s: 0, v: 0, lat: 0, latVel: 0, airY: 0,
    prev: { s: 0, lat: 0, airY: 0 }, banked: 0, pending: 0, mult: 1,
    crashes: 0, time: 0, trickIdx: 0, activeTrick: null, trickT: 0, trickDur: 0,
    scrapeT: 0, cutDone: false, msgT: 0, ratingT: 0, camPos: new V(0, 100, 0),
    camLook: new V(), roll: 0, results: []
  };
  const input = { left: false, right: false, tuck: false, brake: false };
  const AIR = { leap: 0, ollie: 0.55, kickflip: 0.6, melon: 0.65, indy: 0.65,
    manual: 0, layback: 0, nosegrind: 0.5, boardslide: 0.52, wallride: 1.15, spin540: 1.7 };
  const DUR = { leap: 1.33, ollie: 1.2, kickflip: 1.2, melon: 1.33, indy: 1.33,
    manual: 1.5, layback: 1.5, nosegrind: 1.5, boardslide: 1.5, wallride: 1.5, spin540: 1.6 };
  let crashTimer = null;

  // --- Audio ---
  let audio = null, rollGain = null;
  function initAudio() {
    if (audio) return;
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      const len = audio.sampleRate * 2, buf = audio.createBuffer(1, len, audio.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const n = Math.random() * 2 - 1; last = (last + 0.02 * n) / 1.02; d[i] = last * 3.2; }
      const src = audio.createBufferSource(); src.buffer = buf; src.loop = true;
      const lp = audio.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
      rollGain = audio.createGain(); rollGain.gain.value = 0;
      src.connect(lp).connect(rollGain).connect(audio.destination);
      src.start();
    } catch (e) { audio = null; }
  }
  function sfx(kind) {
    if (!audio) return;
    const t = audio.currentTime, osc = audio.createOscillator(), g = audio.createGain();
    osc.connect(g).connect(audio.destination);
    if (kind === 'trick') { osc.frequency.setValueAtTime(660, t); osc.frequency.exponentialRampToValueAtTime(990, t + 0.12); }
    else if (kind === 'lock') { osc.frequency.setValueAtTime(880, t); osc.frequency.exponentialRampToValueAtTime(1320, t + 0.2); }
    else { osc.type = 'sawtooth'; osc.frequency.setValueAtTime(160, t); osc.frequency.exponentialRampToValueAtTime(55, t + 0.35); }
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.start(t); osc.stop(t + 0.42);
  }

  // --- HUD ---
  function msg(text, dur = 2) { $('msg').textContent = text; $('msg').style.opacity = 1; C.msgT = dur; }
  function rating(r, pts, name) {
    const el = $('rating');
    el.className = 'hud ' + r.toLowerCase();
    el.querySelector('.r').textContent = r;
    el.querySelector('.p').textContent = `+${pts.toLocaleString('id-ID')} ${name}`;
    el.style.opacity = 1; C.ratingT = 2.1;
  }
  const pendingTrick = () => tricks.find((t) => t.state === 'pending') || null;
  const idealS = (t) => t.s - C.v * 0.32;

  function hud() {
    $('score').textContent = (C.banked + C.pending).toLocaleString('id-ID');
    $('pending').textContent = C.pending > 0 ? `combo +${C.pending.toLocaleString('id-ID')} belum terkunci` : '';
    $('mph').innerHTML = `${Math.round(C.v * 2.237)} <small>MPH</small>`;
    $('ft').textContent = `${Math.max(0, Math.round((total - C.s) * 3.281)).toLocaleString('id-ID')} ft`;
    $('progress').style.width = clamp(C.s / total * 100, 0, 100) + '%';
    const next = pendingTrick();
    $('combo').textContent = C.mult > 1 ? `COMBO x${C.mult.toFixed(1)}` : '';
    $('nextTrick').textContent = next ? `Berikut: ${next.name} · ${next.points.toLocaleString('id-ID')}${next.lock ? ' · KUNCI' : ''}` : '';
    $('zoneLabel').textContent = C.s < 16 ? 'ATAP HYDE ST' : C.s < S_CUT ? 'LOMBARD ST' : C.s < 470 ? 'POWELL ST' : 'POWELL x BUSH';
    const prompt = $('prompt');
    if (C.mode === 'run' && next && !C.activeTrick) {
      const d = idealS(next) - C.s;
      if (d < 30 && d > -9) {
        prompt.style.opacity = 1;
        $('ring').style.setProperty('--p', clamp(1 - d / 30, 0, 1).toFixed(3));
        $('ringInner').textContent = Math.abs(d) < 1.4 ? 'TAP!' : next.min_mph && C.v * 2.237 < next.min_mph ? `${next.min_mph} MPH!` : 'SIAP…';
        $('promptName').textContent = next.clip === 'leap' ? 'SPACE LEAP' : next.name.toUpperCase();
      } else prompt.style.opacity = 0;
    } else prompt.style.opacity = 0;
    $('trickName').textContent = C.activeTrick ? C.activeTrick.name : '';
  }

  // --- Trik ---
  function tap() {
    if (C.mode !== 'run' || C.activeTrick) return;
    const next = pendingTrick();
    if (!next) return;
    const d = C.s - idealS(next);
    if (d < -16) return;
    if (d > 7.5) { crash('Terlambat! Landing gagal'); return; }
    const mph = C.v * 2.237;
    if (next.min_mph && mph < next.min_mph - 4) {
      crash(next.clip === 'spin540' ? `Kurang cepat buat 540 (${mph | 0} MPH)` : 'Kurang cepat buat wallride');
      return;
    }
    const a = Math.abs(d);
    const r = a < 1.4 ? 'PERFECT' : a < 3.4 ? 'CLEAN' : 'SKETCHY';
    next.state = 'active'; next.rating = r;
    C.activeTrick = next; C.trickT = 0; C.trickDur = DUR[next.clip] || 1.4;
    if (next.clip === 'leap') C.v = Math.max(C.v, 7.2);
    sfx('trick');
  }
  function finishTrick() {
    const t = C.activeTrick;
    C.activeTrick = null;
    if (!t) return;
    const mult = t.rating === 'PERFECT' ? 1 : t.rating === 'CLEAN' ? 0.8 : 0.5;
    const pts = Math.round(t.points * mult * C.mult / 10) * 10;
    t.state = 'done';
    C.results.push({ name: t.name, rating: t.rating, pts });
    rating(t.rating, pts, t.name);
    if (t.lock) {
      C.banked += C.pending + pts; C.pending = 0;
      msg('POIN TERKUNCI!', 1.4); sfx('lock');
    } else C.pending += pts;
    C.mult = Math.min(1.3, Math.round((C.mult + 0.1) * 10) / 10);
    hud();
  }
  function missTrick(t) {
    t.state = 'missed';
    C.results.push({ name: t.name, rating: 'MISS', pts: 0 });
    C.mult = 1;
    msg(`${t.name} kelewat`, 1.6);
    hud();
  }
  function crash(reason) {
    if (C.mode !== 'run') return;
    C.mode = 'crash'; C.crashes++; C.activeTrick = null;
    const lost = C.pending; C.pending = 0; C.mult = 1;
    msg(lost > 0 ? `JATUH! ${reason} — combo ${lost.toLocaleString('id-ID')} hilang` : `JATUH! ${reason}`, 2.6);
    sfx('crash');
    crashTimer = setTimeout(() => {
      if (C.mode !== 'crash') return;
      const next = pendingTrick();
      C.s = next ? Math.max(18, next.s - 36) : Math.max(18, C.s - 30);
      if (next && next.state === 'active') next.state = 'pending';
      C.v = 8.5; C.lat = 0; C.latVel = 0; C.airY = 0; C.scrapeT = 0;
      C.cutDone = C.s > S_CUT; C.prev = { s: C.s, lat: 0, airY: 0 };
      C.mode = 'run';
      snapCamera(); hud();
    }, 1500);
  }
  function finish() {
    C.mode = 'finish';
    C.banked += C.pending; C.pending = 0;
    const rows = C.results.map((r) => `<div class="row"><span>${r.name}</span><span>${r.rating} · ${r.pts.toLocaleString('id-ID')}</span></div>`).join('');
    $('resultRows').innerHTML = rows + `<div class="row"><span>Jatuh</span><span>${C.crashes}x</span></div>
      <div class="row"><span>Waktu</span><span>${C.time.toFixed(1)} dtk</span></div>
      <div class="row" style="font-size:22px"><span>SKOR AKHIR</span><span>${C.banked.toLocaleString('id-ID')}</span></div>`;
    $('msg').style.opacity = 0; $('rating').style.opacity = 0; $('prompt').style.opacity = 0;
    $('results').classList.remove('hidden');
    hud();
  }

  function reset() {
    if (crashTimer !== null) clearTimeout(crashTimer), crashTimer = null;
    C.mode = 'run'; C.s = 0; C.v = 5.2; C.lat = 0; C.latVel = 0; C.airY = 0;
    C.banked = 0; C.pending = 0; C.mult = 1; C.crashes = 0; C.time = 0;
    C.activeTrick = null; C.scrapeT = 0; C.cutDone = false; C.results = [];
    for (const t of tricks) { t.state = 'pending'; t.rating = null; }
    C.prev = { s: 0, lat: 0, airY: 0 };
    msg('SPACE LEAP!', 1.6);
    snapCamera(); hud();
  }

  // --- Fisika (60 Hz tetap) ---
  const DT = 1 / 60;
  function step(e) {
    C.prev = { s: C.s, lat: C.lat, airY: C.airY };
    if (C.mode === 'crash') { C.v = Math.max(0, C.v - 9 * e); C.s += C.v * e; return; }
    if (C.mode !== 'run') return;
    C.time += e;
    const r = sample(C.s);
    if (C.s < 15.5 && !C.activeTrick) C.v = 5.2;
    else {
      const grade = r.grade / Math.sqrt(1 + r.grade * r.grade);
      let acc = 9.81 * grade - (input.tuck ? 0.006 : 0.0085) * C.v * C.v - 0.12;
      const curve = C.v * C.v * r.curve;
      if (curve > 7) acc -= (curve - 7) * 0.34;
      if (input.brake) acc -= 4.2;
      if (C.activeTrick && C.activeTrick.clip === 'layback') acc -= 0.7;
      C.v = clamp(C.v + acc * e, 2.6, 19);
    }
    C.s += C.v * e;
    if (!C.cutDone && C.s >= S_CUT) {
      C.cutDone = true; C.v = Math.max(C.v, 11.5);
      C.lat = 0; C.latVel = 0;
      const f = $('fade'); f.style.opacity = 0.98;
      setTimeout(() => { f.style.opacity = 0; }, 420);
      msg('POWELL ST', 2);
    }
    const next = pendingTrick();
    const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const wallride = C.activeTrick && C.activeTrick.clip === 'wallride';
    if (!wallride && C.s > 15.5) {
      if (steer !== 0) C.latVel += steer * 15 * e;
      else if (next) {
        const k = next.s - C.s < 30 ? 2.6 : 0.85;
        C.latVel += clamp((next.lat - C.lat) * k, -3.2, 3.2) * e * 2.2;
      }
      C.latVel *= Math.exp(-5.2 * e);
      C.lat = clamp(C.lat + C.latVel * e, -4.7, 4.7);
    }
    if (Math.abs(C.lat) > 4.35 && !wallride && C.s > 16) {
      C.scrapeT += e;
      if (C.scrapeT > 0.65 && C.v > 7.5) { crash('Nabrak trotoar'); return; }
    } else C.scrapeT = Math.max(0, C.scrapeT - e * 2);
    if (C.activeTrick) {
      C.trickT += e;
      const u = clamp(C.trickT / C.trickDur, 0, 1), clip = C.activeTrick.clip;
      if (clip === 'leap') C.airY = Math.sin(clamp(u * 1.15, 0, 1) * Math.PI) * 1.6;
      else if (clip === 'nosegrind' || clip === 'boardslide') {
        C.airY = AIR[clip] * smooth(clamp(u * 4, 0, 1)) * smooth(clamp((1 - u) * 4, 0, 1));
        C.lat = lerp(C.lat, C.activeTrick.lat, e * 5);
      } else if (clip === 'wallride') {
        C.airY = AIR.wallride * Math.sin(clamp(u, 0, 1) * Math.PI);
        C.lat = lerp(C.lat, -3.72, e * 4.5);
      } else C.airY = (AIR[clip] || 0) * Math.sin(clamp(u, 0, 1) * Math.PI);
      if (C.trickT >= C.trickDur) { C.airY = 0; finishTrick(); }
    } else {
      C.airY = 0;
      if (C.s < 15.5) { /* jog */ }
      if (next) {
        if (next.clip === 'leap' && C.s > next.s + 1.5) finishTrickOrSkip(next, 'SKETCHY');
        else if (C.s > next.s + 9) missTrick(next);
      }
    }
    if (C.s >= 558 && C.mode === 'run') finish();
  }
  function finishTrickOrSkip(t, ratingName) {
    t.state = 'active'; t.rating = ratingName;
    C.activeTrick = t; C.trickT = 0; C.trickDur = 0.5;
  }

  function snapCamera() {
    const r = sample(C.s);
    C.camPos.set(r.pos.x - r.tan.x * 5.6, r.elev + 2.6, r.pos.z - r.tan.z * 5.6);
    C.camLook.copy(r.pos);
    camera.position.copy(C.camPos);
    camera.lookAt(C.camLook);
  }
  function updateCamera(e) {
    const r = sample(C.s);
    const want = new V(
      r.pos.x - r.tan.x * 5.6 + r.left.x * C.lat * 0.35,
      r.elev + 2.6 + C.airY * 0.35,
      r.pos.z - r.tan.z * 5.6 + r.left.z * C.lat * 0.35
    );
    C.camPos.lerp(want, 1 - Math.exp(-e * 4.6));
    const look = new V(r.pos.x + r.tan.x * 4.6, r.elev + 0.92 + C.airY * 0.25, r.pos.z + r.tan.z * 4.6);
    C.camLook.lerp(look, 1 - Math.exp(-e * 6));
    camera.position.copy(C.camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(C.camLook);
    const targetRoll = clamp(C.latVel * 0.012, -0.045, 0.045);
    C.roll = lerp(C.roll, targetRoll, 1 - Math.exp(-e * 3));
    camera.rotateZ(C.roll);
    const aspect = innerWidth / innerHeight;
    const fov = aspect < 0.8 ? 62 : aspect < 1.2 ? 60 : 57;
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  // --- Input ---
  function bindHold(el, key) {
    const down = (e) => { e.preventDefault(); input[key] = true; };
    const up = (e) => { e.preventDefault(); input[key] = false; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
  }
  bindHold($('btnLeft'), 'left'); bindHold($('btnRight'), 'right'); bindHold($('btnTuck'), 'tuck');
  $('btnTrick').addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
  let dragX = null;
  addEventListener('pointerdown', (e) => { if (e.target === renderer.domElement) dragX = e.clientX; });
  addEventListener('pointermove', (e) => {
    if (dragX === null) return;
    const d = e.clientX - dragX;
    input.left = d < -14; input.right = d > 14;
  });
  addEventListener('pointerup', () => { dragX = null; input.left = input.right = false; });
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') input.left = true;
    if (k === 'arrowright' || k === 'd') input.right = true;
    if (k === 'shift' || k === 'arrowup' || k === 'w') input.tuck = true;
    if (k === 'arrowdown' || k === 's') input.brake = true;
    if (k === ' ' || k === 'enter') { e.preventDefault(); tap(); }
    if (k === 'p' || k === 'escape') pause();
  });
  addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') input.left = false;
    if (k === 'arrowright' || k === 'd') input.right = false;
    if (k === 'shift' || k === 'arrowup' || k === 'w') input.tuck = false;
    if (k === 'arrowdown' || k === 's') input.brake = false;
  });
  function pause() {
    if (C.mode === 'run') { C.mode = 'paused'; $('paused').classList.remove('hidden'); }
    else if (C.mode === 'paused') { C.mode = 'run'; $('paused').classList.add('hidden'); }
  }
  $('btnPause').addEventListener('click', pause);
  $('btnResume').addEventListener('click', pause);
  $('btnStart').addEventListener('click', () => { initAudio(); $('load').classList.add('hidden'); $('btnStart').classList.add('hidden'); reset(); });
  $('btnAgain').addEventListener('click', () => { $('results').classList.add('hidden'); reset(); });
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // --- Loop ---
  let acc = 0, last = performance.now(), frameMs = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    frameMs = frameMs * 0.95 + dt * 1000 * 0.05;
    if (C.mode !== 'paused' && C.mode !== 'loading') {
      acc += dt;
      let n = 0;
      while (acc >= DT && n < 5) { step(DT); acc -= DT; n++; }
      if (n === 5) acc = 0;
      const alpha = clamp(acc / DT, 0, 1);
      const s = lerp(C.prev.s, C.s, alpha), lat = lerp(C.prev.lat, C.lat, alpha), airY = lerp(C.prev.airY, C.airY, alpha);
      visual.update({ s, lat, latVel: C.latVel, airY, v: C.v, activeTrick: C.activeTrick, trickT: C.trickT, trickDur: C.trickDur }, dt);
      updateCamera(dt);
      if (C.msgT > 0) { C.msgT -= dt; if (C.msgT <= 0) $('msg').style.opacity = 0; }
      if (C.ratingT > 0) { C.ratingT -= dt; if (C.ratingT <= 0) $('rating').style.opacity = 0; }
      hud();
      if (rollGain) rollGain.gain.value = C.mode === 'run' ? clamp(C.v / 19, 0, 1) * 0.16 : 0;
    }
    visual.render();
  }

  // --- API ---
  window.__game = {
    state: () => ({
      mode: C.mode, s: +C.s.toFixed(1), v: +C.v.toFixed(2), mph: +(C.v * 2.237).toFixed(1),
      lat: +C.lat.toFixed(2), banked: C.banked, pending: C.pending, mult: C.mult,
      crashes: C.crashes, time: +C.time.toFixed(1),
      next: (() => { const t = pendingTrick(); return t ? { name: t.name, s: t.s, ideal: +idealS(t).toFixed(1), min_mph: t.min_mph } : null; })(),
      active: C.activeTrick ? C.activeTrick.name : null, results: C.results, total
    }),
    stats: () => ({ ...visual.stats(), frameEMAms: +frameMs.toFixed(1) }),
    start: () => { initAudio(); $('load').classList.add('hidden'); $('btnStart').classList.add('hidden'); $('results').classList.add('hidden'); reset(); },
    tap,
    snap: () => { visual.render(); return renderer.domElement.toDataURL('image/png'); },
    setInput: (k, v) => { input[k] = !!v; },
    setRender: () => {},
    advance: (seconds) => {
      const n = Math.round(seconds / DT);
      for (let i = 0; i < n; i++) step(DT);
      visual.update({ s: C.s, lat: C.lat, latVel: C.latVel, airY: C.airY, v: C.v, activeTrick: C.activeTrick, trickT: C.trickT, trickDur: C.trickDur }, 0.016);
      for (let i = 0; i < 30; i++) updateCamera(0.05);
      hud();
      return window.__game.state();
    },
    teleport: (s, v = 10) => {
      for (const t of tricks) if (t.s < s - 9) t.state = 'done';
      C.activeTrick = null; C.s = s; C.v = v; C.lat = 0; C.latVel = 0;
      C.cutDone = s > S_CUT; C.prev = { s, lat: 0, airY: 0 };
      snapCamera();
    }
  };

  // --- Load ---
  (async () => {
    const bar = $('loadBar'), txt = $('loadText');
    const progress = (p, label) => { bar.style.width = p + '%'; txt.textContent = label; };
    try {
      progress(10, 'Memuat data koridor DataSF + USGS…');
      const corridor = await (await fetch('./assets/corridor.json')).json();
      progress(30, 'Memuat rute Lombard–Powell…');
      route = await (await fetch('./assets/route.json')).json();
      total = route.meta.total_m;
      tricks = route.tricks.map((t) => ({ ...t, state: 'pending', rating: null }));
      progress(55, 'Membangun kota & lanskap…');
      await new Promise((r) => setTimeout(r, 30));
      await visual.init(corridor, route);
      progress(100, 'Siap.');
      $('btnStart').classList.remove('hidden');
      C.mode = 'ready'; C.s = 2; C.v = 0;
      visual.update({ s: 2, lat: 0, latVel: 0, airY: 0, v: 0, activeTrick: null, trickT: 0, trickDur: 0 }, 0.016);
      snapCamera();
      requestAnimationFrame(loop);
    } catch (e) {
      txt.textContent = 'Gagal memuat: ' + e.message;
      console.error(e);
    }
  })();
})();
