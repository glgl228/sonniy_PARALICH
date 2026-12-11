(function(){
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- live gradient fill on every slider ---------- */
  const fillRange = el => {
    if (!el || el.type !== 'range') return;
    const min = Number(el.min || 0), max = Number(el.max || 100), v = Number(el.value);
    let pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    pct = pct < 0 ? 0 : pct > 100 ? 100 : pct;
    el.style.setProperty('--p', pct.toFixed(2) + '%');
  };
  const sweepRanges = root => {
    (root || document).querySelectorAll('input[type=range]').forEach(fillRange);
  };
  document.addEventListener('input', e => fillRange(e.target), true);
  document.addEventListener('pointerdown', e => fillRange(e.target), true);
  if ('MutationObserver' in window) {
    new MutationObserver(muts => {
      muts.forEach(m => m.addedNodes.forEach(nd => {
        if (nd.nodeType !== 1) return;
        if (nd.matches && nd.matches('input[type=range]')) fillRange(nd);
        if (nd.querySelectorAll) nd.querySelectorAll('input[type=range]').forEach(fillRange);
      }));
    }).observe(document.body, { childList: true, subtree: true });
  }
  requestAnimationFrame(() => sweepRanges(document));
  window.addEventListener('load', () => sweepRanges(document));
  const pad2 = n => String(n).padStart(2, '0');
  const fmtTime = h => {
    const t = ((h % 24) + 24) % 24;
    let hh = Math.floor(t), mm = Math.round((t - hh) * 60);
    if (mm === 60) { mm = 0; hh = (hh + 1) % 24; }
    return pad2(hh) + ':' + pad2(mm);
  };

  function ensureCanvas(cv, cssH) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(cv.clientWidth);
    if (!w) return null;
    const h = cssH || Number(cv.dataset.h) || Number(cv.getAttribute('height')) || 200;
    // write the size only when it really changes: no layout work on every frame
    if (cv.dataset.h !== String(h)) {
      cv.dataset.h = h;
      cv.style.height = h + 'px';
    }
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  const truncate = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  // Every canvas gets a redraw function; ResizeObserver replaces window resize handlers.
  let canvasObserver = null;
  const canvasDrawers = new Map();
  function watchCanvas(cv, draw) {
    if (!cv) return;
    canvasDrawers.set(cv, draw);
    if (!('ResizeObserver' in window)) return;
    if (!canvasObserver) {
      canvasObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const fn = canvasDrawers.get(entry.target);
          if (fn) fn();
        }
      });
    }
    canvasObserver.observe(cv);
  }

  /* =====================================================================
     PART A — regulation of sleep
     ===================================================================== */
  (function partA(){
    const S_MAX = 1, S_TAU = 18;
    const S = hoursAwake => S_MAX * (1 - Math.exp(-hoursAwake / S_TAU));
    const C = hour => Math.sin((hour - 8) / 24 * Math.PI * 2) - 0.15 * Math.exp(-Math.pow(hour - 14, 2) / 4);
    const P = (hour, awake) => S(awake) - 0.4 * C(hour);
    const P_MIN = -0.4, P_MAX = 1.42;

    const st = { time: 23, awake: 16, sleeping: false, selMinute: 65 };

    const el = {
      time: $('#a-time'), timeOut: $('#a-time-out'),
      awake: $('#a-awake'), awakeOut: $('#a-awake-out'),
      val: $('#a-prop-val'), bar: $('#a-prop-bar'), word: $('#a-prop-word'),
      sleep: $('#a-sleep'), reset: $('#a-reset'), msg: $('#a-msg')
    };

    /* ---------- two-process chart ---------- */
    function drawCurves() {
      const cv = $('#a-curves');
      const g = ensureCanvas(cv, 300);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);

      const m = { l: 40, r: 14, t: 16, b: 26 };
      const pw = w - m.l - m.r, ph = h - m.t - m.b;
      const X = t => m.l + (t / 24) * pw;
      const yMin = -1.15, yMax = 1.5;
      const Y = v => m.t + (1 - (v - yMin) / (yMax - yMin)) * ph;

      // local night shading over the next 24 hours
      const clockAt = x => (st.time + x) % 24;
      ctx.fillStyle = 'rgba(90,120,200,.07)';
      for (let x = 0; x < 24; x += 0.5) {
        const c = clockAt(x);
        if (c >= 22 || c < 7) ctx.fillRect(X(x), m.t, X(x + 0.5) - X(x), ph);
      }

      // grid
      ctx.strokeStyle = 'rgba(120,150,200,.13)';
      ctx.lineWidth = 1;
      [1, 0, -1].forEach(v => {
        ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(w - m.r, Y(v)); ctx.stroke();
      });
      ctx.fillStyle = '#5d6f92';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('1', m.l - 8, Y(1) + 4);
      ctx.fillText('0', m.l - 8, Y(0) + 4);
      ctx.fillText('-1', m.l - 8, Y(-1) + 4);

      // x labels: clock time for the next 24 hours
      ctx.textAlign = 'center';
      [0, 6, 12, 18, 24].forEach(t => {
        if (t === 24) {
          ctx.textAlign = 'right';
          ctx.fillText('+24 ч', X(24), h - 8);
          ctx.textAlign = 'center';
        } else {
          ctx.fillText(fmtTime(clockAt(t)), X(t), h - 8);
        }
      });

      const series = [];
      for (let x = 0; x <= 24.0001; x += 0.05) {
        const clock = clockAt(x);
        const awake = st.awake + x;
        series.push({ t: x, s: S(awake), c: C(clock), p: P(clock, awake) });
      }

      // propensity area
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0));
      series.forEach(d => ctx.lineTo(X(d.t), Y(Math.max(0, d.p))));
      ctx.lineTo(X(24), Y(0));
      ctx.closePath();
      const grd = ctx.createLinearGradient(0, m.t, 0, Y(0));
      grd.addColorStop(0, 'rgba(165,139,255,.26)');
      grd.addColorStop(1, 'rgba(165,139,255,.03)');
      ctx.fillStyle = grd;
      ctx.fill();

      const line = (key, color, width) => {
        ctx.beginPath();
        series.forEach((d, i) => {
          const x = X(d.t), y = Y(d[key]);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.stroke();
      };
      line('c', '#7be0d2', 2);
      line('s', '#ffc07a', 2.4);

      // current marker
      const mx = X(0.15);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(230,240,255,.30)';
      ctx.beginPath(); ctx.moveTo(mx, m.t); ctx.lineTo(mx, m.t + ph); ctx.stroke();
      ctx.setLineDash([]);

      const sNow = S(st.awake), cNow = C(st.time);
      const dot = (v, color) => {
        ctx.beginPath(); ctx.arc(mx, Y(v), 4.2, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
        ctx.strokeStyle = '#08131a'; ctx.lineWidth = 2; ctx.stroke();
      };
      dot(cNow, '#7be0d2');
      dot(sNow, '#ffc07a');

      ctx.fillStyle = '#8ea3c7';
      ctx.font = '11.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('прогноз: 24 часа вперёд без сна · метки — время суток', m.l + pw / 2, m.t + 12);
    }

    /* ---------- propensity gauge ---------- */
    function updateGauge() {
      const p = P(st.time, st.awake);
      const pct = clamp((p - P_MIN) / (P_MAX - P_MIN), 0, 1);
      el.val.textContent = Math.round(pct * 100) + '%';
      el.bar.style.width = (pct * 100).toFixed(1) + '%';
      let word = 'низкая';
      if (pct > 0.34) word = 'заметная';
      if (pct > 0.55) word = 'высокая';
      if (pct > 0.75) word = 'очень высокая';
      el.word.textContent = 'склонность уснуть: ' + word;
    }

    function syncUI() {
      el.time.value = st.time.toFixed(2);
      el.awake.value = st.awake;
      el.timeOut.textContent = fmtTime(st.time);
      el.awakeOut.textContent = st.awake.toFixed(1).replace('.0', '') + ' ч';
      updateGauge();
      drawCurves();
    }

    el.time.addEventListener('input', () => {
      const v = Number(el.time.value);
      st.time = Number.isFinite(v) ? clamp(v, 0, 23.75) : 0;
      syncUI();
    });
    el.awake.addEventListener('input', () => {
      const v = Number(el.awake.value);
      st.awake = Number.isFinite(v) ? clamp(v, 0, 40) : 0;
      syncUI();
    });

    el.reset.addEventListener('click', () => {
      st.time = 23; st.awake = 16; st.sleeping = false;
      el.sleep.disabled = false;
      el.msg.textContent = 'Часы идут, сон не наступал.';
      syncUI();
    });

    el.sleep.addEventListener('click', () => {
      if (st.sleeping) return;
      st.sleeping = true;
      el.sleep.disabled = true;
      const t0 = st.time, h0 = st.awake;
      const dur = reduceMotion.matches ? 700 : 2800;
      const start = performance.now();

      function step(now) {
        const k = clamp((now - start) / dur, 0, 1);
        st.time = (t0 + 8 * k) % 24;
        st.awake = h0 * (1 - Math.pow(k, 0.45));
        syncUI();
        el.msg.textContent = 'Сон идёт: виртуально ' + fmtTime(st.time) + ', давление сна падает.';
        if (k < 1) {
          requestAnimationFrame(step);
        } else {
          st.awake = 0; st.sleeping = false;
          el.sleep.disabled = false;
          syncUI();
          el.msg.textContent = 'Проснулись в ' + fmtTime(st.time) + ': 8 часов сна, S спало почти до нуля.';
        }
      }
      requestAnimationFrame(step);
    });

    /* ---------- night construction ---------- */
    const INFO = {
      W:   { name: 'Бодрствование', eeg: 'beta',  tone: 0.85, toneText: 'высокий',         eyes: 'none', eyesText: 'движений нет' },
      REM: { name: 'REM · быстрый сон', eeg: 'rem', tone: 0.05, toneText: 'атония',          eyes: 'fast', eyesText: 'быстрые, хаотичные' },
      N1:  { name: 'N1 · дремота', eeg: 'theta',   tone: 0.65, toneText: 'высокий',          eyes: 'slow', eyesText: 'медленные, плавные' },
      N2:  { name: 'N2 · сонные веретёна и К-комплексы', eeg: 'n2', tone: 0.7, toneText: 'высокий', eyes: 'none', eyesText: 'движений нет' },
      N3:  { name: 'N3 · медленноволновой сон', eeg: 'n3', tone: 0.6, toneText: 'высокий',   eyes: 'none', eyesText: 'движений нет' }
    };
    const LEVEL = { W: 0, REM: 1, N1: 2, N2: 3, N3: 4 };
    const NIGHT_MIN = 420;

    const segments = (function build() {
      const cycles = [
        { n3: 44, rem: 6 },
        { n3: 40, rem: 12 },
        { n3: 30, rem: 20 },
        { n3: 14, rem: 30 },
        { n3: 4, rem: 38 }
      ];
      const out = [];
      let t = 0;
      cycles.forEach(cy => {
        const dur = Math.min(90, NIGHT_MIN - t);
        if (dur <= 4) return;
        const n1 = Math.min(6, dur * 0.1);
        const rem = Math.min(cy.rem, (dur - n1) * 0.35);
        const n3 = Math.min(cy.n3, Math.max(4, dur - n1 - rem - 8));
        const n2total = Math.max(6, dur - n1 - n3 - rem);
        const n2a = n2total * 0.55, n2b = n2total - n2a;
        [['N1', n1], ['N2', n2a], ['N3', n3], ['N2', n2b], ['REM', rem]].forEach(([stage, len]) => {
          if (len <= 0.5) return;
          out.push({ stage, from: t, to: t + len });
          t += len;
        });
      });
      return out;
    })();

    function stageAt(minute) {
      for (const s of segments) if (minute >= s.from && minute < s.to) return s;
      return segments[segments.length - 1];
    }

    const HMIN = 260;
    function drawHypno() {
      const cv = $('#a-hypno');
      const g = ensureCanvas(cv, HMIN);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      const m = { l: 44, r: 16, t: 16, b: 24 };
      const pw = w - m.l - m.r, ph = h - m.t - m.b;
      const X = min => m.l + (min / NIGHT_MIN) * pw;
      const rowH = ph / 5;
      const Y = level => m.t + rowH * (level + 0.5);

      const rows = ['W', 'REM', 'N1', 'N2', 'N3'];
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      rows.forEach((r, i) => {
        ctx.fillStyle = '#6d80a4';
        ctx.fillText(r === 'REM' ? 'REM' : r === 'W' ? 'Бодр.' : r, m.l - 8, Y(i) + 4);
        ctx.strokeStyle = 'rgba(120,150,200,.09)';
        ctx.beginPath();
        ctx.moveTo(m.l, Y(i) + rowH / 2);
        ctx.lineTo(w - m.r, Y(i) + rowH / 2);
        ctx.stroke();
      });

      // stages bands
      const colorFor = { W: '#ffd08a', REM: '#a58bff', N1: '#7fa7d8', N2: '#5fbfa0', N3: '#4a7fc4' };
      segments.forEach(s => {
        ctx.fillStyle = colorFor[s.stage] + '33';
        ctx.fillRect(X(s.from), Y(LEVEL[s.stage]) - rowH * 0.28, Math.max(1, X(s.to) - X(s.from)), rowH * 0.56);
      });

      // step line
      ctx.beginPath();
      segments.forEach((s, i) => {
        const y = Y(LEVEL[s.stage]);
        if (i === 0) ctx.moveTo(X(s.from), y);
        else ctx.lineTo(X(s.from), y);
        ctx.lineTo(X(s.to), y);
      });
      ctx.strokeStyle = '#e6eeff';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // x axis
      ctx.strokeStyle = 'rgba(120,150,200,.2)';
      ctx.beginPath(); ctx.moveTo(m.l, m.t + ph + 8); ctx.lineTo(w - m.r, m.t + ph + 8); ctx.stroke();
      ctx.fillStyle = '#5d6f92';
      ctx.textAlign = 'center';
      for (let hh = 0; hh <= 7; hh++) {
        const x = X(hh * 60);
        ctx.beginPath(); ctx.moveTo(x, m.t + ph + 4); ctx.lineTo(x, m.t + ph + 12); ctx.stroke();
        ctx.fillText(pad2(hh) + ':00', x, h - 4);
      }

      // selection
      const s = stageAt(st.selMinute);
      const selX = X(st.selMinute);
      ctx.strokeStyle = '#ffc07a';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(selX, m.t); ctx.lineTo(selX, m.t + ph + 6); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(selX, Y(LEVEL[s.stage]), 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffc07a'; ctx.fill();
      ctx.strokeStyle = '#08131a'; ctx.lineWidth = 2; ctx.stroke();
    }

    /* ---------- EEG signal ---------- */
    function eegSignal(kind, t) {
      switch (kind) {
        case 'beta':
          return 0.30 * Math.sin(2 * Math.PI * 18 * t) + 0.20 * Math.sin(2 * Math.PI * 26 * t + 1.3) + 0.10 * Math.sin(2 * Math.PI * 9 * t + 0.4);
        case 'alpha':
          return 0.55 * Math.sin(2 * Math.PI * 10 * t) + 0.10 * Math.sin(2 * Math.PI * 21 * t + 1);
        case 'theta':
          return 0.55 * Math.sin(2 * Math.PI * 5.5 * t) + 0.16 * Math.sin(2 * Math.PI * 11 * t + 2) + 0.10 * Math.sin(2 * Math.PI * 1.4 * t + 0.6);
        case 'n2': {
          const base = 0.36 * Math.sin(2 * Math.PI * 4.5 * t) + 0.12 * Math.sin(2 * Math.PI * 10 * t + 1);
          const spPhase = (t * 0.62) % 1;
          const spindle = Math.exp(-Math.pow((spPhase - 0.5) / 0.075, 2)) * 0.55 * Math.sin(2 * Math.PI * 13 * t);
          const kPhase = (t * 0.21) % 1;
          const kc = Math.exp(-Math.pow((kPhase - 0.55) / 0.035, 2)) * (1.15 * Math.sin(2 * Math.PI * 1.1 * t) + 0.45);
          return base + spindle + kc;
        }
        case 'n3':
          return 0.92 * Math.sin(2 * Math.PI * 0.9 * t) + 0.34 * Math.sin(2 * Math.PI * 1.7 * t + 1) + 0.08 * Math.sin(2 * Math.PI * 7 * t);
        case 'rem':
          return 0.24 * Math.sin(2 * Math.PI * 14 * t) + 0.16 * Math.sin(2 * Math.PI * 21 * t + 1) + 0.14 * Math.sin(2 * Math.PI * 8 * t + 2) + 0.06 * Math.sin(2 * Math.PI * 3 * t);
        default:
          return 0;
      }
    }

    let tick = 0, curKind = 'n3', curEyes = 'none';

    function drawEEG(kind) {
      const cv = $('#a-eeg');
      const g = ensureCanvas(cv, 150);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#091322');
      bg.addColorStop(1, '#070f1b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // polysomnograph millimetre grid
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(96,150,210,.06)';
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
      for (let y = 0; y <= h; y += 12) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(96,150,210,.13)';
      ctx.beginPath();
      for (let x = 0; x <= w; x += 60) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
      for (let y = 0; y <= h; y += 60) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(125,211,252,.16)';
      ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(0, h / 2 + 0.5); ctx.lineTo(w, h / 2 + 0.5); ctx.stroke();
      ctx.setLineDash([]);

      const speed = reduceMotion.matches ? 0 : 1;
      const span = 3.2;
      const offset = tick * 0.0016 * speed;
      const amp = kind === 'n3' ? 0.30 : kind === 'beta' || kind === 'rem' ? 0.20 : 0.24;
      const step = w < 600 ? 2 : 1.5;
      const pts = [];
      for (let x = 0; x <= w; x += step) {
        const t = (x / w) * span + offset;
        pts.push([x, h / 2 - eegSignal(kind, t) * amp * h]);
      }
      const path = () => {
        ctx.beginPath();
        pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      };
      const col = kind === 'n3' ? '#8fb8ff' : kind === 'rem' ? '#a5b4fc' : '#b9d4ff';

      // fading trail behind the wave
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const trail = ctx.createLinearGradient(0, 0, w, 0);
      trail.addColorStop(0, 'rgba(56,189,248,0)');
      trail.addColorStop(0.5, 'rgba(56,189,248,.07)');
      trail.addColorStop(1, 'rgba(56,189,248,.24)');
      path();
      ctx.strokeStyle = trail;
      ctx.lineWidth = 6;
      ctx.stroke();

      // glowing main line
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      path();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.restore();

      // running read cursor
      const scanX = reduceMotion.matches ? w * 0.8 : (tick * 0.055) % w;
      const band = ctx.createLinearGradient(scanX - 26, 0, scanX, 0);
      band.addColorStop(0, 'rgba(56,189,248,0)');
      band.addColorStop(1, 'rgba(56,189,248,.1)');
      ctx.fillStyle = band;
      ctx.fillRect(scanX - 26, 0, 26, h);
      ctx.strokeStyle = 'rgba(125,211,252,.5)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(scanX + 0.5, 6); ctx.lineTo(scanX + 0.5, h - 4); ctx.stroke();
      const near = pts[Math.max(0, Math.min(pts.length - 1, Math.round(scanX / step)))];
      if (near) {
        ctx.beginPath();
        ctx.arc(near[0], near[1], 2.6, 0, Math.PI * 2);
        ctx.fillStyle = '#e0f2fe';
        ctx.shadowColor = '#2dd4bf';
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.fillStyle = 'rgba(140,170,210,.8)';
      ctx.font = '10px ui-monospace,Menlo,Consolas,monospace';
      ctx.textAlign = 'left';
      ctx.fillText('ЭЭГ · окно ~3 с', 8, 14);
    }

    function drawEyes(kind) {
      const cv = $('#a-eyes');
      const g = ensureCanvas(cv, 46);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#08131a';
      ctx.fillRect(0, 0, w, h);

      const cy = h / 2;
      const cxL = w * 0.31, cxR = w * 0.69;
      const eyeW = Math.min(38, w * 0.22), eyeH = 17;
      const drawEye = (cx, px) => {
        ctx.beginPath();
        ctx.ellipse(cx, cy, eyeW, eyeH, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#101c31'; ctx.fill();
        ctx.strokeStyle = '#2b3e5e'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + px * (eyeW - 7), cy, 5.4, 0, Math.PI * 2);
        ctx.fillStyle = kind === 'none' ? '#5b7295' : '#9fc6ff';
        ctx.fill();
      };

      let dx = 0, dy = 0;
      if (kind === 'fast') {
        const k = Math.floor(tick / 110);
        const r = Math.sin(k * 12.9898) * 43758.5453;
        const r2 = Math.sin(k * 78.233) * 12345.6789;
        dx = (r - Math.floor(r)) * 2 - 1;
        dy = ((r2 - Math.floor(r2)) * 2 - 1) * 0.45;
      } else if (kind === 'slow') {
        dx = Math.sin(tick / 900) * 0.9;
        dy = Math.sin(tick / 1500) * 0.3;
      }
      drawEye(cxL, dx);
      drawEye(cxR, dx);
      if (kind !== 'none') {
        ctx.beginPath();
        ctx.arc(cxL + dx * (eyeW - 7), cy + dy * 5, 2, 0, Math.PI * 2);
        ctx.arc(cxR + dx * (eyeW - 7), cy + dy * 5, 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(10,19,34,.85)';
        ctx.fill();
      }
    }

    function updateStageReadout() {
      const s = stageAt(st.selMinute);
      const info = INFO[s.stage];
      $('#a-stage-name').textContent = info.name;
      $('#a-stage-time').textContent = fmtTime(s.from / 60) + '–' + fmtTime(s.to / 60) + ' · ' + Math.round(s.to - s.from) + ' мин';
      $('#a-tone-bar').style.width = (info.tone * 100).toFixed(0) + '%';
      $('#a-tone-num').textContent = Math.round(info.tone * 100) + '%';
      $('#a-tone-text').textContent = info.toneText;
      $('#a-eyes-text').textContent = info.eyesText;
      curKind = info.eeg;
      curEyes = info.eyes;
      drawEEG(curKind);
      drawEyes(curEyes);
    }

    // click / tap on hypnogram
    const hypnoCv = $('#a-hypno');
    function pickFromEvent(e) {
      const rect = hypnoCv.getBoundingClientRect();
      const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      const m = { l: 44, r: 16 };
      const pw = rect.width - m.l - m.r;
      const minute = clamp(((x - m.l) / pw) * NIGHT_MIN, 0, NIGHT_MIN - 1);
      st.selMinute = minute;
      drawHypno();
      updateStageReadout();
    }
    hypnoCv.addEventListener('click', pickFromEvent);
    hypnoCv.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        st.selMinute = clamp(st.selMinute + (e.key === 'ArrowRight' ? 15 : -15), 0, NIGHT_MIN - 1);
        drawHypno(); updateStageReadout();
        e.preventDefault();
      }
    });

    // animation loop for EEG + eyes runs only while part A is on screen
    let animOn = false, animRaf = 0, partAVisible = true;
    function frame() {
      if (!animOn) return;
      tick = performance.now();
      drawEEG(curKind);
      drawEyes(curEyes);
      animRaf = requestAnimationFrame(frame);
    }
    function syncAnim() {
      const should = partAVisible && !document.hidden;
      if (should && !animOn) {
        animOn = true;
        animRaf = requestAnimationFrame(frame);
      } else if (!should && animOn) {
        animOn = false;
        cancelAnimationFrame(animRaf);
      }
    }
    const partAEl = document.getElementById('part-a');
    if ('IntersectionObserver' in window && partAEl) {
      new IntersectionObserver(entries => {
        partAVisible = entries[0].isIntersecting;
        syncAnim();
      }, { rootMargin: '120px' }).observe(partAEl);
    }
    document.addEventListener('visibilitychange', syncAnim);
    syncAnim();

    window.__eegSignal = eegSignal;

    syncUI();
    drawHypno();
    updateStageReadout();

    watchCanvas($('#a-curves'), drawCurves);
    watchCanvas($('#a-hypno'), drawHypno);
    watchCanvas($('#a-eeg'), () => drawEEG(curKind));
    watchCanvas($('#a-eyes'), () => drawEyes(curEyes));
  })();

  /* =====================================================================
     PART B — memory
     ===================================================================== */
  (function partB(){
    /* ---------- 1. conveyor with losses ---------- */
    const WORDS = ['лампа', 'море', 'ключ', 'стекло', 'ветер', 'число', 'берег', 'часы', 'огонь', 'поезд', 'сад', 'бумага', 'камень', 'письмо', 'дорога', 'тетрадь'];
    const WM_CAP = 7, LIFE = 7000;
    let wmItems = [], ltmItems = [], lostCount = 0, sensoryWords = [], busy = false, uid = 1;

    const boxWM = $('#b-wm'), boxSens = $('#b-sensory'), boxLTM = $('#b-ltm');
    const msg = $('#b-msg');

    function updateCounts() {
      $('#b-sens-count').textContent = String(sensoryWords.length);
      $('#b-wm-count').textContent = wmItems.length + ' / ' + WM_CAP;
      $('#b-ltm-count').textContent = String(ltmItems.length);
      $('#b-lost').textContent = String(lostCount);
    }

    function renderSensory() {
      if (!sensoryWords.length) { boxSens.innerHTML = '<span class="empty">пусто</span>'; }
      else {
        boxSens.innerHTML = '';
        sensoryWords.forEach(w => {
          const s = document.createElement('span');
          s.className = 'token';
          s.textContent = w;
          boxSens.appendChild(s);
        });
      }
      updateCounts();
    }

    function renderWM() {
      if (!wmItems.length) {
        boxWM.innerHTML = '<span class="empty">пусто</span>';
      } else {
        boxWM.innerHTML = '';
        wmItems.forEach(it => {
          const d = document.createElement('div');
          d.className = 'wm-item';
          d.innerHTML = '<div style="flex:1;min-width:0"><div class="w"></div><div class="life"><i></i></div></div>' +
            '<button type="button" data-act="rep" data-id="' + it.id + '">Повторить</button>' +
            '<button type="button" data-act="fix" data-id="' + it.id + '" class="fix"' +
            (it.reps >= 3 ? '' : ' disabled') + '>Закрепить</button>';
          d.querySelector('.w').textContent = it.word;
          it.barEl = d.querySelector('.life i');
          boxWM.appendChild(d);
        });
      }
      updateCounts();
    }

    function renderLTM() {
      if (!ltmItems.length) { boxLTM.innerHTML = '<span class="empty">пусто</span>'; }
      else {
        boxLTM.innerHTML = '';
        ltmItems.forEach(it => {
          const s = document.createElement('span');
          s.className = 'token';
          s.textContent = it.word;
          boxLTM.appendChild(s);
        });
      }
      updateCounts();
    }

    function pushToWM(words) {
      const now = performance.now();
      words.forEach(w => {
        wmItems.push({ id: uid++, word: w, reps: 0, expires: now + LIFE });
        if (wmItems.length > WM_CAP) { wmItems.shift(); lostCount++; }
      });
    }

    $('#b-show').addEventListener('click', () => {
      if (busy) return;
      busy = true;
      const pool = WORDS.slice();
      const chosen = [];
      for (let i = 0; i < 9 && pool.length; i++) {
        chosen.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      }
      sensoryWords = chosen.slice();
      renderSensory();
      msg.textContent = 'Сенсорная память: 9 элементов. След держится меньше двух секунд, дальше нужен внимание-фильтр.';

      setTimeout(() => {
        sensoryWords = [];
        renderSensory();
        pushToWM(chosen);
        renderWM();
        msg.textContent = 'Прошло через сито: ' + wmItems.length + ' из 9. Остальные стёрлись без внимания. У каждого элемента теперь таймер — повторяйте кликом.';
        busy = false;
      }, 1600);
    });

    $('#b-wm').addEventListener('pointerdown', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      e.preventDefault();
      const id = Number(btn.dataset.id);
      const it = wmItems.find(x => x.id === id);
      if (!it) return;
      if (btn.dataset.act === 'rep') {
        it.reps++;
        it.expires = performance.now() + LIFE;
        renderWM();
        msg.textContent = 'Повторение ' + it.reps + ' из 3: «' + it.word + '» удержан в рабочей памяти ещё на 7 секунд.';
      } else if (btn.dataset.act === 'fix') {
        ltmItems.push({ word: it.word });
        wmItems = wmItems.filter(x => x.id !== id);
        renderWM();
        renderLTM();
        msg.textContent = '«' + it.word + '» закреплён в долговременной памяти через повторение.';
      }
    });

    $('#b-clear').addEventListener('click', () => {
      wmItems = []; ltmItems = []; sensoryWords = []; lostCount = 0;
      renderSensory(); renderWM(); renderLTM();
      msg.textContent = 'Сброшено.';
    });

    setInterval(() => {
      if (!wmItems.length || document.hidden) return;
      const now = performance.now();
      let changed = false;
      wmItems.forEach(it => {
        const left = clamp((it.expires - now) / LIFE, 0, 1);
        if (it.barEl) {
          it.barEl.style.width = (left * 100).toFixed(1) + '%';
          it.barEl.style.background = left < 0.3 ? '#ff8195' : '#7be0d2';
        }
      });
      const before = wmItems.length;
      wmItems = wmItems.filter(it => {
        if (now >= it.expires) return false;
        return true;
      });
      if (wmItems.length !== before) {
        lostCount += before - wmItems.length;
        changed = true;
      }
      if (changed) {
        renderWM();
        msg.textContent = 'Часть элементов погасла по таймеру: без повторения рабочая память их не удержала.';
      }
    }, 100);

    renderSensory(); renderWM(); renderLTM();

    /* ---------- 2. LTP synapse ---------- */
    const ltp = { strength: 0.05, hits: 0, pulse: null };
    const ltpVal = $('#b-ltp-val'), ltpBar = $('#b-ltp-bar'), ltpState = $('#b-ltp-state'), ltpHits = $('#b-ltp-hits');

    function drawLTP() {
      const cv = $('#b-ltp');
      const g = ensureCanvas(cv, 230);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#08131a';
      ctx.fillRect(0, 0, w, h);

      const L = { x: w * 0.2, y: h * 0.5, r: Math.min(34, w * 0.1) };
      const R = { x: w * 0.8, y: h * 0.5, r: Math.min(34, w * 0.1) };

      // connection
      ctx.beginPath();
      ctx.moveTo(L.x + L.r, L.y);
      ctx.lineTo(R.x - R.r - 5, R.y);
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.5 + ltp.strength * 10;
      const a = 0.18 + ltp.strength * 0.8;
      ctx.strokeStyle = 'rgba(165,139,255,' + a.toFixed(3) + ')';
      ctx.stroke();

      // synapse labels
      const mx = (L.x + R.x) / 2;
      ctx.fillStyle = '#7d6fae';
      ctx.font = '10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('синапс', mx, L.y - 14);
      ctx.fillText('AMPA / NMDA', mx, L.y + 24);

      // neurons
      const neuron = (n, label) => {
        const grd = ctx.createRadialGradient(n.x - n.r * 0.3, n.y - n.r * 0.3, 2, n.x, n.y, n.r);
        grd.addColorStop(0, '#2b4570');
        grd.addColorStop(1, '#101c31');
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = grd; ctx.fill();
        ctx.strokeStyle = '#3d5a86'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#a9c1e6';
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, n.x, n.y + 4);
      };
      neuron(L, 'нейрон 1');
      neuron(R, 'нейрон 2');

      // pulse
      if (ltp.pulse) {
        const p = (performance.now() - ltp.pulse) / 420;
        if (p >= 0 && p <= 1 && !document.hidden) {
          const px = L.x + L.r + (R.x - R.r - 5 - L.x - L.r) * p;
          ctx.beginPath();
          ctx.arc(px, L.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#d9c9ff';
          ctx.fill();
          requestAnimationFrame(drawLTP);
        } else {
          ltp.pulse = null;
        }
      }
    }

    function updateLTP() {
      const pct = Math.round(ltp.strength * 100);
      ltpVal.textContent = pct + '%';
      ltpBar.style.width = pct + '%';
      ltpHits.textContent = String(ltp.hits);
      if (ltp.strength >= 0.75) {
        ltpState.innerHTML = '<b style="color:#b7f0cd">Консолидировано.</b> AMPA-рецепторов больше, связь держится даже с паузами.';
      } else if (ltp.hits === 0) {
        ltpState.textContent = 'Синапс в покое.';
      } else if (ltp.strength < 0.35) {
        ltpState.textContent = 'Кратковременное усиление: без следующих стимуляций связь затухает.';
      } else {
        ltpState.textContent = 'Связь укрепляется. Продолжайте стимуляцию подряд, пока не пройдут ворота консолидации.';
      }
    }

    $('#b-ltp-btn').addEventListener('click', () => {
      ltp.hits++;
      ltp.strength = Math.min(1, ltp.strength + 0.15 * (1 - ltp.strength));
      ltp.pulse = performance.now();
      updateLTP();
      drawLTP();
    });

    setInterval(() => {
      if (ltp.strength <= 0 || document.hidden) return;
      ltp.strength = Math.max(0, ltp.strength - 0.01);
      updateLTP();
      drawLTP();
    }, 850);

    updateLTP(); drawLTP();

    /* ---------- 3. systems consolidation ---------- */
    const weeks = $('#b-weeks'), weeksOut = $('#b-weeks-out');
    function updateMigration() {
      const v = Number(weeks.value);
      const k = clamp(v / 24, 0, 1);
      weeksOut.textContent = v === 1 ? '1 неделя' : v + ' недель';
      $('#b-mig-dot').style.left = (k * 100).toFixed(1) + '%';
      $('#b-mig-fill').style.width = (k * 100).toFixed(1) + '%';
      $('#b-hippo-dep').textContent = 'зависимость ' + Math.round(100 - 86 * k) + '%';
      $('#b-cortex-dep').textContent = 'след ' + Math.round(86 * k) + '%';
      const m = $('#b-mig-msg');
      if (v === 0) m.textContent = 'След памяти ещё целиком опирается на гиппокамп.';
      else if (v < 6) m.textContent = 'Свежее воспоминание: без гиппокампа его извлечение страдает сильнее всего.';
      else if (v < 14) m.textContent = 'След переносится в кору: зависимость от гиппокампа снижается.';
      else if (v < 24) m.textContent = 'Память в основном корковая, но след ещё не полностью автономен.';
      else m.textContent = 'Старое воспоминание почти не зависит от гиппокампа — оно живёт в коре.';
    }
    weeks.addEventListener('input', updateMigration);
    updateMigration();

    /* ---------- 4. Ebbinghaus ---------- */
    let reps = [];
    let ebNow = 0;
    const ebMsg = $('#b-eb-msg');

    function retention(t) {
      let v = 100, prev = 0, n = 0;
      const floorFor = i => 10 + 55 * (1 - Math.pow(0.5, i));
      const rateFor = i => 1.5 * Math.pow(0.5, i);
      const ups = reps.filter(r => r <= t).sort((a, b) => a - b);
      ups.forEach(r => {
        v = floorFor(n) + (v - floorFor(n)) * Math.exp(-rateFor(n) * (r - prev));
        v = v + (100 - v) * 0.5;   // повторение поднимает, но не до 100%
        prev = r;
        n++;
      });
      v = floorFor(n) + (v - floorFor(n)) * Math.exp(-rateFor(n) * (t - prev));
      return clamp(v, 0, 100);
    }

    function drawEbbinghaus() {
      const cv = $('#b-ebb');
      const g = ensureCanvas(cv, 280);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      const m = { l: 42, r: 16, t: 16, b: 30 };
      const pw = w - m.l - m.r, ph = h - m.t - m.b;
      const X = d => m.l + (d / 30) * pw;
      const Y = v => m.t + (1 - v / 100) * ph;

      ctx.strokeStyle = 'rgba(120,150,200,.12)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#5d6f92';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      for (let v = 0; v <= 100; v += 25) {
        ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(w - m.r, Y(v)); ctx.stroke();
        ctx.fillText(v + '%', m.l - 8, Y(v) + 4);
      }
      ctx.textAlign = 'center';
      [0, 5, 10, 15, 20, 25, 30].forEach(d => {
        ctx.beginPath(); ctx.moveTo(X(d), m.t + ph); ctx.lineTo(X(d), m.t + ph + 5); ctx.stroke();
        ctx.fillText(d + 'д', X(d), h - 10);
      });

      // repetitions
      reps.forEach(r => {
        ctx.strokeStyle = 'rgba(255,192,122,.28)';
        ctx.beginPath(); ctx.moveTo(X(r), m.t); ctx.lineTo(X(r), m.t + ph); ctx.stroke();
      });

      // curve
      ctx.beginPath();
      for (let d = 0; d <= 30; d += 0.1) {
        const x = X(d), y = Y(retention(d));
        d === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#7be0d2';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // fill under curve
      ctx.lineTo(X(30), m.t + ph);
      ctx.lineTo(m.l, m.t + ph);
      ctx.closePath();
      ctx.fillStyle = 'rgba(127,179,255,.07)';
      ctx.fill();

      // cursor
      const rv = retention(ebNow);
      const cx = X(ebNow), cy = Y(rv);
      ctx.strokeStyle = 'rgba(230,240,255,.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(cx, m.t); ctx.lineTo(cx, m.t + ph); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffc07a'; ctx.fill();
      ctx.strokeStyle = '#08131a'; ctx.lineWidth = 2; ctx.stroke();

      ctx.fillStyle = '#8ea3c7';
      ctx.font = '11.5px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('время с момента заучивания', m.l + 2, m.t + 2);

      $('#b-eb-ret').textContent = Math.round(rv) + '%';
    }

    function renderReps() {
      const box = $('#b-eb-reps');
      if (!reps.length) { box.innerHTML = '<span class="empty">пока нет</span>'; return; }
      box.innerHTML = '';
      reps.slice().sort((a, b) => a - b).forEach(r => {
        const s = document.createElement('span');
        s.className = 'token';
        s.textContent = 'день ' + r;
        box.appendChild(s);
      });
    }

    $('#b-eb-time').addEventListener('input', e => {
      ebNow = Number(e.target.value);
      $('#b-eb-time-out').textContent = ebNow;
      drawEbbinghaus();
    });

    $('#b-eb-rep').addEventListener('click', () => {
      if (reps.some(r => Math.abs(r - ebNow) < 0.3)) {
        ebMsg.textContent = 'В этот момент повторение уже было. Сдвиньте время и повторите позже — интервал и даёт эффект.';
        return;
      }
      reps.push(clamp(ebNow, 0, 30));
      renderReps();
      drawEbbinghaus();
      ebMsg.textContent = 'Повторение в день ' + ebNow + ': спад стал более пологим, но это не сброс на 100%.';
    });

    $('#b-eb-reset').addEventListener('click', () => {
      reps = []; ebNow = 0;
      $('#b-eb-time').value = '0';
      $('#b-eb-time-out').textContent = '0';
      renderReps();
      drawEbbinghaus();
      ebMsg.textContent = 'Повторений ещё не было: кривая падает быстро.';
    });

    renderReps();
    drawEbbinghaus();

    updateCounts();

    watchCanvas($('#b-ltp'), drawLTP);
    watchCanvas($('#b-ebb'), drawEbbinghaus);
  })();

  /* =====================================================================
     PART C — attention
     ===================================================================== */

  /* ---------- 1. Stroop ---------- */
  (function stroop(){
    const COLORS = [
      { k: 'red', name: 'КРАСНЫЙ', hex: '#ff8195' },
      { k: 'blue', name: 'СИНИЙ', hex: '#7be0d2' },
      { k: 'green', name: 'ЗЕЛЁНЫЙ', hex: '#5fd6a4' },
      { k: 'yellow', name: 'ЖЁЛТЫЙ', hex: '#ffcf7a' }
    ];
    const stim = $('#c-stroop-stim'), btnStart = $('#c-stroop-start'), prog = $('#c-stroop-progress'), fb = $('#c-stroop-feedback');
    const outCon = $('#c-stroop-con'), outInc = $('#c-stroop-inc'), outErr = $('#c-stroop-err'), outEff = $('#c-stroop-effect');
    const TARGET_TRIALS = 24;
    let trials = [], idx = 0, active = false, stimAt = 0, correct = null, timers = [];
    let con = [], inc = [], errors = 0;

    function buildTrials() {
      const list = [];
      const half = TARGET_TRIALS / 2;
      for (let i = 0; i < half; i++) {
        const c = Math.floor(Math.random() * 4);
        list.push({ word: c, ink: c, congruent: true });
      }
      while (list.length < TARGET_TRIALS) {
        const w = Math.floor(Math.random() * 4);
        let ink = Math.floor(Math.random() * 4);
        while (ink === w) ink = Math.floor(Math.random() * 4);
        list.push({ word: w, ink, congruent: false });
      }
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    }

    function showTrial() {
      const t = trials[idx];
      if (!t) { finish(); return; }
      stim.textContent = COLORS[t.word].name;
      stim.style.color = COLORS[t.ink].hex;
      stim.style.letterSpacing = '0.06em';
      correct = COLORS[t.ink].k;
      prog.textContent = (idx + 1) + ' / ' + TARGET_TRIALS;
      stimAt = performance.now();
      active = true;
    }

    function answer(key) {
      if (!active) return;
      active = false;
      const rt = performance.now() - stimAt;
      const t = trials[idx];
      const ok = key === correct;
      if (ok) { (t.congruent ? con : inc).push(rt); }
      else {
        errors++;
        (t.congruent ? con : inc).push(rt);
      }
      updateStats();
      fb.textContent = (ok ? 'Верно' : 'Ошибка: чернила были ' + COLORS[t.ink].name.toLowerCase()) + ' · ' + Math.round(rt) + ' мс' + (t.congruent ? ' · конгруэнтная проба' : ' · неконгруэнтная проба');
      idx++;
      const wait = ok ? 520 : 900;
      timers.push(setTimeout(() => {
        stim.textContent = '—';
        stim.style.color = '#e8eefc';
        if (idx >= TARGET_TRIALS) finish();
        else timers.push(setTimeout(showTrial, 260));
      }, wait));
    }

    function avg(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; }

    function updateStats() {
      const c = avg(con), i = avg(inc);
      outCon.textContent = c ? Math.round(c) : '—';
      outInc.textContent = i ? Math.round(i) : '—';
      outErr.textContent = String(errors);
      outEff.textContent = c && i ? (Math.round(i - c) > 0 ? '+' : '') + Math.round(i - c) + ' мс на неконгруэнтных' : '—';
    }

    function finish() {
      active = false;
      btnStart.disabled = false;
      btnStart.textContent = 'Пройти ещё раз';
      stim.textContent = 'Готово';
      stim.style.color = '#8ea3c7';
      stim.style.fontSize = '26px';
      prog.textContent = TARGET_TRIALS + ' / ' + TARGET_TRIALS;
      const c = avg(con), i = avg(inc);
      fb.textContent = i && c
        ? 'Итог: конгруэнтные ' + Math.round(c) + ' мс, неконгруэнтные ' + Math.round(i) + ' мс, ошибок ' + errors + '. Разница ' + Math.round(i - c) + ' мс — это и есть эффект Струпа на ваших данных.'
        : 'Итог: данных мало.';
    }

    function reset() {
      timers.forEach(clearTimeout); timers = [];
      trials = buildTrials(); idx = 0; active = false; errors = 0; con = []; inc = [];
      stim.style.fontSize = '';
      stim.textContent = '—'; stim.style.color = '#e8eefc';
      prog.textContent = '0 / ' + TARGET_TRIALS;
      fb.textContent = 'Нажимайте кнопку цвета чернил, а не слова.';
      updateStats();
    }

    btnStart.addEventListener('click', () => {
      reset();
      btnStart.disabled = true;
      btnStart.textContent = 'Идёт тест…';
      showTrial();
    });

    $$('#c-stroop-btns button').forEach(b => {
      b.addEventListener('pointerdown', e => { e.preventDefault(); answer(b.dataset.color); });
    });

    window.addEventListener('keydown', e => {
      if (!active) return;
      const map = { '1': 'red', '2': 'blue', '3': 'green', '4': 'yellow' };
      if (map[e.key]) { answer(map[e.key]); e.preventDefault(); }
    });

    reset();
  })();

  /* ---------- 2. Jetlag ---------- */
  (function jetlag(){
    const C = hour => Math.sin((hour - 8) / 24 * Math.PI * 2) - 0.15 * Math.exp(-Math.pow(hour - 14, 2) / 4);
    const slider = $('#c-jet-off'), out = $('#c-jet-off-out'), days = $('#c-jet-days'), msgEl = $('#c-jet-msg');
    let offset = 3, anim = null, dayText = 0;

    function draw() {
      const cv = $('#c-jet');
      const g = ensureCanvas(cv, 280);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      const m = { l: 34, r: 14, t: 18, b: 28 };
      const pw = w - m.l - m.r, ph = h - m.t - m.b;
      const X = t => m.l + (t / 24) * pw;
      const Y = v => m.t + (1 - (v + 1.2) / 2.4) * ph;

      // local night
      ctx.fillStyle = 'rgba(90,120,200,.10)';
      ctx.fillRect(X(0), m.t, X(7) - X(0), ph);
      ctx.fillRect(X(22), m.t, X(24) - X(22), ph);

      // zero line + ticks
      ctx.strokeStyle = 'rgba(120,150,200,.14)';
      ctx.beginPath(); ctx.moveTo(m.l, Y(0)); ctx.lineTo(w - m.r, Y(0)); ctx.stroke();
      ctx.fillStyle = '#5d6f92';
      ctx.textAlign = 'center';
      [0, 6, 12, 18, 24].forEach(t => ctx.fillText(pad2(t) + ':00', X(t), h - 8));

      // local light / reference rhythm
      ctx.beginPath();
      for (let t = 0; t <= 24; t += 0.1) {
        const x = X(t), y = Y(C(t));
        t === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(142,155,181,.65)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // internal clock shifted by offset hours
      ctx.beginPath();
      for (let t = 0; t <= 24; t += 0.1) {
        const inner = C(((t - offset) % 24 + 24) % 24);
        const x = X(t), y = Y(inner);
        t === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#7be0d2';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // mismatch arrows
      if (Math.abs(offset) > 0.2) {
        const at = 14;
        const local = C(at), inner = C(((at - offset) % 24 + 24) % 24);
        ctx.strokeStyle = 'rgba(255,129,149,.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(X(at), Y(local)); ctx.lineTo(X(at), Y(inner)); ctx.stroke();
        ctx.fillStyle = '#ff8195';
        ctx.font = '10.5px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('рассинхрон', X(at) + 6, (Y(local) + Y(inner)) / 2);
      }

      ctx.fillStyle = '#8ea3c7';
      ctx.font = '11.5px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('внутренний ритм сдвинут на ' + (offset > 0 ? '+' : '') + offset.toFixed(1).replace('.0', '') + ' ч', m.l + 2, m.t + 2);
    }

    function update() {
      out.textContent = (offset > 0 ? '+' : '') + offset + ' ч';
      days.textContent = Math.abs(offset) <= 0.05 ? '0' : String(Math.round(Math.abs(offset)));
      draw();
    }

    slider.addEventListener('input', () => {
      if (anim) { cancelAnimationFrame(anim); anim = null; }
      offset = Number(slider.value);
      dayText = 0;
      msgEl.textContent = offset === 0 ? 'Часовой пояс не менялся.' : 'Кривая внутренних часов мгновенно сдвинулась: организм живёт по старому времени.';
      update();
    });

    $('#c-jet-run').addEventListener('click', () => {
      if (anim) return;
      const from = offset, dur = Math.max(900, Math.abs(from) * 420);
      const start = performance.now();
      msgEl.textContent = 'Адаптация идёт: внутренние часы подстраиваются примерно сутки на каждый час сдвига.';
      function step(now) {
        const p = clamp((now - start) / dur, 0, 1);
        offset = from * (1 - p);
        dayText = Math.ceil(Math.abs(from) * p);
        slider.value = String(Math.round(offset));
        if (dayText > 0) msgEl.textContent = 'Идёт день ' + dayText + ' адаптации.';
        update();
        if (p < 1) anim = requestAnimationFrame(step);
        else {
          anim = null; offset = 0; slider.value = '0';
          update();
          msgEl.textContent = 'Ритм подстроился к новому поясу. Для сдвига ' + Math.abs(from) + ' ч потребовалось около ' + Math.abs(from) + ' суток.';
        }
      }
      anim = requestAnimationFrame(step);
    });

    $('#c-jet-reset').addEventListener('click', () => {
      if (anim) { cancelAnimationFrame(anim); anim = null; }
      offset = 3; slider.value = '3';
      msgEl.textContent = 'Часовой пояс не менялся.';
      days.textContent = '3';
      update();
    });

    msgEl.textContent = 'Внутренние часы сдвинуты на ' + offset + ' ч относительно местного времени.';
    update();
    watchCanvas($('#c-jet'), draw);
  })();

  /* ---------- 3. sleep debt ---------- */
  (function sleepDebt(){
    const box = $('#c-debt-sliders');
    const defaults = [8, 8, 8, 8, 8, 8, 8];
    let values = defaults.slice();

    function build() {
      box.innerHTML = '';
      values.forEach((v, i) => {
        const field = document.createElement('div');
        field.className = 'field';
        field.style.marginBottom = '6px';
        field.innerHTML = '<label for="c-debt-' + i + '"><span>День ' + (i + 1) + '</span><output></output></label>' +
          '<input type="range" id="c-debt-' + i + '" min="0" max="12" step="0.5" value="' + v + '">';
        const input = field.querySelector('input');
        const out = field.querySelector('output');
        out.textContent = v + ' ч';
        input.addEventListener('input', () => {
          values[i] = Number(input.value);
          out.textContent = values[i] + ' ч';
          recompute();
        });
        box.appendChild(field);
      });
    }

    function compute() {
      const perDay = [];
      let debt = 0;
      const cum = [];
      values.forEach(v => {
        if (v < 8) {
          debt += (8 - v);
          perDay.push({ type: 'deficit', delta: -(8 - v) });
        } else {
          const repay = Math.min(debt, (v - 8) * 0.5);
          debt -= repay;
          perDay.push({ type: 'surplus', delta: repay });
        }
        cum.push(debt);
      });
      return { debt, perDay, cum };
    }

    function draw(res) {
      const cv = $('#c-debt-chart');
      const g = ensureCanvas(cv, 190);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      const m = { l: 26, r: 10, t: 14, b: 22 };
      const pw = w - m.l - m.r, ph = h - m.t - m.b;
      const sq = pw / 7;
      const maxH = 12;
      const Y = v => m.t + (1 - v / maxH) * ph;

      ctx.strokeStyle = 'rgba(120,150,200,.13)';
      for (let v = 0; v <= 12; v += 4) {
        ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(w - m.r, Y(v)); ctx.stroke();
        ctx.fillStyle = '#4f6388';
        ctx.font = '10px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(v + 'ч', m.l - 5, Y(v) + 3);
      }

      values.forEach((v, i) => {
        const x = m.l + sq * i + sq * 0.2;
        const bw = sq * 0.6;
        ctx.fillStyle = v < 8 ? 'rgba(255,129,149,.6)' : 'rgba(95,214,164,.55)';
        ctx.fillRect(x, Y(v), bw, Y(0) - Y(v));
        ctx.fillStyle = '#4f6388';
        ctx.font = '10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Д' + (i + 1), x + bw / 2, h - 7);
      });

      // 8h baseline
      ctx.strokeStyle = 'rgba(127,179,255,.5)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(m.l, Y(8)); ctx.lineTo(w - m.r, Y(8)); ctx.stroke();
      ctx.setLineDash([]);
    }

    function recompute() {
      const res = compute();
      const total = res.debt;
      $('#c-debt-total').textContent = total.toFixed(1).replace('.0', '') + ' ч';
      $('#c-debt-bar').style.width = clamp(total / 20 * 100, 0, 100).toFixed(1) + '%';
      draw(res);
      const msg = $('#c-debt-msg');
      if (total <= 0.05) msg.textContent = 'Долга нет: все ночи не короче 8 часов.';
      else if (total < 4) msg.textContent = 'Небольшой долг. Уже сказывается на бдительности, хотя субъективно не всегда заметен.';
      else if (total < 10) msg.textContent = 'Заметный долг: часть ночей не короче 8 часов вернула только ' + Math.round((1 - total / Math.max(1, values.reduce((s, v) => s + Math.max(0, 8 - v), 0))) * 100) + '% недосыпа.';
      else msg.textContent = 'Большой долг. Одна отсыпная ночь не закрывает его: возврат идёт примерно вполовину медленнее накопления.';
    }

    $('#c-debt-reset').addEventListener('click', () => {
      values = defaults.slice();
      build();
      recompute();
    });

    build();
    recompute();
    watchCanvas($('#c-debt-chart'), recompute);
  })();

  /* ---------- 4. digit span ---------- */
  (function digitSpan(){
    const show = $('#c-digit-show'), input = $('#c-digit-input'), check = $('#c-digit-check'), startBtn = $('#c-digit-start');
    const msg = $('#c-digit-msg'), levelOut = $('#c-digit-level'), bestOut = $('#c-digit-best');
    let level = 3, best = null, seq = [], phase = 'idle', timers = [];

    function clearTimers() { timers.forEach(clearTimeout); timers = []; }

    function begin() {
      clearTimers();
      seq = [];
      for (let i = 0; i < level; i++) seq.push(String(Math.floor(Math.random() * 10)));
      phase = 'show';
      input.value = '';
      input.disabled = true;
      check.disabled = true;
      levelOut.textContent = String(level);
      msg.textContent = 'Смотрите внимательно: ' + level + ' цифр.';
      show.style.fontSize = '';

      seq.forEach((d, i) => {
        timers.push(setTimeout(() => {
          show.textContent = d;
          timers.push(setTimeout(() => { show.textContent = '·'; }, 620));
        }, i * 820));
      });
      timers.push(setTimeout(() => {
        show.textContent = '?'; show.style.color = '#8ea3c7';
        phase = 'input';
        input.disabled = false; check.disabled = false;
        input.focus();
        msg.textContent = 'Введите цифры по порядку и нажмите «Проверить».';
      }, seq.length * 820 + 300));
    }

    function checkAnswer() {
      if (phase !== 'input') return;
      const given = input.value.replace(/\D/g, '');
      if (!given) { msg.textContent = 'Введите последовательность.'; return; }
      phase = 'done';
      input.disabled = true; check.disabled = true;
      const ok = given === seq.join('');
      if (ok) {
        best = Math.max(best || 0, level);
        bestOut.textContent = String(best);
        msg.textContent = 'Верно: ' + seq.join(' ') + '. Следующая длина — ' + (level + 1) + '.';
        show.textContent = '\u2713'; show.style.color = '#5fd6a4';
        level++;
        levelOut.textContent = String(level);
        timers.push(setTimeout(begin, 1100));
      } else {
        const span = Math.max(0, level - 1);
        best = Math.max(best || 0, span);
        bestOut.textContent = String(best);
        show.textContent = '\u2717'; show.style.color = '#ff8195';
        msg.textContent = 'Ошибка. Было: ' + seq.join(' ') + '. Ваш объём удержания в этом тесте — около ' + span + ' цифр. Нажмите «Начать», чтобы попробовать снова.';
        level = 3;
        levelOut.textContent = '3';
        startBtn.textContent = 'Начать';
      }
    }

    startBtn.addEventListener('click', () => { level = Number(levelOut.textContent) || 3; begin(); });
    check.addEventListener('click', checkAnswer);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
  })();

  /* ---------- 5. EEG quiz ---------- */
  (function quiz(){
    const QUESTIONS = [
      { stage: 'N3', eeg: 'n3', why: 'Медленные высокоамплитудные дельта-волны — это N3, глубокий медленноволновой сон.' },
      { stage: 'N2', eeg: 'n2', why: 'Веретёна (вспышки 12–14 Гц) и К-комплексы — маркеры N2, других таких признаков нет ни у одной стадии.' },
      { stage: 'REM', eeg: 'rem', why: 'Быстрый низкоамплитудный ритм, похожий на бодрствование, — «парадокс» REM; в части A к нему добавлены быстрые движения глаз и атония.' },
      { stage: 'N1', eeg: 'theta', why: 'Тета-фон и переход от альфа к более медленным волнам — дремота N1.' },
      { stage: 'W', eeg: 'beta', why: 'Быстрый десинхронизированный бета-ритм — бодрствование с открытыми глазами.' }
    ];
    let qi = 0, answered = false;
    const canvas = $('#c-quiz-eeg'), opts = $('#c-quiz-opts'), feedback = $('#c-quiz-feedback'), title = $('#c-quiz-title');

    function draw(kind) {
      const g = ensureCanvas(canvas, 150);
      if (!g) return;
      const { ctx, w, h } = g;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#08131a'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(120,150,200,.10)';
      for (let y = h * 0.25; y < h; y += h * 0.25) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      const sig = window.__eegSignal || (() => 0);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 1.5) {
        const t = (x / w) * 3.2;
        const v = sig(kind, t);
        const y = h / 2 - v * 0.27 * h;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#b9d4ff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    function render() {
      const q = QUESTIONS[qi];
      answered = false;
      title.textContent = 'Вопрос ' + (qi + 1) + ' из ' + QUESTIONS.length;
      feedback.textContent = 'Выберите вариант.';
      feedback.style.color = '';
      draw(q.eeg);
      $$('button', opts).forEach(b => {
        b.disabled = false;
        b.classList.remove('correct', 'wrong');
      });
    }

    $$('button', opts).forEach(b => {
      b.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const q = QUESTIONS[qi];
        const ok = b.dataset.stage === q.stage;
        b.classList.add(ok ? 'correct' : 'wrong');
        $$('button', opts).forEach(x => {
          x.disabled = true;
          if (x.dataset.stage === q.stage) x.classList.add('correct');
        });
        feedback.textContent = (ok ? 'Верно. ' : 'Нет. ') + q.why;
        feedback.style.color = ok ? '#b7f0cd' : '#ffc2cb';
      });
    });

    $('#c-quiz-next').addEventListener('click', () => {
      qi = (qi + 1) % QUESTIONS.length;
      render();
    });

    render();
    watchCanvas(canvas, () => draw(QUESTIONS[qi].eeg));
  })();

  /* ---------- 6. cocktail party ---------- */
  (function cocktail(){
    const box = $('#c-streams');
    const streams = $$('.stream', box);
    const set = mode => { box.dataset.listen = mode; };
    $('#c-stream-a').addEventListener('click', () => set('a'));
    $('#c-stream-b').addEventListener('click', () => set('b'));
    $('#c-stream-both').addEventListener('click', () => set('both'));

    if (reduceMotion.matches) {
      streams.forEach(s => { s.style.animation = 'none'; });
    } else if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        entries.forEach(e => {
          streams.forEach(s => { s.style.animationPlayState = e.isIntersecting ? 'running' : 'paused'; });
        });
      }).observe(box);
    }
  })();

  /* ---------- 7. divided attention ---------- */
  (function divided(){
    const padC = $('#c-pad-circle'), padT = $('#c-pad-tri');
    const nextBtn = $('#c-arena-next'), resetBtn = $('#c-arena-reset');
    const countInput = $('#c-arena-count'), msg = $('#c-arena-msg');
    const timeEl = $('#c-arena-time'), hitsEl = $('#c-arena-hits'), trisEl = $('#c-arena-tris'), phaseEl = $('#c-arena-phase');
    const resBox = $('#c-arena-results');
    const ROUND_MS = 15000;

    const S = {
      phase: 'idle', raf: 0, endAt: 0, nextCircle: 0, nextTri: 0,
      circlesShown: 0, hits: 0, trisShown: 0, lastTriAnswer: null,
      log: {},
      soloTriShown: 0
    };

    function clearShapes() {
      $$('.target, .tri', padC).forEach(n => n.remove());
      $$('.target, .tri', padT).forEach(n => n.remove());
    }

    function updateCounters() {
      hitsEl.textContent = String(S.hits);
      trisEl.textContent = S.phase === 'tri' ? String(S.trisShown) : (S.phase === 'combined' ? '?' : String(S.trisShown));
    }

    function spawnCircle() {
      const pad = padC;
      const w = pad.clientWidth, h = pad.clientHeight;
      const size = 46;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'target';
      el.style.width = el.style.height = size + 'px';
      el.style.left = (16 + Math.random() * Math.max(10, w - size - 32)) + 'px';
      el.style.top = (34 + Math.random() * Math.max(10, h - size - 56)) + 'px';
      el.setAttribute('aria-label', 'Круг');
      const die = setTimeout(() => { if (el.parentNode) el.remove(); }, 1050);
      el.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        clearTimeout(die);
        el.remove();
        S.hits++;
        hitsEl.textContent = String(S.hits);
      });
      pad.appendChild(el);
      S.circlesShown++;
      if (pad.children.length > 14) pad.children[1] && pad.children[1].remove();
    }

    function spawnTri() {
      const pad = padT;
      const w = pad.clientWidth, h = pad.clientHeight;
      const el = document.createElement('div');
      el.className = 'tri';
      el.style.left = (18 + Math.random() * Math.max(10, w - 60)) + 'px';
      el.style.top = (34 + Math.random() * Math.max(10, h - 80)) + 'px';
      pad.appendChild(el);
      S.trisShown++;
      trisEl.textContent = String(S.trisShown);
      setTimeout(() => { el.remove(); }, 980);
      if (pad.children.length > 14) pad.children[1] && pad.children[1].remove();
    }

    let arenaTimer = 0;
    let pausedAt = 0;
    function stopTimer() {
      if (arenaTimer) clearInterval(arenaTimer);
      arenaTimer = 0;
    }
    function startTimer() {
      stopTimer();
      arenaTimer = setInterval(tick, 100);
      tick();
    }
    // a hidden tab freezes the round instead of silently ending it
    document.addEventListener('visibilitychange', () => {
      const running = S.phase === 'circle' || S.phase === 'tri' || S.phase === 'combined';
      if (document.hidden) {
        if (running) pausedAt = performance.now();
        stopTimer();
      } else if (pausedAt) {
        const shift = performance.now() - pausedAt;
        S.endAt += shift;
        S.nextCircle += shift;
        S.nextTri += shift;
        pausedAt = 0;
        if (running) startTimer();
      }
    });
    function tick() {
      const now = performance.now();
      if (S.phase === 'circle' || S.phase === 'combined') {
        if (now >= S.nextCircle) {
          spawnCircle();
          S.nextCircle = now + 750 + Math.random() * 650;
        }
      }
      if (S.phase === 'tri' || S.phase === 'combined') {
        if (now >= S.nextTri) {
          spawnTri();
          S.nextTri = now + 700 + Math.random() * 450;
        }
      }
      if (S.phase === 'circle' || S.phase === 'tri' || S.phase === 'combined') {
        const left = Math.max(0, S.endAt - now);
        timeEl.textContent = (left / 1000).toFixed(1) + ' с';
        if (left <= 0) endRound();
      }
    }

    function startRound(phase) {
      clearShapes();
      clearTimeout(S._missTimer);
      S.phase = phase;
      S.hits = 0; S.circlesShown = 0; S.trisShown = 0;
      S.nextCircle = 0; S.nextTri = 0;
      S.endAt = performance.now() + ROUND_MS;
      timeEl.textContent = (ROUND_MS / 1000).toFixed(1) + ' с';
      updateCounters();
      countInput.value = '';
      countInput.disabled = true;
      if (phase === 'circle') {
        phaseEl.textContent = 'Раунд 1: только круги';
        msg.textContent = 'Кликайте по каждому кругу. Треугольники пока не считаем.';
        nextBtn.textContent = 'Идёт раунд…';
        nextBtn.disabled = true;
      } else if (phase === 'tri') {
        phaseEl.textContent = 'Раунд 2: только треугольники';
        msg.textContent = 'Считайте треугольники молча. В конце введите их число.';
        nextBtn.textContent = 'Идёт раунд…';
        nextBtn.disabled = true;
      } else {
        phaseEl.textContent = 'Раунд 3: обе задачи вместе';
        msg.textContent = 'Теперь одновременно: кликайте по кругам и считайте треугольники.';
        nextBtn.textContent = 'Идёт раунд…';
        nextBtn.disabled = true;
      }
      startTimer();
    }

    function endRound() {
      stopTimer();
      clearShapes();
      const phase = S.phase;
      S.phase = 'wait';
      timeEl.textContent = '0.0 с';
      if (phase === 'circle') {
        S.log.circleSolo = { hits: S.hits, shown: S.circlesShown };
        phaseEl.textContent = 'Раунд 1 завершён';
        msg.textContent = 'Круги отдельно: ' + S.hits + ' из ' + S.circlesShown + '. Дальше — только треугольники.';
        nextBtn.disabled = false;
        nextBtn.textContent = 'Дальше: только треугольники';
        S.phase = 'circle-done';
      } else if (phase === 'tri') {
        S.soloTriShown = S.trisShown;
        phaseEl.textContent = 'Раунд 2 завершён';
        msg.textContent = 'Сколько треугольников вы насчитали? Введите число и нажмите «Проверить счёт».';
        countInput.disabled = false;
        countInput.focus();
        nextBtn.disabled = false;
        nextBtn.textContent = 'Проверить счёт';
        S.phase = 'tri-done';
      } else if (phase === 'combined') {
        S.log.combined = { hits: S.hits, shown: S.circlesShown };
        S.combinedTriShown = S.trisShown;
        phaseEl.textContent = 'Раунд 3 завершён';
        msg.textContent = 'Сколько треугольников было вместе с кругами? Введите число.';
        countInput.disabled = false;
        countInput.focus();
        nextBtn.disabled = false;
        nextBtn.textContent = 'Проверить счёт';
        S.phase = 'combined-done';
      }
    }

    function renderResults() {
      const rows = [];
      const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
      const triCell = (ans, shown) => {
        if (ans == null) return '—';
        const acc = Math.max(0, 1 - Math.abs(ans - shown) / Math.max(1, shown));
        return Math.round(acc * 100) + '% (' + ans + '/' + shown + ')';
      };
      const cs = S.log.circleSolo;
      const cd = S.log.combined;

      rows.push('<div class="rrow head"><span>Сессия</span><span>Круги</span><span>Треугольники (ответ/было)</span></div>');
      if (cs) rows.push('<div class="rrow"><span>По отдельности</span><span>' + pct(cs.hits, cs.shown) + ' (' + cs.hits + '/' + cs.shown + ')</span><span>' + triCell(S.log.triSolo, S.soloTriShown) + '</span></div>');
      if (cd) rows.push('<div class="rrow"><span>Вместе</span><span>' + pct(cd.hits, cd.shown) + ' (' + cd.hits + '/' + cd.shown + ')</span><span>' + triCell(S.log.triCombined, S.combinedTriShown) + '</span></div>');
      if (!cs) rows.push('<div class="rrow"><span>Пока нет данных</span><span>—</span><span>—</span></div>');
      resBox.innerHTML = rows.join('');
    }

    function finalSummary() {
      const cs = S.log.circleSolo, cd = S.log.combined;
      const soloErr = S.log.triSolo != null ? Math.abs(S.log.triSolo - S.soloTriShown) : null;
      const combErr = S.log.triCombined != null ? Math.abs(S.log.triCombined - S.combinedTriShown) : null;
      const parts = [];
      if (cs && cd && cs.shown) parts.push('круги: ' + Math.round(cs.hits / cs.shown * 100) + '% против ' + Math.round(cd.hits / cd.shown * 100) + '% вместе');
      if (soloErr != null && combErr != null) parts.push('ошибка счёта: ' + soloErr + ' против ' + combErr);
      msg.innerHTML = '<b>Итог.</b> ' + (parts.length ? parts.join('; ') + '. ' : '') +
        'Любая потеря — цена переключения: внимание не выполняет две задачи параллельно, оно быстро переключается, и на каждом переключении что-то теряется.';
      phaseEl.textContent = 'Готово';
      nextBtn.disabled = false;
      nextBtn.textContent = 'Пройти заново';
    }

    nextBtn.addEventListener('click', () => {
      if (S.phase === 'idle' || S.phase === 'reset') { S.log = {}; renderResults(); startRound('circle'); }
      else if (S.phase === 'circle-done') startRound('tri');
      else if (S.phase === 'tri-done') {
        const v = Number(countInput.value.replace(/\D/g, ''));
        if (!v) { msg.textContent = 'Введите число треугольников.'; return; }
        S.log.triSolo = v;
        renderResults();
        startRound('combined');
      }
      else if (S.phase === 'combined-done') {
        const v = Number(countInput.value.replace(/\D/g, ''));
        if (!v) { msg.textContent = 'Введите число треугольников.'; return; }
        S.log.triCombined = v;
        S.phase = 'done';
        renderResults();
        finalSummary();
      }
      else if (S.phase === 'done') { S.log = {}; renderResults(); startRound('circle'); }
    });

    resetBtn.addEventListener('click', () => {
      stopTimer();
      clearShapes();
      S.phase = 'reset'; S.log = {};
      S.hits = 0; S.trisShown = 0; S.circlesShown = 0;
      timeEl.textContent = '—';
      phaseEl.textContent = 'Ожидание';
      hitsEl.textContent = '0'; trisEl.textContent = '0';
      countInput.value = ''; countInput.disabled = true;
      nextBtn.disabled = false;
      nextBtn.textContent = 'Начать: только круги';
      msg.textContent = 'Три раунда по 15 секунд.';
      S.phase = 'idle';
      renderResults();
    });

    renderResults();
    updateCounters();
  })();

  /* =====================================================================
     PART D — Brain3DViewer (2D canvas, matrix projection, z-sort)
     ===================================================================== */
  (function partD(){
    const DEG = Math.PI / 180;
    const clamp01 = v => Math.min(1, Math.max(0, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    // smooth S-curve for the clinical progression (0..1)
    const easeInOutCubic = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

    const LABELS = {
      prefrontalL: 'ПФК лев.', prefrontalR: 'ПФК прав.',
      temporalL: 'височная лев.', temporalR: 'височная прав.',
      parietalL: 'теменная лев.', parietalR: 'теменная прав.',
      hippocampusL: 'гиппокамп лев.', hippocampusR: 'гиппокамп прав.',
      thalamusL: 'таламус лев.', thalamusR: 'таламус прав.',
      mdL: 'MD/AV таламуса', mdR: 'MD/AV таламуса',
      trnL: 'TRN', trnR: 'TRN', olive: 'нижние оливы', cingulate: 'поясная кора',
      lc: 'голубое пятно', tmn: 'TMN', sld: 'SLD', vlpo: 'VLPO', amygdala: 'амигдала',
      vmn: 'ВМЯ', pvn: 'ПВЯ', ofc: 'ОФК',
      iplR: 'нижняя теменная', tpjR: 'TPJ', fefL: 'FEF', fefR: 'FEF',
      splL: 'верхняя теменная', splR: 'верхняя теменная',
      ba19L: 'поле 19', ba19R: 'поле 19', acc: 'ACC', sma: 'SMA', mpfc: 'МПФК',
      vta: 'VTA', ras: 'РАС',
      fornix: 'свод', avL: 'передний таламус', avR: 'передний таламус',
      pag: 'ПАГ', entorhinalL: 'энторинальная кора', entorhinalR: 'энторинальная кора',
      meynertL: 'ядро Мейнерта', meynertR: 'ядро Мейнерта',
      ca1L: 'CA1', ca1R: 'CA1', subiculum: 'субикулум',
      hypothalamus: 'гипоталамус', mammillary: 'мамиллярные тела',
      striatumL: 'стриатум лев.', striatumR: 'стриатум прав.',
      cerebellum: 'мозжечок', brainstem: 'ствол', raphe: 'ядра шва'
    };

    const POS = {
      prefrontalL: [-0.46, 0.40, 0.92], prefrontalR: [0.46, 0.40, 0.92],
      temporalL: [-0.90, -0.26, 0.24], temporalR: [0.90, -0.26, 0.24],
      parietalL: [-0.66, 0.52, -0.40], parietalR: [0.66, 0.52, -0.40],
      hippocampusL: [-0.48, -0.34, 0.06], hippocampusR: [0.48, -0.34, 0.06],
      thalamusL: [-0.17, -0.02, -0.10], thalamusR: [0.17, -0.02, -0.10],
      mdL: [-0.15, 0.02, -0.10], mdR: [0.15, 0.02, -0.10],
      trnL: [-0.33, 0.02, -0.10], trnR: [0.33, 0.02, -0.10],
      olive: [0, -0.84, -0.34], cingulate: [0, 0.46, -0.05],
      lc: [0.09, -0.80, -0.40], tmn: [0, -0.26, 0.0], sld: [0, -0.98, -0.50],
      vlpo: [-0.28, -0.18, 0.22], amygdala: [0.78, -0.18, 0.30],
      vmn: [0, -0.30, 0.10], pvn: [0.12, -0.16, 0.0], ofc: [0.42, 0.06, 0.90],
      iplR: [0.74, 0.30, -0.02], tpjR: [0.80, 0.26, 0.20],
      fefL: [-0.46, 0.54, 0.55], fefR: [0.46, 0.54, 0.55],
      splL: [-0.58, 0.66, -0.28], splR: [0.58, 0.66, -0.28],
      ba19L: [-0.50, 0.15, -0.90], ba19R: [0.50, 0.15, -0.90],
      acc: [0, 0.50, 0.42], sma: [0, 0.58, 0.05], mpfc: [0, 0.36, 0.85],
      vta: [0, -0.66, -0.15], ras: [0, -0.90, -0.30],
      fornix: [0.05, 0.16, 0.32], avL: [-0.13, 0.14, 0.02], avR: [0.13, 0.14, 0.02],
      pag: [0, -0.50, -0.55],
      entorhinalL: [-0.62, -0.42, 0.42], entorhinalR: [0.62, -0.42, 0.42],
      meynertL: [-0.28, -0.34, 0.28], meynertR: [0.28, -0.34, 0.28],
      ca1L: [-0.54, -0.32, -0.06], ca1R: [0.54, -0.32, -0.06],
      subiculum: [0.5, -0.42, -0.18],
      hypothalamus: [0, -0.19, 0.13], mammillary: [0, -0.40, 0.27],
      striatumL: [-0.44, 0.08, 0.28], striatumR: [0.44, 0.08, 0.28],
      cerebellum: [0, -0.62, -0.92], brainstem: [0, -0.88, -0.22],
      raphe: [0, -0.82, -0.32]
    };

    const MODELS = {
      ffi: {
        focus: ['mdL', 'mdR', 'trnL', 'trnR', 'olive', 'cingulate'],
        shrink: 0.5,
        tracts: [['mdL', 'cingulate'], ['mdR', 'prefrontalR'], ['trnL', 'mdL'], ['olive', 'mdR']],
        pulses: [12, 1],
        rhythm: ['веретёна 12–14 Гц', 'дезорганизация NREM'],
        eeg: { f0: 12, a0: 0.45, f1: 1.8, a1: 0.95 },
        stages: ['норма', 'прионная инвазия', 'атрофия MD/AV']
      },
      narco: {
        focus: ['hypothalamus', 'lc', 'raphe', 'tmn', 'sld', 'vlpo', 'amygdala'],
        shrink: 0.62,
        tracts: [['hypothalamus', 'lc'], ['hypothalamus', 'raphe'], ['hypothalamus', 'tmn'], ['hypothalamus', 'vlpo'], ['amygdala', 'sld'], ['sld', 'brainstem']],
        pulses: [12, 2],
        rhythm: ['альфа 8–12 Гц', 'SOREMP, десинхронизация'],
        eeg: { f0: 10, a0: 0.5, f1: 6.5, a1: 0.45 },
        stages: ['норма', 'гибель орексина', 'дестабилизация флип-флоп']
      },
      kls: {
        focus: ['mdL', 'mdR', 'vmn', 'pvn', 'prefrontalL', 'prefrontalR', 'ofc'],
        shrink: 0.3,
        lesion: { node: 'mdL', color: '#ffb27a', radius: 0.4 },
        vascular: true,
        tracts: [['mdL', 'prefrontalL'], ['mdR', 'ofc'], ['vmn', 'ofc'], ['pvn', 'mdR']],
        pulses: [10, 5],
        rhythm: ['альфа 8–12 Гц', 'тета 5–7 Гц, дефицит N3'],
        eeg: { f0: 9.5, a0: 0.5, f1: 5.5, a1: 0.85 },
        stages: ['норма', 'нейровоспаление', 'эпизод гиперсомнии']
      },
      alz: {
        focus: ['entorhinalL', 'entorhinalR', 'hippocampusL', 'hippocampusR', 'ca1L', 'ca1R', 'temporalL', 'temporalR', 'meynertL', 'meynertR'],
        shrink: 0.4,
        tracts: [['entorhinalL', 'hippocampusL'], ['hippocampusL', 'ca1L'], ['ca1L', 'subiculum'], ['meynertL', 'prefrontalL'], ['ca1R', 'temporalR']],
        pulses: [10, 4],
        rhythm: ['альфа 8–12 Гц', 'тета/дельта, альфа замедлен'],
        eeg: { f0: 9.5, a0: 0.5, f1: 3.4, a1: 0.8 },
        stages: ['норма', 'амилоид и тау', 'атрофия гиппокампа']
      },
      kors: {
        focus: ['mammillary', 'fornix', 'avL', 'avR', 'mdL', 'mdR', 'cingulate', 'pag'],
        shrink: 0.4,
        tracts: [['hippocampusL', 'fornix'], ['fornix', 'mammillary'], ['mammillary', 'avL'], ['avL', 'cingulate'], ['avL', 'mdL'], ['mdL', 'pag']],
        pulses: [10, 3],
        rhythm: ['тета-синхронизация', 'диффузное замедление'],
        eeg: { f0: 9, a0: 0.5, f1: 3.0, a1: 0.7 },
        stages: ['норма', 'дефицит тиамина', 'некроз сосцевидных тел']
      },
      tga: {
        focus: ['ca1L', 'ca1R', 'hippocampusL', 'hippocampusR', 'subiculum'],
        shrink: 0.18,
        lesion: { node: 'ca1L', color: '#ff5b6e', radius: 0.2 },
        tracts: [['entorhinalL', 'hippocampusL'], ['hippocampusL', 'ca1L'], ['ca1L', 'subiculum']],
        pulses: [10, 4],
        rhythm: ['альфа 8–12 Гц', 'транзиторное угнетение'],
        eeg: { f0: 9.5, a0: 0.5, f1: 4.0, a1: 0.5 },
        stages: ['норма', 'корковая депрессия', 'амнестическая лакуна']
      },
      neglect: {
        focus: ['iplR', 'tpjR', 'fefR', 'fefL', 'splR'],
        shrink: 0.3,
        lesion: { node: 'iplR', color: '#ff5b6e', radius: 0.34 },
        vascular: true,
        tracts: [['iplR', 'fefR'], ['tpjR', 'fefR'], ['splR', 'fefR'], ['iplR', 'splR']],
        pulses: [10, 3],
        rhythm: ['альфа 8–12 Гц', 'очаговое замедление справа'],
        eeg: { f0: 9.5, a0: 0.5, f1: 3.5, a1: 0.75 },
        stages: ['норма', 'ишемия правой теменной', 'neglect-синдром']
      },
      balint: {
        focus: ['splL', 'splR', 'ba19L', 'ba19R', 'fefL', 'fefR'],
        shrink: 0.35,
        lesions: [
          { node: 'splL', color: '#ff8a7a', radius: 0.3 },
          { node: 'splR', color: '#ff8a7a', radius: 0.3 }
        ],
        vascular: true,
        tracts: [['ba19L', 'splL'], ['ba19R', 'splR'], ['splL', 'fefL'], ['splR', 'fefR']],
        pulses: [10, 4],
        rhythm: ['альфа 8–12 Гц', 'диффузное замедление'],
        eeg: { f0: 9.5, a0: 0.5, f1: 3.2, a1: 0.8 },
        stages: ['норма', 'водораздельный инфаркт', 'симультанагнозия']
      },
      mutism: {
        focus: ['acc', 'sma', 'mpfc', 'vta', 'ras', 'mdL'],
        shrink: 0.35,
        lesions: [{ node: 'acc', color: '#ffb27a', radius: 0.32 }],
        tracts: [['vta', 'acc'], ['acc', 'sma'], ['acc', 'mpfc'], ['ras', 'acc']],
        pulses: [11, 2],
        rhythm: ['альфа 8–12 Гц', 'тета/дельта, реактивность сохранена'],
        eeg: { f0: 9.5, a0: 0.5, f1: 2.5, a1: 0.9 },
        stages: ['норма', 'инфаркт ПМА', 'акинетический мутизм']
      }
    };

    /* ---------- shared brain geometry ---------- */
    function buildScene(lod) {
      const V = [];
      const F = [];
      const stepU = lod ? 8 : 18;
      const stepV = lod ? 12 : 24;

      // gyri: a shallow surface ripple makes the shell read as folded cortex
      function addEllipsoid(cx, cy, cz, rx, ry, rz, nu, nv, color, alpha, stroke, gyri, gAmt, flat, taper, bulges) {
        const base = V.length / 3;
        const g1 = gyri ? gyri[0] : 0;
        const g2 = gyri ? gyri[1] : 0;
        for (let i = 0; i <= nu; i++) {
          const ph = -Math.PI / 2 + Math.PI * i / nu;
          const cp = Math.cos(ph), sp = Math.sin(ph);
          for (let j = 0; j <= nv; j++) {
            const th = 2 * Math.PI * j / nv;
            // two ripple bands: cortex reads as irregular folds, not a quilted ball
            const w = gyri ? 1 + gAmt * Math.sin(g1 * th + 0.6) * Math.sin(g2 * ph + 0.4)
              + gAmt * 0.45 * Math.sin(g1 * 1.7 * th + 1.1) * Math.cos(g2 * 0.8 * ph) : 1;
            // taper narrows the occipital pole, so the silhouette is a brain, not an egg
            const xr = taper ? rx * (1 + taper * Math.sin(th)) : rx;
            let yy = cy + ry * sp * w;
            // flattened base: a brain sits on a flat bottom, not a sphere
            if (flat) {
              const under = cy - ry * 0.45;
              if (yy < under) yy = under - (under - yy) * 0.5;
            }
            let X = cx + xr * cp * Math.cos(th) * w;
            let Y = yy;
            let Z = cz + rz * cp * Math.sin(th) * w;
            // smooth local bulges merge the temporal lobe into the hemisphere (no extra seam)
            if (bulges) {
              for (let b = 0; b < bulges.length; b++) {
                const B = bulges[b];
                const dx = X - B[0], dy = Y - B[1], dz = Z - B[2];
                const d2 = dx * dx + dy * dy + dz * dz;
                const f = B[4] * Math.exp(-d2 / (2 * B[3] * B[3]));
                if (f > 0.001) {
                  const dl = Math.sqrt(d2) || 1;
                  X += dx / dl * f; Y += dy / dl * f; Z += dz / dl * f;
                }
              }
            }
            V.push(X, Y, Z);
          }
        }
        const rgb = parseInt(color.slice(1, 3), 16) + ',' + parseInt(color.slice(3, 5), 16) + ',' + parseInt(color.slice(5, 7), 16);
        const fill = 'rgba(' + rgb + ',' + alpha + ')';
        const line = 'rgba(' + rgb + ',' + (stroke * 0.55).toFixed(3) + ')';
        for (let i = 0; i < nu; i++) {
          for (let j = 0; j < nv; j++) {
            const a = base + i * (nv + 1) + j;
            // a valley of the fold ripple is a sulcus: shade it a touch darker
            let crease = false;
            if (gyri) {
              const thc = 2 * Math.PI * (j + 0.5) / nv;
              const phc = -Math.PI / 2 + Math.PI * (i + 0.5) / nu;
              const fv = Math.sin(g1 * thc + 0.6) * Math.sin(g2 * phc + 0.4)
                + 0.45 * Math.sin(g1 * 1.7 * thc + 1.1) * Math.cos(g2 * 0.8 * phc);
              crease = fv < -0.15;
            }
            F.push({ v: [a, a + nv + 1, a + nv + 2, a + 1], fill, line, crease });
          }
        }
      }

      // hemispheres: a narrow midline gap gives the longitudinal fissure
      addEllipsoid(-0.52, 0.06, 0.02, 0.62, 0.56, 0.96, stepU, stepV, '#1e6b82', 0.30, 0.95, [13, 7], 0.06, true, 0.03, [[-0.50, -0.42, 0.30, 0.34, 0.18]]);
      addEllipsoid(0.52, 0.06, 0.02, 0.62, 0.56, 0.96, stepU, stepV, '#1e6b82', 0.30, 0.95, [13, 7], 0.06, true, 0.03, [[0.50, -0.42, 0.30, 0.34, 0.18]]);
      // cerebellum with fine folia, tucked behind the occipital lobes
      addEllipsoid(0, -0.66, -0.95, 0.30, 0.18, 0.24, 8, 14, '#175a70', 0.20, 1.0, [18, 3], 0.07);
      // brainstem
      addEllipsoid(0, -0.62, -0.30, 0.11, 0.24, 0.14, 6, 10, '#175a70', 0.30, 1.0);
      // corpus callosum
      addEllipsoid(0, 0.16, 0.02, 0.40, 0.06, 0.34, 6, 12, '#6f5ae0', 0.24, 0.8);
      // lateral ventricles: violet core inside the hemispheres
      addEllipsoid(-0.13, 0.06, -0.04, 0.08, 0.045, 0.24, 4, 8, '#a78bfa', 0.22, 0.7);
      addEllipsoid(0.13, 0.06, -0.04, 0.08, 0.045, 0.24, 4, 8, '#a78bfa', 0.22, 0.7);

      return { verts: new Float32Array(V), faces: F };
    }

    const LOD = window.innerWidth < 600;
    const SCENE = buildScene(LOD);
    const instances = [];

    class Brain3DViewer {
      constructor(card) {
        this.card = card;
        this.cfg = MODELS[card.dataset.model];
        this.canvas = card.querySelector('.v-canvas');
        this.eegCv = card.querySelector('.v-eeg');
        this.slider = card.querySelector('.v-progress');
        this.stageTag = card.querySelector('.v-stage');
        this.metrics = {
          vol: card.querySelector('[data-metric="vol"]'),
          pulse: card.querySelector('[data-metric="pulse"]'),
          rhythm: card.querySelector('[data-metric="rhythm"]')
        };
        this.yaw = 24 * DEG;
        this.pitch = 12 * DEG;
        this.zoom = 1;
        this.mode = 'morph';
        this.progress = 0;
        this.playing = false;
        this.t = 0;
        this.raf = 0;
        this.visible = false;
        this.last = 0;
        this.dragging = false;
        this.px = 0;
        this.py = 0;
        this.labels = new Map();
        // drag momentum + smooth view changes
        this.vYaw = 0;
        this.vPitch = 0;
        this.lastMove = 0;
        this.view = null;

        // animation state: target = slider value, progress = smoothed render value
        this.target = 0;
        this.anim = null;
        this.autoSpin = !reduceMotion.matches;
        this.output = card.querySelector('.field output');
        this.playBtn = card.querySelector('.v-play');
        this.lastStage = '';

        // projected buffers, reused each frame (no per-frame allocation)
        this.px2 = new Float32Array(SCENE.verts.length / 3);
        this.py2 = new Float32Array(SCENE.verts.length / 3);
        this.pz2 = new Float32Array(SCENE.verts.length / 3);
        this.depths = new Float32Array(SCENE.faces.length);
        this.order = new Int32Array(SCENE.faces.length);
        for (let i = 0; i < this.order.length; i++) this.order[i] = i;
        this.tractPts = new Float32Array(64);
        this.nodeIds = Object.keys(POS);
        this.nodeBuf = this.nodeIds.map(id => ({ id, x: 0, y: 0, z: 0, key: false, r: 0 }));
        this.nodeById = new Map();
        this.nodeBuf.forEach(nd => this.nodeById.set(nd.id, nd));
        // captions keep a fixed side, so they no longer flip while the model turns
        this.labelSide = new Map(this.nodeIds.map(id => [id, POS[id][1] >= 0 ? -1 : 1]));
        // label order is fixed (text, then id): duplicates resolve to the same nucleus every frame
        this.labelOrder = (this.cfg.focus || []).filter(id => LABELS[id] && POS[id]).slice().sort((a, b) => {
          const la = LABELS[a], lb = LABELS[b];
          return la === lb ? (a < b ? -1 : 1) : (la < lb ? -1 : 1);
        });
        this.labelRects = Array.from({ length: 24 }, () => ({ l: 0, r: 0, t: 0, b: 0 }));
        this.seenLabels = new Set();
        this.focusSet = new Set(this.cfg.focus);
        this._vignette = null;
        this._vignetteKey = '';
        this._halo = null;
        this._haloKey = '';
        this._lesionGrads = [];
        // quantised shade colours: no string building inside the frame loop
        this.shadeHi = [];
        this.shadeLo = [];
        for (let i = 0; i <= 40; i++) {
          const a = i / 40;
          this.shadeHi.push('rgba(202,255,247,' + (Math.pow(a, 1.35) * 0.42).toFixed(3) + ')');
          this.shadeLo.push('rgba(3,10,16,' + (Math.pow(a, 1.1) * 0.58).toFixed(3) + ')');
        }

        this.buildTracts();
        this.buildGuides();
        this.buildZoom();
        this.bind();
        this.updateUI();

        // first paint must not wait for rAF (page may start hidden)
        this.cssH = Math.round(this.canvas.getBoundingClientRect().height) || 320;
        this.frame = 0;
        watchCanvas(this.canvas, () => {
          const r = this.canvas.getBoundingClientRect();
          this.cssH = Math.round(r.height) || this.cssH;
          this.draw3D();
        });
        watchCanvas(this.eegCv, () => this.drawEEG());
        this.draw3D();
        this.drawEEG();

        this.tick = this.tick.bind(this);
        this.observer = new IntersectionObserver(entries => {
          this.visible = entries[0].isIntersecting;
          if (this.visible && !document.hidden) {
            this.draw3D();
            this.drawEEG();
            this.start();
          } else this.stop();
        }, { threshold: 0.12 });
        this.observer.observe(card);
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden && this.visible) this.start();
          else if (document.hidden) this.stop();
        });
        instances.push(this);
      }

      /* smooth camera move: presets glide instead of jumping */
      setView(yaw1, pitch1, zoom1, dur) {
        this.autoSpin = false;
        this.vYaw = 0;
        this.vPitch = 0;
        this.view = {
          start: performance.now(),
          dur: dur || 620,
          yaw0: this.yaw, yaw1,
          pitch0: this.pitch, pitch1,
          zoom0: this.zoom, zoom1
        };
        // no frames run in a hidden tab: snap to the goal instead
        if (document.hidden || !this.visible) {
          this.yaw = yaw1;
          this.pitch = pitch1;
          this.zoom = zoom1;
          this.view = null;
          this.draw3D();
        } else this.start();
      }

      refresh() {
        const r = this.canvas.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          this.cssH = Math.round(r.height) || this.cssH;
          this.draw3D();
          this.drawEEG();
          if (!document.hidden) this.start();
        }
      }

      buildTracts() {
        const cfg = this.cfg;
        this.tracts = cfg.tracts.map(pair => {
          const a = POS[pair[0]], b = POS[pair[1]];
          if (!a || !b) return null;
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.42, (a[2] + b[2]) / 2];
          const pts = [];
          for (let i = 0; i <= 14; i++) {
            const u = i / 14;
            const k = 1 - u;
            pts.push([
              k * k * a[0] + 2 * k * u * mid[0] + u * u * b[0],
              k * k * a[1] + 2 * k * u * mid[1] + u * u * b[1],
              k * k * a[2] + 2 * k * u * mid[2] + u * u * b[2]
            ]);
          }
          return pts;
        }).filter(Boolean);
      }

      /* dashed anatomical landmarks: midline, corpus callosum, stem, cerebellum */
      buildGuides() {
        const ring = fn => {
          const arr = [];
          for (let i = 0; i <= 40; i++) arr.push(fn((i / 40) * Math.PI * 2));
          return arr;
        };
        this.guides = [
          { pts: ring(a => [0, 0.04 + 0.62 * Math.cos(a), Math.sin(a)]), col: 'rgba(110,200,200,.16)' },
          { pts: ring(a => [0, 0.18 + 0.10 * Math.cos(a), 0.02 + 0.42 * Math.sin(a)]), col: 'rgba(150,130,255,.36)' },
          { pts: ring(a => [0, -0.86 + 0.5 * Math.cos(a), -0.22 + 0.19 * Math.sin(a)]), col: 'rgba(45,212,191,.30)' },
          { pts: ring(a => [0, -0.62 + 0.27 * Math.cos(a), -0.92 + 0.33 * Math.sin(a)]), col: 'rgba(167,139,250,.30)' }
        ];
      }

      buildZoom() {
        const box = this.card.querySelector('.viewer');
        const tools = document.createElement('div');
        tools.className = 'v-zoom';
        tools.innerHTML = '<button type="button" data-zoom="in" aria-label="Приблизить">+</button>' +
          '<button type="button" data-zoom="out" aria-label="Отдалить">−</button>' +
          '<button type="button" data-zoom="reset" aria-label="Сбросить вид">⟲</button>';
        const hint = document.createElement('div');
        hint.className = 'v-hint';
        hint.textContent = 'потяните, чтобы повернуть · двойной клик — сброс';
        box.appendChild(hint);
        this.hint = hint;
        tools.addEventListener('click', e => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.zoom === 'reset') { this.setView(24 * DEG, 12 * DEG, 1); return; }
          if (b.dataset.zoom === 'in') this.zoom = Math.min(2.2, this.zoom * 1.15);
          if (b.dataset.zoom === 'out') this.zoom = Math.max(0.55, this.zoom / 1.15);
          this.draw3D();
        });
        box.appendChild(tools);
      }

      bind() {
        const cv = this.canvas;
        const card = this.card;
        cv.addEventListener('pointerdown', e => {
          this.dragging = true;
          this.autoSpin = false;
          this.view = null;
          this.vYaw = 0;
          this.vPitch = 0;
          this.px = e.clientX;
          this.py = e.clientY;
          this.lastMove = performance.now();
          if (this.hint) this.hint.classList.add('gone');
          cv.setPointerCapture(e.pointerId);
          cv.style.cursor = 'grabbing';
        });
        // double click returns to the default three-quarter view
        cv.addEventListener('dblclick', () => this.setView(24 * DEG, 12 * DEG, 1));
        cv.addEventListener('pointermove', e => {
          if (!this.dragging) return;
          const dx = e.clientX - this.px;
          const dy = e.clientY - this.py;
          this.px = e.clientX;
          this.py = e.clientY;
          // the model follows the cursor: drag right -> surface moves right,
          // drag down -> surface moves down (no mirrored motion)
          this.yaw += dx * 0.010;
          this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * 0.010));
          // remember the speed so the model glides on after release
          const nowT = performance.now();
          const gap = Math.max(8, nowT - this.lastMove) / 1000;
          this.lastMove = nowT;
          this.vYaw = Math.max(-4, Math.min(4, (dx * 0.010) / gap * 0.3));
          this.vPitch = Math.max(-4, Math.min(4, (-dy * 0.010) / gap * 0.3));
        });
        const endDrag = () => {
          if (!this.dragging) return;
          this.dragging = false;
          cv.style.cursor = 'grab';
          // a long pause before release means the user wants it to stop
          if (performance.now() - this.lastMove > 90) { this.vYaw = 0; this.vPitch = 0; }
        };
        cv.addEventListener('pointerup', endDrag);
        cv.addEventListener('pointercancel', endDrag);
        // pointerleave is not used: capture keeps the drag alive outside the canvas
        cv.addEventListener('wheel', e => {
          e.preventDefault();
          this.zoom = Math.max(0.55, Math.min(2.2, this.zoom * (e.deltaY < 0 ? 1.08 : 0.93)));
          this.draw3D();
        }, { passive: false });

        card.querySelectorAll('[data-preset]').forEach(b => {
          b.addEventListener('click', () => {
            const p = b.dataset.preset;
            if (p === 'sag') this.setView(-1.2, 0.14, this.zoom);
            if (p === 'ax') this.setView(0.25, 1.45, this.zoom);
            if (p === 'front') this.setView(0, 0, this.zoom);
          });
        });
        card.querySelectorAll('[data-mode]').forEach(b => {
          b.addEventListener('click', () => {
            this.mode = b.dataset.mode;
            card.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b));
            this.draw3D();
          });
        });
        this.slider.addEventListener('input', () => {
          // manual drag: the render value catches up smoothly, no jump
          this.anim = null;
          this.playing = false;
          this.target = Number(this.slider.value);
          // no frames run in a hidden tab, so snap instead of waiting for a lerp
          if (document.hidden) this.progress = this.target;
          this.syncPlayLabel();
          this.updateUI();
          if (this.visible) this.start();
        });

        this.playBtn.addEventListener('click', () => {
          // pause / resume
          if (this.anim) {
            this.anim = null;
            this.playing = false;
            this.syncPlayLabel();
            this.updateUI();
            return;
          }
          let from = this.target;
          if (from >= 99.9) { from = 0; this.target = 0; this.progress = 0; this.syncSlider(0); }
          // 25 s for the full 0 -> 100 run, real time based
          this.anim = { start: performance.now(), dur: Math.max(1400, 25000 * (1 - from / 100)), from, to: 100 };
          this.playing = true;
          this.syncPlayLabel();
          this.updateUI();
          if (!document.hidden) { this.visible = true; this.start(); }
          else this.draw3D();
        });
        this.syncPlayLabel();
      }

      updateUI() {
        const p = this.progress / 100;
        const cfg = this.cfg;
        const pct = Math.round(this.progress);
        if (this.output && this._pct !== pct) { this.output.textContent = pct + '%'; this._pct = pct; }
        // three clinical phases: compensated / subcompensated / decompensated
        const phase = p < 0.3 ? 0 : p < 0.7 ? 1 : 2;
        const stage = cfg.stages[phase];
        if (stage !== this.lastStage) {
          this.stageTag.textContent = stage;
          this.lastStage = stage;
        }
        const vol = Math.max(8, Math.round(100 * (1 - cfg.shrink * p)));
        const volTxt = vol + '%';
        if (this.metrics.vol.textContent !== volTxt) this.metrics.vol.textContent = volTxt;
        const pulseTxt = Math.round(lerp(cfg.pulses[0], cfg.pulses[1], p)) + '/с';
        if (this._pulseTxt !== pulseTxt) { this.metrics.pulse.textContent = pulseTxt; this._pulseTxt = pulseTxt; }
        const rhythmTxt = p < 0.5 ? cfg.rhythm[0] : cfg.rhythm[1];
        if (this._rhythmTxt !== rhythmTxt) { this.metrics.rhythm.textContent = rhythmTxt; this._rhythmTxt = rhythmTxt; }
      }

      syncPlayLabel() {
        if (!this.playBtn) return;
        this.playBtn.textContent = this.anim ? 'Пауза' : this.target > 0.5 && this.target < 99.5 ? 'Продолжить' : 'Анимировать прогрессирование';
      }

      start() {
        if (this.raf) return;
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.tick);
      }

      stop() {
        if (this.raf) cancelAnimationFrame(this.raf);
        this.raf = 0;
      }

      tick(now) {
        if (!this.visible) { this.raf = 0; return; }
        const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
        this.last = now;
        // data motion (EEG, impulses) is content, not decoration: with reduced motion it just runs calm and slow
        this.t += dt * (reduceMotion.matches ? 0.45 : 1);

        // 25-second progression in real time, so 60 Hz and 144 Hz look the same
        if (this.anim) {
          const a = this.anim;
          const raw = clamp((now - a.start) / a.dur, 0, 1);
          this.target = a.from + (a.to - a.from) * easeInOutCubic(raw);
          this.syncSlider(this.target);
          if (raw >= 1) {
            this.anim = null;
            this.playing = false;
            this.syncPlayLabel();
          }
        }

        // smoothing: render value follows the target at 0.08 per 60 Hz frame
        const k = 1 - Math.pow(1 - 0.08, Math.max(1, dt * 60));
        this.progress += (this.target - this.progress) * k;
        if (Math.abs(this.target - this.progress) < 0.02) this.progress = this.target;
        this.updateUI();

        // very slow auto-rotation, stops when the user grabs the canvas
        if (this.autoSpin && !this.dragging && !this.view && !reduceMotion.matches) this.yaw += 0.18 * dt;

        // camera: eased preset move first, then drag momentum
        if (this.view) {
          const v = this.view;
          const u = clamp((now - v.start) / v.dur, 0, 1);
          const e = easeInOutCubic(u);
          this.yaw = v.yaw0 + (v.yaw1 - v.yaw0) * e;
          this.pitch = v.pitch0 + (v.pitch1 - v.pitch0) * e;
          this.zoom = v.zoom0 + (v.zoom1 - v.zoom0) * e;
          if (u >= 1) this.view = null;
        } else if (!this.dragging && (this.vYaw !== 0 || this.vPitch !== 0)) {
          this.yaw += this.vYaw * dt;
          this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + this.vPitch * dt));
          const damp = Math.exp(-4.5 * dt);
          this.vYaw *= damp;
          this.vPitch *= damp;
          if (Math.abs(this.vYaw) < 0.002) this.vYaw = 0;
          if (Math.abs(this.vPitch) < 0.002) this.vPitch = 0;
        }

        this.draw3D();
        // the EEG moves slowly: 30 Hz looks the same and halves the cost
        if ((this.frame = (this.frame + 1) % 2) === 0) this.drawEEG();
        this.raf = requestAnimationFrame(this.tick);
      }

      /* slider value + its gradient fill stay in sync, also during the auto-run */
      syncSlider(v) {
        const s = this.slider;
        if (!s) return;
        const val = String(Math.round(v));
        if (s.value !== val) {
          s.value = val;
          s.style.setProperty('--p', Math.max(0, Math.min(100, v)).toFixed(2) + '%');
        }
      }

      project(x, y, z, cx, cy, s) {
        const cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
        const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
        const x1 = x * cyaw - z * syaw;
        const z1 = x * syaw + z * cyaw;
        const y1 = y * cp - z1 * sp;
        const z2 = y * sp + z1 * cp;
        const persp = 6 / (6 + z2 * 0.9);
        return [cx + x1 * s * persp, cy - y1 * s * persp, z2];
      }

      draw3D() {
        const cv = this.canvas;
        if (!cv) return;
        const g = ensureCanvas(cv, this.cssH || 320);
        if (!g) return;
        const { ctx, w, h } = g;
        const cx = w / 2, cy = h * 0.42;
        // fit the whole brain: wide canvases stay height-limited, tall ones width-limited
        const s = Math.min(w / 2.45, h / 2.25) * this.zoom;
        const p = this.progress / 100;

        ctx.clearRect(0, 0, w, h);

        // soft vignette, rebuilt only when the canvas size changes
        const vKey = w + 'x' + h + '@' + Math.round(s);
        if (this._vignetteKey !== vKey) {
          const grd = ctx.createRadialGradient(cx, cy, s * 0.3, cx, cy, Math.max(w, h) * 0.75);
          grd.addColorStop(0, 'rgba(30,48,78,.55)');
          grd.addColorStop(1, 'rgba(8,14,26,0)');
          this._vignette = grd;
          this._vignetteKey = vKey;
        }
        ctx.fillStyle = this._vignette;
        ctx.fillRect(0, 0, w, h);

        // soft backlight behind the brain, rebuilt only on size change
        if (this._haloKey !== vKey) {
          const hg = ctx.createRadialGradient(cx, cy - s * 0.12, s * 0.12, cx, cy, s * 1.45);
          hg.addColorStop(0, 'rgba(45,212,191,.20)');
          hg.addColorStop(0.5, 'rgba(26,116,138,.10)');
          hg.addColorStop(1, 'rgba(4,12,16,0)');
          this._halo = hg;
          this._haloKey = vKey;
        }
        ctx.fillStyle = this._halo;
        ctx.fillRect(0, 0, w, h);

        // holographic atlas floor: faint rings under the model
        this.drawFloor(ctx, cx, cy, s);

        // project vertices in place (no temporary arrays, no GC churn)
        const verts = SCENE.verts;
        const n = verts.length / 3;
        const cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
        const cpit = Math.cos(this.pitch), spit = Math.sin(this.pitch);
        for (let i = 0; i < n; i++) {
          const vx = verts[i * 3], vy = verts[i * 3 + 1], vz = verts[i * 3 + 2];
          const x1 = vx * cyaw - vz * syaw;
          const z1 = vx * syaw + vz * cyaw;
          const y1 = vy * cpit - z1 * spit;
          const z2 = vy * spit + z1 * cpit;
          const persp = 6 / (6 + z2 * 0.9);
          this.px2[i] = cx + x1 * s * persp;
          this.py2[i] = cy - y1 * s * persp;
          this.pz2[i] = z2;
        }

        // faces: depth + z-sort
        const faces = SCENE.faces;
        for (let f = 0; f < faces.length; f++) {
          const v = faces[f].v;
          this.depths[f] = (this.pz2[v[0]] + this.pz2[v[1]] + this.pz2[v[2]] + this.pz2[v[3]]) / 4;
        }
        // insertion sort: the order barely changes between frames, so this is ~O(n)
        const order = this.order;
        for (let i = 1; i < order.length; i++) {
          const fi = order[i], di = this.depths[fi];
          let j = i - 1;
          while (j >= 0 && this.depths[order[j]] < di) { order[j + 1] = order[j]; j--; }
          order[j + 1] = fi;
        }

        const lesions = this.cfg.lesions || (this.cfg.lesion ? [this.cfg.lesion] : []);
        const focusColor = lesions.length ? lesions[0].color : '#ffc07a';
        const hi = this.shadeHi, lo = this.shadeLo;
        for (let k = 0; k < order.length; k++) {
          const f = order[k];
          const face = faces[f];
          const v = face.v;
          const i0 = v[0], i1 = v[1], i2 = v[2], i3 = v[3];
          ctx.beginPath();
          ctx.moveTo(this.px2[i0], this.py2[i0]);
          ctx.lineTo(this.px2[i1], this.py2[i1]);
          ctx.lineTo(this.px2[i2], this.py2[i2]);
          ctx.lineTo(this.px2[i3], this.py2[i3]);
          ctx.closePath();
          // Z-fog: far facets drop back hard so the near shell reads clean
          const zn = clamp01((this.depths[f] + 1.6) / 3.2);
          ctx.globalAlpha = (0.28 + 0.72 * Math.pow(1 - zn, 1.5)) * (face.crease ? 0.84 : 1);
          ctx.fillStyle = face.fill;
          ctx.fill();
          // mesh lines only on the near shell: far facets stay as a soft haze
          if (face.line && zn < 0.72) {
            ctx.strokeStyle = face.line;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
          // one soft light from the upper left: flat shading from the quad normal
          const ax = this.px2[i1] - this.px2[i0], ay = this.py2[i1] - this.py2[i0], az = this.pz2[i1] - this.pz2[i0];
          const bx = this.px2[i3] - this.px2[i0], by = this.py2[i3] - this.py2[i0], bz = this.pz2[i3] - this.pz2[i0];
          let nx = ay * bz - az * by;
          let ny = az * bx - ax * bz;
          let nz = ax * by - ay * bx;
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          if (nz > 0) { nx = -nx; ny = -ny; nz = -nz; }
          // key light from the upper left front, only on the near half
          if (zn < 0.6) {
            const lam = (nx * -0.38 + ny * -0.56 + nz * -0.73 + 1) * 0.5;
            const amt = Math.abs(lam - 0.5) * 2;
            const q = Math.min(40, (amt * 40) | 0);
            if (q > 0) {
              ctx.fillStyle = lam > 0.5 ? hi[q] : lo[q];
              ctx.fill();
            }
            // one tight sheen on the brightest folds: the surface reads as wet cortex
            if (lam > 0.82) {
              ctx.fillStyle = 'rgba(224,255,249,.10)';
              ctx.fill();
            }
          }
        }
        ctx.globalAlpha = 1;

        // dashed anatomical landmarks give the eye a spatial anchor
        this.drawGuides(ctx, cx, cy, s);

        // vessels (perfusion mode)
        if (this.mode === 'vasc') this.drawVessels(ctx, cx, cy, s, p);

        // tracts
        if (this.mode === 'tract') this.drawTracts(ctx, cx, cy, s, p);

        // nodes (pooled buffers, projected inline)
        const cfg = this.cfg;
        const focus = this.focusSet;
        const order2 = this.nodeBuf;
        for (let i = 0; i < order2.length; i++) {
          const node = order2[i];
          const pos = POS[node.id];
          const x1 = pos[0] * cyaw - pos[2] * syaw;
          const z1 = pos[0] * syaw + pos[2] * cyaw;
          const y1 = pos[1] * cpit - z1 * spit;
          const z2 = pos[1] * spit + z1 * cpit;
          const persp = 6 / (6 + z2 * 0.9);
          node.x = cx + x1 * s * persp;
          node.y = cy - y1 * s * persp;
          node.z = z2;
          node.key = focus.has(node.id);
        }
        order2.sort((a, b) => a.z - b.z);

        order2.forEach(nd => {
          const isFocus = nd.key;
          // Z-fog: far nuclei fade, near ones stay bright
          ctx.globalAlpha = isFocus ? 1 : 0.5 + 0.5 * (1 - clamp01((nd.z + 1.6) / 3.2));
          const scaleP = isFocus && cfg.shrink ? (1 - cfg.shrink * p) : 1;
          const baseR = isFocus ? 7 : 4.2;
          const r = Math.max(2.4, baseR * scaleP * (0.7 + this.zoom * 0.3));
          const col = isFocus ? (p > 0.15 ? focusColor : '#8fc6ff') : 'rgba(150,175,210,.55)';
          if (isFocus) {
            const gap = 6 + 10 * p + (reduceMotion.matches ? 0.6 : 1.4) * Math.sin(this.t * 2.4 + nd.x * 0.05);
            ctx.beginPath();
            ctx.arc(nd.x, nd.y, r + gap, 0, Math.PI * 2);
            ctx.strokeStyle = this.hexA(focusColor, 0.12 + 0.5 * p);
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(nd.x, nd.y, r + 2.6, 0, Math.PI * 2);
          ctx.fillStyle = isFocus ? 'rgba(2,8,12,.42)' : 'rgba(2,8,12,.22)';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(nd.x, nd.y, r, 0, Math.PI * 2);
          ctx.fillStyle = isFocus ? col : 'rgba(116,152,170,.30)';
          ctx.fill();
          if (isFocus) {
            ctx.beginPath();
            ctx.arc(nd.x, nd.y, Math.max(1.1, r * 0.32), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(3,12,18,.9)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(nd.x, nd.y, r + 4.4, 0, Math.PI * 2);
            ctx.strokeStyle = this.hexA(focusColor, 0.22 + 0.3 * p);
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
          nd.r = r;
        });

        ctx.globalAlpha = 1;

        // lesion markers: soft radial glow (no blur), pulsing halo, dashed ring
        if (p > 0.05) {
          const list = cfg.lesions || (cfg.lesion ? [cfg.lesion] : []);
          const animT = this.t;
          for (let i = 0; i < list.length; i++) {
            const ls = list[i];
            const pos = POS[ls.node];
            if (!pos) continue;
            const pr = this.project(pos[0], pos[1], pos[2], cx, cy, s);
            const pulse = 0.5 + 0.5 * Math.sin(animT * 2.2 + i * 1.7);
            const rr = ls.radius * s * (0.62 + p * 0.7) * (1 + 0.05 * pulse);
            const key = Math.round(rr / 4);
            let cache = this._lesionGrads[i];
            if (!cache || cache.key !== key || cache.color !== ls.color || cache.alpha !== Math.round(p * 20)) {
              const lg = ctx.createRadialGradient(0, 0, 1, 0, 0, rr);
              lg.addColorStop(0, this.hexA(ls.color, 0.42 * p + 0.16));
              lg.addColorStop(0.5, this.hexA(ls.color, 0.18 * p + 0.05));
              lg.addColorStop(1, this.hexA(ls.color, 0));
              cache = { key, color: ls.color, alpha: Math.round(p * 20), grad: lg, r: rr, solid: this.hexA(ls.color, 1) };
              this._lesionGrads[i] = cache;
            }
            ctx.save();
            ctx.translate(pr[0], pr[1]);
            ctx.fillStyle = cache.grad;
            ctx.beginPath();
            ctx.arc(0, 0, rr, 0, Math.PI * 2);
            ctx.fill();
            // expanding ripples: the focus radiates as the lesion grows
            ctx.strokeStyle = cache.solid;
            ctx.lineWidth = 1.3;
            for (let rp = 0; rp < 2; rp++) {
              const ru = (animT * 0.42 + rp * 0.5 + i * 0.13) % 1;
              ctx.globalAlpha = (1 - ru) * (0.28 + 0.3 * p);
              ctx.beginPath();
              ctx.arc(0, 0, rr * (0.5 + ru * 1.7), 0, Math.PI * 2);
              ctx.stroke();
            }
            // broken ring with rotating dashes
            ctx.globalAlpha = 0.30 + 0.4 * p;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([3, 6]);
            ctx.lineDashOffset = animT * -14 - i * 4;
            ctx.beginPath();
            ctx.arc(0, 0, rr * (1.05 + 0.06 * pulse), 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.lineDashOffset = 0;
            ctx.globalAlpha = 1;
            ctx.restore();
          }
        }

        // captions last: nothing (lesion glow, tracts) may cover them
        this.drawLabels(ctx, w, h);

        // HUD: mode, progress, frame ticks and a small orientation gnomon
        ctx.font = '11.5px ui-monospace,Menlo,Consolas,monospace';
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(140,196,208,.9)';
        const label = this.mode === 'morph' ? 'морфология · ядра' : this.mode === 'tract' ? 'тракты · импульсы' : 'перфузия · бассейн';
        ctx.fillText(label, 16, 21, w * 0.55);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(228,250,253,.95)';
        ctx.fillText(Math.round(this.progress) + '%', w - 16, 21);
        ctx.strokeStyle = 'rgba(70,140,155,.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(10, 26); ctx.lineTo(10, 10); ctx.lineTo(26, 10);
        ctx.moveTo(w - 26, h - 10); ctx.lineTo(w - 10, h - 10); ctx.lineTo(w - 10, h - 26);
        ctx.stroke();
        // gnomon: yaw ring + pitch tick, shows the current view angle
        const gx = 30, gy = h - 26, gr = 13;
        ctx.strokeStyle = 'rgba(45,212,191,.35)';
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(249,115,22,.85)';
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + Math.cos(this.yaw) * gr, gy + Math.sin(this.yaw) * gr);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(222,246,250,.62)';
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + Math.sin(this.pitch) * gr * 0.9, gy - Math.cos(this.pitch) * gr * 0.9);
        ctx.stroke();
      }

      /* captions: a fixed side per nucleus, relocated on collision, never dropped */
      drawLabels(ctx, w, h) {
        const placed = this.labelRects;
        // keep captions out of the bottom strip, where the drag hint sits
        placed[0].l = 0; placed[0].r = w; placed[0].t = h - 32; placed[0].b = h;
        let count = 1;
        const seen = this.seenLabels;
        seen.clear();
        ctx.font = '11px ui-monospace,Menlo,Consolas,monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        for (let i = 0; i < this.labelOrder.length; i++) {
          const nd = this.nodeById.get(this.labelOrder[i]);
          if (!nd || !nd.key) continue;
          const text = LABELS[nd.id];
          if (!text || seen.has(text)) continue;
          seen.add(text);
          const tw = ctx.measureText(text).width;
          const pw = tw + 8, ph = 14;
          const r = nd.r || 6;
          const side = this.labelSide.get(nd.id) || -1;
          const gap = r + 13;
          // try the natural spot first, then the other side, then sideways, then farther out
          const cand = [
            [0, side * gap], [0, -side * gap],
            [-tw * 0.5 - 14, side * 4], [tw * 0.5 + 14, side * 4],
            [0, side * (gap + 18)], [0, -side * (gap + 18)]
          ];
          let best = null, bestHit = 99;
          for (let c = 0; c < cand.length; c++) {
            const lx = Math.max(pw / 2 + 4, Math.min(w - pw / 2 - 4, nd.x + cand[c][0]));
            const ly = Math.max(ph + 4, Math.min(h - 4, nd.y + cand[c][1]));
            const l = lx - pw / 2, t = ly - ph + 3, rr = lx + pw / 2, b = ly + 3;
            let hits = 0;
            for (let q = 0; q < count; q++) {
              const o = placed[q];
              if (!(rr < o.l || l > o.r || b < o.t || t > o.b)) hits++;
            }
            if (!best || hits < bestHit) { bestHit = hits; best = { lx: lx, ly: ly, l: l, t: t, r: rr, b: b }; }
            if (!hits) break;
          }
          const box = placed[count] || (placed[count] = { l: 0, r: 0, t: 0, b: 0 });
          box.l = best.l; box.r = best.r; box.t = best.t; box.b = best.b;
          count++;
          // leader line from the nucleus to the nearest plate edge
          const ex = Math.max(best.l + 4, Math.min(best.r - 4, nd.x));
          const ey = nd.y < best.t ? best.t : nd.y > best.b ? best.b : (best.t + best.b) / 2;
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(210,228,250,.40)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(nd.x, nd.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(nd.x, nd.y, 1.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(214,236,255,.75)';
          ctx.fill();
          ctx.fillStyle = 'rgba(6,14,20,.86)';
          ctx.fillRect(best.l, best.t, pw, ph);
          ctx.strokeStyle = 'rgba(190,236,240,.24)';
          ctx.strokeRect(best.l + 0.5, best.t + 0.5, pw - 1, ph - 1);
          ctx.fillStyle = 'rgba(232,246,255,.96)';
          ctx.fillText(text, best.lx, best.ly);
        }
        ctx.globalAlpha = 1;
      }

      /* faint concentric rings on a virtual floor plane: atlas depth cue */
      drawFloor(ctx, cx, cy, s) {
        const cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
        const cpit = Math.cos(this.pitch), spit = Math.sin(this.pitch);
        ctx.lineWidth = 1;
        for (let r = 0; r < 3; r++) {
          const rad = 0.7 + r * 0.42;
          ctx.beginPath();
          for (let i = 0; i <= 44; i++) {
            const a = (i / 44) * Math.PI * 2;
            const px = rad * Math.cos(a);
            const py = -1.22;
            const pz = rad * Math.sin(a);
            const x1 = px * cyaw - pz * syaw;
            const z1 = px * syaw + pz * cyaw;
            const y1 = py * cpit - z1 * spit;
            const z2 = py * spit + z1 * cpit;
            const persp = 6 / (6 + z2 * 0.9);
            const X = cx + x1 * s * persp;
            const Y = cy - y1 * s * persp;
            if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
          }
          ctx.strokeStyle = r === 0 ? 'rgba(45,212,191,.24)' : r === 1 ? 'rgba(45,212,191,.13)' : 'rgba(45,212,191,.06)';
          if (r === 0) {
            ctx.setLineDash([2, 9]);
            ctx.lineDashOffset = -this.t * 9;
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;
        }
        // radial spokes: the floor reads as a tilted grid, not a flat bullseye
        ctx.strokeStyle = 'rgba(45,212,191,.05)';
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const co = Math.cos(a), si = Math.sin(a);
          const ox = 1.54 * co, oz = 1.54 * si;
          const ix = 0.7 * co, iz = 0.7 * si;
          const ox1 = ox * cyaw - oz * syaw, oz1 = ox * syaw + oz * cyaw;
          const oy1 = -1.22 * cpit - oz1 * spit, oz2 = -1.22 * spit + oz1 * cpit;
          const op = 6 / (6 + oz2 * 0.9);
          const ix1 = ix * cyaw - iz * syaw, iz1 = ix * syaw + iz * cyaw;
          const iy1 = -1.22 * cpit - iz1 * spit, iz2 = -1.22 * spit + iz1 * cpit;
          const ip = 6 / (6 + iz2 * 0.9);
          ctx.moveTo(cx + ix1 * s * ip, cy - iy1 * s * ip);
          ctx.lineTo(cx + ox1 * s * op, cy - oy1 * s * op);
        }
        ctx.stroke();
      }

      drawGuides(ctx, cx, cy, s) {
        const cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
        const cpit = Math.cos(this.pitch), spit = Math.sin(this.pitch);
        ctx.lineWidth = 1;
        for (let g = 0; g < this.guides.length; g++) {
          const guide = this.guides[g];
          const pts = guide.pts;
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const pt = pts[i];
            const x1 = pt[0] * cyaw - pt[2] * syaw;
            const z1 = pt[0] * syaw + pt[2] * cyaw;
            const y1 = pt[1] * cpit - z1 * spit;
            const z2 = pt[1] * spit + z1 * cpit;
            const persp = 6 / (6 + z2 * 0.9);
            const X = cx + x1 * s * persp;
            const Y = cy - y1 * s * persp;
            if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
          }
          ctx.setLineDash([4, 6]);
          ctx.lineDashOffset = -this.t * 5;
          ctx.strokeStyle = guide.col;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;
        }
      }

      drawTracts(ctx, cx, cy, s, p) {
        const cfg = this.cfg;
        // impulses slow down as the pathology deepens
        const speed = lerp(0.55, 0.34, p);
        const count = Math.max(1, Math.round(lerp(cfg.pulses[0], cfg.pulses[1], p) / 6));
        const cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
        const cpit = Math.cos(this.pitch), spit = Math.sin(this.pitch);
        const buf = this.tractPts;
        ctx.lineCap = 'round';
        // colours are quantised: no string building inside the frame loop
        const q = Math.round(p * 20);
        if (this._tractQ !== q) {
          const pp = q / 20;
          this._tractCore = 'rgba(150,198,255,' + (0.38 + 0.45 * pp).toFixed(2) + ')';
          this._tractHalo = 'rgba(127,179,255,' + (0.10 + 0.16 * pp).toFixed(2) + ')';
          this._tractQ = q;
        }
        const core = this._tractCore;
        const halo = this._tractHalo;
        for (let t = 0; t < this.tracts.length; t++) {
          const tract = this.tracts[t];
          const len = tract.length;
          ctx.beginPath();
          for (let i = 0; i < len; i++) {
            const pt = tract[i];
            const x1 = pt[0] * cyaw - pt[2] * syaw;
            const z1 = pt[0] * syaw + pt[2] * cyaw;
            const y1 = pt[1] * cpit - z1 * spit;
            const z2 = pt[1] * spit + z1 * cpit;
            const persp = 6 / (6 + z2 * 0.9);
            const X = cx + x1 * s * persp;
            const Y = cy - y1 * s * persp;
            buf[i * 2] = X;
            buf[i * 2 + 1] = Y;
            if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
          }
          // soft halo under the tract, then the crisp fibre line
          ctx.strokeStyle = halo;
          ctx.lineWidth = 6;
          ctx.stroke();
          ctx.strokeStyle = core;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // flowing dashes along the fibre: the signal is visible even as a still frame
          ctx.setLineDash([3, 14]);
          ctx.lineDashOffset = -(this.t * 52 * (0.5 + speed));
          ctx.strokeStyle = 'rgba(200,240,255,.20)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;

          // impulses with a short fading tail, interpolated along the fibre
          ctx.fillStyle = 'rgba(226,240,255,1)';
          for (let i = 0; i < count; i++) {
            const u = ((this.t * speed + i / count) % 1 + 1) % 1;
            for (let k = 0; k < 4; k++) {
              const uk = u - k * 0.03;
              if (uk < 0) break;
              // smooth position between the polyline points: no stepping
              const seg = uk * (len - 1);
              const i0 = Math.min(len - 2, Math.floor(seg));
              const f = seg - i0;
              const px = buf[i0 * 2] + (buf[i0 * 2 + 2] - buf[i0 * 2]) * f;
              const py = buf[i0 * 2 + 1] + (buf[i0 * 2 + 3] - buf[i0 * 2 + 1]) * f;
              // a soft halo on the head dot makes the moving impulse easy to see
              if (k === 0) {
                ctx.globalAlpha = 0.16 * (0.7 + 0.3 * p);
                ctx.beginPath();
                ctx.arc(px, py, 7, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.globalAlpha = (0.95 - k * 0.2) * (0.7 + 0.3 * p);
              ctx.beginPath();
              ctx.arc(px, py, 4 - k * 0.7, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        }
        ctx.lineCap = 'butt';
      }

      drawVessels(ctx, cx, cy, s, p) {
        const branches = [
          [[0, -0.18, 0], [0.22, -0.05, 0.3], [0.45, 0.05, 0.5], [0.68, 0.1, 0.38]],
          [[0, -0.18, 0], [-0.22, -0.05, 0.3], [-0.45, 0.05, 0.5], [-0.68, 0.1, 0.38]],
          [[0, -0.18, 0], [0, 0.15, 0.55], [0.05, 0.5, 0.85]],
          [[0, -0.3, -0.1], [0.28, -0.28, -0.5], [0.42, -0.25, -0.82]],
          [[0, -0.3, -0.1], [-0.28, -0.28, -0.5], [-0.42, -0.25, -0.82]]
        ];
        ctx.lineCap = 'round';
        const cyaw = Math.cos(this.yaw), syaw = Math.sin(this.yaw);
        const cpit = Math.cos(this.pitch), spit = Math.sin(this.pitch);
        for (let bi = 0; bi < branches.length; bi++) {
          const br = branches[bi];
          ctx.beginPath();
          for (let i = 0; i < br.length; i++) {
            const pt = br[i];
            const x1 = pt[0] * cyaw - pt[2] * syaw;
            const z1 = pt[0] * syaw + pt[2] * cyaw;
            const y1 = pt[1] * cpit - z1 * spit;
            const z2 = pt[1] * spit + z1 * cpit;
            const persp = 6 / (6 + z2 * 0.9);
            const X = cx + x1 * s * persp;
            const Y = cy - y1 * s * persp;
            if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
          }
          ctx.strokeStyle = bi < 3 ? 'rgba(230,110,110,.55)' : 'rgba(220,150,110,.45)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        // ischemic territory
        const terr = this.cfg.lesions || (this.cfg.lesion ? [this.cfg.lesion] : []);
        terr.forEach(ls => {
          const node = POS[ls.node];
          if (!node) return;
          const pr = this.project(node[0], node[1], node[2], cx, cy, s);
          const rr = s * (0.25 + 0.35 * p);
          // gradient is built in local space and cached: one per size, not per frame
          const key = Math.round(rr) + '|' + Math.round(p * 20);
          let c = this._vesselGrad;
          if (!c || c.key !== key) {
            const rg = ctx.createRadialGradient(0, 0, 2, 0, 0, rr);
            rg.addColorStop(0, 'rgba(255,91,110,' + (0.25 + 0.25 * p).toFixed(2) + ')');
            rg.addColorStop(1, 'rgba(255,91,110,0)');
            c = this._vesselGrad = { key: key, grad: rg, r: rr };
          }
          ctx.save();
          ctx.translate(pr[0], pr[1]);
          ctx.fillStyle = c.grad;
          ctx.beginPath();
          ctx.arc(0, 0, c.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
        ctx.lineCap = 'butt';
      }

      drawEEG() {
        const cv = this.eegCv;
        if (!cv) return;
        const g = ensureCanvas(cv, 120);
        if (!g) return;
        const { ctx, w, h } = g;
        const cfg = this.cfg;
        const p = this.progress / 100;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#061016';
        ctx.fillRect(0, 0, w, h);

        // monitor grid: time on the vertical axis, amplitude on the horizontal
        ctx.strokeStyle = 'rgba(80,170,180,.10)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x < w; x += 26) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
        for (let y = h * 0.25; y < h; y += h * 0.25) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
        ctx.stroke();

        const f0 = cfg.eeg.f0;
        const f1 = cfg.eeg.f1;
        const a0 = cfg.eeg.a0 * (1 - p * 0.8);
        const a1 = cfg.eeg.a1 * p;
        const t0 = this.t;
        // spindles come and go while the rhythm is healthy, then flatten out
        const env = 1 + 0.42 * Math.sin(t0 * 1.15) * (1 - p);
        const mid = h * 0.52;
        const amp = h * 0.34;
        ctx.lineJoin = 'round';

        // sample the trace once, then fill and stroke the same points
        const pts = this.eegPts || (this.eegPts = new Float32Array(4096));
        let n = 0;
        for (let x = 0; x <= w && n < pts.length - 2; x += 2) {
          const u = x / w;
          const tw = t0 * 1.6 + u * 2.4;
          const raw = a0 * Math.sin(2 * Math.PI * f0 * tw) * env +
            a1 * Math.sin(2 * Math.PI * f1 * tw + 0.6) +
            a1 * 0.38 * Math.sin(2 * Math.PI * (f1 * 2.3) * tw + 1.7) +
            (1 - p) * 0.05 * Math.sin(2 * Math.PI * 21 * tw);
          // soft limiter: big slow waves stay inside the frame instead of clipping
          pts[n++] = x;
          pts[n++] = mid - Math.tanh(raw * 1.15) * amp;
        }

        // soft wash under the trace (flat alpha: no banding across the box)
        ctx.beginPath();
        ctx.moveTo(0, mid);
        for (let i = 0; i < n; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
        ctx.lineTo(w, mid);
        ctx.closePath();
        ctx.fillStyle = p > 0.5 ? 'rgba(255,178,122,.07)' : 'rgba(124,196,255,.07)';
        ctx.fill();

        // baseline
        ctx.strokeStyle = 'rgba(120,180,190,.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, mid + 0.5);
        ctx.lineTo(w, mid + 0.5);
        ctx.stroke();

        // trace: a wide faint glow, then the crisp line
        ctx.beginPath();
        for (let i = 0; i < n; i += 2) {
          if (i) ctx.lineTo(pts[i], pts[i + 1]); else ctx.moveTo(pts[i], pts[i + 1]);
        }
        ctx.strokeStyle = p > 0.5 ? 'rgba(255,178,122,.16)' : 'rgba(124,196,255,.15)';
        ctx.lineWidth = 4.5;
        ctx.stroke();
        ctx.strokeStyle = p > 0.5 ? '#ffb27a' : '#b9d4ff';
        ctx.lineWidth = 1.7;
        ctx.stroke();

        // moving sweep line, like a live monitor
        const sx = ((t0 * 0.18) % 1) * w;
        ctx.fillStyle = 'rgba(45,212,191,.05)';
        ctx.fillRect(sx - 14, 0, 14, h);
        ctx.fillStyle = 'rgba(45,212,191,.22)';
        ctx.fillRect(sx, 0, 1, h);
        ctx.font = '11.5px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(160,190,210,.92)';
        ctx.fillText('ЭЭГ · ' + (p < 0.5 ? cfg.rhythm[0] : cfg.rhythm[1]), 8, 16, w * 0.62);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(130,160,185,.85)';
        ctx.fillText(p < 0.5 ? '8–12 Гц' : 'замедление', w - 8, 16);
        ctx.textAlign = 'left';
      }

      hexA(hex, a) {
        if (!hex) return 'rgba(120,150,200,' + a + ')';
        if (hex[0] !== '#') return hex;
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
      }
    }

    // subtabs
    const tabs = $$('.subtabs [data-dtab]');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => t.setAttribute('aria-selected', String(t === tab)));
        $$('.dgroup').forEach(g => g.classList.toggle('active', g.id === tab.dataset.dtab));
        instances.forEach(v => v.stop());
        requestAnimationFrame(() => instances.forEach(v => v.refresh()));
        setTimeout(() => instances.forEach(v => v.refresh()), 120);
      });
    });

    // academic blocks collapse on click so long cards do not turn into a text wall
    $$('.acad section').forEach(sec => {
      const h = sec.querySelector('h4');
      if (!h) return;
      h.classList.add('acad-tap');
      h.setAttribute('role', 'button');
      h.setAttribute('tabindex', '0');
      h.setAttribute('aria-expanded', 'true');
      const toggle = () => {
        const collapsed = sec.classList.toggle('collapsed');
        h.setAttribute('aria-expanded', String(!collapsed));
      };
      h.addEventListener('click', toggle);
      h.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
      });
    });

    $$('.path-card[data-model]').forEach(card => new Brain3DViewer(card));
  })();

  /* ---------- D3: neglect clock-drawing test ---------- */
  (function clockTest() {
    const cv = document.getElementById('d3-clock');
    if (!cv) return;
    const countEl = document.getElementById('d3-clock-count');
    const msgEl = document.getElementById('d3-clock-msg');
    const resetBtn = document.getElementById('d3-clock-reset');
    let placed = 0;

    function draw() {
      const g = ensureCanvas(cv, 320);
      if (!g) return;
      const { ctx, w, h } = g;
      const cx = w / 2, cy = h / 2;
      const R = Math.min(w, h) * 0.4;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#061016';
      ctx.fillRect(0, 0, w, h);
      /* ignored half */
      ctx.fillStyle = 'rgba(255,91,110,.06)';
      ctx.fillRect(2, 2, cx - 2, h - 4);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(150,180,220,.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (R - 9), cy + Math.sin(a) * (R - 9));
        ctx.lineTo(cx + Math.cos(a) * (R - 2), cy + Math.sin(a) * (R - 2));
        ctx.strokeStyle = 'rgba(150,180,220,.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      /* hands, 10:10 */
      ctx.strokeStyle = 'rgba(150,180,220,.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(-Math.PI / 2 - Math.PI / 3) * R * 0.45, cy + Math.sin(-Math.PI / 2 - Math.PI / 3) * R * 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(-Math.PI / 2 + Math.PI / 6) * R * 0.68, cy + Math.sin(-Math.PI / 2 + Math.PI / 6) * R * 0.68);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(150,180,220,.5)';
      ctx.fill();
      /* squeezed numbers: all in the right half */
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let n = 1; n <= placed; n++) {
        const a = -Math.PI / 2 + ((n % 12) * Math.PI) / 12;
        const x = cx + Math.cos(a) * (R - 26);
        const y = cy + Math.sin(a) * (R - 26);
        ctx.fillStyle = 'rgba(255,150,80,.16)';
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffc07a';
        ctx.fillText(String(n), x, y);
      }
      ctx.fillStyle = 'rgba(150,175,210,.6)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('левая половина пуста', cx, h - 12);
    }

    function place() {
      if (placed >= 12) return;
      placed++;
      if (countEl) countEl.textContent = placed + ' / 12';
      if (msgEl) {
        if (placed === 12) {
          msgEl.textContent = 'Все 12 цифр сжались в правую половину. Левая половина циферблата пуста — это и есть левосторонний неглект.';
          msgEl.style.color = '#ff9aa6';
        } else {
          msgEl.textContent = 'Цифра сдвинута в правую половину. Продолжайте.';
        }
      }
      draw();
    }

    cv.addEventListener('pointerdown', e => { e.preventDefault(); place(); });
    if (resetBtn) resetBtn.addEventListener('click', () => {
      placed = 0;
      if (countEl) countEl.textContent = '0 / 12';
      if (msgEl) { msgEl.textContent = 'Поставьте первую цифру.'; msgEl.style.color = ''; }
      draw();
    });
    watchCanvas(cv, draw);
  })();

  /* =====================================================================
     PART E — games
     ===================================================================== */
  (function partE(){
    const etabs = $$('[data-etab]');
    const egroups = $$('.egroup');
    etabs.forEach(b => b.addEventListener('click', () => {
      etabs.forEach(x => x.setAttribute('aria-selected', String(x === b)));
      egroups.forEach(g => g.classList.toggle('active', g.id === b.dataset.etab));
    }));

    /* ------------------------- E1: survival ------------------------- */
    (function e1(){
      const clockEl = $('#e1-clock');
      const nightEl = $('#e1-night');
      const phaseEl = $('#e1-phase');
      const logEl = $('#e1-log');
      const reportEl = $('#e1-report');
      const startBtn = $('#e1-start');
      const resetBtn = $('#e1-reset');
      const actionsEl = $('#e1-actions');
      if (!clockEl) return;

      const GAUGES = {
        aden: { root: $('#e1-g-aden'), hot: 70 },
        caf: { root: $('#e1-g-caf'), hot: -1 },
        ltp: { root: $('#e1-g-ltp'), hot: -1 },
        drive: { root: $('#e1-g-drive'), hot: 85 }
      };
      const ACTIONS = ['e1-esp', 'e1-nap', 'e1-reels', 'e1-cram', 'e1-cold'].map(id => document.getElementById(id));

      const S = {};
      let timer = null;
      let visible = true;

      function reset() {
        S.t = 0; S.aden = 5; S.caf = 0; S.ltp = 0; S.drive = 35;
        S.cold = 0; S.crash = 0; S.cafHigh = false; S.running = false; S.over = false;
        logEl.innerHTML = '';
        reportEl.hidden = true;
        reportEl.innerHTML = '';
        startBtn.hidden = false;
        startBtn.disabled = false;
        resetBtn.hidden = true;
        actionsEl.classList.remove('shake');
        log('Ночь начинается. Процесс S уже идёт: аденозин растёт с первой минуты.', 'dim');
        render();
      }

      function log(text, cls) {
        const p = document.createElement('p');
        if (cls) p.className = cls;
        p.innerHTML = '<b>' + fmtTime(S.t) + '</b> — ' + text;
        logEl.appendChild(p);
        while (logEl.children.length > 80) logEl.removeChild(logEl.firstChild);
        logEl.scrollTop = logEl.scrollHeight;
      }

      function inDip() { return S.t >= 3.5 && S.t <= 5.5; }

      function render() {
        clockEl.textContent = fmtTime(S.t);
        nightEl.style.width = clamp((S.t / 8) * 100, 0, 100) + '%';
        phaseEl.textContent = S.over ? 'экзамен' : S.running ? (inDip() ? 'циркадная яма' : 'ночь идёт') : 'до старта';
        Object.keys(GAUGES).forEach(k => {
          const cfg = GAUGES[k], root = cfg.root;
          if (!root) return;
          const v = clamp(S[k], 0, 100);
          root.querySelector('[data-v]').textContent = Math.round(v);
          root.querySelector('.meter > i').style.width = v + '%';
          root.classList.toggle('hot', cfg.hot > 0 && v >= cfg.hot);
        });
        actionsEl.classList.toggle('shake', S.running && !S.over && S.drive > 85 && !reduceMotion.matches);
        ACTIONS.forEach(b => { if (b) b.disabled = !S.running || S.over; });
      }

      function finish(reason) {
        if (S.over) return;
        S.over = true;
        S.running = false;
        startBtn.hidden = true;
        resetBtn.hidden = false;
        actionsEl.classList.remove('shake');
        render();
        const ending = pickEnding(reason);
        const battle = Math.round(clamp(S.ltp, 0, 100));
        reportEl.hidden = false;
        reportEl.innerHTML =
          '<span class="stamp ' + (ending.ok ? 'ok' : '') + '">' + ending.stamp + '</span>' +
          '<h3>' + ending.title + '</h3>' +
          '<p class="kicker" style="margin:0">' + reason + '</p>' +
          '<h4>Зачётная ведомость</h4>' +
          '<ul>' +
          '<li>Билеты в долговременной памяти (LTP CA1): <b>' + battle + '%</b></li>' +
          '<li>Свободный аденозин на 08:00: <b>' + Math.round(S.aden) + '%</b></li>' +
          '<li>Остаточная блокада A1: <b>' + Math.round(S.caf) + '%</b></li>' +
          '<li>Кортизоловый драйв: <b>' + Math.round(S.drive) + '%</b></li>' +
          '</ul>' +
          '<h4>Заключение</h4><p style="margin:0;color:#c3d2ea">' + ending.text + '</p>';
        log('08:00. Экзамен. Ведомость выписана.', ending.ok ? 'good' : 'bad');
      }

      function pickEnding(reason) {
        if (reason === 'collapse') {
          return {
            stamp: 'НЕ ДОПУЩЕН', ok: false,
            title: 'Нарколептическая капитуляция лицом в атлас Синельникова',
            text: 'Аденозин дошёл до 100%, и мозг выключил кору без вашего согласия. На столе — открытый атлас, на щеке — отпечаток схемы Пейпеца. Преподаватель оценил глубину погружения, но не глубину знаний.'
          };
        }
        if (S.aden >= 90) {
          return {
            stamp: 'НЕ ДОПУЩЕН', ok: false,
            title: 'Уснул стоя у доски с идеальным SOREMP',
            text: 'К 08:00 аденозин дошёл до ' + Math.round(S.aden) + '%. Вы стояли у доски, держали мел и уже видели REM-сон: мышечный тонус упал, и комиссия зафиксировала классический SOREMP прямо на экзамене. Билет остался в рабочей памяти.'
          };
        }
        if (S.ltp >= 70 && S.aden < 55) {
          return {
            stamp: 'АВТОМАТ', ok: true,
            title: 'Автомат по нейропластичности',
            text: 'Вы удержали аденозин под контролем и довели LTP до ' + Math.round(S.ltp) + '%. Гиппокамп консолидировал билеты, кора не ушла в микросон. Преподаватель ставит «отлично» и просит больше так не делать с собой.'
          };
        }
        if (S.ltp >= 45) {
          return {
            stamp: 'ДОПУЩЕН', ok: true,
            title: 'Троечка на чистом кортизоле и волевых усилиях ACC',
            text: 'Билеты держались на передней поясной извилине и кофеине. LTP ' + Math.round(S.ltp) + '% — хватило, чтобы ответить по плану и не упасть у доски. Ведомость: «удовлетворительно, с уважением к волевым усилиям».'
          };
        }
        if (S.drive >= 85) {
          return {
            stamp: 'ГОДЕН К ОТЧИСЛЕНИЮ', ok: false,
            title: 'Синдром расфокуса: знал всё, но забыл, где аудитория',
            text: 'Кортизол выше 85% разогнал кнопки и мысли. Вы помнили каждую формулу и ни одного билета по порядку. Комиссия отметила высокий уровень возбуждения и низкий уровень ответа.'
          };
        }
        return {
          stamp: 'ПЕРЕСДАЧА', ok: false,
          title: 'Ночь прошла в режиме борьбы',
          text: 'Аденозин рос, LTP почти не накопился: ' + Math.round(S.ltp) + '%. Вы выжили, но билеты остались в рабочей памяти на 7±2 единицы. Назначена пересдача и физиологически обоснованный сон.'
        };
      }

      function tick(dtHours, force) {
        if (!S.running || S.over) return;
        if (!force && (document.hidden || !visible)) return;
        S.t += dtHours;
        S.aden = clamp(S.aden + dtHours * 11.5, 0, 100);
        S.caf = clamp(S.caf * Math.pow(0.5, dtHours / 2.5), 0, 100);
        S.cold = Math.max(0, S.cold - dtHours / 0.5);
        S.crash = Math.max(0, S.crash - dtHours);
        S.ltp = clamp(S.ltp - dtHours * 1.2, 0, 100);
        S.drive = clamp(S.drive + dtHours * (S.aden > 60 ? 5 : 2) - dtHours * 3, 0, 100);

        if (S.caf >= 50) S.cafHigh = true;
        if (S.cafHigh && S.caf < 30) {
          S.cafHigh = false;
          S.crash = Math.max(S.crash, 0.6);
          S.drive = clamp(S.drive - 10, 0, 100);
          S.ltp = clamp(S.ltp - 4, 0, 100);
          log('Аденозиновое цунами: кофеин ушёл с рецепторов, накопленный аденозин обрушился на освободившиеся A1. Бодрость падает.', 'bad');
        }
        if (S.aden >= 100) { finish('collapse'); return; }
        if (S.t >= 8) { finish('08:00 — экзамен начался'); return; }
      }

      function advance(hours) {
        const steps = Math.max(1, Math.round(hours / 0.002));
        const dt = hours / steps;
        for (let i = 0; i < steps && !S.over; i++) tick(dt, true);
        if (!S.over) render();
      }

      startBtn.addEventListener('click', () => {
        if (S.running) return;
        S.running = true;
        S.over = false;
        startBtn.hidden = true;
        resetBtn.hidden = false;
        log('Старт. До экзамена 8 часов. Держите аденозин ниже 100%.', 'good');
        render();
      });
      resetBtn.addEventListener('click', reset);

      document.getElementById('e1-esp').addEventListener('click', () => {
        if (!S.running || S.over) return;
        S.caf = clamp(S.caf + 45, 0, 100);
        S.drive = clamp(S.drive + 15, 0, 100);
        advance(0.5);
        log('Эспрессо: A1 заблокированы на 45%, кортизол +15%. Синтез аденозина не остановлен.', 'good');
      });
      document.getElementById('e1-nap').addEventListener('click', () => {
        if (!S.running || S.over) return;
        if (S.aden > 70 && Math.random() < 0.35) {
          S.aden = clamp(S.aden - 38, 0, 100);
          S.ltp = clamp(S.ltp - 8, 0, 100);
          S.drive = clamp(S.drive - 6, 0, 100);
          S.crash = 0.6;
          advance(3);
          log('Будильник проигнорирован таламусом: провал в N3 на 3 часа. Тяжёлая инерция сна и отпечаток круга Пейпеца на щеке.', 'bad');
        } else {
          S.aden = clamp(S.aden - 22, 0, 100);
          advance(0.35);
          log('Power-nap 20 мин: аденозин −22%, в N3 не вошли. Проснулись вовремя.', 'good');
        }
      });
      document.getElementById('e1-reels').addEventListener('click', () => {
        if (!S.running || S.over) return;
        S.drive = clamp(S.drive + 12, 0, 100);
        S.ltp *= 0.82;
        advance(50 / 60);
        log('Рилсы: вентральная сеть внимания перехватила дофамин, 18% неконсолидированных билетов вытеснены из рабочей памяти.', 'bad');
      });
      document.getElementById('e1-cram').addEventListener('click', () => {
        if (!S.running || S.over) return;
        const dip = inDip();
        const gain = dip ? 4 : 22;
        S.ltp = clamp(S.ltp + gain, 0, 100);
        S.drive = clamp(S.drive + 4, 0, 100);
        advance(1);
        log('Штурм конспекта: NMDA/AMPA-каскад, LTP +' + gain + '%' + (dip ? '. Циркадная яма: материал почти не заходит.' : '.'), dip ? 'bad' : 'good');
        if (dip && !S.over) {
          const lines = [
            'вам кажется, что базальное ядро Мейнерта моргнуло вам с картинки',
            'формула процесса S попросила перерыв и ушла пить чай',
            'в конспекте появилась фраза, которой вы не писали: «аденозин простит»',
            'сосцевидные тела на схеме начали переговариваться шёпотом'
          ];
          log('Гипнагогическая галлюцинация: ' + lines[Math.floor(Math.random() * lines.length)] + '.', 'bad');
        }
      });
      document.getElementById('e1-cold').addEventListener('click', () => {
        if (!S.running || S.over) return;
        S.cold = 1;
        S.drive = clamp(S.drive + 6, 0, 100);
        S.ltp = clamp(S.ltp - 2, 0, 100);
        advance(0.25);
        log('Ледяная вода: норадреналин из locus coeruleus, +20% бодрости на 30 мин. Аденозин не изменился, гиппокамп слегка испуган.', 'good');
      });

      if ('IntersectionObserver' in window) {
        new IntersectionObserver(entries => {
          entries.forEach(en => { visible = en.isIntersecting; });
        }, { threshold: 0 }).observe(document.getElementById('e1'));
      }

      timer = setInterval(() => {
        if (S.running && !S.over && !document.hidden && visible && document.getElementById('e1').classList.contains('active')) {
          tick((0.1 * 8) / 150);
          render();
        }
      }, 100);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
      window.addEventListener('pagehide', () => clearInterval(timer));

      reset();
    })();

    /* ------------------------- E2: oracle ------------------------- */
    (function e2(){
      const body = $('#e2-body');
      if (!body) return;
      const restart = $('#e2-restart');

      const Q = [
        {
          q: 'Вы открыли холодильник, посмотрели на кастрюлю и забыли, зачем пришли. Что произошло?',
          opts: [
            { t: 'Рабочая память перезагрузилась: цель не удержалась в префронтальной коре.', tag: 'memory', r: 'Классика: смена контекста, и цель выпала из 7±2.' },
            { t: 'Съесть сырую сосиску — это тоже ответ.', tag: 'dopamine', r: 'Дофамин любит быстрые решения. Гиппокамп — нет.' },
            { t: 'Дефицит тиамина и некроз сосцевидных тел.', tag: 'memory', r: 'Смело. Но для Вернике — Корсакова нужны ещё атаксия и конфабуляции.' }
          ]
        },
        {
          q: 'Преподаватель смотрит в упор и задаёт вопрос, а в голове играет только музыка из мемов.',
          opts: [
            { t: 'Вентральная сеть внимания перехватила обработку: TPJ сработал на внутренний стимул.', tag: 'attention', r: 'Да: салиентная сеть выбрала мем вместо вопроса.' },
            { t: 'Это слуховая галлюцинация из-за депривации сна.', tag: 'sleep', r: 'Возможно на третьи сутки без сна. Сейчас это просто усталость.' },
            { t: 'Стволовая РАС отключилась.', tag: 'sleep', r: 'Нет: вы сидите и реагируете, значит РАС работает.' }
          ]
        },
        {
          q: 'На четвёртой паре вы 15 минут смотрели в одну точку на стене, не моргая.',
          opts: [
            { t: 'Окулярная апраксия и симультанагнозия: проверьте поля 7 и 19.', tag: 'attention', r: 'Похоже, но у Балинта ещё промахивание рукой.' },
            { t: 'Микросон с открытыми глазами на фоне давления аденозина.', tag: 'sleep', r: 'Скорее всего: кора ушла в локальный сон, глаза остались открыты.' },
            { t: 'Гипнагогическая галлюцинация.', tag: 'sleep', r: 'Гипнагогия бывает при засыпании. Здесь — дневной микросон.' }
          ]
        },
        {
          q: 'В 02:30 мозг требует срочно выяснить, почему у пингвинов не мёрзнут лапы.',
          opts: [
            { t: 'Ночная гиперфронтальность: кора без внешних задач ищет стимулы.', tag: 'attention', r: 'Да, и дофамин это поощряет.' },
            { t: 'Давление REM: мозг готовит сновидение.', tag: 'sleep', r: 'Близко: давление REM растёт, но вы ещё бодрствуете.' },
            { t: 'Разрядка мамиллярных тел.', tag: 'memory', r: 'Нет, они так не разряжаются.' }
          ]
        },
        {
          q: 'Вы читаете часть D и находите у себя все 9 болезней, включая фатальную бессонницу, хотя спали 11 часов.',
          opts: [
            { t: 'Синдром третьекурсника: гиперфункция TPJ и медиальной префронтальной коры.', tag: 'attention', r: 'Точно: вы примеряете каждую модель на себя.' },
            { t: 'Настоящая фатальная семейная бессонница.', tag: 'sleep', r: 'При FFI сон не 11 часов, а прогрессирующая бессонница.' },
            { t: 'Ипохондрия с поиском симптомов.', tag: 'attention', r: 'Да, механизм тот же: внимание застревает на угрозе.' }
          ]
        },
        {
          q: 'Вы называете одногруппника «больной из 12-й палаты» и не помните его имя.',
          opts: [
            { t: 'Имя не консолидировалось: связь «лицо — имя» не повторялась.', tag: 'memory', r: 'Да: семантическая связь без повторения слабеет.' },
            { t: 'Левосторонний неглект: вы игнорируете левую половину группы.', tag: 'attention', r: 'Если бы вы не замечали людей слева — да. Но имя страдает по другой причине.' },
            { t: 'Транзиторная глобальная амнезия: амнестическая лакуна.', tag: 'memory', r: 'ТГА длится часы и не оставляет только имена. Но ход смелый.' }
          ]
        }
      ];

      const DIAG = {
        sleep: {
          name: 'Хроническая депривация N3 с ребаундом аденозина и дневной гиперсомнией',
          ok: true,
          therapy: [
            'Сон в стадии N3 не менее 4 циклов по 90 минут, подъём без будильника.',
            'Немедленная депривация смартфона на 2 часа перед сном.',
            'Внутрижелудочно — шаурма для восстановления глюкозы в поле CA1.'
          ]
        },
        memory: {
          name: 'Гиппокампально-энторинальная недостаточность рабочей памяти на фоне перегрузки 7±2',
          ok: false,
          therapy: [
            'Интервальное повторение: 1 час, 1 день, 3 дня, 7 дней.',
            'Сон между повторениями — LTP стабилизируется только в N3 и REM.',
            'Записывать имена сразу: энторинальная кора не любит импровизацию.'
          ]
        },
        attention: {
          name: 'Синдром третьекурсника с гиперфункцией вентральной сети внимания и гиперактивацией TPJ',
          ok: false,
          therapy: [
            'Один экран, одна задача, 25 минут без уведомлений.',
            'Возвращать взгляд на цель через ACC: назвать задачу вслух.',
            'Перерыв с движением каждые 45 минут — дофаминовый баланс.'
          ]
        },
        dopamine: {
          name: 'Мезокортикальный дофаминовый дефицит с компульсивным скроллингом',
          ok: false,
          therapy: [
            'Убрать короткие награды на 48 часов.',
            'Заменить скроллинг прогулкой: дофамин без перехвата внимания.',
            'Спать: VTA и ACC восстанавливают чувствительность к награде.'
          ]
        }
      };

      let qi = 0;
      let scores = { sleep: 0, memory: 0, attention: 0, dopamine: 0 };

      function start() {
        qi = 0;
        scores = { sleep: 0, memory: 0, attention: 0, dopamine: 0 };
        restart.hidden = true;
        renderQ();
      }

      function renderQ() {
        const item = Q[qi];
        body.innerHTML =
          '<div class="kicker" style="margin-bottom:6px">Вопрос ' + (qi + 1) + ' из ' + Q.length + '</div>' +
          '<h4 style="margin:0 0 4px;font-size:17px;line-height:1.35">' + item.q + '</h4>' +
          '<div class="q-opts">' + item.opts.map((o, i) => '<button type="button" class="q-opt" data-i="' + i + '">' + o.t + '</button>').join('') + '</div>' +
          '<div id="e2-after"></div>';
        body.querySelectorAll('.q-opt').forEach(btn => btn.addEventListener('click', () => pick(Number(btn.dataset.i))));
      }

      function pick(i) {
        const item = Q[qi];
        const opt = item.opts[i];
        scores[opt.tag]++;
        body.querySelectorAll('.q-opt').forEach((b, bi) => {
          b.disabled = true;
          if (bi === i) b.classList.add('pick');
        });
        const after = $('#e2-after');
        after.innerHTML = '<div class="q-note">' + opt.r + '</div>' +
          '<div class="row" style="margin-top:12px"><button type="button" class="btn" id="e2-next">' +
          (qi < Q.length - 1 ? 'Следующий вопрос' : 'Получить эпикриз') + '</button></div>';
        $('#e2-next').addEventListener('click', () => {
          if (qi < Q.length - 1) { qi++; renderQ(); } else { showResult(); }
        });
      }

      function showResult() {
        let best = 'attention';
        Object.keys(scores).forEach(k => { if (scores[k] > scores[best]) best = k; });
        const d = DIAG[best];
        body.innerHTML =
          '<div class="report" style="margin-top:0">' +
          '<span class="stamp ' + (d.ok ? 'ok' : '') + '">' + (d.ok ? 'ДОПУЩЕН К СЕССИИ' : 'ГОДЕН К ОТЧИСЛЕНИЮ') + '</span>' +
          '<h3>Эпикриз Нейро-оракула</h3>' +
          '<p style="margin:0 0 4px;color:#c3d2ea"><b>Диагноз:</b> ' + d.name + '. Синдром третьекурсника, стадия декомпенсации перед сессией.</p>' +
          '<h4>Патогенетическая терапия</h4>' +
          '<ol>' + d.therapy.map(x => '<li>' + x + '</li>').join('') + '</ol>' +
          '<p class="kicker" style="margin-top:12px">Шуточный диагноз. Не медицинская рекомендация: при реальных симптомах идите к врачу, а не к оракулу.</p>' +
          '</div>';
        restart.hidden = false;
      }

      restart.addEventListener('click', start);
      start();
    })();

    /* ------------------------- E3: excuses ------------------------- */
    (function e3(){
      const sel = $('#e3-scenario');
      if (!sel) return;
      const out = $('#e3-out');
      const badge = $('#e3-badge');

      const SCEN = [
        {
          n: 'Опоздал на первую пару на 40 минут',
          prof: 'сегодня утром мой супрахиазматический пейсмейкер вступил в конфликт с гомеостатическим давлением аденозина (процесс S): затяжной ребаунд дельта-сна N3 и постсомническая инерция таламокортикальных петель сдвинули время подъёма.',
          star: 'я уже в пути, но таламокортикальная инерция после N3 держит меня в постели: SCN проиграл аденозину, прибуду через 15 минут, отметь меня.',
          home: 'я не проспал, у меня физиологический ребаунд глубокого сна: организм добрал N3, который недобрал за неделю.'
        },
        {
          n: 'Уснул с открытыми глазами на лекции',
          prof: 'на лекции возник транзиторный микросон с открытыми глазами: депривация усилила давление процесса S, и таламус на несколько секунд переключил кору в режим локального сна, при этом стволовая РАС удерживала позу и бодрствование.',
          star: 'я присутствую, но у меня локальный сон в коре при открытых глазах — это не прогул, а микросон на фоне депривации, отметь как был.',
          home: 'я не спал на лекции, у меня был микросон: глаза открыты, а мозг на пару секунд ушёл в сон.'
        },
        {
          n: 'Не выучил билет / плаваю на коллоквиуме',
          prof: 'материал не консолидировался в CA1: без достаточного числа циклов N3 и REM LTP не стабилизировался, и билет удерживается только в рабочей памяти объёмом 7±2 единицы, поэтому воспроизведение фрагментарно.',
          star: 'я знаю билет, но он ещё в рабочей памяти и не прошёл консолидацию в гиппокампе; дай мне десять минут и второй вопрос.',
          home: 'я учил, но знания не перешли в долговременную память, потому что я мало спал.'
        },
        {
          n: 'Прослушал вопрос преподавателя',
          prof: 'произошёл сбой салиентной сети: передняя поясная извилина не присвоила вопросу достаточный приоритет, и вентральная сеть внимания перехватила обработку на посторонний стимул.',
          star: 'я не прослушал, у меня ACC не выделила вопрос как значимый — салиентная сеть отвлеклась, повтори, пожалуйста.',
          home: 'я не прослушал, просто мозг не отметил это как важное.'
        },
        {
          n: 'Забыл имя человека, с которым учусь 4 года',
          prof: 'это не память на лица, а дефицит доступа к семантической памяти: энторинальная кора и гиппокамп не связали имя с человеком, потому что связь не повторялась и не консолидировалась.',
          star: 'я тебя помню, но имя не привязалось к лицу в энторинальной коре — нет консолидированной связи, напомни.',
          home: 'я тебя помню, просто имя не сохранилось: память на лица и на имена лежит в разных местах.'
        },
        {
          n: 'Перепутал лево и право на осмотре / у доски',
          prof: 'на осмотре я допустил ошибку пространственной схемы тела: право-левая ориентация требует согласованной работы теменной коры и дорсальной сети внимания, а усталость сместила вектор.',
          star: 'я не путаю стороны специально: у меня сбилась пространственная схема тела из-за усталости теменной коры.',
          home: 'я не туплю, у меня от усталости сбилась схема тела.'
        },
        {
          n: 'Не сделал домашку, потому что всю ночь листал ленту',
          prof: 'домашнее задание не выполнено из-за дофаминового перехвата: вентральная сеть внимания и TPJ реагируют на быстрые награды, а префронтальная кора не удержала цель; это не лень, а конкуренция сетей.',
          star: 'я не сделал, потому что рилсы перехватили дофамин и вытеснили задачу из рабочей памяти, сейчас догоняю.',
          home: 'я не сделал уроки, потому что телефон перехватил внимание.'
        },
        {
          n: 'Сижу на паре с пустым взглядом и не реагирую',
          prof: 'у меня транзиторный функциональный акинетический мутизм: мезокортикальный дофаминовый драйв VTA → ACC истощён, стволовая РАС работает, взгляд фиксирован, но волевой запуск речи и движения снижен.',
          star: 'я на месте, просто у меня функциональный акинетический мутизм на фоне истощения дофамина в ACC: глазами слежу, отметь.',
          home: 'я не завис, у меня мозг экономит силы.'
        },
        {
          n: 'Опоздал со сдачей реферата на неделю',
          prof: 'реферат задержан из-за нарушения консолидации: материал собран, но без сна и повторения не перешёл в долговременную память, а рабочая память не удержала объём 7±2; задержка связана с дефицитом N3.',
          star: 'реферат готов на 80%, остаток не консолидировался, сдам через два дня, не ставь прогул.',
          home: 'я не забросил, просто не успел всё запомнить.'
        },
        {
          n: 'Съел чужую еду из общего холодильника в общаге',
          prof: 'прошу прощения: это не воровство, а дефект торможения импульса — префронтальная кора не затормозила пищевое поведение при сигнале голода, дофаминовая награда перевесила социальную норму.',
          star: 'я съел чужое из-за сбоя тормозного контроля префронтальной коры, верну вдвое, не сдавай меня старосте.',
          home: 'я съел не со зла, у меня мозг не затормозил импульс.'
        }
      ];

      const OPEN = {
        prof: [
          ['Формально: ', 'Коротко по факту: '],
          ['Прошу прощения: ', 'Приношу извинения: '],
          ['Глубокоуважаемый преподаватель! Позвольте представить патофизиологическое обоснование: ', 'Уважаемый преподаватель, докладываю с полной нейрофизиологической ответственностью: ']
        ],
        star: [
          ['Ребят, я на месте, но: ', 'Коротко: '],
          ['Я не прогуливаю, у меня: ', 'Ситуация медицинская: '],
          ['СРОЧНО, у меня подтверждённый нейрофизиологический случай: ', 'Объясняю для протокола чата: ']
        ],
        home: [
          ['Мам, всё нормально, просто: ', 'Это не лень, а: '],
          ['Я не виноват, у меня: ', 'Объясняю по-научному: '],
          ['Мам, слушай внимательно, это серьёзно: ', 'Официально заявляю: ']
        ]
      };
      const TAIL = {
        prof: [
          [' Прошу учесть при оценке посещаемости.', ' Готов отработать пропущенное.'],
          [' Прошу учесть это как уважительную нейробиологическую причину.', ' Надеюсь на понимание: это состояние, а не небрежность.'],
          [' Считаю необходимым зафиксировать это в протоколе занятия как объективное нейрофизиологическое обстоятельство.', ' Прошу рассматривать произошедшее исключительно как проявление физиологии, а не как академическую недобросовестность.']
        ],
        star: [
          [' Отметь меня, пожалуйста.', ' Не сдавай старосте.'],
          [' Отметь как присутствующего по уважительной нейробиологической причине.', ' Поставь плюсик, я реально на месте.'],
          [' Требую занести это в чат как уважительную причину, со ссылкой на ACC.', ' Прошу зафиксировать в перекличке: стволовая РАС работает, глазами слежу.']
        ],
        home: [
          [' Всё под контролем.', ' Я в порядке.'],
          [' Это пройдёт, когда высплюсь.', ' Так что не ругайся.'],
          [' Это медицинский факт, а не отговорка, поэтому прошу отнестись с пониманием.', ' Всё, вопрос закрыт: это физиология.']
        ]
      };
      const SYN = [
        ['выраженный', 'манифестный'],
        ['дефицит', 'недостаточность'],
        ['транзиторный', 'преходящий'],
        ['инерция', 'заторможенность'],
        ['сбой', 'дисрегуляция'],
        ['нарушение', 'дискоординация']
      ];

      let aud = 'prof';
      let lvl = 1;
      let turn = 0;

      SCEN.forEach((s, i) => {
        const o = document.createElement('option');
        o.value = String(i);
        o.textContent = (i + 1) + '. ' + s.n;
        sel.appendChild(o);
      });

      function variant(arr, k) { return arr[k % arr.length]; }

      function build() {
        const s = SCEN[Number(sel.value)] || SCEN[0];
        let core = s[aud];
        const pair = SYN[turn % SYN.length];
        if (core.indexOf(pair[0]) >= 0) core = core.replace(pair[0], pair[1]);
        const open = variant(OPEN[aud][lvl], turn);
        const tail = variant(TAIL[aud][lvl], turn + 1);
        return open + core + tail;
      }

      function show() {
        turn++;
        const text = build();
        out.innerHTML =
          '<div class="kicker" style="margin:0 0 8px">' + SCEN[Number(sel.value)].n + ' · ' +
          (aud === 'prof' ? 'для преподавателя' : aud === 'star' ? 'для старосты' : 'для мамы и соседей') +
          ' · ' + ['по существу', 'академично', 'максимальный пафос'][lvl] + '</div>' +
          '<p style="margin:0;font-size:15.5px;line-height:1.55;color:#dbe6fa">' + text + '</p>' +
          '<div class="row" style="margin-top:16px;align-items:center;gap:12px">' +
            '<span class="stamp ok">КАФЕДРА ПАТОФИЗИОЛОГИИ<br>УТВЕРЖДЕНО</span>' +
            '<span class="kicker" style="margin:0">заверено кафедрой · претензий не принимает</span>' +
          '</div>';
        badge.hidden = true;
        out.dataset.text = text;
      }

      sel.addEventListener('change', show);
      $$('#e3-aud button').forEach(b => b.addEventListener('click', () => {
        aud = b.dataset.aud;
        $$('#e3-aud button').forEach(x => x.classList.toggle('on', x === b));
        show();
      }));
      $$('#e3-level button').forEach(b => b.addEventListener('click', () => {
        lvl = Number(b.dataset.lvl);
        $$('#e3-level button').forEach(x => x.classList.toggle('on', x === b));
        show();
      }));
      $('#e3-gen').addEventListener('click', show);
      $('#e3-again').addEventListener('click', show);

      $('#e3-copy').addEventListener('click', async () => {
        const text = out.dataset.text || out.textContent.trim();
        let ok = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            ok = true;
          }
        } catch (err) { ok = false; }
        if (!ok) {
          try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            ok = document.execCommand('copy');
            document.body.removeChild(ta);
          } catch (err) { ok = false; }
        }
        if (ok) {
          badge.hidden = false;
          clearTimeout(show._t);
          show._t = setTimeout(() => { badge.hidden = true; }, 2200);
        } else {
          badge.hidden = true;
          out.insertAdjacentHTML('beforeend', '<p class="kicker" style="margin-top:8px">Браузер не дал доступ к буферу. Выделите текст вручную.</p>');
        }
      });

      show();
    })();
  })();

  /* ---------- navigation & hotkeys ---------- */
  (function nav(){
    const go = id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
    };
    $$('[data-goto]').forEach(b => {
      b.addEventListener('click', () => go(b.dataset.goto));
    });

    // highlight the current section in the mobile tab bar (scroll math, no idle loop)
    const tabs = $$('.tabbar [data-goto]');
    const partIds = ['part-a', 'part-b', 'part-c', 'part-d', 'part-e', 'glossary'];
    let spyTick = false;
    function markCurrent() {
      spyTick = false;
      if (!tabs.length) return;
      const probe = window.scrollY + window.innerHeight * 0.35;
      let cur = partIds[0];
      partIds.forEach(id => {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top + window.scrollY <= probe) cur = id;
      });
      tabs.forEach(tab => tab.setAttribute('aria-current', String(tab.dataset.goto === cur)));
    }
    function onScroll() {
      if (spyTick) return;
      spyTick = true;
      requestAnimationFrame(markCurrent);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    markCurrent();
    window.addEventListener('keydown', e => {
      if (e.defaultPrevented) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.metaKey || e.ctrlKey || e.altKey) return;
      const map = { '1': 'part-a', '2': 'part-b', '3': 'part-c', '4': 'part-d', '5': 'part-e' };
      if (map[e.key]) { go(map[e.key]); e.preventDefault(); }
    });
  })();
})();
