/* PLamp drawings: turn a photo of a child's drawing into a transparent sprite,
   and keep the sprites on this device. Shared by index.html (projector) and send.html (phone). */
(function () {
  'use strict';
  var MAX_SIDE = 900;      // work size for processing
  var OUT_SIDE = 420;      // stored sprite size
  var MAX_KEEP = 24;
  var KEY = 'plamp.drawings';

  function loadImage(src, cb) {
    var im = new Image();
    im.onload = function () { cb(null, im); };
    im.onerror = function () { cb(new Error('image load failed')); };
    im.src = src;
  }

  function fileToImage(file, cb) {
    var r = new FileReader();
    r.onload = function () { loadImage(r.result, cb); };
    r.onerror = function () { cb(new Error('read failed')); };
    r.readAsDataURL(file);
  }

  // strength 0..100: how much faint colour counts as paper (higher = removes more)
  // Steps: flatten lighting -> find ink -> close small gaps in outlines -> paper = what is
  // reachable from the border without crossing ink -> everything else (incl. white eyes inside
  // the outline) is kept -> drop specks -> soften the edge -> crop.
  function cutout(im, strength) {
    if (strength === undefined) strength = 50;
    var s = Math.min(1, MAX_SIDE / Math.max(im.width, im.height));
    var w = Math.max(1, Math.round(im.width * s)), h = Math.max(1, Math.round(im.height * s));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
    var d = x.getImageData(0, 0, w, h), p = d.data, n = w * h, i, j, k;

    // 1. lighting map: bright percentile per block, spread to neighbours, bilinear upsample
    var B = 24, bw = Math.ceil(w / B), bh = Math.ceil(h / B), bm = [new Float32Array(bw * bh), new Float32Array(bw * bh), new Float32Array(bw * bh)];
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++) {
      var Ls = [];
      for (j = by * B; j < Math.min(h, by * B + B); j += 2) for (i = bx * B; i < Math.min(w, bx * B + B); i += 2) {
        k = (j * w + i) * 4; Ls.push([p[k] + p[k + 1] + p[k + 2], k]);
      }
      Ls.sort(function (a, b) { return a[0] - b[0]; });
      var pick = Ls[Math.floor(Ls.length * 0.9)] || [765, 0], kk = pick[1];
      bm[0][by * bw + bx] = p[kk]; bm[1][by * bw + bx] = p[kk + 1]; bm[2][by * bw + bx] = p[kk + 2];
    }
    for (var pass = 0; pass < 2; pass++) for (var ch = 0; ch < 3; ch++) {   // max over 3x3 blocks (paper beats ink)
      var src = bm[ch], dst = new Float32Array(src.length);
      for (by = 0; by < bh; by++) for (bx = 0; bx < bw; bx++) {
        var mx = 0;
        for (var yy = Math.max(0, by - 1); yy <= Math.min(bh - 1, by + 1); yy++) for (var xx = Math.max(0, bx - 1); xx <= Math.min(bw - 1, bx + 1); xx++) {
          var lum = bm[0][yy * bw + xx] + bm[1][yy * bw + xx] + bm[2][yy * bw + xx];
          if (lum > mx) { mx = lum; dst[by * bw + bx] = src[yy * bw + xx]; }
        }
      }
      bm[ch] = dst;
    }
    function bg(ch, xq, yq) {
      var fx = Math.min(bw - 1.001, Math.max(0, xq / B - 0.5)), fy = Math.min(bh - 1.001, Math.max(0, yq / B - 0.5));
      var x0 = fx | 0, y0 = fy | 0, x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), ax = fx - x0, ay = fy - y0, m = bm[ch];
      return (m[y0 * bw + x0] * (1 - ax) + m[y0 * bw + x1] * ax) * (1 - ay) + (m[y1 * bw + x0] * (1 - ax) + m[y1 * bw + x1] * ax) * ay;
    }

    // 2. white-balance every pixel against the paper and score how "ink-like" it is
    var score = new Float32Array(n);
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) {
      k = (j * w + i) * 4;
      var r = Math.min(255, p[k] * 255 / Math.max(40, bg(0, i, j))),
          g = Math.min(255, p[k + 1] * 255 / Math.max(40, bg(1, i, j))),
          b = Math.min(255, p[k + 2] * 255 / Math.max(40, bg(2, i, j)));
      p[k] = r; p[k + 1] = g; p[k + 2] = b;
      var mxc = Math.max(r, g, b), mnc = Math.min(r, g, b);
      score[j * w + i] = Math.max(1 - (r + g + b) / 765, (mxc - mnc) / 255 * 1.3);
    }
    var t = 0.06 + strength / 100 * 0.24, ink = new Uint8Array(n);
    for (i = 0; i < n; i++) ink[i] = score[i] > t ? 1 : 0;

    // 3. close small gaps in crayon outlines (dilate then erode, radius r)
    var rad = Math.max(1, Math.round(Math.min(w, h) / 300));
    function morph(src, grow) {
      var out = new Uint8Array(n), tmp = new Uint8Array(n), a, q;
      for (j = 0; j < h; j++) for (i = 0; i < w; i++) {         // horizontal
        var v = grow ? 0 : 1;
        for (q = -rad; q <= rad; q++) { a = i + q; if (a < 0 || a >= w) continue; if (grow ? src[j * w + a] : !src[j * w + a]) { v = grow ? 1 : 0; break; } }
        tmp[j * w + i] = v;
      }
      for (j = 0; j < h; j++) for (i = 0; i < w; i++) {         // vertical
        var v2 = grow ? 0 : 1;
        for (q = -rad; q <= rad; q++) { a = j + q; if (a < 0 || a >= h) continue; if (grow ? tmp[a * w + i] : !tmp[a * w + i]) { v2 = grow ? 1 : 0; break; } }
        out[j * w + i] = v2;
      }
      return out;
    }
    var solid = morph(morph(ink, true), false);

    // 4. paper = flood fill from the border through non-ink pixels
    var paper = new Uint8Array(n), st = [];
    function seed(q) { if (!solid[q] && !paper[q]) { paper[q] = 1; st.push(q); } }
    for (i = 0; i < w; i++) { seed(i); seed((h - 1) * w + i); }
    for (j = 0; j < h; j++) { seed(j * w); seed(j * w + w - 1); }
    while (st.length) {
      var v = st.pop(), vx = v % w;
      if (vx > 0) seed(v - 1); if (vx < w - 1) seed(v + 1); if (v >= w) seed(v - w); if (v < n - w) seed(v + w);
    }

    // 5. object = not paper; drop specks smaller than 0.3% of the image
    var keep = new Uint8Array(n), lab = new Int32Array(n), id = 0, minArea = Math.max(40, n * 0.003);
    for (i = 0; i < n; i++) {
      if (paper[i] || lab[i]) continue;
      id++; var pix = [i]; lab[i] = id;
      for (var z = 0; z < pix.length; z++) {
        var u = pix[z], ux = u % w, nb = [ux > 0 ? u - 1 : -1, ux < w - 1 ? u + 1 : -1, u - w, u + w];
        for (var m2 = 0; m2 < 4; m2++) { var q2 = nb[m2]; if (q2 >= 0 && q2 < n && !paper[q2] && !lab[q2]) { lab[q2] = id; pix.push(q2); } }
      }
      if (pix.length >= minArea) for (z = 0; z < pix.length; z++) keep[pix[z]] = 1;
    }

    // 6. soft edge: 3x3 average of the mask -> alpha
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) {
      var sum = 0, cnt = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var xx2 = i + dx, yy2 = j + dy; if (xx2 < 0 || yy2 < 0 || xx2 >= w || yy2 >= h) continue;
        sum += keep[yy2 * w + xx2]; cnt++;
      }
      p[(j * w + i) * 4 + 3] = keep[j * w + i] ? Math.round(255 * Math.max(0.5, sum / cnt)) : Math.round(255 * sum / cnt * 0.5);
    }

    // 7. crop to the object
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) if (keep[j * w + i]) {
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
    }
    x.putImageData(d, 0, 0);
    if (x1 < 0) return null;
    var pad = 3; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    var cw = x1 - x0 + 1, chh = y1 - y0 + 1, os = Math.min(1, OUT_SIDE / Math.max(cw, chh));
    var o = document.createElement('canvas'); o.width = Math.round(cw * os); o.height = Math.round(chh * os);
    o.getContext('2d').drawImage(c, x0, y0, cw, chh, 0, 0, o.width, o.height);
    return o;
  }

  function list() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function save(arr) {
    while (arr.length) {
      try { localStorage.setItem(KEY, JSON.stringify(arr)); return arr; }
      catch (e) { arr.shift(); }        // storage full: drop the oldest
    }
    try { localStorage.removeItem(KEY); } catch (e) {}
    return arr;
  }
  function add(dataUrl, face) {
    var arr = list();
    arr.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), src: dataUrl, face: face === -1 ? -1 : 1, at: Date.now() });
    while (arr.length > MAX_KEEP) arr.shift();
    return save(arr);
  }
  function remove(id) { return save(list().filter(function (d) { return d.id !== id; })); }
  function clear() { return save([]); }

  window.PLampDraw = { fileToImage: fileToImage, loadImage: loadImage, cutout: cutout, list: list, add: add, remove: remove, clear: clear };
})();
