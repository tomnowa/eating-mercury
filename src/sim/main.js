import * as THREE from 'three';
import model from '../data/model.json';
import { clamp, mix, ss } from './util.js';
import { CH, SH, DUR, shotAt, yearAt, secAt } from './story.js';
import { AU, RD, EL, kep, at, where, ang, wrap } from './orbits.js';
import { NOISE, VS, FS, HF } from './shaders.js';
import { inject } from '@vercel/analytics';
import { shareButton } from '../share.js';
import '../site.css';
import './sim.css';

inject();

const ROWS = model.rows; // one row per year, columns named in model.json
const row = (y) => {
  const i = Math.min(Math.floor(y), ROWS.length - 2),
    a = ROWS[i],
    b = ROWS[i + 1];
  return a.map((v, k) => mix(v, b[k], clamp(y - i)));
};
const $ = (i) => document.getElementById(i);
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
// ---------- controls
$('seg').innerHTML = CH.map(
  (c, i) => `<button data-i="${i}" style="flex:${c[2]}" title="${c[4]}">${c[4]}</button>`,
).join('');
const segs = [...$('seg').children];
let T = 0,
  playing = !still,
  cam = 'auto';
const icon = () => {
  $('big').hidden = playing || (T > 0.1 && T < DUR - 0.1);
  $('big').lastChild.textContent = T >= DUR - 0.1 ? 'Play again' : 'Play';
  $('play').innerHTML = playing
    ? '<svg width="18" height="18"><path d="M3 2h4v14H3zM11 2h4v14h-4z" fill="currentColor"/></svg>'
    : '<svg width="18" height="18"><path d="M4 1l13 8-13 8z" fill="currentColor"/></svg>';
  $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
};
icon();
const setCam = (c) => {
    cam = c;
    document
      .querySelectorAll('#cams button')
      .forEach((x) => x.setAttribute('aria-pressed', x.dataset.c === c));
  },
  restart = () => {
    T = 0;
    playing = true;
    setCam('auto');
    icon();
  };
$('play').onclick = () => {
  if (T >= DUR - 0.1) restart();
  else {
    playing = !playing;
    icon();
  }
};
$('big').onclick = $('re').onclick = restart;
segs.forEach(
  (b, i) =>
    (b.onclick = () => {
      T = CH[i].s + 0.01;
      icon();
    }),
);
$('t').oninput = (e) => {
  T = (e.target.value / 1000) * (DUR - 0.001);
  icon();
};
document.querySelectorAll('#cams button').forEach((b) => (b.onclick = () => setCam(b.dataset.c)));

addEventListener('keydown', (e) => {
  if (e.key === ' ' && !/BUTTON|INPUT/.test(e.target.tagName)) {
    e.preventDefault();
    $('play').click();
  }
});
// ---------- small temperature lines
const spark = (id, k, c) => {
  const s = $(id),
    w = s.clientWidth || 300,
    h = 46,
    vs = ROWS.map((r) => r[k]),
    lo = Math.min(...vs),
    hi = Math.max(...vs),
    X = (y) => (y / 215) * w,
    Y = (v) => h - 4 - ((v - lo) / (hi - lo)) * (h - 8);
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.innerHTML = `<path d="${ROWS.filter((r) => r[0] <= 215)
    .map((r, i) => (i ? 'L' : 'M') + X(r[0]).toFixed(1) + ' ' + Y(r[k]).toFixed(1))
    .join(
      '',
    )}" fill="none" stroke="${c}" stroke-opacity=".6" stroke-width="2"/><line y1="0" y2="${h}" stroke="#fff" stroke-opacity=".35"/><circle r="4.5" fill="${c}"/>`;
  return (y, v) => {
    s.children[1].setAttribute('x1', X(y));
    s.children[1].setAttribute('x2', X(y));
    s.children[2].setAttribute('cx', X(y));
    s.children[2].setAttribute('cy', Y(v));
  };
};
let sv, sm;
const ro = new ResizeObserver(() => {
  sv = spark('vg', 1, '#f0cf96');
  sm = spark('mg', 9, '#ee8a5f');
});
ro.observe($('vg'));
sv = spark('vg', 1, '#f0cf96');
sm = spark('mg', 9, '#ee8a5f');
// days shown so far: slow while close to a planet, faster in the wide views
const dayAt = (s) => {
  let d = 0;
  for (const h of SH) {
    if (s <= h.s) break;
    d += Math.min(s - h.s, h.n) * h.r;
  }
  return d;
};
{
  // start Mars so a launch window from Venus opens as the delivery scene begins
  const h = SH.find((h) => h.win),
    d = dayAt(h.s) + 16,
    need = ang(where('venus', d)) + (180 - (217.5 / EL.mars[6]) * 360) * RD;
  let best = 9,
    L = 0;
  for (let l = 0; l < 360; l += 0.5) {
    EL.mars[5] = l;
    const x = Math.abs(wrap(need - ang(where('mars', d)) + Math.PI) - Math.PI);
    if (x < best) {
      best = x;
      L = l;
    }
  }
  EL.mars[5] = L;
}
// ---------- renderer. Each frame the camera sits at distance 1 from what it looks at, and everything is scaled to match
const R = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true }),
  S = new THREE.Scene(),
  C = new THREE.PerspectiveCamera(38, 1, 0.02, 1e7);
R.setClearColor(0x050509);
R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const V3 = (x, y, z) => new THREE.Vector3(x, y, z),
  SUN = V3(0, 0, 0);
// hold the story at year 0 until every map has arrived
let ready = false;
const go = () => {
  ready = true;
};
const maps = new THREE.LoadingManager(go);
setTimeout(go, 15000);
const tex = (s) => {
  const t = new THREE.TextureLoader(maps).load(`/textures/${s}.jpg`);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};
const planet = (r, km, E, A, kind, air, haze) => {
  const g = new THREE.Group(),
    geo = new THREE.SphereGeometry(r, 128, 80),
    u = {
      E: { value: tex(E) },
      A: { value: tex(A) },
      sun: { value: SUN },
      air: { value: new THREE.Color(air) },
      haze: { value: new THREE.Color(haze) },
      M: { value: new THREE.Matrix3() },
      kind: { value: kind },
    };
  for (const k of [
    't',
    'sea',
    'co2',
    'frost',
    'hz',
    'fill',
    'green',
    'city',
    'rad',
    'glow',
    'cl',
    'airy',
    'bite',
  ])
    u[k] = { value: 0 };
  u.lit = { value: 1 };
  u.cap = { value: 2 };
  u.capA = { value: 1 };
  const m = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS }),
  );
  g.add(m);
  const h = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.09, 64, 48),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: VS,
      fragmentShader: HF,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  g.add(h);
  S.add(g);
  g.matrixAutoUpdate = false;
  return { g, m, u, h, r, km };
};
const B = {
  mercury: planet(1.5, 2439.7, 'mercury-height', 'mercury-colour', 0, '#888888', '#888888'),
  venus: planet(3.7, 6051.8, 'venus-height', 'venus-colour', 1, '#8fc3ff', '#f1d9a4'),
  earth: planet(3.7, 6371, 'earth-height', 'earth-colour', 3, '#7db8ff', '#ffffff'),
  mars: planet(2.3, 3389.5, 'mars-height', 'mars-colour', 2, '#8fc3ff', '#d99a6c'),
};
const Me = B.mercury,
  Ve = B.venus,
  Ma = B.mars,
  Ea = B.earth;
Me.h.visible = false;
Ma.m.rotation.z = -0.35;
Ea.m.rotation.z = 0.41;
Ea.u.cl.value = 0.95;
Ea.u.city.value = 0.8;
Ea.u.airy.value = 1.05;
// Sun, true size, with a glare that keeps it visible from far away
const sunM = new THREE.Mesh(
  new THREE.SphereGeometry(1, 64, 48),
  new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } },
    vertexShader: VS,
    fragmentShader:
      NOISE +
      `varying vec3 o,n,w;uniform float t;void main(){float f=fb(o*9.+t*.03);float m=max(dot(normalize(n),normalize(cameraPosition-w)),0.);gl_FragColor=vec4(mix(vec3(1.,.66,.25),vec3(1.,.96,.84),pow(m,.5)*(.78+f*.4)),1.);}`,
  }),
);
S.add(sunM);
const gc = document.createElement('canvas');
gc.width = gc.height = 256;
const gx = gc.getContext('2d'),
  gg = gx.createRadialGradient(128, 128, 0, 128, 128, 128);
gg.addColorStop(0, 'rgba(255,244,220,1)');
gg.addColorStop(0.06, 'rgba(255,226,170,.75)');
gg.addColorStop(0.25, 'rgba(255,190,110,.22)');
gg.addColorStop(0.6, 'rgba(255,150,80,.05)');
gg.addColorStop(1, 'rgba(255,140,80,0)');
gx.fillStyle = gg;
gx.fillRect(0, 0, 256, 256);
const glow = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(gc),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);
S.add(glow);
// ---------- points
const rnd = (() => {
  let s = 9;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
})();
const pts = (n, f, vs, uni, parent = S) => {
  const a = new Float32Array(n * 4),
    z = new Float32Array(n * 3);
  if (f) for (let i = 0; i < n; i++) a.set(f(i), i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(z, 3));
  g.setAttribute('d', new THREE.BufferAttribute(a, 4));
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: uni,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 d;uniform float t,on,px;varying vec4 c;` + vs,
      fragmentShader: `varying vec4 c;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(c.rgb,1.)*c.a*smoothstep(.5,.1,r);}`,
    }),
  );
  m.frustumCulled = false;
  parent.add(m);
  return m;
};
const px = { value: 1 },
  tm = { value: 0 };
pts(
  4200,
  () => {
    const z = rnd() * 2 - 1,
      a = rnd() * 6.283,
      q = Math.sqrt(1 - z * z);
    return [q * Math.cos(a), z, q * Math.sin(a), rnd()];
  },
  `void main(){vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*d.xyz,1.);gl_Position=vec4(q.xy,q.w*.99999,q.w);gl_PointSize=(1.5+pow(d.w,9.)*3.)*px;c=vec4(mix(vec3(.75,.83,1.),vec3(1.,.87,.72),fract(d.w*17.)),.30+.5*pow(d.w,3.));}`,
  { t: tm, on: { value: 1 }, px },
).renderOrder = -1;
// Dyson swarm: tilted rings between 0.31 and 0.45 AU, where Mercury used to orbit
const swarm = pts(
  26000,
  (i) => [rnd(), rnd() * 6.283, rnd(), i / 26000],
  `uniform vec3 s;uniform float k0,fa;void main(){float k=floor(d.x*17.)/17.,inc=k*3.02+.05,r=(.30+fract(k*17.*.618)*.15+(d.z-.5)*.035)*k0,a=d.y+t*(.10-.045*k);vec3 p=vec3(cos(a)*r,(fract(d.z*37.)-.5)*.03*k0,sin(a)*r);p=vec3(p.x,p.y*cos(inc)-p.z*sin(inc),p.y*sin(inc)+p.z*cos(inc));float q=k*2.4;p.xz=mat2(cos(q),-sin(q),sin(q),cos(q))*p.xz;gl_Position=projectionMatrix*viewMatrix*vec4(p+s,1.);float g=pow(abs(sin(d.w*900.+t*.8)),18.);gl_PointSize=(1.15+g*1.3)*px;c=vec4(mix(vec3(1.,.74,.42),vec3(1.,.95,.86),g),step(d.w,on)*(.16+g*.5)*fa);}`,
  { t: tm, on: { value: 0 }, px, s: { value: SUN }, k0: { value: 1 }, fa: { value: 1 } },
);
// near a planet: arrivals and departures, drawn far bigger than life. Local axes: Sun toward -x, camera side +z
const stream = (par, a, b, c, n, col, spread, sp, size) =>
  pts(
    n,
    () => [rnd(), rnd() - 0.5, rnd() - 0.5, rnd() - 0.5],
    `uniform vec3 p0,p1,p2,col;void main(){float k=fract(d.x+t*${sp.toFixed(3)});vec3 p=mix(mix(p0,p1,k),mix(p1,p2,k),k)+d.yzw*${spread.toFixed(2)}*(.15+sin(k*3.1416));gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(p,1.);gl_PointSize=${size.toFixed(1)}*px*1.3;c=vec4(col,on*smoothstep(0.,.06,k)*smoothstep(1.,.9,k)*.8);}`,
    {
      t: tm,
      on: { value: 0 },
      px,
      p0: { value: a },
      p1: { value: b },
      p2: { value: c },
      col: { value: new THREE.Color(col) },
    },
    par.g,
  );
const sMe = stream(Me, V3(0, 0, 0), V3(-7, 6, 3), V3(-24, 8, -8), 5000, '#ffcf96', 1.6, 0.12, 2.0),
  sCo = stream(Ve, V3(1.2, 3.3, 0.8), V3(4, 9, 2), V3(-6, 26, -24), 4600, '#bcd3e6', 1.0, 0.1, 2.4),
  sAir = stream(Ve, V3(3.2, 1.6, 0.8), V3(10, 6.5, 3), V3(34, 10, -14), 4200, '#9fd8ff', 0.8, 0.09, 2.2),
  sIn = stream(Ma, V3(-26, 14, -16), V3(-9, 8, -1), V3(-1.3, 1.9, 0.7), 4200, '#9fd8ff', 0.8, 0.09, 2.2),
  sIce = stream(Ve, V3(34, 24, -50), V3(12, 15, -6), V3(1.6, 3.2, 1), 3600, '#e6f6ff', 1.1, 0.07, 2.4),
  sIm = stream(Ma, V3(33, 24, -47), V3(11, 12, -5), V3(0.6, 2.1, 0.4), 2200, '#e6f6ff', 0.8, 0.07, 2.2);
const ring = (par, r, n, inc, col) =>
  pts(
    n,
    () => [rnd() * 6.283, rnd() - 0.5, rnd() - 0.5, rnd()],
    `uniform vec3 col;void main(){float a=d.x+t*.12,r=${r.toFixed(2)}+d.y*.35;vec3 p=vec3(cos(a)*r,d.z*.12,sin(a)*r);p=vec3(p.x*cos(${inc})-p.y*sin(${inc}),p.x*sin(${inc})+p.y*cos(${inc}),p.z);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(p,1.);float g=pow(abs(sin(d.w*50.+t)),10.);gl_PointSize=(1.4+g*2.2)*px;c=vec4(col,step(d.w,on)*(.35+g*.6));}`,
    { t: tm, on: { value: 0 }, px, col: { value: new THREE.Color(col) } },
    par.g,
  );
const rM = ring(Ma, 3.5, 900, '1.15', '#ffe3ba'),
  rV = ring(Ve, 5.2, 1100, '1.25', '#ffe9c8');
// between planets: each load leaves in a launch window and coasts along a real transfer orbit, positions solved every frame
const cargo = (from, to, days, wide, per, col, size) => {
  const out = EL[to][0] > EL[from][0],
    need = wrap(Math.PI - (days / EL[to][6]) * 2 * Math.PI),
    win = [];
  let last = null;
  for (let d = -days * 1.25; d < dayAt(1e9) + 5; d += 2) {
    const x = wrap(ang(where(to, d)) - ang(where(from, d)) - need + Math.PI) - Math.PI;
    if (last !== null && Math.abs(x) < 1 && Math.sign(x) !== Math.sign(last)) win.push(d);
    last = x;
  }
  const max = Math.ceil(days / 300) + 2,
    n = per * max,
    m = pts(
      n,
      null,
      `uniform vec3 col;void main(){gl_Position=projectionMatrix*viewMatrix*vec4(d.xyz,1.);gl_PointSize=${size.toFixed(1)}*px;c=vec4(col,on*d.w);}`,
      { t: tm, on: { value: 0 }, px, col: { value: new THREE.Color(col) } },
    ),
    att = m.geometry.attributes.d,
    J = [...Array(n)].map(() => [(rnd() + rnd() - 1) * wide, rnd() - 0.5, rnd() - 0.5]),
    p = [0, 0, 0],
    q = [0, 0, 0];
  return (day, on, O, k) => {
    m.visible = on > 0.01;
    m.material.uniforms.on.value = on;
    if (!m.visible) return;
    const live = win.filter((w) => day > w - wide && day < w + days + wide).slice(-max);
    att.array.fill(0);
    live.forEach((w, wi) => {
      for (let i = 0; i < per; i++) {
        const j = J[wi * per + i],
          t0 = w + j[0],
          f = (day - t0) / days;
        if (f <= 0 || f >= 1) continue;
        where(from, t0, p);
        where(to, t0 + days, q);
        const r1 = Math.hypot(...p),
          r2 = Math.hypot(...q),
          a = (r1 + r2) / 2,
          e = Math.abs(r2 - r1) / (r1 + r2),
          E = kep(Math.PI * (out ? f : 1 + f), e),
          nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)),
          r = a * (1 - e * Math.cos(E)) * (1 + j[1] * 0.02 * Math.sin(f * Math.PI));
        const fr = out ? wrap(nu) / Math.PI : wrap(nu - Math.PI) / Math.PI,
          s = ang(p),
          sw = wrap(ang(q) - s),
          th = s + fr * sw,
          z = (wi * per + i) * 4;
        att.array[z] = (Math.cos(th) * r - O[0]) * k;
        att.array[z + 1] = (mix(p[1], q[1], fr) + j[2] * 0.015 * r * Math.sin(f * Math.PI) - O[1]) * k;
        att.array[z + 2] = (-Math.sin(th) * r - O[2]) * k;
        att.array[z + 3] = 0.75;
      }
    });
    att.needsUpdate = true;
  };
};
const cAir = cargo('venus', 'mars', 217.5, 14, 900, '#8fd2ff', 2.4),
  cIce = cargo('saturn', 'venus', 2137, 16, 170, '#e6f6ff', 2.2),
  cIm = cargo('saturn', 'mars', 2230, 16, 120, '#e6f6ff', 2.2);
// wreckage of Mercury spreading into the swarm
const dust = pts(
  3000,
  () => [rnd(), rnd() - 0.5, rnd() - 0.5, rnd()],
  `uniform vec3 s;uniform float k0,a0,r0;void main(){float a=a0-d.x*3.4,r=mix(r0,(.31+d.w*.14)*k0,smoothstep(0.,1.,d.x))+d.y*.05*k0*d.x;gl_Position=projectionMatrix*viewMatrix*vec4(s+vec3(cos(a)*r,d.z*.12*k0*d.x,-sin(a)*r),1.);gl_PointSize=2.*px;c=vec4(1.,.78,.5,on*(1.-d.x)*.8);}`,
  { t: tm, on: { value: 0 }, px, s: { value: SUN }, k0: { value: 1 }, a0: { value: 0 }, r0: { value: 1 } },
);
// ---------- orbit lines
const LN = Object.keys(EL).map((k) => {
  const n = 720,
    P = [];
  for (let i = 0; i < n; i++) {
    const E = (i / n) * 2 * Math.PI,
      e = EL[k][1];
    P.push(
      ...at(
        2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)),
        EL[k][0] * AU * (1 - e * Math.cos(E)),
        EL[k],
        [0, 0, 0],
      ),
    );
  }
  const g = new THREE.BufferGeometry(),
    a = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  g.setAttribute('position', a);
  const l = new THREE.LineLoop(
    g,
    new THREE.LineBasicMaterial({
      color: { mercury: '#c9c2b8', venus: '#f0cf96', earth: '#7cc7e8', mars: '#ee8a5f' }[k] || '#9a9aa6',
      transparent: true,
      depthWrite: false,
    }),
  );
  l.frustumCulled = false;
  S.add(l);
  return { k, P, a, l };
});
// ---------- shade, 25,500 km wide, 1.01 million km sunward of Venus
const SHD = 1.01e6,
  SHR = 12750,
  sd = new THREE.Mesh(
    new THREE.CircleGeometry(1, 128),
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      uniforms: { k: { value: 0 }, op: { value: 0 } },
      vertexShader: `varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;uniform float k,op;void main(){float r=length(q);if(r>k)discard;vec2 g=q*30.;g.x+=.5*mod(floor(g.y),2.);vec2 id=floor(g),f=abs(fract(g)-.5);float rn=fract(sin(dot(id,vec2(12.9,78.2)))*43758.5),ln=smoothstep(.42,.48,max(f.x,f.y)),ed=smoothstep(k-.03,k-.008,r);float slat=op*step(.5,fract(g.y));if(slat>.5&&ed<.5)discard;vec3 c=vec3(.15,.17,.23)*(.75+rn*.5);if(!gl_FrontFacing)c*=.25;gl_FragColor=vec4(c+vec3(.5,.38,.22)*ln*.55+vec3(1.,.78,.48)*ed,1.);}`,
    }),
  );
S.add(sd);
// ---------- camera: every view is a place to look at, a direction to look from, and a width to fit
const NAME = {
  system: 'Inner solar system',
  outer: 'Out to Saturn',
  mercury: 'Mercury',
  venus: 'Venus',
  earth: 'Earth',
  mars: 'Mars',
  shade: 'The shade',
};
let yaw = 0,
  zoom = 1,
  W = 0,
  H = 0,
  DAY = 0,
  POS = {},
  FR = {},
  MR = 1;
const size = () => {
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (w === W && h === H) return;
  W = w;
  H = h;
  R.setSize(w, h, false);
  C.aspect = w / h;
  px.value = R.getPixelRatio() * clamp(h / 800, 0.8, 1.3);
};
const half = Math.tan(19 * RD),
  free = () => clamp(1 - (W < 820 ? 330 : 250) / H, 0.42, 0.8),
  need = (w, h) => Math.max(w / (half * C.aspect), h / (half * free()));
const nrm = (v) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
};
const view = (k) => {
  // centre (km), direction, distance (km)
  if (k === 'system' || k === 'outer') {
    const r = k === 'outer' ? 1.56e9 : 2.52e8;
    return { p: [0, 0, 0], c: nrm([0, 0.84, 0.62]), d: need(r, r * 0.9) };
  }
  if (k === 'shade') {
    const f = FR.venus,
      c = nrm([0, 1, 2].map((i) => -f.x[i] * 0.95 + f.z[i] * 0.27 + (i === 1 ? 0.07 : 0)));
    return { p: [0, 1, 2].map((i) => POS.venus[i] - f.x[i] * SHD), c, d: need(SHR * 2.1, SHR * 1.3) };
  }
  const f = FR[k],
    r = B[k].km * (k === 'mercury' ? Math.max(0.3, MR) : 1),
    c = nrm([0, 1, 2].map((i) => -f.x[i] * 0.46 + f.z[i] * 0.87 + (i === 1 ? 0.17 : 0)));
  return { p: POS[k], c, d: need(r * 1.32, r * 1.26) };
};
const blend = (A, Z, e) => {
  // pull back until both ends are in frame, then drop in
  const sep = Math.hypot(...[0, 1, 2].map((i) => A.p[i] - Z.p[i])),
    lA = Math.log(A.d),
    lZ = Math.log(Z.d),
    top_ = Math.max(lA, lZ, Math.log(sep * 1.15 + 1)),
    a = top_ - lA,
    b = top_ - lZ,
    cut = a + b > 0.01 ? a / (a + b) : 0.5,
    s = ss(0, 1, e),
    D = Math.exp(top_),
    mid = b < 0.001 ? Z.p : a < 0.001 ? A.p : A.p.map((v, i) => (v + Z.p[i]) / 2);
  let d, p;
  if (s < cut) {
    d = Math.exp(mix(lA, top_, s / cut));
    const q = (D - A.d > 1 ? (d - A.d) / (D - A.d) : 1) * (s / cut);
    p = A.p.map((v, i) => mix(v, mid[i], q));
  } else {
    const q0 = (s - cut) / Math.max(1 - cut, 1e-6);
    d = Math.exp(mix(top_, lZ, q0));
    const q = (D - Z.d > 1 ? (d - Z.d) / (D - Z.d) : 1) * (1 - q0);
    p = Z.p.map((v, i) => mix(v, mid[i], q));
  }
  const c = nrm(A.c.map((v, i) => mix(v, Z.c[i], s) + (i === 1 ? Math.sin(s * Math.PI) * 0.45 : 0)));
  return { p, c, d };
};
let cur = null,
  from = null,
  prog = 1,
  len = 1;
const look = (k, dt) => {
  if (k !== cur) {
    if (cur !== null && !still) {
      const c0 = cur,
        f0 = from,
        e0 = prog;
      from = e0 >= 1 ? () => view(c0) : () => blend(f0(), view(c0), e0);
      const A = from(),
        Z = view(k),
        sep = Math.hypot(...A.p.map((v, i) => v - Z.p[i])),
        t = Math.max(Math.log(A.d), Math.log(Z.d), Math.log(sep * 1.15 + 1));
      len = clamp(1.5 + 0.17 * (2 * t - Math.log(A.d) - Math.log(Z.d)), 1.5, 4.4);
      prog = 0;
    } else prog = 1;
    cur = k;
    zoom = 1;
    yaw = 0;
  }
  prog = Math.min(1, prog + dt / len);
  if (prog >= 1) from = null;
  const v = prog < 1 ? blend(from(), view(cur), prog) : view(cur);
  v.d *= zoom;
  const cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  v.c = [v.c[0] * cs + v.c[2] * sn, v.c[1], -v.c[0] * sn + v.c[2] * cs];
  return v;
};
// drag to turn, wheel or pinch to zoom
const cv = $('gl'),
  tp = new Map();
let pinch = 0;
const zm = (f) => {
  zoom = clamp(zoom * f, 0.35, 60);
};
cv.onpointerdown = (e) => {
  tp.set(e.pointerId, [e.clientX, e.clientY]);
  cv.setPointerCapture(e.pointerId);
  pinch = 0;
};
cv.onpointermove = (e) => {
  if (!tp.has(e.pointerId)) return;
  const o = tp.get(e.pointerId);
  tp.set(e.pointerId, [e.clientX, e.clientY]);
  if (tp.size === 2) {
    const [a, b] = [...tp.values()],
      l = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) zm(pinch / l);
    pinch = l;
  } else yaw -= (e.clientX - o[0]) * 0.005;
};
cv.onpointerup = cv.onpointercancel = (e) => {
  tp.delete(e.pointerId);
  pinch = 0;
};
cv.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zm(Math.exp(clamp(e.deltaY, -120, 120) * 0.0022));
  },
  { passive: false },
);
// ---------- name tags
const TAG = [
  ['sun', 'Sun'],
  ['venus', 'Venus'],
  ['earth', 'Earth'],
  ['mars', 'Mars'],
  ['mercury', 'Mercury'],
  ['shade', 'Shade'],
  ['saturn', 'Saturn'],
  ['jupiter', 'Jupiter'],
];
$('tags').innerHTML = TAG.map(([k, n]) => `<div class="tag" id="tag-${k}"><i></i><b>${n}</b></div>`).join('');
const TE = Object.fromEntries(TAG.map(([k]) => [k, $('tag-' + k)]));
const tmp = V3(0, 0, 0),
  mat = new THREE.Matrix4();
// place everything for this frame
const place = (dt, k, time) => {
  DAY = dayAt(T);
  for (const b in EL) {
    POS[b] = where(b, DAY);
    if (B[b]) {
      const x = nrm(POS[b]),
        z = nrm([-x[2], 0, x[0]]),
        y = [x[2] * 0 - 0 * z[2] + z[1] * 0, 0, 0];
      y[0] = z[1] * x[2] - z[2] * x[1];
      y[1] = z[2] * x[0] - z[0] * x[2];
      y[2] = z[0] * x[1] - z[1] * x[0];
      FR[b] = { x, y, z: z };
    }
  }
  const v = look(k, dt),
    k1 = 1 / v.d,
    O = v.p,
    rel = (p, o) => o.set((p[0] - O[0]) * k1, (p[1] - O[1]) * k1, (p[2] - O[2]) * k1);
  C.position.set(...v.c);
  C.lookAt(0, 0, 0);
  C.setViewOffset(W, H, 0, H * (W < 820 ? 0.17 : 0.115), W, H);
  C.updateMatrixWorld();
  rel([0, 0, 0], SUN);
  sunM.position.copy(SUN);
  sunM.scale.setScalar(695700 * k1);
  const Ls = SUN.distanceTo(C.position);
  glow.position.copy(SUN);
  glow.scale.setScalar(Math.max(695700 * k1 * 7, Ls * 0.085));
  const fpx = H / (2 * half);
  for (const b in B) {
    const q = B[b],
      f = FR[b];
    rel(POS[b], tmp);
    const s = (q.km / q.r) * k1,
      px_ = ((q.km * k1) / tmp.distanceTo(C.position)) * fpx;
    q.px = px_;
    q.g.visible = px_ > 0.9 && q.on !== false;
    mat.makeBasis(V3(...f.x), V3(...f.y), V3(...f.z));
    mat.scale(V3(s, s, s));
    mat.setPosition(tmp);
    q.g.matrix.copy(mat);
    q.g.updateMatrixWorld(true);
    q.u.M.value.setFromMatrix4(mat.extractRotation(q.m.matrixWorld));
    q.u.t.value = time;
    for (const o of q.g.children) if (o.isPoints) o.material.uniforms.on.value *= ss(10, 120, px_);
  }
  const f = FR.venus,
    sp = [0, 1, 2].map((i) => POS.venus[i] - f.x[i] * SHD);
  POS.shade = sp;
  rel(sp, sd.position);
  sd.scale.setScalar(SHR * k1);
  sd.quaternion.setFromUnitVectors(V3(0, 0, 1), V3(-f.x[0], -f.x[1], -f.x[2]));
  const near = ss(1.5e6, 3e7, v.d);
  for (const l of LN) {
    const act = l.k === cur;
    l.l.visible = near > 0.01 && !(l.k === 'mercury' && MR < 0.03);
    l.l.material.opacity = near * (act ? 0.7 : 0.42) * (/jup|sat/.test(l.k) ? ss(6e8, 2e9, v.d) : 1);
    if (l.l.visible) {
      const a = l.a.array;
      for (let i = 0; i < a.length; i += 3) {
        a[i] = (l.P[i] - O[0]) * k1;
        a[i + 1] = (l.P[i + 1] - O[1]) * k1;
        a[i + 2] = (l.P[i + 2] - O[2]) * k1;
      }
      l.a.needsUpdate = true;
    }
  }
  swarm.material.uniforms.k0.value = AU * k1;
  swarm.material.uniforms.fa.value = clamp((AU * k1) / 0.12, 0.1, 1);
  const u = dust.material.uniforms;
  u.k0.value = AU * k1;
  u.a0.value = ang(POS.mercury);
  u.r0.value = Math.hypot(...POS.mercury) * k1;
  // tags
  const used = [];
  for (const [n] of TAG) {
    const el = TE[n],
      P = n === 'sun' ? [0, 0, 0] : POS[n];
    rel(P, tmp);
    const dist = tmp.distanceTo(C.position),
      r =
        (((n === 'sun' ? 695700 : n === 'shade' ? SHR : EL[n][7] * (n === 'mercury' ? MR : 1)) * k1) / dist) *
        fpx;
    tmp.project(C);
    const x = ((tmp.x + 1) / 2) * W,
      y = ((1 - tmp.y) / 2) * H;
    let show =
      tmp.z < 1 &&
      x > 4 &&
      x < W - 50 &&
      y > 50 &&
      y < H - ($('foot').offsetHeight - 52) &&
      r < (n === 'shade' ? 90 : 26);
    if (n === 'mercury' && MR < 0.03) show = false;
    if (/jup|sat/.test(n) && v.d < 6e8) show = false;
    if (cur === 'shade' && prog >= 1 && n !== 'venus') show = false;
    if (n === 'shade') show = show && sd.visible && v.d < 2.5e7;
    if (show && used.some((q) => Math.abs(q[0] - x) < 58 && Math.abs(q[1] - y) < 20)) show = false;
    if (show) used.push([x, y]);
    el.style.display = show ? '' : 'none';
    if (show) {
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      el.classList.toggle('dot', r < 3.2 && n !== 'sun');
      el.style.setProperty('--r', Math.max(6, r) + 'px');
    }
  }
  // scale bar
  const per = v.d / fpx,
    raw = per * (W < 820 ? 90 : 130),
    e = 10 ** Math.floor(Math.log10(raw)),
    nice = [5, 2, 1].find((q) => q * e <= raw) * e;
  $('bar').style.width = nice / per + 'px';
  $('barn').textContent =
    (nice >= 1e6 ? (nice / 1e6).toLocaleString('en-US') + ' million' : nice.toLocaleString('en-US')) + ' km';
  $('at').textContent = !ready
    ? 'Loading maps…'
    : prog < 1
      ? 'Travelling…'
      : NAME[cur] +
        (EL[cur] ? ', ' + Math.round(Math.hypot(...POS[cur]) / 1e6) + ' million km from the Sun' : '');
  return { O, k1 };
};

// ---------- state to picture
const deg = (k) => {
    const c = Math.round(k - 273.15);
    return (c < 0 ? '−' + -c : c) + ' °C';
  },
  bar = (b) =>
    b < 0.1 ? Math.round(b * 1000) + ' mbar' : b < 10 ? b.toFixed(2) + ' bar' : Math.round(b) + ' bar',
  pct = (x) => (x < 0.001 ? 'none' : x < 0.01 ? '<1%' : Math.round(x * 100) + '%');
const outside = (T, p, o2, co2) =>
  p > 3 || T > 330
    ? T > 330
      ? 'Instantly fatal'
      : T > 268
        ? 'Crushed'
        : 'Crushed and frozen'
    : p < 0.063
      ? 'Pressure suit'
      : co2 > 0.01 || o2 < 0.16
        ? T < 230
          ? 'Heated suit and oxygen'
          : 'Oxygen mask'
        : T < 268
          ? 'Warm coat'
          : o2 < 0.205
            ? 'Thin air, no mask'
            : 'Walk outside';
let lastC = -1;
const draw = (y, time) => {
  const r = row(y),
    [, tv, pc, oc, left, n2, o2, wv, , tm_, pm, , om, wm] = r;
  const mass = y < 1.5 ? 1 : clamp(1 - (y - 1.5) / 3.5),
    mr = Math.cbrt(mass);
  MR = mr;
  let u = Me.u;
  Me.on = mr > 0.03;
  Me.m.scale.setScalar(Math.max(mr, 0.001));
  u.bite.value = ss(0.1, 1.1, y);
  Me.m.rotation.y = time * 0.05;
  swarm.material.uniforms.on.value = ss(0.6, 1.5, y) * 0.04 + (1 - mass) * 0.96;
  sMe.material.uniforms.on.value = ss(1, 1.8, y) * (1 - ss(4.7, 5.2, y));
  dust.material.uniforms.on.value = ss(1.5, 2.2, y) * (1 - ss(4.8, 5.4, y));
  Ea.m.rotation.y = time * 0.03 + 1.2;
  // Venus
  u = Ve.u;
  const op = ss(105, 114, y),
    dark = ss(5.6, 7.7, y) * (1 - op);
  u.lit.value = 1 - dark;
  u.fill.value = dark * mix(0.62, 1.05, ss(84, 92, y));
  u.hz.value = 1 - ss(9, 42, y) * 0.93 - ss(42, 53, y) * 0.07;
  u.haze.value.set('#f1d9a4').lerp(new THREE.Color('#8a7a72'), ss(8, 30, y));
  u.glow.value = dark * clamp((tv - 420) / 317) * 0.95;
  u.co2.value = Math.min(oc, 0.72);
  u.sea.value = wv;
  u.frost.value = wv > 0.001 && y > 95.5 ? 0.85 * (1 - ss(106, 113, y)) : ss(222, 205, tv) * 0.999;
  if (y > 95) u.co2.value = 0;
  u.rad.value = ss(8, 33, y) * 0.333 * (1 - ss(95, 103, y));
  u.cl.value = ss(107, 118, y) * 0.95 + ss(45, 56, y) * (1 - ss(70, 86, y)) * 0.5;
  u.green.value = ss(118, 185, y);
  u.city.value = ss(112, 170, y);
  u.airy.value = mix(0.55, 1.05, ss(100, 115, y));
  u.air.value.set(y < 60 ? '#f0d3a0' : '#a9c4dd').lerp(new THREE.Color('#7db8ff'), ss(100, 115, y));
  u.cap.value = mix(-0.3, 0.95, ss(105, 117, y));
  u.capA.value = ss(98, 105, y) * 0.94;
  Ve.m.rotation.y = -1.66 + time * 0.022;
  sCo.material.uniforms.on.value = ss(53, 58, y) * (1 - ss(94, 96, y));
  sIce.material.uniforms.on.value = ss(94, 97, y) * (1 - ss(179, 182, y));
  rV.material.uniforms.on.value = ss(104, 112, y);
  sd.material.uniforms.k.value = ss(4.9, 6.8, y);
  sd.material.uniforms.op.value = op;
  sd.visible = y > 5.02;
  // Mars
  u = Ma.u;
  u.sea.value = wm;
  u.hz.value = 0.1 * ss(84, 95, y) * (1 - ss(110, 135, y));
  const pm1 = clamp(pm);
  u.airy.value = 0.18 + 0.95 * Math.sqrt(pm1);
  u.air.value.set('#d9a27c').lerp(new THREE.Color('#7db8ff'), ss(0.1, 0.6, pm1));
  u.cl.value = ss(0.12, 0.8, pm1) * 0.85;
  u.green.value = ss(132, 195, y) * 0.85;
  u.city.value = ss(120, 175, y);
  u.cap.value = mix(0.9, 0.985, ss(88, 130, y));
  Ma.m.rotation.y = -0.16 + time * 0.04;
  sAir.material.uniforms.on.value = sIn.material.uniforms.on.value = ss(83.5, 86, y) * (1 - ss(138, 141, y));
  sIm.material.uniforms.on.value = ss(139, 142, y) * (1 - ss(179, 182, y));
  rM.material.uniforms.on.value = ss(20, 45, y);
  // text
  const i = Math.max(
    0,
    CH.findIndex((c) => y < c[1]),
  );
  if (i !== lastC) {
    lastC = i;
    $('ct').textContent = CH[i][5];
    $('cx').textContent = CH[i][6];
    segs.forEach((b, j) => b.classList.toggle('on', j === i));
  }
  $('yn').textContent = y < 0.06 ? '0' : y < 8 ? y.toFixed(1) : Math.round(y);
  const pv = pc + n2 + o2,
    wx = y > 95 ? wv : oc;
  $('v1').textContent = deg(tv);
  $('v2').textContent = bar(pv);
  $('v3').textContent = o2 < 0.001 ? 'none' : bar(o2);
  $('v4').textContent = pct(wx);
  $('v4l').textContent = oc > 0.001 && y <= 95 ? (tv > 216.7 ? 'CO₂ ocean' : 'CO₂ ice') : 'Ocean';
  $('vs').textContent = outside(tv, pv, o2, pc);
  $('m1').textContent = deg(tm_);
  $('m2').textContent = bar(pm);
  $('m3').textContent = om < 0.001 ? 'none' : bar(om);
  $('m4').textContent = pct(wm);
  $('ms').textContent = outside(tm_, pm, om, 0);
  sv(y, tv);
  sm(y, tm_);
};
let prev = 0,
  clock = 0;
const frame = (dt) => {
  size();
  if (playing && ready) {
    T += dt;
    if (T >= DUR) {
      T = DUR - 0.001;
      playing = false;
      icon();
    }
  }
  clock += still ? 0 : dt;
  tm.value = clock;
  sunM.material.uniforms.t.value = clock;
  const y = yearAt(T);
  draw(y, clock);
  const { O, k1 } = place(dt, cam === 'auto' ? shotAt(T) : cam, clock);
  cAir(DAY, ss(83.5, 84.5, y) * (1 - ss(138.5, 140, y)), O, k1);
  cIce(DAY, ss(90, 95, y) * (1 - ss(179, 181, y)), O, k1);
  cIm(DAY, ss(137, 140, y) * (1 - ss(179, 181, y)), O, k1);
  segs.forEach((b, i) => b.style.setProperty('--p', clamp((T - CH[i].s) / CH[i][2]) * 100 + '%'));
  $('knob').style.left = (T / DUR) * 100 + '%';
  if (document.activeElement !== $('t')) $('t').value = (T / DUR) * 1000;
  $('t').setAttribute('aria-valuetext', 'Year ' + Math.round(y));
  R.render(S, C);
};
let slow = 0,
  cnt = 0,
  hold = false;
const loop = (n) => {
  if (prev && !hold && cnt < 400) {
    cnt++;
    slow = slow * 0.96 + (n - prev) * 0.04;
    if (cnt > 60 && slow > 30 && R.getPixelRatio() > 0.8) {
      R.setPixelRatio(Math.max(0.75, R.getPixelRatio() * 0.75));
      W = 0;
      cnt = 0;
      slow = 0;
    }
  }
  const dt = Math.min(0.05, (n - prev) / 1000 || 0);
  prev = n;
  if (!hold) frame(dt);
  requestAnimationFrame(loop);
};
// share the year on screen
shareButton($('share'), () => {
  const y = Math.round(yearAt(T));
  return {
    title: y ? `Three worlds, one Sun: year ${y}` : document.title,
    url: `${location.origin}/${y ? `#year-${y}` : ''}`,
  };
});
// links such as /#year-53 open the film at that year; leaving the page keeps your place
const fromHash = () => {
  const m = /^#year-(\d+)$/.exec(location.hash);
  if (!m) return false;
  T = Math.min(secAt(+m[1]) + 0.01, DUR - 1);
  setCam('auto');
  playing = !still;
  icon();
  history.replaceState(null, '', location.pathname);
  return true;
};
addEventListener('hashchange', fromHash);
addEventListener('pagehide', () => {
  try {
    sessionStorage.setItem('place', T);
  } catch {}
});
if (!fromHash())
  try {
    const p = +sessionStorage.getItem('place');
    if (p > 1 && p < DUR - 1) T = p;
  } catch {}
if (import.meta.env.DEV)
  window.film = {
    go(t, c = 'auto') {
      hold = true;
      playing = false;
      cam = c;
      T = t;
      clock = t;
      cur = null;
      icon();
      frame(0);
    },
    get ready() {
      return ready;
    },
  };
icon();
requestAnimationFrame(loop);
