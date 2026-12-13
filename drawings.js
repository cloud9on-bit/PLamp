/* PLamp drawings: turn a photo of a child's drawing into a transparent sprite,
   and keep the sprites on this device. Shared by index.html (projector) and send.html (phone). */
(function () {
  'use strict';
  var MAX_SIDE = 900;      // work size for processing
  var OUT_SIDE = 360;      // stored sprite size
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

  // strength 0..100: how aggressively paper-coloured pixels are removed
  function cutout(im, strength) {
    if (strength === undefined) strength = 50;
    var s = Math.min(1, MAX_SIDE / Math.max(im.width, im.height));
    var w = Math.max(1, Math.round(im.width * s)), h = Math.max(1, Math.round(im.height * s));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
    var d = x.getImageData(0, 0, w, h), p = d.data, n = w * h, i, j;

    // paper colour = median of the border pixels (5% margin)
    var m = Math.max(2, Math.round(Math.min(w, h) * 0.05)), rs = [], gs = [], bs = [];
    for (j = 0; j < h; j += 2) for (i = 0; i < w; i += 2) {
      if (i > m && i < w - m && j > m && j < h - m) continue;
      var k = (j * w + i) * 4; rs.push(p[k]); gs.push(p[k + 1]); bs.push(p[k + 2]);
    }
    function med(a) { a.sort(function (u, v) { return u - v; }); return a[a.length >> 1] || 255; }
    var pr = med(rs), pg = med(gs), pb = med(bs);
    var paperL = (pr + pg + pb) / 3;

    // soft threshold on colour distance from paper; dark pencil lines always kept
    var t1 = 18 + strength * 0.55, t2 = t1 + 30;
    var mask = new Uint8Array(n);
    for (i = 0; i < n; i++) {
      var q = i * 4, r = p[q], g = p[q + 1], b = p[q + 2];
      var dr = r - pr, dg = g - pg, db = b - pb;
      var dist = Math.sqrt(dr * dr + dg * dg + db * db);
      var L = (r + g + b) / 3;
      // shadows on paper: darker but same hue -> treat as paper unless much darker
      var chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (chroma < 28 && L > paperL * 0.62) dist *= 0.45;
      var a = dist <= t1 ? 0 : dist >= t2 ? 1 : (dist - t1) / (t2 - t1);
      p[q + 3] = Math.round(a * 255);
      mask[i] = a > 0.5 ? 1 : 0;
    }

    // drop tiny specks: connected components smaller than 0.3% of the image
    var label = new Int32Array(n), stack = [], minArea = Math.max(30, n * 0.003), comps = [], id = 0;
    for (i = 0; i < n; i++) {
      if (!mask[i] || label[i]) continue;
      id++; var area = 0, pix = []; stack.push(i); label[i] = id;
      while (stack.length) {
        var v = stack.pop(); pix.push(v); area++;
        var vx = v % w, vy = (v / w) | 0;
        if (vx > 0 && mask[v - 1] && !label[v - 1]) { label[v - 1] = id; stack.push(v - 1); }
        if (vx < w - 1 && mask[v + 1] && !label[v + 1]) { label[v + 1] = id; stack.push(v + 1); }
        if (vy > 0 && mask[v - w] && !label[v - w]) { label[v - w] = id; stack.push(v - w); }
        if (vy < h - 1 && mask[v + w] && !label[v + w]) { label[v + w] = id; stack.push(v + w); }
      }
      if (area < minArea) for (j = 0; j < pix.length; j++) { p[pix[j] * 4 + 3] = 0; mask[pix[j]] = 0; }
    }

    // bounding box of what is left
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) if (p[(j * w + i) * 4 + 3] > 40) {
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
    }
    x.putImageData(d, 0, 0);
    if (x1 < 0) return null;            // nothing found
    var pad = 4; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    var cw = x1 - x0 + 1, ch = y1 - y0 + 1, os = Math.min(1, OUT_SIDE / Math.max(cw, ch));
    var o = document.createElement('canvas'); o.width = Math.round(cw * os); o.height = Math.round(ch * os);
    o.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, o.width, o.height);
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
