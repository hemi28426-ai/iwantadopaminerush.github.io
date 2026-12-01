'use strict';
// ================= Kickoff — stadium, pitch, goals, lights =================
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = World.maxAniso || 4; return t;
}
function quadGeo(a, b, c, d, cell) { // a-b-c-d corners (Vector3), UV in metres / cell
  const g = new THREE.BufferGeometry(), u = a.distanceTo(b) / cell, v = a.distanceTo(d) / cell;
  g.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  g.computeVertexNormals(); return g;
}
const wsRgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const wsShade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const wsMix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// merge indexed/non-indexed geometries (position, normal, optional uv) into one draw call
function wsMerge(list) {
  let nv = 0; for (const g of list) nv += g.attributes.position.count;
  const uv = list.every(g => g.attributes.uv), pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), tex = uv ? new Float32Array(nv * 2) : null, idx = [];
  let o = 0;
  for (const g of list) {
    const n = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); if (uv) tex.set(g.attributes.uv.array, o * 2);
    if (g.index) for (const k of g.index.array) idx.push(k + o); else for (let k = 0; k < n; k++) idx.push(k + o);
    o += n; g.dispose();
  }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) r.setAttribute('uv', new THREE.BufferAttribute(tex, 2)); r.setIndex(idx); return r;
}
// builds one merged, vertex-coloured mesh out of many boxes/quads in a local frame (x along, z = depth away from the pitch)
class WsMesh {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.t = []; this.i = []; this.place(0, 0, 0); }
  place(ox, oz, ry) { this.ox = ox; this.oz = oz; this.cs = Math.cos(ry); this.sn = Math.sin(ry); return this; }
  quad(v, col, uv, tag) {
    const cs = this.cs, sn = this.sn, b = this.p.length / 3;
    const ax = v[2][0] - v[0][0], ay = v[2][1] - v[0][1], az = v[2][2] - v[0][2], bx = v[3][0] - v[1][0], by = v[3][1] - v[1][1], bz = v[3][2] - v[1][2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const wx = nx * cs + nz * sn, wz = -nx * sn + nz * cs;
    for (let k = 0; k < 4; k++) {
      const q = v[k], c = Array.isArray(col[0]) ? col[k] : col;
      this.p.push(this.ox + q[0] * cs + q[2] * sn, q[1], this.oz - q[0] * sn + q[2] * cs); this.n.push(wx, ny, wz); this.c.push(c[0], c[1], c[2]);
      if (uv) this.uv.push(uv[k][0], uv[k][1]);
      if (tag != null) this.t.push(Array.isArray(tag) ? tag[k] : tag);
    }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  box(x0, y0, z0, x1, y1, z1, col, skip = '', tagB, tagT) {
    const F = {
      px: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], nx: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
      py: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], ny: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      pz: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], nz: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
    };
    for (const k in F) if (!skip.includes(k)) this.quad(F[k], k === 'ny' ? wsShade(col, 0.6) : col, null, tagB == null ? null : F[k].map(q => (q[1] > (y0 + y1) / 2 ? tagT : tagB)));
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.t.length) g.setAttribute('part', new THREE.Float32BufferAttribute(this.t, 1));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}

const World = {
  AD: { n: 8, len: 6.6, lenF: 11.5 }, // LED ads: count, metres per ad on the boards / on the tier fascia
  init() {
    const R = this.R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.maxAniso = R.capabilities.getMaxAnisotropy();
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    document.getElementById('game').appendChild(R.domElement);
    const S = this.scene = new THREE.Scene();
    S.background = new THREE.Color(0xbdd5ea); S.fog = new THREE.Fog(0xbdd5ea, 200, 640);
    this.cam = new THREE.PerspectiveCamera(36, 1, 0.3, 2400);
    this.hemi = new THREE.HemisphereLight(0xe4eeff, 0x46583a, 0.6); S.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0d4, 0.95);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    const sc = sun.shadow.camera; sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; sc.near = 1; sc.far = 200;
    S.add(sun, sun.target);
    this.fill = new THREE.DirectionalLight(0xdde8ff, 0); this.fill.position.set(40, 60, -50); S.add(this.fill);
    this.skyTex = {};
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 40, 20), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }));
    this.dome.renderOrder = -10; S.add(this.dome);
    this.grassU = { uDetail: { value: this.detailTex() }, uRep: { value: new THREE.Vector2(1, 1) }, uHalf: { value: new THREE.Vector2(55, 35) }, uWet: { value: 0 }, uSnow: { value: 0 }, uNight: { value: 0 } };
    this.crowdU = { uT: { value: 0 }, uStand: { value: 0 }, uCheer: { value: new THREE.Vector2() } };
    this.match = null; this.t = 0; this.weather = 'clear';
    addEventListener('resize', () => this.resize()); this.resize();
  },
  resize() { const w = innerWidth, h = innerHeight; this.R.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); },
  shadowFocus(x, z) { const o = this.night ? [-18, 85, 14] : [-35, 70, 30]; this.sun.target.position.set(x, 0, z); this.sun.position.set(x + o[0], o[1], z + o[2]); },
  render() { this.R.render(this.scene, this.cam); },
  setQuality(low) {
    if (this.low === low) return; this.low = low;
    this.R.setPixelRatio(low ? Math.min(window.devicePixelRatio || 1, 1) * 0.8 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.R.shadowMap.enabled = !low;
    this.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
    Rig.lowGfx = low; if (G.players) for (const p of G.players) if (p.rig.blob) p.rig.blob.visible = low;
    if (G.ballBlob) G.ballBlob.visible = low;
    if (this.crowd) this.crowd.mesh.count = low ? Math.floor(this.crowd.n * 0.55) : this.crowd.n;
    if (this.shafts) this.shafts.visible = !low;
    this.resize();
  },
  // fine grass-blade noise, multiplied over the pitch texture so close-ups aren't a blur
  detailTex() {
    const t = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const v = 128 + (Math.random() - 0.5) * 130 | 0, x = Math.random() * w, y = Math.random() * h, a = Math.random() * TAU, l = 2 + Math.random() * 5;
        g.strokeStyle = `rgba(${v},${v},${v},0.55)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  },
  makeSky(kind) {
    return canvasTex(1024, 512, (g, w, h) => {
      const top = { day: '#2b66b3', night: '#010309', grey: '#59626d' }[kind], midc = { day: '#7eabd9', night: '#070e1d', grey: '#87909b' }[kind], hor = { day: '#bdd5ea', night: '#101a2e', grey: '#9ba5b0' }[kind];
      const gr = g.createLinearGradient(0, 0, 0, h / 2); gr.addColorStop(0, top); gr.addColorStop(0.72, midc); gr.addColorStop(1, hor);
      g.fillStyle = gr; g.fillRect(0, 0, w, h / 2); g.fillStyle = hor; g.fillRect(0, h / 2, w, h / 2);
      const blob = (x, y, r, sy, col) => { for (const ox of [-w, 0, w]) { const q = g.createRadialGradient(x + ox, y, 0, x + ox, y, r); q.addColorStop(0, col); q.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.beginPath(); g.ellipse(x + ox, y, r, r * sy, 0, 0, TAU); g.fill(); } };
      if (kind === 'night') {
        for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(210,220,255,${0.06 + Math.random() * 0.16})`; g.fillRect(Math.random() * w, Math.random() * h * 0.36, 1, 1); } // floodlit city sky: only a few faint stars
        for (let i = 0; i < 30; i++) blob(Math.random() * w, h * 0.49, 60 + Math.random() * 80, 0.25, 'rgba(70,60,70,0.25)'); // city glow on the horizon
      } else if (kind === 'day') {
        for (let i = 0; i < 46; i++) {
          const cx = Math.random() * w, cy = h * (0.25 + Math.random() * 0.22), s = 14 + Math.random() * 40 * (1 - (0.47 - cy / h));
          for (let k = 0; k < 9; k++) blob(cx + (Math.random() - 0.5) * s * 2.6, cy + (Math.random() - 0.5) * s * 0.35, s * (0.4 + Math.random() * 0.6), 0.5, 'rgba(255,255,255,0.5)');
        }
      } else for (let i = 0; i < 160; i++) blob(Math.random() * w, h * (0.05 + Math.random() * 0.44), 40 + Math.random() * 90, 0.45, Math.random() < 0.5 ? 'rgba(70,78,88,0.35)' : 'rgba(190,198,206,0.3)');
    });
  },
  // sky, fog, lights and surface uniforms for the current time of day + weather
  env() {
    const S = this.scene, n = !!this.night, wx = this.weather || 'clear', wet = wx === 'rain', snow = wx === 'snow', grey = wet || snow;
    const key = n ? 'night' : grey ? 'grey' : 'day';
    this.dome.material.map = this.skyTex[key] || (this.skyTex[key] = this.makeSky(key)); this.dome.material.needsUpdate = true;
    const fogC = n ? 0x101a2e : grey ? 0x9ba5b0 : 0xbdd5ea;
    S.background.set(fogC); S.fog.color.set(fogC); S.fog.near = grey ? 70 : 200; S.fog.far = grey ? 430 : 640;
    this.hemi.color.set(n ? 0x9fb3d9 : grey ? 0xdfe6ee : 0xe4eeff); this.hemi.groundColor.set(n ? 0x1d2b1b : 0x46583a);
    this.hemi.intensity = n ? 0.3 : grey ? 0.8 : 0.6;
    this.sun.color.set(n ? 0xeef3ff : 0xfff0d4); this.sun.intensity = n ? 0.82 : grey ? 0.36 : 0.95; this.fill.intensity = n ? 0.2 : 0;
    const U = this.grassU; U.uWet.value = wet ? 1 : 0; U.uSnow.value = snow ? 0.9 : 0; U.uNight.value = n ? 1 : 0;
    if (this.groundMat) this.groundMat.color.set(snow ? 0xdfe5ec : n ? 0x1b2a1c : 0x3d5a35);
    if (this.roofTopMat) this.roofTopMat.color.set(snow ? 0xf4f7fa : 0xc4cad1);
    if (this.lampMat) this.lampMat.color.set(n ? 0xffffff : 0x80868e);
    if (this.shaftMat) this.shaftMat.opacity = wet ? 0.11 : snow ? 0.09 : 0.05;
  },
  setTime(night) { this.night = night; this.env(); },
  // weather particles live in the scene (not the match group) and fill the space between the camera and the play
  setWeather(kind) {
    this.weather = kind;
    for (const k of ['wx', 'splash']) if (this[k]) { this.scene.remove(this[k]); this[k].geometry.dispose(); this[k] = null; }
    this.env();
    if (kind !== 'rain' && kind !== 'snow') return;
    const rain = kind === 'rain', n = rain ? 6500 : 4500, seed = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) seed[i] = Math.random();
    const dot = this.flakeTex || (this.flakeTex = canvasTex(32, 32, g => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }));
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * (rain ? 6 : 3)), 3));
    this.wx = rain
      ? new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: this.night ? 0xe6eeff : 0xd2dceb, transparent: true, opacity: this.night ? 0.42 : 0.3, depthWrite: false }))
      : new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.22, map: dot, transparent: true, alphaTest: 0.02, depthWrite: false }));
    this.wx.frustumCulled = false; this.wx.userData = { seed, n, rain, t: 0 }; this.scene.add(this.wx);
    if (rain) { // little splashes popping on the grass
      const m = 900, sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m * 3), 3)); sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m * 3), 3));
      this.splash = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.11, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.splash.frustumCulled = false; this.scene.add(this.splash);
    }
  },
  updateWeather(dt) {
    const w = this.wx; if (!w) return; const u = w.userData, a = w.geometry.attributes.position.array, s = u.seed; u.t += dt;
    const fx = this.sun.target.position.x, fz = this.sun.target.position.z, cp = this.cam.position, rain = u.rain, H = 34, fall = (rain ? 24 : 1.4) * dt / H;
    const x0 = (fx + cp.x) / 2, z0 = Math.min(fz, cp.z) - 40, z1 = Math.max(fz, cp.z) - 6;
    for (let i = 0; i < u.n; i++) {
      let y = s[i * 3 + 1] - fall; if (y < 0) y += 1; s[i * 3 + 1] = y;
      const x = x0 + (s[i * 3] - 0.5) * 110, z = z0 + s[i * 3 + 2] * (z1 - z0), yy = y * H;
      if (rain) { const o = i * 6; a[o] = x; a[o + 1] = yy; a[o + 2] = z; a[o + 3] = x + 0.12; a[o + 4] = yy + 0.95; a[o + 5] = z + 0.03; }
      else { const o = i * 3; a[o] = x + Math.sin(u.t * 0.6 + i * 0.37) * 0.45; a[o + 1] = yy; a[o + 2] = z + Math.cos(u.t * 0.5 + i) * 0.3; }
    }
    w.geometry.attributes.position.needsUpdate = true;
    const sp = this.splash; if (!sp) return;
    const p = sp.geometry.attributes.position, c = sp.geometry.attributes.color, k = Math.exp(-dt * 9), m = p.count, spawn = Math.ceil(m * dt * 7);
    for (let i = 0; i < c.array.length; i++) c.array[i] *= k;
    for (let j = 0; j < spawn; j++) { const i = Math.random() * m | 0, b = 0.55 + Math.random() * 0.4; p.setXYZ(i, fx + (Math.random() - 0.5) * 90, 0.04, fz + (Math.random() - 0.5) * 60); c.setXYZ(i, b, b, b); }
    p.needsUpdate = true; c.needsUpdate = true;
  },

  build(P, kits, night) {
    if (this.match) {
      this.scene.remove(this.match);
      this.match.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !Array.isArray(o.material)) o.material.dispose(); });
      if (this.pitchMat) this.pitchMat.map.dispose(); if (this.ledTex) this.ledTex.dispose();
    }
    const g = this.match = new THREE.Group(); this.scene.add(g); this.P = P;
    this.flags = []; this.fw = []; this.night = !!night; this.shafts = null; this.shaftMat = null;
    const M = 9; // grass runs right up to the stands
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), this.groundMat = new THREE.MeshLambertMaterial({ color: 0x3d5a35 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.08; g.add(outer);
    const pm = this.pitchMat = new THREE.MeshLambertMaterial({ map: this.pitchTexture(P, M) }), U = this.grassU;
    U.uRep.value.set((P.L + 2 * M) / 1.7, (P.W + 2 * M) / 1.7); U.uHalf.value.set(P.L / 2 + 4, P.W / 2 + 4);
    pm.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; uniform vec2 uRep, uHalf; uniform float uWet, uSnow, uNight; varying vec3 vWP;')
        .replace('#include <map_fragment>', `#include <map_fragment>
  float lineM = smoothstep(0.42, 0.7, diffuseColor.b);
  vec3 dA = texture2D(uDetail, vUv * uRep).rgb * 2.0, dB = texture2D(uDetail, vUv * uRep * 0.173 + 0.31).rgb * 2.0;
  diffuseColor.rgb *= mix(dA * mix(vec3(1.0), dB, 0.6), vec3(1.0), lineM * 0.75);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.86, 0.74) * (1.0 - 0.12 * (dB.r - 1.0)), uWet * (1.0 - lineM)); // wet: darker, richer
  float sn = clamp(0.84 + (dB.g - 1.0) * 1.1, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.94) * (0.97 + 0.03 * dA.g), uSnow * sn * (1.0 - lineM));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.32, 0.9), uSnow * lineM);`)
        .replace('#include <envmap_fragment>', `#include <envmap_fragment>
  { vec3 V = normalize(cameraPosition - vWP);
    outgoingLight += uWet * pow(1.0 - clamp(V.y, 0.0, 1.0), 6.0) * vec3(0.15, 0.17, 0.2) * (1.0 - 0.5 * uNight); // sky sheen at grazing angles
    vec3 Hn = normalize(V + normalize(vec3(-vWP.x * 0.004, 0.55, -0.9)));
    outgoingLight += uWet * uNight * pow(max(Hn.y, 0.0), 80.0) * 0.5;
    float gz = (1.0 - uWet) * (1.0 - uSnow) * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0) * (1.0 - lineM); // dry blades catch the sky at grazing angles
    outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.05, 1.04, 1.1) + vec3(0.025, 0.03, 0.045) * (1.0 - 0.6 * uNight), gz * 0.7);
    float fo = length(vWP.xz / uHalf);
    outgoingLight *= (1.0 - uNight * (0.3 * smoothstep(0.55, 1.45, fo) + 0.05)) * (1.0 + uNight * 0.06 * (1.0 - smoothstep(0.0, 0.7, fo))); }`);
    };
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(P.L + 2 * M, P.W + 2 * M), pm);
    pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; g.add(pitch);
    this.goals = [this.goal(P, -1), this.goal(P, 1)]; this.goals.forEach(o => g.add(o.group));
    const K = { S: new WsMesh(), led: new WsMesh(), roof: new WsMesh(), lamp: new WsMesh(), halo: [], heads: [] };
    this.ledTex = this.adTexture();
    this.boards(P, K);
    this.stands(P, kits, g, K);
    this.lights(P, g, K);
    this.city(K);
    g.add(new THREE.Mesh(K.S.geo(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    g.add(new THREE.Mesh(K.led.geo(), new THREE.MeshBasicMaterial({ map: this.ledTex })));
    const seam = this.seamTex || (this.seamTex = canvasTex(64, 16, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, 0); q.addColorStop(0, '#f2f4f6'); q.addColorStop(0.5, '#dfe3e7'); q.addColorStop(1, '#eef0f2'); c.fillStyle = q; c.fillRect(0, 0, w, h); c.fillStyle = '#9da4ac'; c.fillRect(0, 0, 4, h); c.fillStyle = '#ffffff'; c.fillRect(4, 0, 2, h); }));
    seam.wrapS = seam.wrapT = THREE.RepeatWrapping;
    g.add(new THREE.Mesh(K.roof.geo(), this.roofTopMat = new THREE.MeshLambertMaterial({ color: 0xc4cad1, map: seam })));
    g.add(new THREE.Mesh(K.lamp.geo(), this.lampMat = new THREE.MeshBasicMaterial({ vertexColors: true })));
    if (this.night) this.nightGlow(g, K);
    this.extras(P, kits, g);
    this.env();
  },
  // halos on every lamp + faint light shafts from the corner masts
  nightGlow(g, K) {
    const tex = this.haloTex || (this.haloTex = canvasTex(128, 128, (c, w, h) => { const r = c.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,250,235,1)'); r.addColorStop(0.18, 'rgba(255,246,220,0.6)'); r.addColorStop(0.5, 'rgba(255,240,210,0.12)'); r.addColorStop(1, 'rgba(255,240,200,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h); }));
    for (const big of [true, false]) {
      const pts = K.halo.filter(h => h[3] === big).flatMap(h => [h[0], h[1], h[2]]); if (!pts.length) continue;
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const p = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: big ? 30 : 9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); p.frustumCulled = false; g.add(p);
    }
    const st = canvasTex(4, 128, (c, w, h) => { const r = c.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,248,225,1)'); r.addColorStop(0.5, 'rgba(255,248,225,0.35)'); r.addColorStop(1, 'rgba(255,248,225,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h); });
    const parts = K.heads.map(h => {
      const from = new THREE.Vector3(h[0], h[1], h[2]), to = new THREE.Vector3(h[0] * 0.22, 0, h[2] * 0.22), len = from.distanceTo(to);
      const c = new THREE.CylinderGeometry(1.2, 17, len, 24, 1, true);
      c.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), from.clone().sub(to).normalize())));
      const m = from.add(to).multiplyScalar(0.5); c.translate(m.x, m.y, m.z); return c;
    });
    this.shaftMat = new THREE.MeshBasicMaterial({ map: st, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.shafts = new THREE.Mesh(wsMerge(parts), this.shaftMat); this.shafts.visible = !this.low; g.add(this.shafts);
  },
  // corner flags, dugouts, big screen
  extras(P, kits, g) {
    const pole = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const fg = new THREE.Group(); fg.position.set(sx * P.L / 2, 0, sz * P.W / 2); g.add(fg);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.55, 8), pole); m.position.y = 0.78; m.castShadow = true; fg.add(m);
      const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.42, -0.14, 0, 0, -0.28, 0], 3)); tri.computeVertexNormals();
      const f = new THREE.Mesh(tri, new THREE.MeshLambertMaterial({ color: 0xffd600, side: THREE.DoubleSide })); f.position.y = 1.55; fg.add(f); this.flags.push(f);
    }
    // dugouts on the far touchline
    const glass = new THREE.MeshLambertMaterial({ color: 0x24384c, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    const dl = P.n === 11 ? 8 : 5.5, dz = -(P.W / 2 + 5.2);
    [-1, 1].forEach((s, i) => {
      const d = new THREE.Group(); d.position.set(s * (P.n === 11 ? 11 : 7), 0, dz); g.add(d);
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, dl, 20, 1, true, 0, Math.PI), glass); shell.rotation.z = Math.PI / 2; shell.rotation.y = Math.PI / 2; shell.position.y = 0.2; d.add(shell);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(dl - 0.4, 0.45, 0.5), new THREE.MeshLambertMaterial({ color: kits[i][0] })); seat.position.set(0, 0.45, -0.7); d.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(dl - 0.4, 0.8, 0.12), new THREE.MeshLambertMaterial({ color: 0x2a2f38 })); back.position.set(0, 0.85, -1.0); d.add(back);
    });
    // big screen in the far-left open corner, angled at the centre spot
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256; this.screenCv = sc;
    const st = this.screenTex = new THREE.CanvasTexture(sc), big = P.n === 11, sw = big ? 12 : 8, Y = big ? 12 : 8.5;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / 2), new THREE.MeshBasicMaterial({ map: st }));
    const frame = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.8, sw / 2 + 0.8, 0.6), new THREE.MeshLambertMaterial({ color: 0x1a1d24 }));
    const sx = -(P.L / 2 + (big ? 8.5 : 6)), sz = -(P.W / 2 + (big ? 7.5 : 5.5)); // in the open corner, clear of the mast and both stands
    const sg = new THREE.Group(); sg.position.set(sx, Y, sz); sg.rotation.y = Math.atan2(-sx, -sz); sg.add(frame); scr.position.z = 0.32; sg.add(scr);
    for (const lx of [-sw * 0.3, sw * 0.3]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, Y - sw / 4, 0.5), new THREE.MeshLambertMaterial({ color: 0x3a3f48 })); leg.position.set(lx, -(Y + sw / 4) / 2, -0.4); sg.add(leg); }
    g.add(sg); this.screenT = 0;
  },
  drawScreen(force) {
    if (!this.screenCv || !G.teams.length) return;
    const g = this.screenCv.getContext('2d'), [A, B] = G.teams, w = 512, h = 256;
    g.fillStyle = '#050a14'; g.fillRect(0, 0, w, h);
    g.fillStyle = hexCss(A.kit[0]); g.fillRect(0, 0, w / 2, 10); g.fillStyle = hexCss(B.kit[0]); g.fillRect(w / 2, 0, w / 2, 10);
    g.font = '900 34px Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff';
    g.fillText(A.def.short, w * 0.22, 70); g.fillText(B.def.short, w * 0.78, 70);
    g.font = '900 110px Arial, sans-serif'; g.fillText(A.score + ' - ' + B.score, w / 2, 170);
    const sec = Math.min(G.halfLen, G.clock) / G.halfLen * 45 * 60 + (G.half - 1) * 45 * 60;
    g.font = '700 32px Arial, sans-serif'; g.fillStyle = '#ffe14d'; g.fillText(String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(Math.floor(sec % 60)).padStart(2, '0'), w / 2, 225);
    this.screenTex.needsUpdate = true;
  },
  // fireworks over the stands after a goal (night games)
  fireworks(n = 6) {
    if (!this.night || !this.match) return;
    if (!this.fw) this.fw = [];
    const P = this.P;
    for (let k = 0; k < n; k++) {
      const N = 90, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), cx = rand(-P.L / 2, P.L / 2), cy = rand(30, 42), cz = -(P.W / 2 + rand(14, 26));
      for (let i = 0; i < N; i++) { pos.set([cx, cy, cz], i * 3); const a = Math.random() * TAU, e = Math.acos(rand(-1, 1)), s = rand(7, 12); vel.set([Math.cos(a) * Math.sin(e) * s, Math.cos(e) * s, Math.sin(a) * Math.sin(e) * s], i * 3); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: [0xffe14d, 0xff5252, 0x5aa9e6, 0x2ee07a, 0xffffff][k % 5], size: 0.6, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
      pts.userData = { vel, life: 0, delay: k * 0.35 }; pts.visible = false; pts.frustumCulled = false; this.match.add(pts); this.fw.push(pts);
    }
  },
  updateFireworks(dt) {
    if (!this.fw) return;
    for (let i = this.fw.length - 1; i >= 0; i--) {
      const p = this.fw[i], u = p.userData;
      if (u.delay > 0) { u.delay -= dt; continue; }
      p.visible = true; u.life += dt;
      const a = p.geometry.attributes.position.array, v = u.vel;
      for (let j = 0; j < a.length; j += 3) { v[j + 1] -= 6 * dt; a[j] += v[j] * dt; a[j + 1] += v[j + 1] * dt; a[j + 2] += v[j + 2] * dt; v[j] *= 0.985; v[j + 2] *= 0.985; }
      p.geometry.attributes.position.needsUpdate = true; p.material.opacity = Math.max(0, 1 - u.life / 1.8);
      if (u.life > 1.9) { this.match.remove(p); p.geometry.dispose(); p.material.dispose(); this.fw.splice(i, 1); }
    }
  },
  update(dt, hype) {
    this.t += dt; this.updateFireworks(dt);
    if (this.ledTex) { // LED boards: hold each ad, then slide the next one in (all boards in sync)
      const T = this.t % 8, k = Math.floor(this.t / 8), e = clamp((T - 7.4) / 0.6, 0, 1);
      this.ledTex.offset.x = ((k + e * e * (3 - 2 * e)) % this.AD.n) / this.AD.n;
    }
    this.flags.forEach((f, i) => { f.rotation.y = Math.sin(this.t * 3.2 + i * 1.7) * 0.35 + 0.4; });
    if ((this.screenT -= dt) <= 0) { this.screenT = 0.5; this.drawScreen(); }
    this.updateCrowd(dt, hype); this.updateNets(dt); this.updateWeather(dt);
  },

  pitchTexture(P, M) {
    const Lt = P.L + 2 * M, Wt = P.W + 2 * M, ppm = Math.min(24, 2600 / Lt);
    return canvasTex(Math.round(Lt * ppm), Math.round(Wt * ppm), (g, w, h) => {
      const X = x => (x + Lt / 2) * ppm, Y = z => (z + Wt / 2) * ppm, L2 = P.L / 2, W2 = P.W / 2;
      const n = P.n === 11 ? 18 : P.n === 7 ? 14 : 10, sw = P.L / n;
      // mown stripes across the pitch: low contrast, slightly olive like a real cut
      for (let i = -5; i < n + 5; i++) { g.fillStyle = (i & 1) ? '#3a5c24' : '#446a2b'; g.fillRect(X(-L2 + i * sw), 0, sw * ppm + 1, h); }
      // uneven growth: big soft patches, then blade speckle
      for (let i = 0; i < 110; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = (4 + Math.random() * 13) * ppm, q = g.createRadialGradient(x, y, 0, x, y, r), c = Math.random() < 0.5 ? '96,110,40' : '18,52,18';
        q.addColorStop(0, `rgba(${c},0.12)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      for (let i = 0; i < 70000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(10,36,10,0.16)' : 'rgba(150,196,108,0.08)'; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
      // wear in the goalmouths, on the spots and in the centre circle
      const wear = (x, z, rx, rz, a) => { g.save(); g.translate(X(x), Y(z)); g.scale(rx, rz); const q = g.createRadialGradient(0, 0, 0, 0, 0, ppm); q.addColorStop(0, `rgba(118,108,70,${a})`); q.addColorStop(0.55, `rgba(108,106,66,${a * 0.5})`); q.addColorStop(1, 'rgba(108,106,66,0)'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, ppm, 0, TAU); g.fill(); g.restore(); };
      for (const s of [-1, 1]) { wear(s * (L2 - 1.8), 0, 2.6, 3.6, 0.42); wear(s * (L2 - P.spot), 0, 1.0, 1.0, 0.3); wear(s * (L2 - 8), 0, 5.5, 8, 0.1); }
      wear(0, 0, 2.2, 2.2, 0.16);
      g.strokeStyle = 'rgba(242,244,238,0.95)'; g.fillStyle = 'rgba(242,244,238,0.95)'; g.lineWidth = Math.max(2, 0.12 * ppm); g.lineCap = 'butt';
      const line = (x1, z1, x2, z2) => { g.beginPath(); g.moveTo(X(x1), Y(z1)); g.lineTo(X(x2), Y(z2)); g.stroke(); };
      const arc = (x, z, r, a0, a1) => { g.beginPath(); g.arc(X(x), Y(z), r * ppm, a0, a1); g.stroke(); };
      const dot = (x, z, r) => { g.beginPath(); g.arc(X(x), Y(z), r * ppm, 0, TAU); g.fill(); };
      g.strokeRect(X(-L2), Y(-W2), P.L * ppm, P.W * ppm);
      line(0, -W2, 0, W2); arc(0, 0, P.circle, 0, TAU); dot(0, 0, 0.15);
      for (const s of [-1, 1]) {
        const bx = s * (L2 - P.PAd), gx = s * (L2 - P.GAd), sx = s * (L2 - P.spot);
        line(s * L2, -P.PAw / 2, bx, -P.PAw / 2); line(bx, -P.PAw / 2, bx, P.PAw / 2); line(bx, P.PAw / 2, s * L2, P.PAw / 2);
        line(s * L2, -P.GAw / 2, gx, -P.GAw / 2); line(gx, -P.GAw / 2, gx, P.GAw / 2); line(gx, P.GAw / 2, s * L2, P.GAw / 2);
        dot(sx, 0, 0.12);
        const a = Math.acos(clamp((P.PAd - P.spot) / P.circle, -1, 1));
        if (s > 0) arc(sx, 0, P.circle, Math.PI - a, Math.PI + a); else arc(sx, 0, P.circle, -a, a);
        for (const t of [-1, 1]) { const st = s > 0 ? (t < 0 ? Math.PI / 2 : Math.PI) : (t < 0 ? 0 : -Math.PI / 2); arc(s * L2, t * W2, 1, st, st + Math.PI / 2); }
      }
    });
  },

  goal(P, s) {
    const g = new THREE.Group(), pr = P.n === 11 ? 0.06 : 0.05, D = P.net, x0 = s * P.L / 2, xb = s * (P.L / 2 + D), hb = P.GH * 0.94, zp = P.GW / 2 + pr;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    // posts + crossbar: one mesh
    const parts = [];
    for (const z of [-1, 1]) { const c = new THREE.CylinderGeometry(pr, pr, P.GH + pr, 20); c.translate(x0, (P.GH + pr) / 2, z * zp); parts.push(c); }
    { const c = new THREE.CylinderGeometry(pr, pr, P.GW + 4 * pr, 20); c.rotateX(Math.PI / 2); c.translate(x0, P.GH + pr, 0); parts.push(c); }
    const frame = new THREE.Mesh(wsMerge(parts), new THREE.MeshLambertMaterial({ color: 0xffffff })); frame.castShadow = true; g.add(frame);
    // box-net stanchions
    const rods = [], rod = (a, b, r = 0.022) => {
      const c = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8);
      c.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())));
      const m = a.clone().add(b).multiplyScalar(0.5); c.translate(m.x, m.y, m.z); rods.push(c);
    };
    for (const z of [-1, 1]) { const zz = z * zp; rod(V(x0, P.GH + pr, zz), V(xb, hb, zz)); rod(V(xb, hb, zz), V(xb, 0, zz)); rod(V(x0, 0.02, zz), V(xb, 0.02, zz)); }
    rod(V(xb, 0.02, -zp), V(xb, 0.02, zp)); rod(V(xb, hb, -zp), V(xb, hb, zp), 0.026);
    const rm = new THREE.Mesh(wsMerge(rods), new THREE.MeshLambertMaterial({ color: 0xd2d6db })); rm.castShadow = true; g.add(rm);
    // nets: fine diamond mesh, alpha-blended so they turn into a soft veil at a distance (no shimmering holes)
    const netTex = this.netTex || (this.netTex = (() => {
      const t = canvasTex(64, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,1)'; c.lineWidth = 2.4; c.beginPath(); for (const o of [-w, 0, w]) { c.moveTo(o, 0); c.lineTo(o + w, h); c.moveTo(o + w, 0); c.lineTo(o, h); } c.stroke(); });
      t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })());
    const netMat = new THREE.MeshLambertMaterial({ map: netTex, transparent: true, alphaTest: 0.03, depthWrite: false, side: THREE.DoubleSide });
    const cell = 0.15, z1 = -zp, z2 = zp;
    const sides = wsMerge([
      quadGeo(V(x0, 0, z1), V(xb, 0, z1), V(xb, hb, z1), V(x0, P.GH, z1), cell), quadGeo(V(x0, 0, z2), V(xb, 0, z2), V(xb, hb, z2), V(x0, P.GH, z2), cell),
      quadGeo(V(x0, P.GH + pr, z1), V(x0, P.GH + pr, z2), V(xb, hb, z2), V(xb, hb, z1), cell),
    ]);
    const sm = new THREE.Mesh(sides, netMat); sm.renderOrder = 2; g.add(sm);
    // back net: a grid so it can bulge when the ball hits it
    const nz = 16, ny = 7, bp = [], buv = [], bi = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nz; i++) { const z = -zp + 2 * zp * i / nz, y = hb * j / ny; bp.push(xb, y, z); buv.push((z + zp) / cell, y / cell); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nz; i++) { const a = j * (nz + 1) + i; bi.push(a, a + 1, a + nz + 2, a, a + nz + 2, a + nz + 1); }
    const back = new THREE.BufferGeometry(); back.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); back.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2)); back.setIndex(bi); back.computeVertexNormals();
    const bm = new THREE.Mesh(back, netMat); bm.renderOrder = 2; bm.frustumCulled = false; g.add(bm);
    return { group: g, back, base: back.attributes.position.array.slice(), s, bulge: 0, bz: 0, by: 0 };
  },
  netHit(s, z, y, power) { const o = this.goals[s > 0 ? 1 : 0]; if (!o) return; o.bulge = Math.min(0.55, 0.12 + power * 0.025); o.bz = z; o.by = y; },
  updateNets(dt) {
    for (const o of this.goals || []) {
      if (o.bulge <= 0.001 && !o.dirty) continue;
      const p = o.back.attributes.position, a = p.array, B = o.base;
      for (let i = 0; i < p.count; i++) {
        const y = B[i * 3 + 1], e = Math.max(0, 1 - Math.hypot(B[i * 3 + 2] - o.bz, y - o.by) / 1.6);
        a[i * 3] = B[i * 3] + (y > 0.01 ? o.s * o.bulge * e * e * (3 - 2 * e) : 0); // bottom edge stays pegged
      }
      p.needsUpdate = true; o.dirty = o.bulge > 0.001; o.bulge *= Math.exp(-3.2 * dt);
      if (o.bulge < 0.002) o.bulge = 0;
    }
  },

  // original sponsor names only (all invented)
  adTexture() {
    const ads = [
      { bg: ['#0d1440', '#5b1aa6'], fg: '#ffffff', t: 'DOPAMINE RUSH', mk: 'bolt', mc: '#ffd23f' },
      { bg: ['#0b5d2a', '#14873f'], fg: '#ffffff', t: 'KICKOFF UNBLOCKED', mk: 'ring', mc: '#ffffff' },
      { bg: ['#0e0e0f', '#262628'], fg: '#ffd21f', t: 'VOLTRIX', mk: 'chev', mc: '#ffd21f' },
      { bg: ['#1474c4', '#4fb1ef'], fg: '#ffffff', t: 'SKYVELLA AIR', mk: 'wing', mc: '#ffffff' },
      { bg: ['#b71c26', '#e5463f'], fg: '#ffffff', t: 'BRIXO COLA', mk: 'dot', mc: '#ffffff' },
      { bg: ['#f3f4f6', '#d6dbe2'], fg: '#14284b', t: 'LUMORA MOBILE', mk: 'wave', mc: '#e2196b' },
      { bg: ['#ff7a00', '#ffa53a'], fg: '#161616', t: 'KORVEX TYRES', mk: 'chev', mc: '#161616' },
      { bg: ['#06363f', '#0b6170'], fg: '#7ff5e1', t: 'PLAY FAIR · RESPECT', mk: '', mc: '' },
    ];
    const AW = 512, AH = 80;
    const t = canvasTex(AW * ads.length, AH, (g, w, h) => {
      ads.forEach((a, i) => {
        const x0 = i * AW, q = g.createLinearGradient(x0, 0, x0 + AW, h); q.addColorStop(0, a.bg[0]); q.addColorStop(1, a.bg[1]);
        g.fillStyle = q; g.fillRect(x0, 0, AW, h);
        g.save(); g.beginPath(); g.rect(x0, 0, AW, h); g.clip();
        const mx = x0 + 52, my = h / 2; g.fillStyle = a.mc; g.strokeStyle = a.mc; g.lineWidth = 7;
        if (a.mk === 'bolt') { g.beginPath(); g.moveTo(mx + 6, my - 30); g.lineTo(mx - 14, my + 4); g.lineTo(mx, my + 4); g.lineTo(mx - 6, my + 30); g.lineTo(mx + 14, my - 4); g.lineTo(mx, my - 4); g.closePath(); g.fill(); }
        else if (a.mk === 'ring') { g.beginPath(); g.arc(mx, my, 22, 0, TAU); g.stroke(); g.beginPath(); g.arc(mx, my, 8, 0, TAU); g.fill(); }
        else if (a.mk === 'chev') { for (const o of [-14, 6]) { g.beginPath(); g.moveTo(mx + o - 10, my - 24); g.lineTo(mx + o + 10, my); g.lineTo(mx + o - 10, my + 24); g.stroke(); } }
        else if (a.mk === 'wing') { g.beginPath(); g.moveTo(mx - 26, my + 14); g.quadraticCurveTo(mx, my - 30, mx + 28, my - 10); g.quadraticCurveTo(mx, my - 8, mx - 26, my + 14); g.fill(); }
        else if (a.mk === 'dot') { g.beginPath(); g.arc(mx, my, 24, 0, TAU); g.fill(); g.fillStyle = a.bg[0]; g.beginPath(); g.arc(mx + 8, my - 8, 9, 0, TAU); g.fill(); }
        else if (a.mk === 'wave') { g.beginPath(); for (let k = 0; k <= 40; k++) { const x = mx - 26 + k * 1.3, y = my + Math.sin(k * 0.45) * 12; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
        g.fillStyle = a.fg; g.font = 'italic 900 44px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(a.t, x0 + AW / 2 + (a.mk ? 30 : 0), h / 2 + 2, AW - (a.mk ? 120 : 40));
        g.restore();
      });
      g.fillStyle = 'rgba(0,0,0,0.2)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1); for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h); // LED pixel grid
    });
    t.wrapS = THREE.RepeatWrapping; return t;
  },
  // perimeter LED boards (one textured mesh) on dark frames
  boards(P, K) {
    const H = 0.95, zb = P.W / 2 + 3.2, xb = P.L / 2 + 4, frameC = wsRgb(0x1b1e24), A = this.AD;
    const run = (ox, oz, ry, len) => {
      K.S.place(ox, oz, ry); K.led.place(ox, oz, ry);
      const L2 = len / 2, o = (Math.abs(ox) * 0.37 + Math.abs(oz) * 0.11) % 1, u = x => (L2 - x) / (A.len * A.n) + o;
      K.led.quad([[L2, 0.05, 0], [-L2, 0.05, 0], [-L2, H, 0], [L2, H, 0]], [1, 1, 1], [[u(L2), 0], [u(-L2), 0], [u(-L2), 1], [u(L2), 1]]);
      K.S.box(-L2 - 0.06, 0, 0.01, L2 + 0.06, H + 0.05, 0.22, frameC);
    };
    run(0, -zb, Math.PI, P.L + 8); run(0, zb, 0, P.L + 8);
    for (const s of [-1, 1]) for (const t of [-1, 1]) run(s * xb, t * (P.W / 4 + P.GW / 2), s > 0 ? Math.PI / 2 : -Math.PI / 2, P.W / 2 - P.GW);
  },

  stands(P, kits, parent, K) {
    const big = P.n === 11, mid = P.n === 7, B = K.S, A = this.AD;
    const pr = big ? { R1: 13, r1: 0.42, R2: 15, r2: 0.6, ov: 3.6 } : mid ? { R1: 11, r1: 0.42, R2: 9, r2: 0.58, ov: 3 } : { R1: 9, r1: 0.42, R2: 0, r2: 0, ov: 0 };
    const st = 0.82, y0 = 1.25, home = wsRgb(kits[0][0]);
    const seat0 = wsShade(wsMix(home, [0.32, 0.34, 0.38], 0.45), 0.72), seat1 = wsShade(seat0, 0.86);
    const wallC = wsRgb(0x59606b), darkC = wsRgb(0x24282f), concC = wsRgb(0x8f959d), beamC = wsRgb(0x2c3139), soffC = wsRgb(0x3b4049), roofU = wsRgb(0x8e96a0), steel = wsRgb(0xa9b0b8);
    const sideLen = P.L + (big ? 6 : 4), endLen = P.W + 2;
    this.standLen = [sideLen, endLen];
    const sides = [
      { len: sideLen, ox: 0, oz: -(P.W / 2 + 8), ry: Math.PI },
      { len: sideLen, ox: 0, oz: P.W / 2 + 8, ry: 0, near: true }, // under the TV gantry: kept low so no camera ever sits inside it
      { len: endLen, ox: -(P.L / 2 + 9), oz: 0, ry: -Math.PI / 2 },
      { len: endLen, ox: P.L / 2 + 9, oz: 0, ry: Math.PI / 2, away: true },
    ];
    const fans = [];
    for (const sd of sides) {
      for (const m of [B, K.led, K.roof, K.lamp]) m.place(sd.ox, sd.oz, sd.ry);
      const L2 = sd.len / 2, cs = Math.cos(sd.ry), sn = Math.sin(sd.ry), R2 = sd.near ? 0 : pr.R2;
      const na = Math.max(2, Math.round(sd.len / 13)), aisles = []; for (let k = 1; k < na; k++) aisles.push(-L2 + k * sd.len / na);
      const yL = y0 + (pr.R1 - 1) * pr.r1, dL = 0.3 + pr.R1 * st, dU = dL - pr.ov, yU0 = yL + 3.15;
      const yTop = R2 ? yU0 + (R2 - 1) * pr.r2 : yL, dBack = R2 ? dU + 0.05 + R2 * st : dL, dR0 = (R2 ? dU : dL) - 2.4;
      const roofSh = d => sd.near ? 1 : clamp(1 - Math.max(0, d - dR0) * 0.032, 0.6, 1), lowSh = d => (R2 && d > dU ? clamp(1 - (d - dU) * 0.09, 0.5, 1) : roofSh(d));
      const row = (r, y, a, rise, sh) => {
        B.box(-L2, y - rise - 0.12, a, L2, y, a + st, wsShade(r & 1 ? seat0 : seat1, sh), 'ny,px,nx');
        for (const ax of aisles) B.box(ax - 0.55, y - rise + 0.02, a - 0.012, ax + 0.55, y + 0.015, a + st, wsShade(concC, sh), 'ny,px,nx,pz');
      };
      const addFans = (y, a, sh, upper) => {
        const d = a + st * 0.42;
        for (let x = -L2 + 0.45; x < L2 - 0.3; x += 0.56 + Math.random() * 0.08) {
          if (Math.random() < (upper ? 0.06 : 0.035) || aisles.some(ax => Math.abs(x - ax) < 0.85)) continue;
          const xx = x + (Math.random() - 0.5) * 0.08;
          fans.push([sd.ox + xx * cs + d * sn, y, sd.oz - xx * sn + d * cs, sd.ry, sh, sd.away ? 1 : 0]);
        }
      };
      B.box(-L2, 0, -0.3, L2, y0 + 0.12, 0.3, wallC, 'ny'); // pitch-side wall
      B.box(-L2, y0 - 0.25, -0.31, L2, y0 - 0.05, -0.3, wsShade(home, 0.9), 'ny,py,pz,px,nx'); // club-colour band on it
      for (let r = 0; r < pr.R1; r++) { const y = y0 + r * pr.r1, a = 0.3 + r * st, sh = lowSh(a); row(r, y, a, pr.r1, sh); addFans(y, a, sh, false); }
      let prof;
      if (R2) {
        B.box(-L2, yL - 0.2, dL, L2, yL + 2.5, dL + 0.4, darkC, 'ny'); // concourse wall under the overhang
        B.box(-L2, yL + 2.3, dU, L2, yL + 2.5, dL, soffC, 'py'); // underside of the upper tier
        B.box(-L2, yL + 2.3, dU - 0.4, L2, yL + 4.1, dU, beamC, 'ny'); // fascia
        const u = x => (L2 - x) / (A.lenF * A.n) + 0.37;
        K.led.quad([[L2, yL + 2.48, dU - 0.42], [-L2, yL + 2.48, dU - 0.42], [-L2, yL + 3.92, dU - 0.42], [L2, yL + 3.92, dU - 0.42]], [1, 1, 1], [[u(L2), 0], [u(-L2), 0], [u(-L2), 1], [u(L2), 1]]);
        for (let r = 0; r < R2; r++) { const y = yU0 + r * pr.r2, a = dU + 0.05 + r * st, sh = roofSh(a); row(r, y, a, pr.r2, sh); addFans(y, a, sh, true); }
      }
      if (sd.near) { // single tier + glass-fronted media level behind it
        const dm = dL + 7, yM = yL + 2;
        B.box(-L2, 0, dL, L2, yM, dm, wallC, 'ny');
        B.box(-L2 - 0.5, yM, dL - 1.3, L2 + 0.5, yM + 0.35, dm + 0.4, beamC, 'ny'); // flat roof + canopy over the glass
        B.box(-L2, yL + 0.1, dL - 0.03, L2, yL + 1.7, dL, wsRgb(0x2b3d52), 'ny,py,pz,px,nx');
        K.lamp.box(-L2, yL + 1.72, dL - 0.05, L2, yL + 1.8, dL, [1, 0.92, 0.75], 'ny,py,pz,px,nx');
        prof = [[-0.3, 0], [dm, 0], [dm, yM], [-0.3, y0 + 0.12]];
      } else { // back wall, roof, trusses, lamp strip
        const yR0 = yTop + (big ? 6.5 : 5.2), yR1 = yTop + 4.2, dR1 = dBack + 0.6, ext = 1.5;
        B.box(-L2, 0, dBack, L2, yR1, dR1, wallC, 'ny');
        B.quad([[L2 + ext, yR1, dR1], [-L2 - ext, yR1, dR1], [-L2 - ext, yR0, dR0], [L2 + ext, yR0, dR0]], roofU);
        const ru = (sd.len + 2 * ext) / 1.6, rv = Math.hypot(dR1 - dR0, yR0 - yR1) / 1.6; // standing-seam panels
        K.roof.quad([[L2 + ext, yR0 + 0.35, dR0], [-L2 - ext, yR0 + 0.35, dR0], [-L2 - ext, yR1 + 0.35, dR1], [L2 + ext, yR1 + 0.35, dR1]], [1, 1, 1], [[0, 0], [ru, 0], [ru, rv], [0, rv]]);
        B.box(-L2 - ext, yR0 - 1.8, dR0 - 0.5, L2 + ext, yR0 + 0.45, dR0 + 0.3, beamC);
        const nt = Math.max(2, Math.round(sd.len / 12));
        for (let k = 0; k <= nt; k++) { // tapered cantilever trusses under the roof
          const x = -L2 + k * sd.len / nt, bb = [dR1 - 0.6, yR1 - 3.4], fb = [dR0 + 0.3, yR0 - 1.75], ft = [dR0 + 0.3, yR0 - 0.05], bt = [dR1 - 0.6, yR1 - 0.05];
          const P4 = xx => [bb, fb, ft, bt].map(([d, y]) => [xx, y, d]);
          B.quad(P4(x + 0.14), steel); B.quad(P4(x - 0.14).reverse(), steel);
          B.quad([[x - 0.14, fb[1], fb[0]], [x + 0.14, fb[1], fb[0]], [x + 0.14, bb[1], bb[0]], [x - 0.14, bb[1], bb[0]]], wsShade(steel, 0.7));
        }
        for (let x = -L2 + 1.5; x < L2 - 1; x += 3) { // floodlight strip under the roof edge
          K.lamp.box(x - 0.55, yR0 - 2.05, dR0 - 0.35, x + 0.55, yR0 - 1.8, dR0 + 0.15, [1, 0.97, 0.88], 'py');
          if (Math.round((x + L2) / 3) % 3 === 0) K.halo.push([sd.ox + x * cs + (dR0 - 0.5) * sn, yR0 - 2.1, sd.oz - x * sn + (dR0 - 0.5) * cs, false]);
        }
        prof = R2 ? [[-0.3, 0], [dR1, 0], [dR1, yR1], [dU - 0.4, yL + 4.1], [-0.3, y0 + 0.12]] : [[-0.3, 0], [dR1, 0], [dR1, yR1], [-0.3, y0 + 0.12]];
      }
      for (const sx of [-1, 1]) { // end walls, seen through the open corners
        const pts = prof.map(([d, y]) => [sx * L2, y, d]), qs = pts.length === 5 ? [[0, 1, 2, 3], [0, 3, 4, 4]] : [[0, 1, 2, 3]];
        for (const q of qs) { const v = q.map(k => pts[k]); B.quad(sx < 0 ? v : v.slice().reverse(), wallC); }
      }
    }
    this.makeCrowd(fans, kits, parent);
  },
  // the crowd: one instanced mesh; standing, jumping and arm-waving all happen in the vertex shader (no per-frame CPU work)
  fanGeo() {
    // part tags: 0 shirt, 1 face, 2 hair, 3 arm (shoulder end), 4 hand, 5 feet, 6 knees (follow the body up)
    const pieces = [], tag = (geo, f) => { const p = geo.attributes.position, t = new Float32Array(p.count); for (let k = 0; k < p.count; k++) t[k] = f(p.getY(k)); pieces.push([geo, t]); };
    const torso = new THREE.CylinderGeometry(0.19, 0.155, 0.58, 7); torso.scale(1, 1, 0.68); torso.translate(0, 0.7, 0); tag(torso, () => 0); // smooth, rounded torso
    const head = new THREE.SphereGeometry(0.112, 6, 4); head.scale(1, 1.12, 1); head.translate(0, 1.125, 0); tag(head, y => (y > 1.17 ? 2 : 1));
    const M = new WsMesh(), W = [1, 1, 1];
    M.box(-0.15, 0.0, -0.32, 0.15, 0.46, 0.04, W, 'ny,py,pz', 5, 6);
    for (const sx of [-1, 1]) M.box(sx < 0 ? -0.285 : 0.185, 0.43, -0.05, sx < 0 ? -0.185 : 0.285, 0.96, 0.05, W, 'py,ny,pz', 4, 3);
    const mg = M.geo(); pieces.push([mg, mg.attributes.part.array]);
    let nv = 0, ni = 0; for (const [g] of pieces) { nv += g.attributes.position.count; ni += g.index.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), part = new Float32Array(nv), idx = new Uint16Array(ni); let o = 0, oi = 0;
    for (const [g, t] of pieces) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); part.set(t, o); for (const k of g.index.array) idx[oi++] = k + o; o += g.attributes.position.count; g.dispose(); }
    const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); r.setAttribute('part', new THREE.BufferAttribute(part, 1));
    r.setIndex(new THREE.BufferAttribute(idx, 1)); return r;
  },
  makeCrowd(fans, kits, parent) {
    for (let i = fans.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0, t = fans[i]; fans[i] = fans[j]; fans[j] = t; } // so low gfx can drop a random share
    const n = fans.length, geo = this.fanGeo(), U = this.crowdU;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float part, aSh; attribute vec3 aShirt, aSkin; attribute vec4 aRnd; uniform float uT, uStand; uniform vec2 uCheer; varying vec3 vFan;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  float ch = mix(uCheer.x, uCheer.y, aRnd.z), ex = aRnd.y;
  float st = clamp(uStand * (0.3 + ex * 1.25) + ch * 1.6, 0.0, 1.0);
  float lift = st * 0.4 + max(0.0, sin(uT * 8.0 + aRnd.x * 6.0)) * ch * (0.06 + 0.22 * ex);
  float raise = clamp(ch * (0.55 + ex) + uStand * (ex - 0.5) * 2.2, 0.0, 1.0);
  if (part > 2.5 && part < 4.5) {
    float sd = position.x < 0.0 ? -1.0 : 1.0, th = sd * raise * (2.45 + 0.4 * sin(uT * 6.5 + aRnd.x * 7.0));
    vec2 q = transformed.xy - vec2(sd * 0.2, 0.95); float c = cos(th), s = sin(th);
    transformed.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + vec2(sd * 0.2, 0.95);
  }
  transformed.y += part > 4.5 && part < 5.5 ? 0.0 : lift;
  transformed.x += sin(uT * 0.9 + aRnd.x * 3.0) * 0.03;
  vec3 hair = aRnd.w < 0.36 ? vec3(0.05, 0.04, 0.035) : aRnd.w < 0.6 ? vec3(0.2, 0.13, 0.08) : aRnd.w < 0.72 ? vec3(0.52, 0.4, 0.22) : aRnd.w < 0.82 ? vec3(0.42) : vec3(-1.0);
  vFan = part < 0.5 ? aShirt : part < 1.5 ? aSkin : part < 2.5 ? (hair.x < 0.0 ? aShirt : hair * aSh) : part < 3.5 ? aShirt : part < 4.5 ? aSkin : aShirt * 0.22 + vec3(0.08, 0.085, 0.1) * aSh;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFan;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vFan;');
    };
    const im = new THREE.InstancedMesh(geo, mat, n), aShirt = new Float32Array(n * 3), aSkin = new Float32Array(n * 3), aRnd = new Float32Array(n * 4), aSh = new Float32Array(n);
    const m4 = new THREE.Matrix4(), sc = new THREE.Vector3();
    const SK = [0xf1c8a5, 0xe3b08a, 0xc68e64, 0xa86f48, 0x7d4e2f, 0x5a3720, 0xf5d5bd, 0xd39b74].map(wsRgb);
    const NEU = [0x1c1e24, 0x2b2f38, 0x23304a, 0x575c66, 0xdcdcd8, 0x8b7b62, 0x3f5e85, 0x141518, 0x6e737c, 0x7a2f35].map(wsRgb);
    const kc = [[wsRgb(kits[0][0]), wsRgb(kits[0][1])], [wsRgb(kits[1][0]), wsRgb(kits[1][1])]];
    fans.forEach((f, i) => {
      const [x, y, z, ry, sh, team] = f, s = 0.9 + Math.random() * 0.18, k = Math.random();
      m4.makeRotationY(ry + (Math.random() - 0.5) * 0.4); m4.scale(sc.set(s, s, s)); m4.setPosition(x, y, z); im.setMatrixAt(i, m4);
      const base = k < 0.5 ? kc[team][0] : k < 0.62 ? kc[team][1] : NEU[Math.random() * NEU.length | 0];
      aShirt.set(wsShade(base, sh * (0.78 + Math.random() * 0.3)), i * 3);
      aSkin.set(wsShade(SK[Math.random() * SK.length | 0], sh * (0.88 + Math.random() * 0.16)), i * 3);
      aRnd.set([Math.random() * TAU, Math.random(), team, Math.random()], i * 4); aSh[i] = sh;
    });
    geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(aShirt, 3)); geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(aSkin, 3));
    geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(aRnd, 4)); geo.setAttribute('aSh', new THREE.InstancedBufferAttribute(aSh, 1));
    im.frustumCulled = false; if (this.low) im.count = Math.floor(n * 0.55);
    parent.add(im);
    this.crowd = { mesh: im, n, stand: 0, cheer: new THREE.Vector2(), t: 0 };
  },
  updateCrowd(dt, hype) {
    const C = this.crowd; if (!C) return; C.t += dt;
    const goal = G.phase === 'goal', b = G.ball, shot = G.phase === 'play' && b && b.shot && G.t - b.shot.t < 1.6;
    const want = goal ? 0.25 : Math.max(clamp((hype - 0.12) / 0.3, 0, 1) * 0.75, shot ? 1 : 0);
    C.stand += (want - C.stand) * Math.min(1, dt * (want > C.stand ? 5 : 0.9));
    const sc = goal && G.concede != null ? 1 - G.concede : -1;
    C.cheer.x += ((sc === 0 ? 1 : 0) - C.cheer.x) * Math.min(1, dt * (sc === 0 ? 4 : 0.7));
    C.cheer.y += ((sc === 1 ? 1 : 0) - C.cheer.y) * Math.min(1, dt * (sc === 1 ? 4 : 0.7));
    const U = this.crowdU; U.uT.value = C.t; U.uStand.value = C.stand; U.uCheer.value.copy(C.cheer);
  },

  // corner masts (open corners) + lamp heads; roof-edge strips are added with the stands
  lights(P, g, K) {
    const big = P.n === 11, H = big ? 44 : P.n === 7 ? 33 : 24, [sideLen, endLen] = this.standLen, B = K.S, steel = wsRgb(0x9aa2ab);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const ox = sx * (sideLen / 2 + (big ? 9 : 6)), oz = sz * (endLen / 2 + (big ? 12 : 8)), ry = Math.atan2(ox, oz);
      B.place(ox, oz, ry); K.lamp.place(ox, oz, ry);
      const b = 1.1, t = 0.45, base = [[-b, 0, -b], [b, 0, -b], [b, 0, b], [-b, 0, b]], top = [[-t, H, -t], [t, H, -t], [t, H, t], [-t, H, t]];
      for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; B.quad([base[k2], base[k], top[k], top[k2]], steel); }
      const hw = big ? 5 : 3.6, hh = big ? 3.4 : 2.6, yb = H - 0.6;
      B.box(-hw - 0.25, yb - 0.25, 0, hw + 0.25, yb + hh + 0.25, 0.7, wsRgb(0x3b4048));
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const x = -hw + (c + 0.5) * hw / 3, y = yb + (r + 0.5) * hh / 4; K.lamp.box(x - 0.6, y - 0.32, -0.12, x + 0.6, y + 0.32, 0, [1, 0.97, 0.9], 'pz,ny,py,px,nx'); }
      const hx = ox - Math.sin(ry) * 0.5, hz = oz - Math.cos(ry) * 0.5;
      K.halo.push([hx, yb + hh / 2, hz, true]); K.heads.push([hx, yb + hh / 2, hz]);
    }
  },
  // a hazy skyline around the ground (seen from the high shots and through the open corners)
  city(K) {
    const M = K.S, P = this.P, px = P.L / 2 + 45, pz = P.W / 2 + 45;
    M.place(0, 0, 0); // concrete plaza around the bowl
    M.quad([[-px, -0.03, pz], [px, -0.03, pz], [px, -0.03, -pz], [-px, -0.03, -pz]], wsRgb(0x7f858c));
    M.quad([[-px - 6, -0.055, pz + 6], [px + 6, -0.055, pz + 6], [px + 6, -0.055, -pz - 6], [-px - 6, -0.055, -pz - 6]], wsRgb(0x3b3f45)); // ring road
    for (let i = 0; i < 230; i++) {
      const a = Math.random() * TAU, r = 340 + Math.random() * 280, w = 16 + Math.random() * 34, d = 16 + Math.random() * 34, h = 10 + Math.random() * Math.random() * (r > 470 ? 110 : 50);
      M.place(Math.cos(a) * r, Math.sin(a) * r, -a);
      M.box(-w / 2, 0, -d / 2, w / 2, h, d / 2, wsShade(wsRgb([0x7c8796, 0x8e98a6, 0x6f7a88, 0x9aa2ad][i & 3]), 0.85 + Math.random() * 0.25), 'ny');
    }
    for (let i = 0; i < 140; i++) { // dark tree clumps closer in, to break the flat ground
      const a = Math.random() * TAU, r = 150 + Math.random() * 170, w = 6 + Math.random() * 12, h = 5 + Math.random() * 7;
      M.place(Math.cos(a) * r, Math.sin(a) * r, -a); M.box(-w / 2, 0, -w / 2, w / 2, h, w / 2, wsShade(wsRgb(0x2f4a2a), 0.8 + Math.random() * 0.4), 'ny');
    }
  },
};
