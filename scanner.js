/* PLamp scanner: find a sheet of paper in a camera frame and flatten it (perspective warp). */
(function () {
  'use strict';

  // corners of the brightest large blob (the paper) in a small grayscale frame.
  // returns [[x,y] x4 in tl,tr,br,bl order] in the small frame's pixels, or null
  function findPaper(ctx, w, h) {
    var d = ctx.getImageData(0, 0, w, h).data, n = w * h, L = new Uint8Array(n), hist = new Array(256), i;
    for (i = 0; i < 256; i++) hist[i] = 0;
    for (i = 0; i < n; i++) { var v = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) | 0; L[i] = v; hist[v]++; }
    // Otsu threshold
    var sum = 0, sumB = 0, wB = 0, best = 0, th = 128;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; var wF = n - wB; if (!wF) break;
      sumB += i * hist[i]; var mB = sumB / wB, mF = (sum - sumB) / wF, b = wB * wF * (mB - mF) * (mB - mF);
      if (b > best) { best = b; th = i; }
    }
    var mask = new Uint8Array(n);
    for (i = 0; i < n; i++) mask[i] = L[i] > th ? 1 : 0;
    // largest bright component
    var lab = new Int32Array(n), stack = [], bestId = 0, bestArea = 0, id = 0;
    for (i = 0; i < n; i++) {
      if (!mask[i] || lab[i]) continue;
      id++; var area = 0; stack.push(i); lab[i] = id;
      while (stack.length) {
        var p = stack.pop(), px = p % w, py = (p / w) | 0; area++;
        if (px > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack.push(p - 1); }
        if (px < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack.push(p + 1); }
        if (py > 0 && mask[p - w] && !lab[p - w]) { lab[p - w] = id; stack.push(p - w); }
        if (py < h - 1 && mask[p + w] && !lab[p + w]) { lab[p + w] = id; stack.push(p + w); }
      }
      if (area > bestArea) { bestArea = area; bestId = id; }
    }
    if (bestArea < n * 0.15) return null;
    // extreme points along the diagonals -> 4 corners
    var tl = null, tr = null, br = null, bl = null, s1min = 1e9, s1max = -1e9, s2min = 1e9, s2max = -1e9;
    for (i = 0; i < n; i++) {
      if (lab[i] !== bestId) continue;
      var x = i % w, y = (i / w) | 0, a = x + y, c = x - y;
      if (a < s1min) { s1min = a; tl = [x, y]; } if (a > s1max) { s1max = a; br = [x, y]; }
      if (c > s2max) { s2max = c; tr = [x, y]; } if (c < s2min) { s2min = c; bl = [x, y]; }
    }
    var q = [tl, tr, br, bl];
    // reject degenerate shapes
    if (polyArea(q) < n * 0.12) return null;
    return q;
  }

  function polyArea(q) {
    var s = 0; for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2;
  }
  function dist(a, b) { var dx = a[0] - b[0], dy = a[1] - b[1]; return Math.sqrt(dx * dx + dy * dy); }

  // homography mapping unit-rect points (u,v) in [0,W]x[0,H] to quad
  function homography(src, dst) {
    var A = [], B = [], i;
    for (i = 0; i < 4; i++) {
      var x = src[i][0], y = src[i][1], X = dst[i][0], Y = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); B.push(X);
      A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); B.push(Y);
    }
    // gaussian elimination
    for (var c = 0; c < 8; c++) {
      var piv = c; for (var r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      var t = A[c]; A[c] = A[piv]; A[piv] = t; t = B[c]; B[c] = B[piv]; B[piv] = t;
      for (r = 0; r < 8; r++) if (r !== c) {
        var f = A[r][c] / A[c][c];
        for (var k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        B[r] -= f * B[c];
      }
    }
    var h = []; for (i = 0; i < 8; i++) h.push(B[i] / A[i][i]); h.push(1);
    return h;
  }

  // warp quad (in source canvas pixels) into a flat rectangle canvas
  function flatten(srcCanvas, quad, maxSide) {
    maxSide = maxSide || 1000;
    var wTop = dist(quad[0], quad[1]), wBot = dist(quad[3], quad[2]), hL = dist(quad[0], quad[3]), hR = dist(quad[1], quad[2]);
    var ow = Math.max(wTop, wBot), oh = Math.max(hL, hR), s = Math.min(1, maxSide / Math.max(ow, oh));
    ow = Math.max(10, Math.round(ow * s)); oh = Math.max(10, Math.round(oh * s));
    var H = homography([[0, 0], [ow, 0], [ow, oh], [0, oh]], quad);
    var sw = srcCanvas.width, sh = srcCanvas.height;
    var sd = srcCanvas.getContext('2d').getImageData(0, 0, sw, sh).data;
    var out = document.createElement('canvas'); out.width = ow; out.height = oh;
    var octx = out.getContext('2d'), od = octx.createImageData(ow, oh), o = od.data;
    for (var y = 0; y < oh; y++) for (var x = 0; x < ow; x++) {
      var z = H[6] * x + H[7] * y + 1, X = (H[0] * x + H[1] * y + H[2]) / z, Y = (H[3] * x + H[4] * y + H[5]) / z;
      var xi = X | 0, yi = Y | 0, k = (y * ow + x) * 4;
      if (xi < 0 || yi < 0 || xi >= sw - 1 || yi >= sh - 1) { o[k] = o[k + 1] = o[k + 2] = 255; o[k + 3] = 255; continue; }
      var fx = X - xi, fy = Y - yi, j = (yi * sw + xi) * 4, j2 = j + sw * 4;
      for (var ch = 0; ch < 3; ch++) {
        var a = sd[j + ch] * (1 - fx) + sd[j + 4 + ch] * fx, b = sd[j2 + ch] * (1 - fx) + sd[j2 + 4 + ch] * fx;
        o[k + ch] = a * (1 - fy) + b * fy;
      }
      o[k + 3] = 255;
    }
    octx.putImageData(od, 0, 0);
    // trim a thin margin so the paper edge / table doesn't sneak in
    var m = Math.round(Math.min(ow, oh) * 0.025), t = document.createElement('canvas');
    t.width = ow - 2 * m; t.height = oh - 2 * m;
    t.getContext('2d').drawImage(out, m, m, t.width, t.height, 0, 0, t.width, t.height);
    return t;
  }

  window.PLampScan = { findPaper: findPaper, flatten: flatten, dist: dist };
})();
