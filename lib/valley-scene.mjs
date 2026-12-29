// The valley in 3D (docs/PICK_YOUR_PART.md). It draws what it is given and reports taps; what a tap
// means is the page's business. Invariants:
//  VS1 it asks for nothing outside this site: the plan carries its own heights and ground;
//  VS2 it stands still for anyone who asked their device for less motion, and stops drawing when
//      nothing changes, so a phone's battery is not spent on a still picture;
//  VS3 the trees are a drawing of time passing. They are not measured, predicted or promised.
import {
  AmbientLight, BufferGeometry, CanvasTexture, Color, ColorManagement, ConeGeometry, DirectionalLight, Float32BufferAttribute, HemisphereLight,
  InstancedMesh, LinearFilter, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Raycaster, Scene, WebGLRenderer,
} from 'three';
import { openPlan } from './valley-part.mjs';
import { planRings } from './valley-plan.mjs';

const LIFT = 1.7, KM = 1000, CLOSE = 2.6, DETAIL = 1664, ACROSS = 200;
const INK = '#17342b', GREEN = '#17513b', PLAN = '#2f7d4ecc', SHOWN = '#0f4a2f', GOLD = '#f2c14e', CREAM = '#fffdf4';
const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture')); i.src = src; });
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
/** Screens where the panel lies along the bottom. The same words are in components/valley-page.css. */
export const SHEET = '(max-width: 760px), (max-width: 900px) and (orientation: portrait)';
const pathOf = (rings, f) => { const p = new Path2D(); for (const r of rings) { r.forEach(([x, y], i) => { const [a, b] = f(x, y); if (i) p.lineTo(a, b); else p.moveTo(a, b); }); p.closePath(); } return p; };
const noise = (i) => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };

/** @param {HTMLElement} host @param {import('./valley-plan.mjs').ValleyPlan} plan @param {{ onTap: (tap: { place: [number, number], x: number, y: number, close: boolean }) => void, onTurn?: (radians: number) => void, calm?: boolean, label?: string }} options */
export async function createValleyScene(host, plan, { onTap, onTurn, calm = false, label = '' }) {
  const [heights, ground] = await Promise.all([picture(plan.heights), picture(plan.ground)]);
  ColorManagement.enabled = false;
  const { frame, corridor: metres } = openPlan(plan), W = frame.width / KM, H = frame.height / KM;
  const km = (ring) => ring.map(([x, y]) => [x / KM, y / KM]), corridor = metres.map(km), shed = planRings(plan.shed, frame).map(km);
  const toKm = (place) => { const [x, y] = frame.toMetres(place); return [x / KM, y / KM]; };
  // Heights are packed in the picture as metres times 50, red the high byte
  const hw = heights.width, hh = heights.height, hx = canvasOf(hw, hh).getContext('2d', { willReadFrequently: true });
  hx.drawImage(heights, 0, 0);
  const packed = hx.getImageData(0, 0, hw, hh).data;
  const raw = (x, y) => { const i = (Math.min(hh - 1, Math.max(0, y)) * hw + Math.min(hw - 1, Math.max(0, x))) * 4; return (packed[i] * 256 + packed[i + 1]) / 50; };
  const up = (x, z) => { const a = (x / W) * (hw - 1), b = (z / H) * (hh - 1), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j; return (((raw(i, j) * (1 - s) + raw(i + 1, j) * s) * (1 - t) + (raw(i, j + 1) * (1 - s) + raw(i + 1, j + 1) * s) * t) / 1000) * LIFT; };

  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const view = renderer.domElement;
  view.tabIndex = 0; view.setAttribute('role', 'img'); view.setAttribute('aria-label', label);
  host.append(view);
  const scene = new Scene(), camera = new PerspectiveCamera(36, 1, 0.05, 300);
  const sun = new DirectionalLight(0xfff0d0, 1.9); sun.position.set(-3, 6, -2);
  scene.add(new HemisphereLight(0xffffff, 0x6a7a5c, 2.4), new AmbientLight(0xffffff, 0.5), sun);
  const texture = (c) => { const t = new CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = false; t.minFilter = LinearFilter; return t; };
  const sheet = (x0, z0, w, h, nx, nz, lift = 0) => {
    const g = new BufferGeometry(), p = [], u = [], q = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (w * i) / nx, z = z0 + (h * j) / nz; p.push(x, up(x, z) + lift, z); u.push(i / nx, 1 - j / nz); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; q.push(a, c, a + 1, a + 1, c, c + 1); }
    g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(u, 2)); g.setIndex(q);
    return g;
  };

  // The whole valley
  const BW = 2048, BH = Math.min(4096, Math.round((BW * H) / W)), wide = canvasOf(BW, BH), wx = wide.getContext('2d'), wt = texture(wide);
  const toWide = (x, z) => [(x / W) * BW, (z / H) * BH], widePlan = pathOf(corridor, toWide), wideShed = pathOf(shed, toWide);
  // the path grows from its mouth: the corner of the plan nearest to the lowest ground
  const mouth = corridor[0].reduce((m, p) => (up(p[0], p[1]) < up(m[0], m[1]) ? p : m));
  let places = [], sharedParts = [];
  function paintWide(reach = Infinity) {
    const g = wx;
    g.clearRect(0, 0, BW, BH); g.drawImage(ground, 0, 0, BW, BH);
    g.save();
    const beyond = new Path2D(); beyond.rect(0, 0, BW, BH); beyond.addPath(wideShed);
    g.globalCompositeOperation = 'destination-out'; g.fill(beyond, 'evenodd'); g.globalCompositeOperation = 'source-over';
    if (reach < Infinity) { const [a, b] = toWide(...mouth); g.beginPath(); g.arc(a, b, (reach / W) * BW, 0, 7); g.clip(); }
    g.fillStyle = PLAN; g.fill(widePlan, 'evenodd'); g.strokeStyle = GREEN; g.lineWidth = 1.5; if (plan.living) g.setLineDash([9, 7]); g.stroke(widePlan); g.setLineDash([]);
    // Parts neighbors agreed to show: solid green in a wide gold line, so a few acres can be seen in a whole valley
    if (sharedParts.length) { const p = pathOf(sharedParts, toWide); g.lineJoin = 'round'; g.strokeStyle = GOLD; g.lineWidth = 26; g.stroke(p); g.fillStyle = SHOWN; g.fill(p, 'evenodd'); }
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 5; g.stroke(wideShed);
    for (const place of places) { const [x, y] = toWide(...toKm(place)); g.fillStyle = '#ffc62e'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 32, 0, 7); g.fill(); g.stroke(); }
    wt.needsUpdate = true; dirty = true;
  }
  const down = Math.round((ACROSS * H) / W), base = new Mesh(sheet(0, 0, W, H, ACROSS, down), new MeshBasicMaterial({ map: wt, transparent: true, alphaTest: 0.5 }));
  const level = base.geometry.attributes.position.array.slice();
  scene.add(base);

  // One place, close up
  const close = canvasOf(DETAIL, DETAIL), cx = close.getContext('2d'), ct = texture(close);
  let near = null, trees = null, years = 0, dirty = true;
  const shown = { ring: null, land: null, picks: new Set(), done: false, outlines: [], draft: [], spot: null, spotMetres: 0, marks: [] };
  const toClose = (x, z) => [((x - near.x0) / near.size) * DETAIL, ((z - near.z0) / near.size) * DETAIL];
  function openAt([x, z], size = CLOSE) {
    size = Math.min(size, W, H);
    x = Math.max(size / 2, Math.min(W - size / 2, x)); z = Math.max(size / 2, Math.min(H - size / 2, z));
    dropNear();
    const x0 = x - size / 2, z0 = z - size / 2, p = base.geometry.attributes.position, e = W / ACROSS;
    for (let i = 0; i < p.count; i++) { const a = p.array[i * 3], b = p.array[i * 3 + 2]; p.array[i * 3 + 1] = level[i * 3 + 1] - (a > x0 + e && a < x0 + size - e && b > z0 + e && b < z0 + size - e ? 0.12 : 0); }
    p.needsUpdate = true;
    near = { x, z, x0, z0, size, mesh: new Mesh(sheet(x0, z0, size, size, 90, 90, 0.006), new MeshBasicMaterial({ map: ct })) };
    near.plan = pathOf(corridor, toClose);
    scene.add(near.mesh);
    paintClose();
    fly({ x, z, d: 0.96 * size, el: 0.74 });
  }
  function dropNear() {
    if (near) { scene.remove(near.mesh); near.mesh.geometry.dispose(); near.mesh.material.dispose(); near = null; }
    dropTrees();
  }
  function dropTrees() { if (trees) { scene.remove(trees); trees.material.dispose(); trees.dispose(); trees = null; } }
  function paintClose() {
    if (!near) return;
    const g = cx, { x0, z0, size } = near, ring = (r) => pathOf([r.map(toKm)], toClose), { land, picks } = shown;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingQuality = 'high'; g.lineJoin = 'round';
    g.drawImage(ground, (x0 / W) * ground.width, (z0 / H) * ground.height, (size / W) * ground.width, (size / H) * ground.height, 0, 0, DETAIL, DETAIL);
    g.fillStyle = PLAN; g.fill(near.plan, 'evenodd'); g.strokeStyle = GREEN; g.lineWidth = 2; if (plan.living) g.setLineDash([16, 10]); g.stroke(near.plan); g.setLineDash([]);
    if (sharedParts.length) { const p = pathOf(sharedParts, toClose); g.fillStyle = SHOWN; g.fill(p, 'evenodd'); g.strokeStyle = GOLD; g.lineWidth = 4; g.stroke(p); }
    for (const r of shown.outlines) { const p = ring(r); g.strokeStyle = '#17342bb0'; g.lineWidth = 10; g.stroke(p); g.strokeStyle = CREAM; g.lineWidth = 5; g.stroke(p); }
    if (shown.ring) {
      const mine = ring(shown.ring);
      g.save(); g.clip(mine); g.fillStyle = '#fffdf433'; g.fillRect(0, 0, DETAIL, DETAIL);
      if (land) {
        const k = (land.cell / KM / size) * DETAIL, [ox, oy] = toClose(land.x0 / KM, land.z0 / KM);
        g.save(); g.clip(near.plan, 'evenodd');
        for (const p of land.pieces) {
          const on = picks.has(p.id);
          g.fillStyle = shown.done ? (on ? '#1f6b43' : '#cfe0c4') : on ? '#2b8f58' : GOLD;
          for (const c of p.cells) g.fillRect(ox + (c % land.nx) * k - 1, oy + Math.floor(c / land.nx) * k - 1, k + 2, k + 2);
        }
        g.fillStyle = CREAM;
        for (let i = 0; i < land.own.length; i++) {
          const a = land.own[i];
          if (a < 0) continue;
          const x = ox + (i % land.nx) * k, y = oy + Math.floor(i / land.nx) * k;
          if (land.own[i + 1] >= 0 && land.own[i + 1] !== a) g.fillRect(x + k - 1.5, y - 1, 3, k + 2);
          if (land.own[i + land.nx] >= 0 && land.own[i + land.nx] !== a) g.fillRect(x - 1, y + k - 1.5, k + 2, 3);
        }
        g.restore();
      }
      g.restore();
      g.strokeStyle = CREAM; g.lineWidth = 11; g.stroke(mine); g.strokeStyle = INK; g.lineWidth = 5;
      if (!shown.done) g.setLineDash([18, 12]);
      g.stroke(mine); g.setLineDash([]);
    }
    for (const { place, kind } of shown.marks) {
      const [x, y] = toClose(...toKm(place));
      g.fillStyle = kind === 'wet' || kind === 'crossing' ? '#3f7fa8' : kind === 'leave' ? '#b0452f' : kind === 'trail' ? '#8a5a2b' : GREEN; g.strokeStyle = CREAM; g.lineWidth = 6; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); g.stroke();
    }
    if (shown.draft.length) {
      const pts = shown.draft.map((p) => toClose(...toKm(p)));
      g.strokeStyle = '#ffc62e'; g.lineWidth = 6; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (pts.length > 2) g.closePath(); g.stroke();
      for (const [x, y] of pts) { g.fillStyle = CREAM; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); g.stroke(); }
    }
    if (shown.spot) {
      const [x, y] = toClose(...toKm(shown.spot));
      g.fillStyle = '#fffdf455'; g.strokeStyle = INK; g.lineWidth = 4; g.setLineDash([10, 10]); g.beginPath(); g.arc(x, y, (shown.spotMetres / KM / size) * DETAIL, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
      g.fillStyle = INK; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
    }
    ct.needsUpdate = true; dirty = true;
    plant();
  }
  // Trees on the chosen pieces (VS3)
  const cone = (() => {
    const pos = [], nor = [];
    for (const [r, h, top] of [[0.34, 0.62, 0.52], [0.26, 0.5, 0.78], [0.16, 0.36, 1]]) { const g = new ConeGeometry(r, h, 6).toNonIndexed(); g.translate(0, top - h / 2, 0); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); g.dispose(); }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    return g;
  })();
  function plant() {
    dropTrees();
    const { land, picks } = shown;
    if (!near || !land) return;
    const list = [], cell = land.cell / KM;
    let total = 0;
    for (const p of land.pieces) if (picks.has(p.id)) total += p.cells.length;
    const share = Math.min(0.62, 9000 / Math.max(1, total));
    for (const p of land.pieces) if (picks.has(p.id)) for (const c of p.cells) if (noise(c) < share) list.push(c);
    if (!list.length) return;
    trees = new InstancedMesh(cone, new MeshLambertMaterial(), list.length);
    const m = new Matrix4(), t = years / 150, color = new Color(), grown = cell / 0.01;
    list.forEach((c, i) => {
      const x = land.x0 / KM + ((c % land.nx) + noise(c + 1)) * cell, z = land.z0 / KM + (Math.floor(c / land.nx) + noise(c + 2)) * cell, late = noise(c + 3);
      const h = (0.016 + 0.032 * t ** 0.6) * (late > 0.5 ? 1 : 0.55 + 0.45 * late) * (0.8 + 0.4 * noise(c + 4)) * Math.min(1.8, grown), w = h * (0.62 + 0.25 * noise(c + 5));
      m.makeScale(w, h, w); m.setPosition(x, up(x, z) + 0.004, z); trees.setMatrixAt(i, m);
      color.setHSL(0.36 + 0.05 * noise(c + 6) - (late < 0.25 ? 0.08 : 0), 0.38, 0.2 + 0.1 * noise(c + 7) + 0.06 * (1 - t)); trees.setColorAt(i, color);
    });
    trees.frustumCulled = false; scene.add(trees); dirty = true;
  }

  // Looking around
  let wideView = true, back = 1;
  const start = () => { const tall = !wideView; return { x: W * (tall ? 0.45 : 0.48), z: H / 2, d: Math.max(W, H) * (tall ? 1.32 : 1.3), az: tall ? 0.5 : 0.35, el: tall ? 1.05 : 0.8 }; };
  const cam = {};
  let to = null, turning = calm ? 0 : 25;
  const fly = (t) => { to = { ...t }; turning = 0; dirty = true; if (calm) { Object.assign(cam, to); to = null; } };
  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), was = wideView;
    wideView = !matchMedia(SHEET).matches;
    // Beside the panel (390 px and its margin) a tall screen leaves a narrow strip: stand further back so the land fits in it.
    back = wideView ? Math.max(1, (0.8 * h) / Math.max(1, w - 406)) : 1;
    renderer.setSize(w, h); camera.aspect = w / h;
    camera.setViewOffset(w, h, wideView ? 200 : 0, wideView ? 0 : h * 0.25, w, h); camera.updateProjectionMatrix();
    if (cam.d === undefined || (was !== wideView && !near)) Object.assign(cam, start());
    dirty = true;
  }
  const watcher = new ResizeObserver(resize); watcher.observe(host); resize();
  let last = 0, grown = calm ? Infinity : 0, asked = 0;
  function draw(now) {
    asked = requestAnimationFrame(draw);
    const gone = (now - last) / 1000, s = Math.min(0.05, gone); last = now;
    if (grown < Infinity) { grown += s * Math.max(W, H) * 0.4; if (grown > Math.max(W, H) * 1.3) grown = Infinity; paintWide(grown); }
    if (turning > 0) { turning -= s; cam.az += s * 0.05; dirty = true; }
    if (to) { const k = 1 - Math.exp(-Math.min(0.5, gone) * 3.2); // a slow phone arrives in the same time, in fewer steps
      let left = 0; for (const a in to) { cam[a] += (to[a] - cam[a]) * k; left += Math.abs(to[a] - cam[a]); } if (left < 0.005) to = null; dirty = true; }
    if (!dirty) return;
    dirty = false;
    onTurn?.(cam.az);
    const d = cam.d * (wideView ? back : near ? 1.7 : 1.55), y = up(cam.x, cam.z);
    camera.position.set(cam.x + Math.sin(cam.az) * Math.cos(cam.el) * d, y + Math.sin(cam.el) * d, cam.z + Math.cos(cam.az) * Math.cos(cam.el) * d);
    camera.lookAt(cam.x, y, cam.z); renderer.render(scene, camera);
  }
  const zoom = (f) => { turning = 0; to = null; const [low, high] = near ? [near.size * 0.4, near.size * 1.9] : [Math.max(W, H) * 0.25, Math.max(W, H) * 1.8]; cam.d = Math.max(low, Math.min(high, cam.d * f)); dirty = true; };
  const turn = (a, b) => { turning = 0; to = null; cam.az += a; cam.el = Math.max(0.25, Math.min(1.5, cam.el + b)); dirty = true; };
  const ray = new Raycaster(), hits = (e) => { const r = view.getBoundingClientRect(); ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 }, camera); return ray.intersectObject(near ? near.mesh : base)[0]?.point; };
  const fingers = new Map();
  let moved = 0;
  view.onpointerdown = (e) => { fingers.set(e.pointerId, e); try { view.setPointerCapture(e.pointerId); } catch { /* a made-up pointer in a test */ } if (fingers.size === 1) moved = 0; };
  view.onpointermove = (e) => {
    const p = fingers.get(e.pointerId);
    if (!p) return;
    const a = e.clientX - p.clientX, b = e.clientY - p.clientY;
    moved += Math.abs(a) + Math.abs(b) + (fingers.size > 1 ? 9 : 0);
    if (fingers.size === 2) { const o = [...fingers.values()].find((q) => q.pointerId !== e.pointerId), gap = (q) => Math.hypot(q.clientX - o.clientX, q.clientY - o.clientY); zoom(gap(p) / Math.max(1, gap(e))); }
    else if (moved > 8) turn(-a * 0.006, b * 0.005);
    fingers.set(e.pointerId, e);
  };
  view.onpointercancel = (e) => fingers.delete(e.pointerId);
  view.onpointerup = (e) => {
    fingers.delete(e.pointerId);
    if (moved > 8) return;
    const p = hits(e);
    if (p) onTap({ place: frame.toLonLat([p.x * KM, p.z * KM]), x: p.x * KM, y: p.z * KM, close: !!near });
  };
  view.onwheel = (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); };
  view.onkeydown = (e) => { const k = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (k) { turn(...k); e.preventDefault(); } };
  paintWide(grown);
  asked = requestAnimationFrame(draw);

  return {
    /** Look closely at a place. Nothing is drawn on it yet. */
    openPlace(place) { Object.assign(shown, { ring: null, land: null, picks: new Set(), done: false, outlines: [], draft: [], spot: null, marks: [] }); openAt(toKm(place)); },
    /** Show one piece of land with the plan's pieces on it. */
    openLand(ring, land) {
      const pts = ring.map(toKm), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), [w, e, n, s] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      Object.assign(shown, { ring, land, picks: new Set(), done: false, outlines: [], draft: [], spot: null, marks: [] });
      openAt([(w + e) / 2, (n + s) / 2], Math.max(0.7, 2.1 * Math.max(e - w, s - n)));
    },
    show(next) { Object.assign(shown, next, next.picks ? { picks: new Set(next.picks) } : {}); paintClose(); },
    setYears(value) { years = value; plant(); dirty = true; },
    /** Packed rings of the parts neighbors agreed to show. */
    setShown(packed) { sharedParts = planRings(packed, frame).map(km); paintWide(grown); paintClose(); },
    setPlaces(list) { places = list; if (!near) paintWide(grown); },
    home() { dropNear(); base.geometry.attributes.position.array.set(level); base.geometry.attributes.position.needsUpdate = true; paintWide(grown); fly(start()); },
    settle() { if (near) fly({ x: near.x, z: near.z, d: 0.74 * near.size, el: 0.52, az: cam.az + 0.6 }); },
    zoom,
    /** For tests: where a place is on the screen. */
    at(place) { const [x, z] = toKm(place), p = base.position.clone().set(x, up(x, z), z).project(camera), r = view.getBoundingClientRect(); return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height]; },
    destroy() { cancelAnimationFrame(asked); watcher.disconnect(); dropNear(); base.geometry.dispose(); base.material.dispose(); wt.dispose(); ct.dispose(); cone.dispose(); renderer.dispose(); view.remove(); },
  };
}
