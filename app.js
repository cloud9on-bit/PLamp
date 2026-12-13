/* PLamp - silent projector app. Plain ES5 for old TV browsers. */
(function () {
  'use strict';

  var MODES = ['aquarium', 'hill', 'cards'];
  var MODE_NAMES = { aquarium: '수족관', hill: '블리스 힐', cards: '암기장' };
  var FRONT_MS = 6000, BACK_MS = 6000;   // flashcard timing
  var FPS = 30;

  var canvas = document.getElementById('scene');
  var ctx = canvas.getContext('2d');
  var dimEl = document.getElementById('dim');
  var hud = document.getElementById('hud');
  var help = document.getElementById('help');
  var W = 0, H = 0, t0 = Date.now();

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('plamp.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('plamp.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  var state = {
    mode: MODES.indexOf(store.get('mode', 'aquarium')) >= 0 ? store.get('mode', 'aquarium') : 'aquarium',
    bright: store.get('bright', 100)   // 10..100
  };
  var q = location.search.match(/mode=(\w+)/);
  if (q && MODES.indexOf(q[1]) >= 0) state.mode = q[1];

  function resize() {
    var r = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * r); canvas.height = Math.round(H * r);
    ctx.setTransform(r, 0, 0, r, 0, 0);
    Aquarium.init(); Hill.init();
  }

  function loadImg(src) { var im = new Image(); im.ok = false; im.onload = function () { im.ok = true; }; im.src = src; return im; }
  var IMG = { aquarium: loadImg('img/aquarium.jpg'), hill: loadImg('img/hill.jpg') };
  // draw image to cover the screen, with a slow zoom/pan ("ken burns") so the still picture breathes
  function drawCover(im, t, zoomAmp, panAmp) {
    var z = 1.04 + zoomAmp * Math.sin(t * 0.03);
    var s = Math.max(W / im.width, H / im.height) * z;
    var dw = im.width * s, dh = im.height * s;
    var dx = (W - dw) / 2 + Math.sin(t * 0.021) * panAmp * W, dy = (H - dh) / 2 + Math.cos(t * 0.017) * panAmp * 0.5 * H;
    ctx.drawImage(im, dx, dy, dw, dh);
  }

  /* Optional looping background video per mode (video/aquarium.mp4, video/hill.mp4).
     If the file is missing or can't play, the photo + drawn animation is used instead. */
  var VIDEO_SRC = { aquarium: 'video/aquarium.mp4', hill: 'video/hill.mp4' };
  var videoEl = document.getElementById('bg'), videoOk = {}, videoBad = {}, videoMode = null;
  function syncVideo() {
    var m = state.mode;
    if (!VIDEO_SRC[m] || videoBad[m]) { videoEl.style.display = 'none'; try { videoEl.pause(); } catch (e) {} videoMode = null; return; }
    if (videoMode !== m) {
      videoMode = m;
      videoEl.style.display = 'none';
      videoEl.src = VIDEO_SRC[m];
      try { var pr = videoEl.play(); if (pr && pr['catch']) pr['catch'](function () {}); } catch (e) {}
    } else if (videoOk[m]) { videoEl.style.display = 'block'; try { videoEl.play(); } catch (e) {} }
  }
  videoEl.addEventListener('playing', function () { if (videoMode) { videoOk[videoMode] = true; videoEl.style.display = 'block'; } });
  videoEl.addEventListener('error', function () { if (videoMode) { videoBad[videoMode] = true; videoOk[videoMode] = false; } videoEl.style.display = 'none'; videoMode = null; });
  function usingVideo() { return videoMode === state.mode && videoOk[state.mode]; }

  function rand(a, b) { return a + Math.random() * (b - a); }

  /* ---------------- Aquarium ---------------- */
  var Aquarium = {
    fish: [], bubbles: [], weeds: [],
    COLORS: [['#ff8c42', '#ffd166'], ['#4cc9f0', '#caf0f8'], ['#f72585', '#ffb3c6'], ['#ffd60a', '#fff3b0'], ['#80ed99', '#e9ff70'], ['#c77dff', '#e0c3fc']],
    init: function () {
      var i, n = Math.max(7, Math.round(W / 160));
      this.fish = []; this.bubbles = []; this.weeds = [];
      for (i = 0; i < n; i++) {
        var c = this.COLORS[i % this.COLORS.length];
        this.fish.push({ x: rand(0, W), y: rand(H * 0.12, H * 0.78), s: rand(0.6, 1.4), v: rand(20, 55),
          dir: Math.random() < 0.5 ? -1 : 1, ph: rand(0, 6.28), c1: c[0], c2: c[1], bob: rand(6, 22) });
      }
      for (i = 0; i < 40; i++) this.bubbles.push(this.newBubble(true));
      var wn = Math.round(W / 70);
      for (i = 0; i < wn; i++) this.weeds.push({ x: rand(0, W), h: rand(H * 0.12, H * 0.38), w: rand(6, 14), ph: rand(0, 6.28),
        col: Math.random() < 0.5 ? '#1f7a4d' : '#2d9b5a' });
    },
    drawPhoto: function (t, dt) {
      drawCover(IMG.aquarium, t, 0.02, 0.008);
      // soft moving caustic light from the surface
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 3; i++) {
        var x = W * (0.15 + i * 0.12) + Math.sin(t * 0.2 + i * 2) * W * 0.05;
        var lg = ctx.createLinearGradient(0, 0, 0, H * 0.8);
        lg.addColorStop(0, 'rgba(180,240,255,' + (0.05 + 0.03 * Math.sin(t * 0.5 + i)) + ')'); lg.addColorStop(1, 'rgba(180,240,255,0)');
        ctx.fillStyle = lg; ctx.beginPath();
        ctx.moveTo(x - 25, 0); ctx.lineTo(x + 25, 0); ctx.lineTo(x + 220, H * 0.8); ctx.lineTo(x + 40, H * 0.8); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      var k;
      for (k = 0; k < this.fish.length; k++) this.drawFish(this.fish[k], t, dt);
      ctx.strokeStyle = 'rgba(230,250,255,0.6)'; ctx.lineWidth = 1.2;
      for (k = 0; k < this.bubbles.length; k++) {
        var b = this.bubbles[k];
        b.y -= b.v * dt; b.x += Math.sin(t * 2 + b.ph) * 0.3;
        if (b.y < -10) this.bubbles[k] = this.newBubble(false);
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.stroke();
      }
    },
    drawBubbles: function (t, dt) {
      ctx.strokeStyle = 'rgba(230,250,255,0.6)'; ctx.lineWidth = 1.2;
      for (var k = 0; k < this.bubbles.length; k++) {
        var b = this.bubbles[k];
        b.y -= b.v * dt; b.x += Math.sin(t * 2 + b.ph) * 0.3;
        if (b.y < -10) this.bubbles[k] = this.newBubble(false);
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.stroke();
      }
    },
    newBubble: function (any) {
      return { x: rand(0, W), y: any ? rand(0, H) : H + 10, r: rand(1.5, 5), v: rand(25, 60), ph: rand(0, 6.28) };
    },
    draw: function (t, dt) {
      if (usingVideo()) { ctx.clearRect(0, 0, W, H); return this.drawBubbles(t, dt); }
      if (IMG.aquarium.ok) return this.drawPhoto(t, dt);
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0b4f75'); g.addColorStop(0.55, '#06304f'); g.addColorStop(1, '#021526');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      // light rays
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 5; i++) {
        var x = W * (0.1 + i * 0.2) + Math.sin(t * 0.15 + i) * 40;
        var lg = ctx.createLinearGradient(0, 0, 0, H * 0.9);
        lg.addColorStop(0, 'rgba(160,220,255,0.10)'); lg.addColorStop(1, 'rgba(160,220,255,0)');
        ctx.fillStyle = lg; ctx.beginPath();
        ctx.moveTo(x - 30, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x + 160, H * 0.9); ctx.lineTo(x - 40, H * 0.9); ctx.closePath(); ctx.fill();
      }
      ctx.restore();

      // sand
      ctx.fillStyle = '#3b3222';
      ctx.beginPath(); ctx.moveTo(0, H);
      for (var sx = 0; sx <= W; sx += 20) ctx.lineTo(sx, H * 0.93 + Math.sin(sx * 0.01) * 8);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

      // seaweed
      var k, wd;
      for (k = 0; k < this.weeds.length; k++) {
        wd = this.weeds[k];
        ctx.strokeStyle = wd.col; ctx.lineWidth = wd.w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(wd.x, H * 0.95);
        for (var s = 1; s <= 8; s++) {
          var yy = H * 0.95 - wd.h * s / 8;
          ctx.lineTo(wd.x + Math.sin(t * 0.8 + wd.ph + s * 0.5) * s * 3, yy);
        }
        ctx.stroke();
      }

      // fish
      for (k = 0; k < this.fish.length; k++) this.drawFish(this.fish[k], t, dt);

      // bubbles
      ctx.strokeStyle = 'rgba(220,240,255,0.55)'; ctx.lineWidth = 1.2;
      for (k = 0; k < this.bubbles.length; k++) {
        var b = this.bubbles[k];
        b.y -= b.v * dt; b.x += Math.sin(t * 2 + b.ph) * 0.3;
        if (b.y < -10) this.bubbles[k] = this.newBubble(false);
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.stroke();
      }
    },
    drawFish: function (f, t, dt) {
      f.x += f.v * f.dir * dt;
      if (f.x > W + 120) { f.dir = -1; f.y = rand(H * 0.12, H * 0.78); }
      if (f.x < -120) { f.dir = 1; f.y = rand(H * 0.12, H * 0.78); }
      var y = f.y + Math.sin(t * 0.6 + f.ph) * f.bob;
      var L = 60 * f.s, Hh = 26 * f.s, tail = Math.sin(t * 6 + f.ph) * 0.35;
      ctx.save(); ctx.translate(f.x, y); ctx.scale(f.dir, 1);
      // tail
      ctx.fillStyle = f.c1;
      ctx.save(); ctx.translate(-L * 0.45, 0); ctx.rotate(tail);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-L * 0.4, -Hh * 0.7); ctx.lineTo(-L * 0.3, 0); ctx.lineTo(-L * 0.4, Hh * 0.7); ctx.closePath(); ctx.fill();
      ctx.restore();
      // body
      var bg = ctx.createLinearGradient(0, -Hh, 0, Hh);
      bg.addColorStop(0, f.c1); bg.addColorStop(1, f.c2);
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.ellipse ? ctx.ellipse(0, 0, L * 0.5, Hh * 0.5, 0, 0, 6.283) : ctx.arc(0, 0, Hh * 0.5, 0, 6.283); ctx.fill();
      // fin
      ctx.fillStyle = f.c1; ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.moveTo(-L * 0.05, -Hh * 0.45); ctx.lineTo(L * 0.12, -Hh * 0.85); ctx.lineTo(L * 0.2, -Hh * 0.4); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      // eye
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L * 0.28, -Hh * 0.08, Hh * 0.12, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(L * 0.30, -Hh * 0.08, Hh * 0.06, 0, 6.283); ctx.fill();
      ctx.restore();
    }
  };

  /* ---------------- Bliss hill (original landscape) ---------------- */
  var Hill = {
    clouds: [], blades: [],
    init: function () {
      this.clouds = [];
      for (var i = 0; i < 6; i++) this.clouds.push({ x: rand(0, W), y: rand(H * 0.06, H * 0.38), s: rand(0.6, 1.4), v: rand(4, 12) });
    },
    ridge: function (x, base, amp, freq, ph) {
      return base - amp * Math.sin(x * freq + ph) - amp * 0.4 * Math.sin(x * freq * 2.3 + ph * 1.7);
    },
    layer: function (base, amp, freq, ph, top, bottom) {
      ctx.beginPath(); ctx.moveTo(0, H);
      for (var x = 0; x <= W + 10; x += 10) ctx.lineTo(x, this.ridge(x / W, base, amp, freq, ph));
      ctx.lineTo(W, H); ctx.closePath();
      var g = ctx.createLinearGradient(0, base - amp * 1.4, 0, H);
      g.addColorStop(0, top); g.addColorStop(1, bottom);
      ctx.fillStyle = g; ctx.fill();
    },
    cloud: function (c) {
      var r = 34 * c.s;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, 6.283);
      ctx.arc(c.x + r * 1.1, c.y - r * 0.4, r * 1.25, 0, 6.283);
      ctx.arc(c.x + r * 2.3, c.y, r * 0.95, 0, 6.283);
      ctx.arc(c.x + r * 1.2, c.y + r * 0.3, r * 1.0, 0, 6.283);
      ctx.fill();
    },
    draw: function (t, dt) {
      if (usingVideo()) { ctx.clearRect(0, 0, W, H); return; }
      if (IMG.hill.ok) {
        drawCover(IMG.hill, t, 0.025, 0.01);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        var px = ((t * 0.04) % 1.8 - 0.4) * W;
        var pg = ctx.createLinearGradient(px - 260, 0, px + 260, 0);
        pg.addColorStop(0, 'rgba(255,255,200,0)'); pg.addColorStop(0.5, 'rgba(255,255,200,0.06)'); pg.addColorStop(1, 'rgba(255,255,200,0)');
        ctx.fillStyle = pg; ctx.fillRect(0, H * 0.45, W, H * 0.55);
        ctx.restore();
        return;
      }
      // sky: soft blue that slowly breathes
      var shift = Math.sin(t * 0.02) * 8;
      var g = ctx.createLinearGradient(0, 0, 0, H * 0.75);
      g.addColorStop(0, 'rgb(' + Math.round(40 + shift) + ',110,205)');
      g.addColorStop(0.6, '#7fbfee');
      g.addColorStop(1, '#d9eefc');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      // sun glow, upper right
      var sx = W * 0.8, sy = H * 0.18;
      var sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.35);
      sg.addColorStop(0, 'rgba(255,250,220,0.9)'); sg.addColorStop(0.15, 'rgba(255,245,200,0.5)'); sg.addColorStop(1, 'rgba(255,245,200,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);

      for (var i = 0; i < this.clouds.length; i++) {
        var c = this.clouds[i];
        c.x += c.v * dt;
        if (c.x > W + 40) { c.x = -140 * c.s; c.y = rand(H * 0.06, H * 0.38); }
        this.cloud(c);
      }

      // distant -> near hills (gentle sway of light)
      this.layer(H * 0.70, H * 0.05, 4.0, 1.2, '#6fae6a', '#4d8f55');
      this.layer(H * 0.78, H * 0.10, 2.2, 3.9, '#5fb848', '#3c8a34');
      this.layer(H * 0.92, H * 0.16, 1.4, 0.3, '#78cc3c', '#2f7d23');

      // wind shimmer on front hill
      ctx.save();
      ctx.beginPath(); ctx.moveTo(0, H);
      for (var hx = 0; hx <= W + 10; hx += 10) ctx.lineTo(hx, this.ridge(hx / W, H * 0.92, H * 0.16, 1.4, 0.3));
      ctx.lineTo(W, H); ctx.closePath(); ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      var wx = ((t * 0.05) % 1.6 - 0.3) * W;
      var wg = ctx.createLinearGradient(wx - 200, 0, wx + 200, 0);
      wg.addColorStop(0, 'rgba(255,255,200,0)'); wg.addColorStop(0.5, 'rgba(255,255,200,0.07)'); wg.addColorStop(1, 'rgba(255,255,200,0)');
      ctx.fillStyle = wg; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  };

  /* ---------------- Flashcards ---------------- */
  var Cards = {
    list: [], i: 0, side: 0, paused: false, timer: null,
    el: document.getElementById('cards'), card: document.getElementById('card'),
    text: document.getElementById('card-text'), label: document.getElementById('card-side'),
    count: document.getElementById('card-count'),
    SAMPLE: 'apple | 사과\nserendipity | 뜻밖의 행운\n光陰如箭 | 세월이 화살처럼 빠르다',
    parse: function (txt) {
      var out = [], lines = txt.split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i].replace(/^\s+|\s+$/g, '');
        if (!l || l.charAt(0) === '#') continue;
        var p = l.split('|');
        if (p.length < 2) continue;
        out.push([p[0].trim().replace(/\\n/g, '\n'), p.slice(1).join('|').trim().replace(/\\n/g, '\n')]);
      }
      return out;
    },
    load: function () {
      var self = this;
      var x = new XMLHttpRequest();
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        var l = (x.status === 200 || (x.status === 0 && x.responseText)) ? self.parse(x.responseText) : [];
        self.list = l.length ? l : self.parse(self.SAMPLE);
        self.shuffle(); self.i = 0; self.side = 0;
        if (state.mode === 'cards') self.show();
      };
      try { x.open('GET', 'cards.txt?' + Date.now(), true); x.send(); } catch (e) { self.list = self.parse(self.SAMPLE); }
    },
    shuffle: function () {
      for (var i = this.list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = this.list[i]; this.list[i] = this.list[j]; this.list[j] = t; }
    },
    show: function () {
      if (!this.list.length) return;
      var c = this.list[this.i];
      this.text.textContent = c[this.side];
      this.label.textContent = this.side ? '뒷면' : '앞면';
      this.card.className = this.side ? 'back' : '';
      this.count.textContent = (this.i + 1) + ' / ' + this.list.length;
      this.count.className = this.paused ? 'paused' : '';
      this.schedule();
    },
    schedule: function () {
      clearTimeout(this.timer);
      if (this.paused || state.mode !== 'cards') return;
      var self = this;
      this.timer = setTimeout(function () { self.step(); }, this.side ? BACK_MS : FRONT_MS);
    },
    step: function () {
      var self = this;
      this.card.className += ' flipping';
      setTimeout(function () {
        if (self.side === 0) self.side = 1;
        else { self.side = 0; self.i++; if (self.i >= self.list.length) { self.i = 0; self.shuffle(); } }
        self.show();
      }, 450);
    },
    ok: function () {           // OK: flip now (and unpause)
      this.paused = false; clearTimeout(this.timer); this.step();
    },
    togglePause: function () { this.paused = !this.paused; this.show(); },
    enter: function () { this.el.className = ''; this.show(); },
    leave: function () { this.el.className = 'hidden'; clearTimeout(this.timer); },
    // cards mode background: very dark calm gradient
    draw: function (t) {
      var g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#0d1424'); g.addColorStop(1, '#101c18');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  };

  /* ---------------- UI ---------------- */
  var hudTimer = null;
  function showHud() {
    document.getElementById('hud-mode').textContent = MODE_NAMES[state.mode];
    var bars = Math.round(state.bright / 10), s = '';
    for (var i = 0; i < 10; i++) s += i < bars ? '■' : '□';
    document.getElementById('hud-bright').textContent = '밝기 ' + s;
    hud.className = '';
    clearTimeout(hudTimer);
    hudTimer = setTimeout(function () { hud.className = 'hidden'; }, 2000);
  }
  function applyBright() { dimEl.style.opacity = String((100 - state.bright) / 100 * 0.95); }

  function setMode(m) {
    if (state.mode === 'cards' && m !== 'cards') Cards.leave();
    state.mode = m; store.set('mode', m);
    if (m === 'cards') Cards.enter();
    syncVideo();
    showHud();
  }
  function shiftMode(d) { setMode(MODES[(MODES.indexOf(state.mode) + d + MODES.length) % MODES.length]); }
  function setBright(b) { state.bright = Math.max(10, Math.min(100, b)); store.set('bright', state.bright); applyBright(); showHud(); }

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, handled = true;
    if (k === 37) shiftMode(-1);              // left
    else if (k === 39) shiftMode(1);          // right
    else if (k === 38) setBright(state.bright + 10);   // up
    else if (k === 40) setBright(state.bright - 10);   // down
    else if (k === 13 || k === 32) { if (state.mode === 'cards') Cards.ok(); else showHud(); } // OK / space
    else if (k === 80 || k === 415 || k === 19) { if (state.mode === 'cards') Cards.togglePause(); } // P / play / pause
    else if (k === 49 || k === 50 || k === 51) setMode(MODES[k - 49]);  // 1 2 3
    else if (k === 72 || k === 461 || k === 8 || k === 10009) {          // H / webOS back / backspace / Tizen back
      help.className = help.className ? '' : 'hidden';
    }
    else if (k === 27) help.className = 'hidden';
    else handled = false;
    if (handled && e.preventDefault) e.preventDefault();
  });

  // touch / mouse: tap left or right third to switch, middle to flip/help
  document.addEventListener('click', function (e) {
    var x = e.clientX / W;
    if (x < 0.33) shiftMode(-1); else if (x > 0.67) shiftMode(1);
    else if (state.mode === 'cards') Cards.ok(); else showHud();
  });

  /* ---------------- Loop ---------------- */
  var last = Date.now(), raf = window.requestAnimationFrame || window.webkitRequestAnimationFrame || function (f) { return setTimeout(f, 1000 / FPS); };
  function frame() {
    raf(frame);
    var now = Date.now();
    if (now - last < 1000 / FPS - 2) return;
    var dt = Math.min((now - last) / 1000, 0.1); last = now;
    var t = (now - t0) / 1000;
    if (state.mode === 'aquarium') Aquarium.draw(t, dt);
    else if (state.mode === 'hill') Hill.draw(t, dt);
    else Cards.draw(t);
  }

  window.addEventListener('resize', resize);
  resize(); applyBright(); Cards.load(); syncVideo();
  if (state.mode === 'cards') Cards.enter();
  showHud();
  frame();
})();
