'use strict';
// ================= Kickoff — athletic procedural footballers + procedural animation =================
// Model faces local +x, right side is +z. Limbs hang along -y from their pivots.
// Every body segment is ONE merged vertex-coloured mesh (13 segments + 1 number mesh = 14 draw calls per player).
const Rig = (() => {
  const gcache = {}, mcache = {};
  const sm = x => x * x * (3 - 2 * x);
  const mix = (a, b, t) => { const ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255; return (Math.round(ar + ((b >> 16 & 255) - ar) * t) << 16) | (Math.round(ag + ((b >> 8 & 255) - ag) * t) << 8) | Math.round(ab + ((b & 255) - ab) * t); };
  const shade = (c, f) => f >= 1 ? mix(c, 0xffffff, f - 1) : mix(c, 0x000000, 1 - f);
  const lumi = c => (0.299 * (c >> 16 & 255) + 0.587 * (c >> 8 & 255) + 0.114 * (c & 255)) / 255;
  function capsule(r1, r2, len, seg = 12) { // top sphere centre at 0 (radius r2), bottom at -len (radius r1)
    const k = [r1, r2, len, seg].join(); if (gcache[k]) return gcache[k];
    const pts = [], n = 5;
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r1), -len + Math.sin(a) * r1)); }
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r2), Math.sin(a) * r2)); }
    return (gcache[k] = new THREE.LatheGeometry(pts, seg));
  }
  function sphere(r, w = 16, h = 12, ps = 0, pl = TAU, ts = 0, tl = Math.PI) { const k = 's' + [r, w, h, ps, pl, ts, tl]; return gcache[k] || (gcache[k] = new THREE.SphereGeometry(r, w, h, ps, pl, ts, tl)); }
  function torus(r, t) { const k = 't' + r + ',' + t; return gcache[k] || (gcache[k] = new THREE.TorusGeometry(r, t, 8, 22)); }
  function stud(r, h) { const k = 'st' + r + ',' + h; return gcache[k] || (gcache[k] = new THREE.CylinderGeometry(r * 0.8, r, h, 8, 1, false)); }
  function mat(c) { return mcache[c] || (mcache[c] = new THREE.MeshLambertMaterial({ color: c })); }
  const numCache = {};
  function numberMat(num, color, outline) {
    const k = num + ':' + color; if (numCache[k]) return numCache[k];
    const tex = canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.font = '900 96px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = hexCss(outline); g.strokeText(String(num), w / 2, h / 2 + 6); g.fillStyle = hexCss(color); g.fillText(String(num), w / 2, h / 2 + 6);
    });
    return (numCache[k] = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.2 }));
  }

  // ---------- loft: a smooth tube through cross-section rings ----------
  // ring = [y, half-width (z), front (+x), back (-x), x-offset, squareness (2 = ellipse, higher = boxier), arcStart, arcEnd]
  // (angle 0 = front, +PI/2 = right side). Open arcs make shells: hairlines, beards, kit panels.
  const P6 = T => T.map(r => [r[0], r[1], r[2], r[3], r[4] || 0, r[5] || 2]);
  function loft(key, rings, seg = 16) {
    if (gcache[key]) return gcache[key];
    const nr = rings.length, full = R => R[6] == null || R[7] - R[6] >= TAU - 1e-4, open = !rings.every(full), cols = open ? seg + 1 : seg;
    const P = new Float32Array(nr * cols * 3), idx = [], up = rings[nr - 1][0] >= rings[0][0];
    for (let i = 0; i < nr; i++) {
      const R = rings[i], e = 2 / (R[5] || 2), a0 = R[6] != null ? R[6] : 0, a1 = R[7] != null ? R[7] : TAU;
      for (let j = 0; j < cols; j++) {
        const th = a0 + (a1 - a0) * j / seg, c = Math.cos(th), s = Math.sin(th), o = (i * cols + j) * 3;
        P[o] = (R[4] || 0) + Math.sign(c) * Math.pow(Math.abs(c), e) * (c >= 0 ? R[2] : R[3]); P[o + 1] = R[0]; P[o + 2] = Math.sign(s) * Math.pow(Math.abs(s), e) * R[1];
      }
    }
    for (let i = 0; i < nr - 1; i++) for (let j = 0; j < seg; j++) {
      const j1 = open ? j + 1 : (j + 1) % cols, a = i * cols + j, b = i * cols + j1, c = (i + 1) * cols + j, d = (i + 1) * cols + j1;
      if (up) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal;
    for (let i = 0; i < nr; i++) {
      const R = rings[i];
      if (!R[1] && !R[2] && !R[3]) { const sy = (i === 0) === up ? -1 : 1; for (let j = 0; j < cols; j++) N.setXYZ(i * cols + j, 0, sy, 0); } // smooth poles
      else if (open && full(R)) { // weld the seam of a closed ring inside an open loft
        const p = i * cols, q = p + seg, x = N.getX(p) + N.getX(q), y = N.getY(p) + N.getY(q), z = N.getZ(p) + N.getZ(q), l = Math.hypot(x, y, z) || 1;
        N.setXYZ(p, x / l, y / l, z / l); N.setXYZ(q, x / l, y / l, z / l);
      }
    }
    return (gcache[key] = g);
  }
  function prof(T, y, off = 0) { // profile table sampled at height y, grown by off
    let i = 1; while (i < T.length - 1 && T[i][0] < y) i++;
    const A = T[i - 1], B = T[i], t = clamp((y - A[0]) / ((B[0] - A[0]) || 1), 0, 1), R = A.map((v, k) => v + (B[k] - v) * t);
    R[0] = y; R[1] += off; R[2] += off; R[3] += off; return R;
  }
  function shell(key, T, y0, y1, off, a0, a1, n = 4, seg = 16) { // band / panel lying on a profile
    if (gcache[key]) return gcache[key];
    const rings = [];
    for (let i = 0; i <= n; i++) { const R = prof(T, y0 + (y1 - y0) * i / n, off).slice(0, 6); if (a0 != null) R.push(a0, a1); rings.push(R); }
    return loft(key, rings, seg);
  }
  function surfX(T, y, z, front) { // x of a profile's surface at (y, z)
    const R = prof(T, y), e = 2 / R[5], s = Math.pow(Math.min(0.999, Math.abs(z) / R[1]), 1 / e), c = Math.sqrt(1 - s * s);
    return R[4] + (front ? 1 : -1) * Math.pow(c, e) * (front ? R[2] : R[3]);
  }

  // ---------- body profiles (metres) ----------
  const TORSO = P6([[-0.085, 0.158, 0.104, 0.11, 0, 2.5], [-0.03, 0.153, 0.099, 0.104, 0, 2.5], [0.05, 0.146, 0.094, 0.097, 0, 2.5], [0.13, 0.152, 0.099, 0.098, 0, 2.5],
    [0.21, 0.165, 0.11, 0.102, 0, 2.6], [0.28, 0.177, 0.119, 0.106, 0, 2.6], [0.34, 0.182, 0.118, 0.108, 0, 2.6], [0.395, 0.185, 0.108, 0.103, -0.004, 2.6],
    [0.435, 0.172, 0.09, 0.092, -0.008, 2.4], [0.468, 0.118, 0.073, 0.078, -0.008, 2.2], [0.492, 0.068, 0.06, 0.064, -0.006, 2], [0.504, 0, 0, 0, -0.006, 2]]);
  const NECK = P6([[0.4, 0.064, 0.058, 0.062], [0.48, 0.06, 0.055, 0.06, 0.003], [0.55, 0.056, 0.052, 0.058, 0.008], [0.6, 0.052, 0.048, 0.054, 0.01], [0.625, 0, 0, 0, 0.01]]);
  const COLLAR = P6([[-0.014, 0.074, 0.072, 0.074], [0, 0.067, 0.064, 0.067], [0.012, 0.0635, 0.061, 0.0645]]);
  const HIPS = P6([[-0.15, 0, 0, 0], [-0.14, 0.095, 0.065, 0.075], [-0.12, 0.138, 0.088, 0.1, 0, 2.3], [-0.06, 0.15, 0.094, 0.116, -0.004, 2.4], [0, 0.149, 0.093, 0.11, -0.002, 2.4],
    [0.06, 0.143, 0.09, 0.098, 0, 2.4], [0.1, 0.139, 0.087, 0.092, 0, 2.4], [0.11, 0, 0, 0]]);
  const SHORTLEG = P6([[-0.215, 0.088, 0.09, 0.093, 0.006, 2.1], [-0.13, 0.089, 0.09, 0.096, 0.004, 2.1], [-0.04, 0.092, 0.09, 0.1, 0, 2.2], [0.05, 0.088, 0.085, 0.094, 0, 2.2]]);
  const THIGH = P6([[-0.44, 0, 0, 0, 0.006], [-0.425, 0.042, 0.046, 0.042, 0.006], [-0.4, 0.049, 0.055, 0.049, 0.005], [-0.345, 0.055, 0.066, 0.055, 0.003],
    [-0.27, 0.062, 0.075, 0.063, 0, 2.1], [-0.19, 0.068, 0.08, 0.071, 0, 2.1], [-0.1, 0.074, 0.082, 0.079, 0, 2.1], [0, 0.079, 0.082, 0.085], [0.05, 0, 0, 0]]);
  const KNEE = P6([[-0.065, 0.048, 0.05, 0.052], [-0.03, 0.049, 0.054, 0.055], [0, 0.047, 0.052, 0.051], [0.03, 0.036, 0.04, 0.036], [0.05, 0, 0, 0]]); // stays inside the sock below -0.045
  const CALF = P6([[-0.435, 0, 0, 0, 0.01], [-0.42, 0.034, 0.038, 0.034, 0.008], [-0.37, 0.032, 0.035, 0.033, 0.002], [-0.3, 0.036, 0.04, 0.041], [-0.22, 0.045, 0.048, 0.056],
    [-0.15, 0.051, 0.052, 0.067], [-0.09, 0.053, 0.054, 0.066, 0.002], [-0.05, 0.053, 0.054, 0.059, 0.002]]);
  const UARM = P6([[-0.3, 0, 0, 0], [-0.285, 0.033, 0.035, 0.035], [-0.25, 0.036, 0.039, 0.038], [-0.19, 0.041, 0.048, 0.047], [-0.12, 0.044, 0.05, 0.05], [-0.05, 0.046, 0.05, 0.05], [0.02, 0.047, 0.049, 0.049], [0.05, 0, 0, 0]]);
  const SLEEVE = P6([[-0.15, 0.054, 0.056, 0.057], [-0.08, 0.056, 0.058, 0.059], [-0.01, 0.057, 0.058, 0.059], [0.05, 0.047, 0.05, 0.05], [0.07, 0, 0, 0]]);
  const FARM = P6([[-0.25, 0, 0, 0], [-0.238, 0.019, 0.026, 0.024], [-0.2, 0.021, 0.028, 0.026], [-0.15, 0.028, 0.031, 0.029], [-0.08, 0.035, 0.039, 0.036], [-0.03, 0.038, 0.042, 0.04], [0.02, 0.036, 0.038, 0.038], [0.04, 0, 0, 0]]);
  // head: chin -> jaw -> cheekbones -> brow ridge -> skull (eyes at y ~0.008)
  const HEAD = P6([[-0.112, 0, 0, 0, 0.05], [-0.106, 0.031, 0.024, 0.024, 0.057, 2.4], [-0.094, 0.054, 0.036, 0.05, 0.046, 2.4], [-0.076, 0.066, 0.05, 0.072, 0.03, 2.4],
    [-0.055, 0.069, 0.072, 0.088, 0.014, 2.3], [-0.035, 0.071, 0.086, 0.096, 0.005, 2.3], [-0.012, 0.075, 0.092, 0.102, 0, 2.3], [0.008, 0.076, 0.088, 0.104, 0, 2.3],
    [0.024, 0.077, 0.096, 0.106, 0, 2.3], [0.05, 0.077, 0.093, 0.105, -0.003, 2.2], [0.078, 0.072, 0.083, 0.098, -0.007, 2.1], [0.1, 0.06, 0.064, 0.083, -0.011, 2],
    [0.118, 0.04, 0.038, 0.058, -0.014, 2], [0.128, 0, 0, 0, -0.016, 2]]);
  const NOSE = P6([[-0.046, 0, 0, 0, 0.094], [-0.042, 0.015, 0.016, 0.006, 0.093], [-0.03, 0.014, 0.021, 0.006, 0.092], [-0.012, 0.0095, 0.015, 0.006, 0.09], [0.006, 0.0075, 0.009, 0.005, 0.088], [0.018, 0, 0, 0, 0.087]]);
  // boot: lofted heel -> toe (loft y runs along the foot, loft "front" points down to the sole; part rotated -90deg about z)
  const BOOT = P6([[-0.068, 0, 0, 0, 0.032], [-0.062, 0.028, 0.048, 0.05, 0.032, 2.3], [-0.045, 0.037, 0.054, 0.064, 0.028, 2.3], [-0.01, 0.041, 0.056, 0.066, 0.028, 2.3],
    [0.04, 0.044, 0.052, 0.044, 0.034, 2.3], [0.09, 0.045, 0.046, 0.03, 0.04, 2.3], [0.135, 0.044, 0.041, 0.022, 0.045, 2.3], [0.175, 0.039, 0.036, 0.016, 0.05, 2.3],
    [0.2, 0.029, 0.031, 0.012, 0.054, 2.2], [0.215, 0, 0, 0, 0.056]]);
  const SOLE = BOOT.map(r => r[1] ? [r[0], r[1] + 0.003, 0.012, 0.012, r[4] + r[2] - 0.007, 3] : [r[0], 0, 0, 0, r[4] + 0.05, 2]);
  const STUDS = [[-0.038, -0.017], [-0.038, 0.017], [0.055, -0.026], [0.06, 0.026], [0.115, -0.026], [0.12, 0.024], [0.165, 0]];
  const BOOTS = [0x151515, 0xf2f2f2, 0xd7ff3a, 0xff6a1a, 0x1e6cff, 0xff2d6f, 0x151515, 0x9be7ff];

  // ---------- hair ----------
  const HW = [0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 6, 7, 7]; // hairstyle weights: short cuts common, bun / ponytail rare
  const HL = [[0, 0.07], [0.55, 0.064], [1.1, 0.042], [1.45, 0.018], [1.68, -0.012], [2.1, -0.05], [Math.PI, -0.085]]; // hairline height by angle from the front
  function hairGap(y, lift) {
    if (y >= HL[0][1] + lift) return 0;
    for (let i = 1; i < HL.length; i++) { const h0 = HL[i - 1][1] + lift, h1 = HL[i][1] + lift; if (y >= h1) return HL[i - 1][0] + (HL[i][0] - HL[i - 1][0]) * (h0 - y) / (h0 - h1); }
    return Math.PI - 0.05;
  }
  function grow(y, w) { const H = prof(HEAD, y), rr = (H[1] + (H[2] + H[3]) / 2) / 2, rho = Math.hypot(rr, y) || 1, k = rr > 0 ? 1 + w / rho : 0; return [y + w * y / rho, H[1] * k, H[2] * k, H[3] * k, H[4], H[5]]; }
  function cap(key, top, side, low, lift = 0) { // hair shell over the skull, thickness side -> top, from y=low to the crown
    if (gcache[key]) return gcache[key];
    const rings = [], n = 11;
    for (let i = 0; i <= n; i++) {
      const y = i === n ? 0.128 : low + (0.128 - low) * i / n, w = side + (top - side) * sm(clamp((y - 0.01) / 0.1, 0, 1)), g = hairGap(y, lift);
      rings.push(grow(y, w).concat([g, TAU - g]));
    }
    return loft(key, rings, 22);
  }
  function beard(key, w, top, a) { // shell over chin/jaw from under the chin up to `top`, covering +-a around the front
    if (gcache[key]) return gcache[key];
    const rings = [], n = 7;
    for (let i = 0; i <= n; i++) rings.push(grow(-0.112 + (top + 0.112) * i / n, w).concat([-a, a]));
    return loft(key, rings, 14);
  }

  // ---------- numbers: back + chest, curved to the shirt, one geometry ----------
  function numberGeo() {
    if (gcache.numg) return gcache.numg;
    const P = [], N = [], U = [], I = [];
    const panel = (w, h, cy, cz, front, n = 6) => {
      const base = P.length / 3;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const u = i / n, v = j / n, lx = (u - 0.5) * w, y = cy + (v - 0.5) * h, z = front ? cz - lx : cz + lx;
        P.push(surfX(TORSO, y, z, front) + (front ? 0.0045 : -0.0045), y, z); N.push(front ? 1 : -1, 0, 0); U.push(u, v);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; I.push(a, b, c, b, d, c); }
    };
    panel(0.22, 0.22, 0.25, 0, false); panel(0.075, 0.075, 0.335, -0.07, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    g.computeBoundingSphere(); return (gcache.numg = g);
  }

  // every body segment is ONE vertex-coloured mesh (parts merged at build time)
  const VC = new THREE.MeshLambertMaterial({ vertexColors: true });
  const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _e4 = new THREE.Euler(), _v4 = new THREE.Vector3(), _s4 = new THREE.Vector3(), _n3 = new THREE.Matrix3(), _c4 = new THREE.Color();
  function mergeParts(parts) {
    let nv = 0, ni = 0; for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const p of parts) {
      _m4.compose(_v4.set(p.x, p.y, p.z), _q4.setFromEuler(_e4.set(p.rx, p.ry, p.rz)), _s4.set(p.sx, p.sy, p.sz)); _n3.getNormalMatrix(_m4); _c4.setHex(p.color);
      const pa = p.geo.attributes.position, na = p.geo.attributes.normal, n = pa.count;
      for (let i = 0; i < n; i++) {
        _v4.fromBufferAttribute(pa, i).applyMatrix4(_m4); P[(vo + i) * 3] = _v4.x; P[(vo + i) * 3 + 1] = _v4.y; P[(vo + i) * 3 + 2] = _v4.z;
        _v4.fromBufferAttribute(na, i).applyMatrix3(_n3).normalize(); N[(vo + i) * 3] = _v4.x; N[(vo + i) * 3 + 1] = _v4.y; N[(vo + i) * 3 + 2] = _v4.z;
        C[(vo + i) * 3] = _c4.r; C[(vo + i) * 3 + 1] = _c4.g; C[(vo + i) * 3 + 2] = _c4.b;
      }
      if (p.geo.index) { const ia = p.geo.index.array; for (let i = 0; i < ia.length; i++) I[io++] = ia[i] + vo; }
      else for (let i = 0; i < n; i++) I[io++] = vo + i;
      vo += n;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
  }
  function build(o) { // o: {shirt, shorts, socks, skin, hair, hairStyle, num, gk, glove, trim, boot, numCol, numOut}
    const groups = [];
    const G = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.userData.parts = []; parent.add(g); groups.push(g); return g; };
    const add = (g, geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => g.userData.parts.push({ geo, color, x, y, z, sx, sy, sz, rx, ry, rz });
    const num = o.num | 0, skin = o.skin, hair = o.hair, gk = !!o.gk, trim = o.trim != null ? o.trim : 0xffffff;
    const sd = (num * 7 + (skin & 255) * 3 + (hair & 255) + (o.hairStyle | 0) * 11 + (skin >> 12)) >>> 0;
    const boot = o.boot != null ? o.boot : BOOTS[(num * 7 + (skin & 7)) % BOOTS.length], sole = lumi(boot) > 0.45 ? 0x1e1e1e : 0xeeeeee;
    const ks = (((o.shirt >> 3) ^ (o.shorts >> 6) ^ (trim >> 9)) >>> 0) % 6; // kit design is per team (from its colours)
    const collar = gk ? 0 : ks % 3, panels = gk || ks % 2 === 0, slvStripe = !gk && ks >= 3, shortStripe = ks % 3 !== 1, sockTape = sd % 5 < 2;
    const PI2 = Math.PI / 2;
    const root = new THREE.Group(), body = G(root), pelvis = G(body, 0, 0.94, 0);
    add(pelvis, loft('hips', HIPS, 20), o.shorts);
    const spine = G(pelvis, 0, 0.06, 0);
    add(spine, loft('torso', TORSO, 24), o.shirt);
    add(spine, loft('neck', NECK, 14), skin);
    if (panels) for (const s of [-1, 1]) add(spine, shell('tp' + s, TORSO, -0.08, 0.37, 0.0025, s * PI2 - 0.11, s * PI2 + 0.11, 6, 3), trim);
    if (collar === 0) add(spine, loft('collar', COLLAR, 20), trim, -0.004, 0.494, 0, 1, 1, 1, 0, 0, -0.22);
    else if (collar === 1) { // V-neck: two trim lines + skin in the V + collar band at the back
      for (const s of [-1, 1]) {
        const R = []; for (let i = 0; i <= 5; i++) { const y = 0.415 + 0.072 * i / 5, th = s * lerp(0.0, 0.95, i / 5); R.push(prof(TORSO, y, 0.003).concat([th - 0.05, th + 0.05])); }
        add(spine, loft('vl' + s, R, 2), trim);
      }
      const R = []; for (let i = 1; i <= 5; i++) { const y = 0.415 + 0.072 * i / 5, th = Math.max(0.01, lerp(0.0, 0.95, i / 5) - 0.05); R.push(prof(TORSO, y, 0.0015).concat([-th, th])); }
      add(spine, loft('vskin', R, 6), skin);
      add(spine, loft('collarB', COLLAR.map(r => r.concat([PI2 + 0.25, 3 * PI2 - 0.25])), 10), trim, -0.004, 0.494, 0, 1, 1, 1, 0, 0, -0.22);
    } else { // polo collar + placket
      add(spine, loft('polo', P6([[-0.014, 0.072, 0.07, 0.072], [0, 0.064, 0.061, 0.064], [0.024, 0.068, 0.066, 0.069]]).map(r => r.concat([0.32, TAU - 0.32])), 20), trim, -0.004, 0.494, 0, 1, 1, 1, 0, 0, -0.22);
      const R = []; for (let i = 0; i <= 3; i++) { const P = prof(TORSO, 0.39 + 0.08 * i / 3, 0.003), th = Math.asin(Math.min(1, Math.pow(0.013 / P[1], P[5] / 2))); R.push(P.concat([-th, th])); } // constant-width placket
      add(spine, loft('placket', R, 2), trim);
    }
    const head = G(spine, 0, 0.65, 0);
    add(head, loft('head', HEAD, 24), skin);
    add(head, loft('nose', NOSE, 10), skin);
    const brow = shade(hair, 0.85), dark = shade(skin, 0.8), lip = mix(skin, 0x7d4038, 0.25);
    for (const s of [-1, 1]) {
      add(head, sphere(0.0125, 10, 8), 0xe6e0d6, 0.078, 0.008, s * 0.031, 0.62, 0.78, 1.08); // eye white
      add(head, sphere(0.0068, 8, 6), 0x2b1d14, 0.0852, 0.008, s * 0.0305, 0.5, 1, 1); // iris
      add(head, capsule(0.0042, 0.0042, 0.034, 6), brow, 0.0905, 0.027, s * 0.013, 1, 1, 1, -s * PI2, 0, 0); // brow
      add(head, sphere(0.03, 10, 8), skin, -0.012, -0.004, s * 0.081, 0.6, 1, 0.26, 0, 0, 0.22); // ear
      add(head, sphere(0.018, 8, 6), dark, -0.012, -0.004, s * 0.0855, 0.55, 0.85, 0.22, 0, 0, 0.22); // inner ear
    }
    add(head, sphere(0.02, 10, 6), lip, 0.083, -0.06, 0, 0.32, 0.3, 1.0); // lower lip
    add(head, sphere(0.02, 10, 6), mix(lip, skin, 0.4), 0.085, -0.05, 0, 0.26, 0.22, 0.95); // upper lip (no mouth opening, no teeth)
    // hairstyles: crop, fade, buzz, curly top, quiff, bun, ponytail, shaved
    const hst = HW[((Math.imul(sd ^ 0x5bd1e995, 2654435761) >>> 0) >>> 8) % HW.length], fade = mix(hair, skin, 0.42);
    const sides = () => add(head, cap('h-fadeS', 0.0042, 0.0038, -0.064, 0.004), fade);
    if (hst === 0) add(head, cap('h-crop', 0.013, 0.007, -0.062), hair);
    else if (hst === 1) { add(head, cap('h-fadeT', 0.017, 0.011, 0.045), hair); sides(); }
    else if (hst === 2) add(head, cap('h-buzz', 0.0045, 0.0035, -0.064), mix(hair, skin, 0.3));
    else if (hst === 3) {
      add(head, cap('h-curlT', 0.028, 0.016, 0.04), hair); sides();
      for (let i = 0; i < 16; i++) {
        const az = i * 2.39996 + (sd & 7), pol = 1.2 * Math.sqrt((i + 0.5) / 16), ca = Math.cos(az);
        if (ca > 0.55 && pol > 0.85) continue;
        add(head, sphere(0.025, 8, 6), shade(hair, 0.96 + 0.04 * (i % 2)), -0.008 + Math.sin(pol) * ca * (ca > 0 ? 0.1 : 0.112), 0.012 + Math.cos(pol) * 0.13, Math.sin(pol) * Math.sin(az) * 0.086);
      }
    } else if (hst === 4) { add(head, cap('h-quiffT', 0.02, 0.012, 0.045, 0.004), hair); sides(); add(head, sphere(0.05, 12, 8), hair, 0.04, 0.106, 0, 0.95, 0.5, 1.1, 0, 0, 0.3); }
    else if (hst === 5) { add(head, cap('h-tied', 0.011, 0.008, -0.07), hair); add(head, sphere(0.035, 12, 10), hair, -0.1, 0.074, 0); add(head, torus(0.021, 0.006), 0x1d1d1d, -0.08, 0.077, 0, 1, 1, 1, 0, PI2, 0.4); }
    else if (hst === 6) { add(head, cap('h-tied', 0.011, 0.008, -0.07), hair); add(head, capsule(0.019, 0.026, 0.14, 10), hair, -0.104, 0.04, 0, 1, 1, 0.9, 0, 0, -0.42); add(head, torus(0.022, 0.007), 0x1d1d1d, -0.103, 0.035, 0, 1, 1, 1, PI2, 0, -0.42); }
    else add(head, cap('h-bald', 0.0018, 0.0015, -0.064), mix(hair, skin, 0.72));
    const bt = ((Math.imul(sd + 1013, 2246822519) >>> 0) >>> 9) % 9; // beards: mostly none, some stubble, few full / goatee
    if (bt === 4 || bt === 5) add(head, beard('b-stub', 0.0016, -0.03, 1.75), mix(hair, skin, 0.55));
    else if (bt === 6) add(head, beard('b-full', 0.0068, -0.03, 1.75), mix(hair, skin, 0.12));
    else if (bt === 7) add(head, beard('b-goat', 0.005, -0.046, 0.55), mix(hair, skin, 0.15));
    const arm = s => {
      const g = G(spine, 0, 0.43, s * 0.195);
      add(g, sphere(0.047, 14, 10), o.shirt, 0, -0.022, -s * 0.006, 1, 1.1, 0.95); // deltoid in the shirt
      if (gk) add(g, shell('gkua', UARM, -0.3, 0.03, 0.008, null, null, 6), o.shirt);
      else {
        add(g, loft('uarm', UARM, 14), skin); add(g, loft('sleeve', SLEEVE, 18), o.shirt); add(g, shell('cuff', SLEEVE, -0.152, -0.128, 0.0025, null, null, 1), trim);
        if (slvStripe) add(g, shell('ss' + s, SLEEVE, -0.128, 0.04, 0.002, s * PI2 - 0.2, s * PI2 + 0.2, 4, 3), trim);
      }
      const e = G(g, 0, -0.29, 0);
      if (gk) { // long sleeves + proper keeper gloves (cuff strap in the trim colour)
        const gl = o.glove != null ? o.glove : 0xf4f4f4;
        add(e, shell('gkfa', FARM, -0.215, 0.03, 0.007, null, null, 5), o.shirt);
        add(e, shell('gcuff', FARM, -0.248, -0.2, 0.012, null, null, 2), trim);
        add(e, sphere(0.046, 12, 8), gl, 0.004, -0.29, 0, 1.0, 1.15, 0.62);
        add(e, sphere(0.047, 12, 8), shade(gl, 0.93), 0.01, -0.338, -s * 0.004, 0.98, 0.95, 0.55);
        add(e, capsule(0.012, 0.015, 0.05, 8), gl, 0.034, -0.262, -s * 0.012, 1, 1, 1, 0, 0, 0.45);
      } else {
        add(e, loft('farm', FARM, 12), skin);
        add(e, sphere(0.04, 10, 8), skin, 0.004, -0.282, 0, 0.98, 1.2, 0.52); // palm
        add(e, sphere(0.038, 10, 8), skin, 0.014, -0.318, -s * 0.006, 0.9, 0.85, 0.55); // curled fingers
        add(e, capsule(0.0085, 0.01, 0.04, 6), skin, 0.03, -0.258, -s * 0.01, 1, 1, 1, 0, 0, 0.5); // thumb
      }
      return { s: g, e };
    };
    const leg = s => {
      const h = G(pelvis, 0, -0.03, s * 0.088);
      add(h, loft('thigh', THIGH, 16), skin);
      add(h, loft('sleg', SHORTLEG, 20), o.shorts);
      if (shortStripe) add(h, shell('sst' + s, SHORTLEG, -0.212, 0.045, 0.0025, s * PI2 - 0.12, s * PI2 + 0.12, 3, 3), trim);
      else add(h, shell('shem', SHORTLEG, -0.215, -0.198, 0.0025, null, null, 1), trim);
      add(h, sphere(0.03, 10, 8), skin, 0.038, -0.41, 0, 0.7, 0.95, 1.1); // kneecap
      const k = G(h, 0, -0.42, 0);
      add(k, loft('knee', KNEE, 14), skin);
      add(k, loft('calf', CALF, 16), o.socks); // shin pad bulge at the front, calf muscle at the back
      add(k, shell('sockroll', CALF, -0.088, -0.045, 0.0035, null, null, 2), o.socks);
      add(k, shell('socktrim', CALF, -0.078, -0.062, 0.0045, null, null, 1), trim);
      if (sockTape) add(k, shell('tape', CALF, -0.168, -0.146, 0.0045, null, null, 1), sd & 8 ? 0xf0f0f0 : mix(o.socks, 0xffffff, 0.3));
      const a = G(k, 0, -0.4, 0);
      add(a, loft('boot', BOOT, 16), boot, 0, 0, 0, 1, 1, 1, 0, 0, -PI2);
      add(a, loft('sole', SOLE, 16), sole, 0, 0, 0, 1, 1, 1, 0, 0, -PI2);
      for (const [x, z] of STUDS) add(a, stud(0.0068, 0.012), sole === 0xeeeeee ? 0xcfcfcf : 0x2a2a2a, x, -0.09, z);
      return { h, k, a };
    };
    const r = { root, body, pelvis, spine, head, aL: arm(-1), aR: arm(1), lL: leg(-1), lR: leg(1), seed: sd, hst, _t: -1, _yaw: 0, _w: 0 };
    for (const g of groups) if (g.userData.parts.length) { const m = new THREE.Mesh(mergeParts(g.userData.parts), VC); m.castShadow = true; g.add(m); g.userData.parts = null; }
    const nm = new THREE.Mesh(numberGeo(), numberMat(o.num, o.numCol, o.numOut)); spine.add(nm);
    // cheap blob shadow for low graphics
    const blob = new THREE.Mesh(BLOB_GEO, BLOB_MAT); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.015; blob.visible = !!Rig.lowGfx; root.add(blob); r.blob = blob;
    return r;
  }
  const BLOB_GEO = new THREE.CircleGeometry(0.42, 18);
  const BLOB_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });

  // ---------- poses ----------
  function neutral(r) {
    r.body.position.set(0, 0, 0); r.body.rotation.set(0, 0, 0);
    r.pelvis.rotation.set(0, 0, 0); r.spine.rotation.set(0, 0, 0); r.head.rotation.set(0, 0, 0);
    r.aL.s.rotation.set(0.1, 0, 0); r.aR.s.rotation.set(-0.1, 0, 0); r.aL.e.rotation.set(0, 0, 0.25); r.aR.e.rotation.set(0, 0, 0.25);
    for (const l of [r.lL, r.lR]) { l.h.rotation.set(0, 0, 0); l.k.rotation.set(0, 0, 0); l.a.rotation.set(0, 0, 0); }
  }
  // keep the lowest foot on the turf: sagittal leg chain hip -> knee -> ankle -> heel/ball/toe
  function footLow(l, base) {
    const t1 = base + l.h.rotation.z, t2 = t1 + l.k.rotation.z, t3 = t2 + l.a.rotation.z, s3 = Math.sin(t3), c3 = Math.cos(t3);
    return (-0.42 * Math.cos(t1) - 0.4 * Math.cos(t2)) * Math.cos(l.h.rotation.x) + Math.min(-0.055 * s3 - 0.084 * c3, 0.15 * s3 - 0.088 * c3, 0.205 * s3 - 0.064 * c3);
  }
  function plant(r, lift = 0) { const b = r.body.rotation.z + r.pelvis.rotation.z; r.body.position.y = -(0.91 + Math.min(footLow(r.lL, b), footLow(r.lR, b))) + lift; }
  // stride keyframes, 8 per cycle (u = 0: this leg's foot strike). h = hip flexion, k = knee flexion, a = ankle (toes up +)
  const GW = { h: [0.3, 0.18, 0.02, -0.14, -0.26, -0.1, 0.25, 0.33], k: [0.05, 0.2, 0.1, 0.06, 0.3, 0.9, 0.65, 0.15], a: [0, 0.02, 0.08, 0.2, -0.04, -0.2, 0.1, 0.1] };
  const GJ = { h: [0.38, 0.2, -0.05, -0.3, -0.25, 0.2, 0.55, 0.55], k: [0.3, 0.6, 0.45, 0.3, 0.9, 1.5, 1.0, 0.4], a: [0.04, 0.4, 0.45, -0.1, -0.25, 0, 0.15, 0.1] };
  const GS = { h: [0.5, 0.15, -0.35, -0.55, -0.2, 0.55, 1.05, 0.85], k: [0.35, 0.65, 0.4, 0.6, 1.9, 2.1, 1.3, 0.5], a: [-0.25, 0.5, 0.4, -0.4, -0.1, 0.1, 0.2, 0.05] };
  function cyc(K, u) { // periodic Catmull-Rom through 8 keys
    const f = (u - Math.floor(u)) * 8, i = f | 0, t = f - i, p0 = K[(i + 7) & 7], p1 = K[i], p2 = K[(i + 1) & 7], p3 = K[(i + 2) & 7];
    return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  }
  function locomotion(r, a, time) {
    const spd = a.spd || 0, u = (a.ph || 0) / TAU, sd = r.seed;
    const amp = clamp(spd / 1.2, 0, 1), wJ = sm(clamp((spd - 1.7) / 2.3, 0, 1)), wS = sm(clamp((spd - 5.3) / 2.9, 0, 1)) * (a.sprint ? 1 : 0.7);
    const jk = a.jockey ? 1 : 0, gk = a.gkReady ? 1 : 0, cr = Math.max(jk * 0.8, gk);
    const leg = (l, s, uu) => {
      const q = amp * (1 - 0.5 * cr), g = K => lerp(lerp(cyc(GW[K], uu), cyc(GJ[K], uu), wJ), cyc(GS[K], uu), wS) * q;
      const h = g('h');
      l.h.rotation.set(-s * (0.045 * (1 - amp * 0.6) + 0.17 * cr), 0, h + 0.5 * cr);
      l.k.rotation.z = -(Math.max(0, g('k')) + 0.95 * cr);
      l.a.rotation.set(0, -s * (0.1 + 0.1 * cr), g('a') + 0.45 * cr);
      return h;
    };
    const hl = leg(r.lL, -1, u), hr = leg(r.lR, 1, u + 0.5), lf = (hl - hr) * 0.5; // lf > 0: left leg forward
    // hips and shoulders counter-rotate; the head stays steady and level
    r.pelvis.rotation.y = -0.3 * lf; r.spine.rotation.y = 0.68 * lf; r.head.rotation.y = -0.38 * lf;
    r.pelvis.rotation.x = 0.04 * amp * Math.sin(TAU * u) * (1 - 0.5 * wS);
    const lean = 0.04 + 0.08 * wJ * amp + 0.15 * wS + 0.3 * cr;
    r.spine.rotation.z = -lean; r.head.rotation.z = lean * 0.75;
    // arms swing with the opposite leg; elbows bend more as the pace rises
    const mean = (0.05 + 0.08 * wJ + 0.12 * wS) * amp, gain = lerp(0.9, 1.05, wS), elb = lerp(lerp(0.28, 1.25, wJ * amp), 1.6, wS);
    const swing = (A, s, sw) => { A.s.rotation.set(-s * (0.1 + 0.07 * wJ + 0.35 * jk), s * (0.12 + 0.22 * wJ) * amp, sw); A.e.rotation.z = elb + 0.25 * Math.max(0, sw) - 0.15 * Math.max(0, -sw); };
    swing(r.aL, -1, (hr - mean) * gain); swing(r.aR, 1, (hl - mean) * gain);
    if (gk) { for (const [A, s] of [[r.aL, -1], [r.aR, 1]]) { A.s.rotation.set(-s * 0.34, -s * 0.1, 0.55); A.e.rotation.z = 0.85; } r.head.rotation.z = 0.4; }
    if (amp < 1) { const q = 1 - amp; r.spine.rotation.z += Math.sin(time * 1.9 + sd) * 0.012 * q; r.spine.rotation.x = Math.sin(time * 0.7 + sd) * 0.02 * q; r.pelvis.rotation.x += Math.sin(time * 0.7 + sd) * 0.025 * q;
      if (!cr) { // standing: weight on one leg (contrapposto), relaxed knee, soft elbows
        const rl = (sd & 1) ? r.lR : r.lL, rs = (sd & 1) ? 1 : -1;
        rl.h.rotation.z += 0.12 * q; rl.k.rotation.z -= 0.28 * q; rl.a.rotation.z += 0.16 * q; rl.h.rotation.x -= rs * 0.04 * q;
        r.pelvis.rotation.x += rs * 0.05 * q; r.spine.rotation.x -= rs * 0.07 * q; r.head.rotation.x = rs * 0.035 * q;
        for (const A of [r.aL, r.aR]) { A.e.rotation.z += 0.16 * q; A.s.rotation.z += 0.06 * q; }
      } }
    if (spd > 0.8 && !cr) { const w = Math.sign(r._w) * Math.max(0, Math.abs(r._w) - 0.25); r.body.rotation.x = clamp(0.45 * Math.atan(spd * w / 9.81), -0.3, 0.3); } // lean into turns (small dead zone so steering noise does not wobble)
    if (a.hold) for (const [A, s] of [[r.aL, -1], [r.aR, 1]]) { A.s.rotation.set(s * 0.05, s * 0.4, 0.85); A.e.rotation.z = 1.5; }
    if (a.lookBall) r.head.rotation.y += clamp(a.lookBall, -1.1, 1.1) * 0.8;
    plant(r, (0.02 * wJ + 0.03 * wS) * amp * Math.pow(Math.max(0, Math.cos(2 * TAU * (u - 0.42))), 2));
  }
  function pose(r, a, time) {
    const yaw = -r.root.rotation.y; // turn rate from the root yaw the caller just set
    if (time !== r._t) { const dt = time - r._t; if (dt > 0 && dt < 0.2) r._w += (clamp(angDiff(r._yaw, yaw) / dt, -7, 7) - r._w) * Math.min(1, dt * 7); else r._w = 0; r._t = time; r._yaw = yaw; }
    else r._w *= 0.985;
    neutral(r);
    const t = a.t || 0, k = a.kind, side = a.side || 1;
    if (k === 'move' || !k) return locomotion(r, a, time);
    if (k === 'kick' || k === 'pass' || k === 'volley') {
      const T = a.dur || 0.34, u = clamp(t / T, 0, 1), pw = a.pow == null ? 1 : a.pow, shot = k !== 'pass', loft = !!a.loft;
      locomotion(r, { spd: (a.spd || 0) * 0.3, ph: a.ph }, time);
      const kl = side > 0 ? r.lR : r.lL, st = side > 0 ? r.lL : r.lR, oa = side > 0 ? r.aL : r.aR, sa = side > 0 ? r.aR : r.aL;
      const back = shot ? 0.5 + 0.4 * pw : 0.28 + 0.25 * pw, thru = loft ? (shot ? 0.85 : 0.6 + 0.3 * pw) : shot ? 0.85 + 0.55 * pw : 0.4 + 0.3 * pw, kb = shot ? 1.35 + 0.45 * pw : 0.7 + 0.3 * pw;
      const laces = shot && !loft, hc = laces ? 0.35 * thru : 0.6 * thru, kc = laces ? 1.15 : loft ? 0.5 : 0.28; // contact: knee over the ball for a driven shot
      let hip, knee;
      if (u < 0.4) { const v = sm(u / 0.4); hip = -back * v; knee = kb * v; }
      else if (u < 0.55) { const v = sm((u - 0.4) / 0.15); hip = lerp(-back, hc, v); knee = lerp(kb, kc, v); }
      else if (u < 0.75) { const v = sm((u - 0.55) / 0.2); hip = lerp(hc, thru, v); knee = lerp(kc, 0.15, v); }
      else { const v = sm((u - 0.75) / 0.25); hip = lerp(thru, 0.15, v); knee = lerp(0.15, 0.35, v); }
      const cross = Math.sin(clamp((u - 0.35) / 0.5, 0, 1) * Math.PI); // leg swings across the body through the ball
      kl.h.rotation.set(side * (laces ? 0.24 : 0.1) * cross, 0, hip); kl.k.rotation.set(0, 0, -knee); kl.a.rotation.set(0, 0, 0);
      if (!shot && !loft) { kl.h.rotation.y = -side * 0.3; kl.k.rotation.y = -side * 0.3; kl.a.rotation.y = -side * 1.0; kl.a.rotation.z = 0.12; } // side-foot: instep square to the ball
      else if (loft) kl.a.rotation.z = shot ? -0.15 : 0.2; // chip / lofted ball: foot under the ball
      else kl.a.rotation.z = -0.5; // laces: toe pointed
      st.h.rotation.set(side * 0.06, 0, 0.24); st.k.rotation.z = -0.42; st.a.rotation.z = 0.18; // plant foot flat beside the ball
      const sw = u < 0.4 ? -sm(u / 0.4) : lerp(-1, 1, sm(clamp((u - 0.4) / 0.32, 0, 1))), g = shot ? 1 : 0.6, bend = Math.sin(Math.min(1, u * 1.3) * Math.PI);
      r.pelvis.rotation.y = side * 0.3 * sw * g; r.spine.rotation.y = -side * 0.5 * sw * g; r.head.rotation.y = -side * 0.12 * sw * g;
      r.spine.rotation.z = (loft ? 0.14 : shot ? -0.22 : -0.14) * bend - 0.05; r.head.rotation.z = -r.spine.rotation.z * 0.6; r.spine.rotation.x = -side * 0.1 * bend;
      oa.s.rotation.set(side * (0.7 + 0.35 * pw * g), 0, 0.45 - 0.7 * Math.max(0, sw)); oa.e.rotation.z = 0.45; // balance arm out
      sa.s.rotation.set(-side * (0.35 + 0.2 * g), 0, -0.35 + 0.55 * Math.max(0, sw)); sa.e.rotation.z = 0.4;
      return plant(r);
    }
    if (k === 'skill') { // sole-roll cut (side ±1) or drag-back (side 2)
      const u = clamp(t / (a.dur || 0.36), 0, 1), v = Math.sin(u * Math.PI);
      locomotion(r, { spd: (a.spd || 0) * 0.5, ph: a.ph }, time);
      if (side === 2) { r.lR.h.rotation.z = lerp(0.7, -0.35, sm(u)); r.lR.k.rotation.z = -0.3 - 0.5 * v; r.spine.rotation.z = 0.15 * v; r.lL.k.rotation.z = -0.4 * v; r.lL.h.rotation.z = 0.2 * v; r.lL.a.rotation.z = 0.2 * v; }
      else { r.lR.h.rotation.x = -side * 0.55 * v; r.lR.h.rotation.z = 0.25 * v; r.lR.k.rotation.z = -0.35 * v; r.body.rotation.x = side * 0.18 * v; r.lL.k.rotation.z = -0.45 * v; r.lL.h.rotation.z = 0.2 * v; r.lL.a.rotation.z = 0.25 * v; r.spine.rotation.y = side * 0.35 * v; }
      r.aL.s.rotation.x = 0.7 * v + 0.12; r.aR.s.rotation.x = -0.7 * v - 0.12;
      return plant(r);
    }
    if (k === 'tackle') {
      const u = clamp(t / 0.4, 0, 1), v = Math.sin(u * Math.PI);
      const kl = side > 0 ? r.lR : r.lL, st = side > 0 ? r.lL : r.lR;
      kl.h.rotation.z = 1.0 * v; kl.k.rotation.z = -0.15; kl.a.rotation.z = 0.25 * v; st.h.rotation.z = 0.15 * v; st.k.rotation.z = -0.8 * v; st.a.rotation.z = 0.6 * v;
      r.spine.rotation.z = -0.4 * v; r.aL.s.rotation.set(0.6, 0, 0.3 * v); r.aR.s.rotation.set(-0.6, 0, 0.3 * v);
      return plant(r);
    }
    if (k === 'slide') {
      const u = clamp(t / 0.25, 0, 1), out = clamp((t - 0.8) / 0.4, 0, 1), v = sm(u) * (1 - sm(out));
      r.body.rotation.z = 1.05 * v; r.body.position.y = -0.38 * v; r.body.rotation.x = side * 0.25 * v;
      const kl = side > 0 ? r.lR : r.lL, st = side > 0 ? r.lL : r.lR;
      kl.h.rotation.z = 0.5 * v; kl.k.rotation.z = -0.05; kl.a.rotation.z = 0.3 * v; st.h.rotation.z = 0.15 * v; st.k.rotation.z = -1.5 * v;
      r.spine.rotation.z = 0.25 * v; r.aL.s.rotation.x = 1.1 * v + 0.1; r.aR.s.rotation.x = -1.1 * v - 0.1; r.aL.s.rotation.z = r.aR.s.rotation.z = -0.6 * v;
      return;
    }
    if (k === 'fall') {
      const u = clamp(t / 0.35, 0, 1), up = clamp((t - (a.dur || 1.2) + 0.45) / 0.45, 0, 1), v = sm(u) * (1 - sm(up));
      r.body.rotation.z = 1.5 * v; r.body.position.y = 0.04 * v; r.body.rotation.x = side * 0.3 * v;
      r.lL.h.rotation.z = 0.15 * v; r.lR.h.rotation.z = 0.35 * v; r.lR.k.rotation.z = -0.6 * v; r.head.rotation.z = -0.3 * v;
      r.aL.s.rotation.x = 0.12 + 1.1 * v; r.aR.s.rotation.x = -0.12 - 1.1 * v;
      return;
    }
    if (k === 'dive') { // full stretch: body flat, both hands to the ball, top leg tucked
      const T = a.dur || 1.3, u = clamp(t / 0.22, 0, 1), fl = clamp(t / 0.6, 0, 1), up = clamp((t - T + 0.4) / 0.4, 0, 1), v = sm(u) * (1 - sm(up));
      const hi = a.high || 0.5, lift = hi * Math.sin(Math.PI * fl) * (1 - up);
      const lead = side > 0 ? r.aR : r.aL, trail = side > 0 ? r.aL : r.aR, low = side > 0 ? r.lR : r.lL, top = side > 0 ? r.lL : r.lR;
      r.body.rotation.x = side * (1.22 + 0.22 * Math.min(1, hi)) * v; r.body.position.y = lift + 0.04 * v;
      r.spine.rotation.x = side * 0.16 * v; r.spine.rotation.z = -0.08 * v; r.head.rotation.x = side * 0.12 * v; r.head.rotation.z = 0.1 * v;
      lead.s.rotation.set(-side * (0.1 + 2.8 * v), 0, 0.12 * v); lead.e.rotation.z = 0.1;
      trail.s.rotation.set(side * (0.1 + 2.45 * v), 0, 0.42 * v); trail.e.rotation.z = 0.3;
      low.h.rotation.set(-side * 0.05 * v, 0, 0.05 * v); low.k.rotation.z = -0.12 * v; low.a.rotation.z = -0.3 * v;
      top.h.rotation.set(side * 0.12 * v, 0, 0.5 * v); top.k.rotation.z = -0.9 * v; top.a.rotation.z = -0.35 * v;
      return;
    }
    if (k === 'header') {
      const T = a.dur || 0.55, u = clamp(t / T, 0, 1), j = Math.sin(Math.PI * u), jp = a.jump || 0, air = jp > 0.03 ? 1 : 0;
      r.spine.rotation.z = u < 0.45 ? 0.3 * sm(u / 0.45) : lerp(0.3, -0.48, sm((u - 0.45) / 0.4));
      r.head.rotation.z = u < 0.45 ? 0.22 : lerp(0.22, -0.28, sm((u - 0.45) / 0.25));
      for (const [l, s] of [[r.lL, -1], [r.lR, 1]]) { l.h.rotation.set(-s * 0.05, 0, (0.15 + 0.3 * air) * j); l.k.rotation.z = -(0.25 + 0.75 * air) * j - 0.1; l.a.rotation.z = air ? -0.45 * j : 0.35 * j; }
      for (const [A, s] of [[r.aL, -1], [r.aR, 1]]) { A.s.rotation.set(-s * 0.55, s * 0.2, 0.75 + 0.35 * j); A.e.rotation.z = 1.25; }
      if (air) r.body.position.y = jp * j; else plant(r);
      return;
    }
    if (k === 'throw') { // throw-in: ball behind the head, back arched, then whip forward; both feet stay down
      const e = a.hold ? 0 : sm(clamp(t / (a.dur || 0.45), 0, 1));
      for (const [A, s] of [[r.aL, -1], [r.aR, 1]]) { A.s.rotation.set(-s * (0.2 - 0.1 * e), 0, lerp(2.95, 1.3, e)); A.e.rotation.z = lerp(0.55, 0.05, e); }
      r.spine.rotation.z = lerp(0.24, -0.34, e); r.head.rotation.z = lerp(-0.12, 0.1, e);
      r.lL.h.rotation.z = 0.3; r.lL.k.rotation.z = -0.2; r.lL.a.rotation.z = -0.1;
      r.lR.h.rotation.z = -0.2; r.lR.k.rotation.z = -0.15 - 0.2 * e; r.lR.a.rotation.z = 0.35;
      return plant(r);
    }
    if (k === 'gkthrow') {
      const u = clamp(t / 0.45, 0, 1);
      r.aR.s.rotation.z = lerp(-0.6, -4.2, sm(u)); r.aR.e.rotation.z = 0.15; r.aL.s.rotation.set(0.6, 0, 0.7);
      r.spine.rotation.z = lerp(0.2, -0.3, sm(u)); r.lL.h.rotation.z = 0.4; r.lL.k.rotation.z = -0.25; r.lL.a.rotation.z = -0.15; r.lR.h.rotation.z = -0.3; r.lR.a.rotation.z = 0.3;
      return plant(r);
    }
    if (k === 'celebrate') {
      if (a.style === 2) { // knee slide: kneeling, leaning back, arms wide, roaring at the sky
        const v = sm(clamp(t / 0.3, 0, 1)), pump = Math.sin(time * 5) * 0.06;
        r.body.position.y = -0.455 * v;
        for (const [l, s] of [[r.lL, -1], [r.lR, 1]]) { l.h.rotation.set(-s * 0.12 * v, 0, 0.1 * v); l.k.rotation.z = -1.62 * v; l.a.rotation.z = -0.7 * v; }
        r.spine.rotation.z = 0.45 * v; r.head.rotation.z = 0.35 * v;
        for (const [A, s] of [[r.aL, -1], [r.aR, 1]]) { A.s.rotation.set(-s * (0.12 + 2.0 * v + pump), 0, 0.35 * v); A.e.rotation.z = 0.7 * v; }
        return;
      }
      locomotion(r, a, time);
      const arms2 = (zL, xL, eL, zR, xR, eR) => { r.aL.s.rotation.set(xL, 0, zL); r.aL.e.rotation.z = eL; r.aR.s.rotation.set(-xR, 0, zR); r.aR.e.rotation.z = eR; };
      const v = r.seed % 3;
      if (a.style === 1) { arms2(0.1, 1.5, 0.08, 0.1, 1.5, 0.08); r.body.rotation.x += Math.sin(time * 2.6) * 0.16; } // airplane
      else if (v === 1) { const p = Math.sin(time * 8); r.aR.s.rotation.set(-0.35, 0, 1.0 + 0.5 * p); r.aR.e.rotation.z = 1.5 - 0.5 * p; } // fist pump
      else if (v === 2) { arms2(2.75, -0.3, 0.1, 2.75, -0.3, 0.1); r.head.rotation.z = 0.45; } // both arms to the sky
      else { arms2(0.4, 2.55, 0.5, 0.4, 2.55, 0.5); if ((a.spd || 0) < 0.5) r.body.position.y += Math.abs(Math.sin(time * 6.5)) * 0.25; } // jump, fists up
      r.spine.rotation.z += 0.12;
      return;
    }
    if (k === 'sad') {
      locomotion(r, a, time); const v = r.seed % 3;
      if (v === 0) { r.spine.rotation.z = -0.22; r.head.rotation.z = -0.32; r.aL.s.rotation.set(2.2, 0, 0.35); r.aR.s.rotation.set(-2.2, 0, 0.35); r.aL.e.rotation.z = r.aR.e.rotation.z = 2.3; } // hands on head
      else if (v === 1 && (a.spd || 0) < 0.6) { // bent over, hands on knees
        for (const [l, s] of [[r.lL, -1], [r.lR, 1]]) { l.h.rotation.set(-s * 0.08, 0, 0.55); l.k.rotation.z = -0.6; l.a.rotation.z = 0.05; }
        r.spine.rotation.z = -0.75; r.head.rotation.z = 0.25;
        for (const [A, s] of [[r.aL, -1], [r.aR, 1]]) { A.s.rotation.set(-s * 0.15, 0, 0.55); A.e.rotation.z = 0.25; }
        plant(r);
      } else { r.spine.rotation.z = -0.12; r.head.rotation.z = -0.5; } // head down
      return;
    }
    locomotion(r, a, time);
  }

  function ballMesh() {
    // classic two-colour ball: dark patches at the 12 icosahedron vertices
    const tex = canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#f7f7f7'; g.fillRect(0, 0, w, h);
      const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
      g.fillStyle = '#1c1c1c';
      for (const v of V) {
        const l = Math.hypot(...v), lat = Math.asin(v[1] / l), lon = Math.atan2(v[2], v[0]);
        const cx = (lon / TAU + 0.5) * w, cy = (0.5 - lat / Math.PI) * h, rx = 34 / Math.max(0.25, Math.cos(lat)), ry = 34;
        for (const off of [-w, 0, w]) { g.beginPath(); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2; g.lineTo(cx + off + Math.cos(a) * rx * 0.62, cy + Math.sin(a) * ry * 0.62); } g.closePath(); g.fill(); }
      }
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), new THREE.MeshLambertMaterial({ map: tex }));
    m.castShadow = true; return m;
  }
  return { build, pose, ballMesh, mat, lowGfx: false };
})();
