// The valley in 3D (docs/PICK_YOUR_PART.md). It draws what it is given and reports taps; what a tap
// means is the page's business. Invariants:
//  VS1 it asks for nothing outside this site by itself: the plan carries its own heights and ground.
//      A sharper photo of the place looked at comes only from `photo`, which the page hands over
//      after its notice was on the screen (FD5, docs/FRONT_DOOR.md);
//  VS2 it stands still for anyone who asked their device for less motion, and stops drawing when
//      nothing changes, so a phone's battery is not spent on a still picture;
//  VS3 the trees are a drawing of time passing. They are not measured, predicted or promised;
//  VS4 it is seen in three layers (docs/THREE_LAYERS.md): the land as it is, the plan laid flat over
//      it, and what is growing. Trees stand in the wide view only where a person said yes, or where
//      the land is already managed for nature. They are drawn far larger than life, less so closer up;
//  VS6 what is around (lib/landscape-around.mjs) may come late or never. Without it the land shows its
//      hills, contour lines and streams, and nothing else is made up;
//  VS5 a landscape that is not forest gets low grass and scrub along its path, never trees (LM8 in
//      lib/valley-maker.mjs), and nothing there grows with the years.
import {
  AmbientLight, BufferGeometry, CanvasTexture, Color, ColorManagement, ConeGeometry, DirectionalLight, Float32BufferAttribute, HemisphereLight,
  InstancedMesh, LinearFilter, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Raycaster, Scene, WebGLRenderer,
} from 'three';
import { pathPieces } from './path-pieces.mjs';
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

/** @param {HTMLElement} host @param {import('./valley-plan.mjs').ValleyPlan} plan @param {{ onTap: (tap: { place: [number, number], x: number, y: number, close: boolean }) => void, onTurn?: (radians: number) => void, calm?: boolean, label?: string, layer?: 1 | 2 | 3, onLayer?: (layer: 1 | 2 | 3) => void, onPieces?: (pieces: ReturnType<typeof pathPieces>) => void, names?: { text: string, place: readonly number[] }[], photo?: (box: number[], width: number) => Promise<CanvasImageSource> }} options */
export async function createValleyScene(host, plan, { onTap, onTurn, calm = false, label = '', names = [], photo, layer: rest = 3, onLayer, onPieces }) {
  const [heights, ground] = await Promise.all([picture(plan.heights), picture(plan.ground)]);
  ColorManagement.enabled = false;
  const low = plan.cover === 'open', { frame, corridor: metres } = openPlan(plan), W = frame.width / KM, H = frame.height / KM;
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
  let near = null, places = [], sharedParts = [], ownParts = [], around = null, woodsNow = null, pieces = null, layer = calm ? rest : 1, dirty = true;
  const scale = BW / 2048, unpack = (list) => planRings(list ?? [], frame).map(km);
  const lineOf = (list) => { const p = new Path2D(); for (const l of list) l.forEach(([x, z], i) => { const [a, b] = toWide(x, z); if (i) p.lineTo(a, b); else p.moveTo(a, b); }); return p; };
  // Contour lines, at the step that gives a readable number of them; every fifth is heavier
  const contours = (() => {
    let top = 0; for (let i = 0; i < hw * hh; i++) top = Math.max(top, (packed[i * 4] * 256 + packed[i * 4 + 1]) / 50);
    const by = [5, 10, 20, 30, 60, 100].find((n) => top / n <= 34) ?? 100, thinLines = new Path2D(), heavy = new Path2D(), sx = BW / (hw - 1), sy = BH / (hh - 1);
    for (let y = 0; y < hh - 1; y++) for (let x = 0; x < hw - 1; x++) {
      const a = raw(x, y), b = raw(x + 1, y), c = raw(x + 1, y + 1), d = raw(x, y + 1), high = Math.max(a, b, c, d);
      for (let n = Math.ceil(Math.min(a, b, c, d) / by + 1e-6); n * by < high; n++) {
        const v = n * by, pts = [];
        for (const [p, q, x0, y0, x1, y1] of [[a, b, 0, 0, 1, 0], [b, c, 1, 0, 1, 1], [d, c, 0, 1, 1, 1], [a, d, 0, 0, 0, 1]]) if (p > v !== q > v) { const t = (v - p) / (q - p); pts.push([(x + x0 + (x1 - x0) * t) * sx, (y + y0 + (y1 - y0) * t) * sy]); }
        for (let i = 0; i + 1 < pts.length; i += 2) { const l = n % 5 ? thinLines : heavy; l.moveTo(...pts[i]); l.lineTo(...pts[i + 1]); }
      }
    }
    return { thinLines, heavy, top };
  })();
  /** The land as it is, painted once and again when what is around it arrives. */
  const landPicture = canvasOf(BW, BH);
  let mainRoads = null, veins = [], keptRings = [];
  function paintLand() {
    const g = landPicture.getContext('2d'), tint = canvasOf(hw, hh), tg = tint.getContext('2d'), im = tg.createImageData(hw, hh);
    const stops = low ? [[0, 226, 205, 164], [0.18, 218, 192, 146], [0.45, 200, 178, 134], [0.75, 182, 172, 140], [1.01, 226, 222, 210]] : [[0, 214, 219, 168], [0.18, 190, 206, 150], [0.45, 158, 182, 128], [0.75, 178, 178, 146], [1.01, 226, 222, 210]];
    for (let i = 0; i < hw * hh; i++) { const h = (packed[i * 4] * 256 + packed[i * 4 + 1]) / 50 / Math.max(600, contours.top); let j = 0; while (j < 3 && h > stops[j + 1][0]) j++; const p = stops[j], q = stops[j + 1], t = Math.min(1, (h - p[0]) / (q[0] - p[0])); for (let c = 0; c < 3; c++) im.data[i * 4 + c] = p[c + 1] + (q[c + 1] - p[c + 1]) * t; im.data[i * 4 + 3] = 255; }
    tg.putImageData(im, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.imageSmoothingQuality = 'high'; g.lineJoin = g.lineCap = 'round';
    g.drawImage(tint, 0, 0, BW, BH);
    if (woodsNow) g.drawImage(woodsNow.tint, 0, 0, BW, BH);
    g.globalCompositeOperation = 'multiply'; g.drawImage(ground, 0, 0, BW, BH); g.globalCompositeOperation = 'source-over';
    g.strokeStyle = '#6b5a3a'; g.globalAlpha = 0.24; g.lineWidth = scale; g.stroke(contours.thinLines); g.globalAlpha = 0.45; g.lineWidth = 1.5 * scale; g.stroke(contours.heavy); g.globalAlpha = 1;
    if (!around) return;
    const line = (list, colour, w, dash = []) => { g.strokeStyle = colour; g.lineWidth = w * scale; g.setLineDash(dash.map((d) => d * scale)); g.stroke(list instanceof Path2D ? list : lineOf(list)); g.setLineDash([]); };
    if (around.kept) {
      const held = pathOf(unpack(around.kept.held), toWide), wild = pathOf(keptRings, toWide);
      g.fillStyle = '#2f7f9a1f'; g.fill(held); line(held, '#2f7f9a99', 1.5, [6, 5]);
      g.fillStyle = '#1d6f8a4d'; g.fill(wild); line(wild, '#125a72', 3);
    }
    if (around.water) { around.water.streams.forEach((s, i) => line(unpack(s), '#3f86ad', [0.8, 1.3, 2.2, 3.6, 6][i])); g.fillStyle = '#3f86ad'; g.fill(pathOf(unpack(around.water.lakes), toWide), 'evenodd'); }
    if (around.trails) line(unpack(around.trails), '#8a5a2b', 1.4, [3, 5]);
    if (around.roads) {
      const minor = lineOf(unpack(around.roads.minor)), rail = lineOf(unpack(around.roads.rail));
      line(minor, '#7a6f5a66', 2.4); line(minor, '#fffdf6', 1.3); line(rail, '#4d4a45', 2, [7, 5]); line(mainRoads, '#6d4a1d', 8); line(mainRoads, '#f3b04a', 5);
    }
  }
  const patch = canvasOf(1, 1);
  function paintWide(reach = Infinity) {
    const g = wx, dash = (l) => g.setLineDash(l.map((d) => d * scale));
    g.clearRect(0, 0, BW, BH); g.drawImage(landPicture, 0, 0);
    g.save(); g.lineJoin = g.lineCap = 'round';
    const beyond = new Path2D(); beyond.rect(0, 0, BW, BH); beyond.addPath(wideShed);
    if (layer > 1) {
      g.fillStyle = layer === 2 ? '#f7f6ea59' : '#f7f6ea73'; g.fillRect(0, 0, BW, BH);          // the land steps back a little
      g.save();
      if (reach < Infinity) { const [a, b] = toWide(...mouth); g.beginPath(); g.arc(a, b, (reach / W) * BW, 0, 7); g.clip(); }
      g.fillStyle = layer === 3 ? '#7cc58fa6' : around?.cover ? '#a8e0b4b3' : '#5fae7ab3'; g.fill(widePlan, 'evenodd');
      if (layer === 2) {
        g.save(); g.clip(widePlan, 'evenodd');
        if (woodsNow) g.drawImage(woodsNow.woods, 0, 0, BW, BH);                                    // what is already woods, darker
        for (const [p, w] of veins) { g.strokeStyle = '#0f4a2f'; g.lineWidth = w * scale; g.stroke(p); }
        g.restore();
      }
      g.strokeStyle = GREEN; g.globalAlpha = 0.75; g.lineWidth = 1.4 * scale; if (plan.living) dash([8, 6]); g.stroke(widePlan); dash([]); g.globalAlpha = 1;
      if (mainRoads) { g.strokeStyle = '#6d4a1d'; g.lineWidth = 6 * scale; g.stroke(mainRoads); g.strokeStyle = '#f3b04a'; g.lineWidth = 3.4 * scale; g.stroke(mainRoads); }
      g.restore();
    }
    if (layer === 3 && pieces) {
      const { nx, ny, live, link, cell } = pieces, wideCells = [(nx * cell) / KM / W * BW, (ny * cell) / KM / H * BH];
      patch.width = nx; patch.height = ny;
      const pg = patch.getContext('2d'), put = (cells, colour) => { pg.clearRect(0, 0, nx, ny); pg.fillStyle = colour; for (const c of cells) pg.fillRect(c % nx, Math.floor(c / nx), 1, 1); };
      const around8 = (w) => { for (let a = 0; a < 10; a++) g.drawImage(patch, Math.cos(a * 0.6283) * w * scale, Math.sin(a * 0.6283) * w * scale, ...wideCells); };
      const own = [], saved = []; live.forEach((v, i) => { if (v === 1) own.push(i); else if (v === 2) saved.push(i); });
      if (saved.length) { put(saved, '#26627a'); g.drawImage(patch, 0, 0, ...wideCells); }
      if (own.length) { put(own, '#fffdf4'); around8(8); if (link) { put(link.cells, '#ffb400'); around8(4); } put(own, SHOWN); g.drawImage(patch, 0, 0, ...wideCells); around8(2); }
    }
    g.restore();
    g.globalCompositeOperation = 'destination-out'; g.fill(beyond, 'evenodd'); g.globalCompositeOperation = 'source-over';
    g.strokeStyle = INK; g.lineWidth = 5; g.stroke(wideShed);
    for (const place of places) { const [x, y] = toWide(...toKm(place)); g.fillStyle = '#ffc62e'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill(); g.stroke(); }
    wt.needsUpdate = true; dirty = true;
  }
  const down = Math.round((ACROSS * H) / W), base = new Mesh(sheet(0, 0, W, H, ACROSS, down), new MeshBasicMaterial({ map: wt, transparent: true, alphaTest: 0.5 }));
  const level = base.geometry.attributes.position.array.slice();
  scene.add(base);

  // Trees where somebody said yes, or where the land is already conserved (VS4)
  const MOST = 7000, spire = new ConeGeometry(1, 1, 5); spire.translate(0, 0.5, 0);
  const canopy = new InstancedMesh(spire, new MeshLambertMaterial(), MOST);
  canopy.frustumCulled = false; canopy.count = 0;
  let spots = [], risen = 1, drawnAt = 1;
  function reckon() {
    if (pieces === null && !ownParts.length && !sharedParts.length && !keptRings.length) { onPieces?.(null); return; }
    const M = (rings) => rings.map((r) => r.map(([x, y]) => [x * KM, y * KM]));
    pieces = pathPieces({ width: frame.width, height: frame.height, path: metres, parts: [...ownParts, ...sharedParts.map((r) => [r])].map(M), kept: M(keptRings) });
    onPieces?.(pieces);
    const list = []; pieces.live.forEach((v, i) => { if (v) list.push(i); });
    const few = Math.min(0.55, (MOST * 0.9) / Math.max(1, list.length)), color = new Color();
    spots = list.filter((i) => noise(i) < few || (pieces.live[i] === 1 && list.length < 400)).slice(0, MOST).map((i) => ({ i, x: (((i % pieces.nx) + noise(i + 1)) * pieces.cell) / KM, z: ((Math.floor(i / pieces.nx) + noise(i + 2)) * pieces.cell) / KM, kept: pieces.live[i] === 2 }));
    canopy.count = spots.length;
    spots.forEach((t, n) => { t.y = up(t.x, t.z); const h = noise(t.i + 5); if (t.kept) color.setHSL(0.5 + 0.03 * h, 0.42, 0.25 + 0.1 * h); else if (low) color.setHSL(0.17 + 0.09 * h, 0.24, 0.24 + 0.12 * h); else color.setHSL(0.39 - 0.09 * h, 0.5, 0.2 + 0.14 * h); canopy.setColorAt(n, color); });
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    risen = calm ? 1 : 0; raise();
  }
  const sizeNow = () => Math.max(0.1, Math.min(1, (cam.d ?? 1) / (Math.max(W, H) * 1.05)));
  function raise() {
    const m = new Matrix4(); drawnAt = sizeNow();
    const share = Math.min(1, 0.16 / drawnAt ** 1.3), tall = (Math.max(W, H) / 85) * drawnAt * (low ? 0.25 : 1) * risen;
    spots.forEach((t, n) => { const h = spots.length > 60 && noise(t.i + 9) > share ? 0.0001 : tall * (0.6 + 0.7 * noise(t.i + 3)) || 0.0001, w = h * (low ? 1.7 : 0.33); m.makeScale(w, h, w); m.setPosition(t.x, t.y, t.z); canopy.setMatrixAt(n, m); });
    canopy.instanceMatrix.needsUpdate = true; dirty = true;
  }
  const stand = () => { canopy.visible = !near && layer === 3; dirty = true; };
  scene.add(canopy);

  // Names of towns, so a person knows where they are looking
  const sign = ({ text, place }, kind = '') => { const el = Object.assign(document.createElement('span'), { className: `valley-name${kind}`, textContent: text }); el.setAttribute('aria-hidden', 'true'); host.append(el); const [x, z] = toKm(place); return { el, x, z, y: up(Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, z))) + 0.12 }; };
  // Only towns in this valley or right at its edge: a sign beside it would hang in the air
  const inValley = ({ place }) => { const [x, y] = toWide(...toKm(place)); wx.lineWidth = BW / 25; return wx.isPointInPath(wideShed, x, y) || wx.isPointInStroke(wideShed, x, y); };
  const towns = names.filter(inValley).map((n) => Object.assign(sign(n), { on: [1, 2, 3] })); let mine = [], more = [], grownSign = null;
  function placeSigns() {
    const w = host.clientWidth, h = host.clientHeight, v = canopy.position.clone(), taken = [];
    if (near) for (const s of mine) s.el.style.opacity = '0';
    for (const s of [...more, ...(grownSign ? [grownSign] : [])]) if (near || !s.on.includes(layer) || (s.closer && cam.d > Math.max(W, H) * 0.8)) s.el.style.opacity = '0';
    for (const s of [...(near ? [] : mine), ...(grownSign && !near && layer === 3 ? [grownSign] : []), ...towns, ...(near ? [] : more.filter((m) => m.on.includes(layer) && !(m.closer && cam.d > Math.max(W, H) * 0.8)))]) {
      v.set(s.x, s.y, s.z).project(camera);
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h, half = s.el.textContent.length * 4.4 + 12;
      const free = v.z < 1 && !(x < half + 70 && y < 240) && x > half && x < w - half && y > 24 && y < h - 8 && !taken.some(([a, b, c]) => Math.abs(a - x) < c + half && Math.abs(b - y) < 26);
      s.el.style.opacity = free ? '1' : '0';
      if (free) { taken.push([x, y, half]); s.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`; }
    }
  }

  // One place, close up
  const close = canvasOf(DETAIL, DETAIL), cx = close.getContext('2d'), ct = texture(close);
  let trees = null, years = 0;
  const shown = { link: null, ring: null, land: null, picks: new Set(), done: false, outlines: [], draft: [], spot: null, spotMetres: 0, marks: [] };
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
    scene.add(near.mesh); stop(); stand();
    const here = near;
    if (photo) void photo([...frame.toLonLat([x0 * KM, (z0 + size) * KM]), ...frame.toLonLat([(x0 + size) * KM, z0 * KM])], DETAIL).then((p) => { if (near === here) { near.photo = p; paintClose(); } }, () => { /* the plan's own picture stays */ });
    paintClose();
    fly({ x, z, d: 0.96 * size, el: 0.74 });
  }
  function dropNear() {
    if (near) { scene.remove(near.mesh); near.mesh.geometry.dispose(); near.mesh.material.dispose(); near = null; stand(); }
    dropTrees();
  }
  function dropTrees() { if (trees) { scene.remove(trees); trees.material.dispose(); trees.dispose(); trees = null; } }
  function paintClose() {
    if (!near) return;
    const g = cx, { x0, z0, size } = near, ring = (r) => pathOf([r.map(toKm)], toClose), { land, picks } = shown;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingQuality = 'high'; g.lineJoin = 'round';
    if (near.photo) g.drawImage(near.photo, 0, 0, DETAIL, DETAIL);
    else g.drawImage(ground, (x0 / W) * ground.width, (z0 / H) * ground.height, (size / W) * ground.width, (size / H) * ground.height, 0, 0, DETAIL, DETAIL);
    g.fillStyle = near.photo ? '#2f7d4e80' : PLAN; g.fill(near.plan, 'evenodd'); g.strokeStyle = near.photo ? '#bfe6b4' : GREEN; g.lineWidth = near.photo ? 4 : 2; if (plan.living) g.setLineDash([16, 10]); g.stroke(near.plan); g.setLineDash([]);
    if (sharedParts.length) { const p = pathOf(sharedParts, toClose); g.fillStyle = SHOWN; g.fill(p, 'evenodd'); g.strokeStyle = GOLD; g.lineWidth = 4; g.stroke(p); }
    for (const r of shown.outlines) { const p = ring(r); g.strokeStyle = '#17342bb0'; g.lineWidth = 10; g.stroke(p); g.strokeStyle = CREAM; g.lineWidth = 5; g.stroke(p); }
    if (shown.link) {
      const [a, b] = shown.link.map((p) => toClose(...toKm(p)));
      const line = () => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
      g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 20; line(); g.strokeStyle = GOLD; g.lineWidth = 11; line(); g.lineCap = 'butt';
      for (const [x, y] of [a, b]) { g.beginPath(); g.arc(x, y, 17, 0, 7); g.fillStyle = CREAM; g.fill(); g.strokeStyle = INK; g.lineWidth = 7; g.stroke(); }
    }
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
      const h = (low ? 0.005 : 0.016 + 0.032 * t ** 0.6) * (late > 0.5 ? 1 : 0.55 + 0.45 * late) * (0.8 + 0.4 * noise(c + 4)) * Math.min(1.8, grown), w = h * (low ? 2.4 : 1) * (0.62 + 0.25 * noise(c + 5));
      m.makeScale(w, h, w); m.setPosition(x, up(x, z) + 0.004, z); trees.setMatrixAt(i, m);
      if (low) color.setHSL(0.17 + 0.08 * noise(c + 6), 0.26, 0.26 + 0.12 * noise(c + 7)); else color.setHSL(0.36 + 0.05 * noise(c + 6) - (late < 0.25 ? 0.08 : 0), 0.38, 0.2 + 0.1 * noise(c + 7) + 0.06 * (1 - t)); trees.setColorAt(i, color);
    });
    trees.frustumCulled = false; scene.add(trees); dirty = true;
  }

  // Looking around
  let wideView = true, back = 1;
  const start = () => { const tall = !wideView; return { x: W * (tall ? 0.45 : 0.48), z: H / 2, d: Math.max(W, H) * (tall ? 1.1 : 1.15), az: tall ? 0.5 : 0.35, el: tall ? 0.62 : 0.6 }; };
  const cam = {};
  let slow = 1, to = null, turning = calm ? 0 : 4;
  const fly = (t) => { to = { ...t }; slow = 1; turning = 0; dirty = true; if (calm) { Object.assign(cam, to); to = null; } };
  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), was = wideView;
    wideView = !matchMedia(SHEET).matches;
    // Beside the panel (390 px and its margin) a tall screen leaves a narrow strip: stand further back so the land fits in it.
    back = wideView ? Math.max(1, (0.8 * h) / Math.max(1, w - 406)) : 1;
    renderer.setSize(w, h); camera.aspect = w / h;
    camera.setViewOffset(w, h, wideView ? 200 : 0, wideView ? 0 : h * 0.25, w, h); camera.updateProjectionMatrix();
    if (cam.d === undefined) {
      // The film: low over the river's mouth, then up and back as the path grows
      Object.assign(cam, start());
      if (!calm) { to = { ...cam }; slow = 0.22; Object.assign(cam, { x: mouth[0] * 0.75 + cam.x * 0.25, z: mouth[1] * 0.75 + cam.z * 0.25, d: cam.d * 0.34, el: 0.36, az: cam.az - 0.7 }); }
    } else if (was !== wideView && !near) Object.assign(cam, start());
    dirty = true;
  }
  const watcher = new ResizeObserver(resize); watcher.observe(host); resize();
  let gone = false, last = 0, grown = Infinity, asked = 0, film = calm ? 0 : 1, clock = 0, painted = 0;
  // The first look goes through the layers: the land, the plan growing over it, then what stands on it
  function setLayer(next, by = 'film') { if (by !== 'film') stop(); layer = next; if (next === 2 && by === 'film') grown = 0; if (next === 3 && !calm) risen = 0; paintWide(grown); raise(); stand(); onLayer?.(next); }
  function stop() { film = 0; grown = Infinity; }
  function draw(now) {
    asked = requestAnimationFrame(draw);
    const gone = (now - last) / 1000, s = Math.min(0.12, gone); last = now;
    if (film) { clock += s; if (film === 1 && clock > 2.4) { film = 2; setLayer(2); } else if (film === 2 && clock > 3 && grown === Infinity) { const end = rest; film = 0; if (end !== 2) setLayer(end); } }
    if (grown < Infinity) { grown += s * Math.max(W, H) * 0.34; if (grown > Math.max(W, H) * 1.5) grown = Infinity; if (now - painted > 60 || grown === Infinity) { painted = now; paintWide(grown); } }
    if (layer === 3 && risen < 1) { risen = Math.min(1, risen + s * 1.4); raise(); } else if (canopy.visible && Math.abs(sizeNow() / drawnAt - 1) > 0.08) raise();
    if (turning > 0 && !to) { turning -= s; cam.az += s * 0.05; dirty = true; }
    if (to) { const k = 1 - Math.exp(-Math.min(0.5, gone) * 3.2 * slow); // a slow phone arrives in the same time, in fewer steps
      let left = 0; for (const a in to) { cam[a] += (to[a] - cam[a]) * k; left += Math.abs(to[a] - cam[a]); } if (left < 0.02) to = null; dirty = true; }
    if (!dirty) return;
    dirty = false;
    onTurn?.(cam.az);
    const d = cam.d * (wideView ? back : near ? 1.7 : 1.55), y = up(cam.x, cam.z);
    camera.position.set(cam.x + Math.sin(cam.az) * Math.cos(cam.el) * d, y + Math.sin(cam.el) * d, cam.z + Math.cos(cam.az) * Math.cos(cam.el) * d);
    camera.lookAt(cam.x, y, cam.z); renderer.render(scene, camera); placeSigns();
  }
  const zoom = (f) => { turning = 0; to = null; const [low, high] = near ? [near.size * 0.4, near.size * 1.9] : [Math.max(W, H) * 0.25, Math.max(W, H) * 1.8]; cam.d = Math.max(low, Math.min(high, cam.d * f)); dirty = true; };
  const turn = (a, b) => { turning = 0; to = null; cam.az += a; cam.el = Math.max(0.25, Math.min(1.5, cam.el + b)); dirty = true; };
  /** Moves the ground with the finger, as on any map. */
  const pan = (a, b) => {
    turning = 0; to = null;
    const metre = (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo({ x: cam.x, y: up(cam.x, cam.z), z: cam.z })) / Math.max(1, host.clientHeight), side = a * metre, ahead = (b * metre) / Math.max(0.35, Math.sin(cam.el));
    const x = cam.x - side * Math.cos(cam.az) - ahead * Math.sin(cam.az), z = cam.z + side * Math.sin(cam.az) - ahead * Math.cos(cam.az), edge = near ? near.size * 0.48 : 0;
    cam.x = near ? Math.max(near.x - edge, Math.min(near.x + edge, x)) : Math.max(0, Math.min(W, x)); cam.z = near ? Math.max(near.z - edge, Math.min(near.z + edge, z)) : Math.max(0, Math.min(H, z)); dirty = true;
  };
  const ray = new Raycaster(), hits = (e) => { const r = view.getBoundingClientRect(); ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 }, camera); return ray.intersectObject(near ? near.mesh : base)[0]?.point; };
  const fingers = new Map();
  let moved = 0;
  view.onpointerdown = (e) => { fingers.set(e.pointerId, e); try { view.setPointerCapture(e.pointerId); } catch { /* a made-up pointer in a test */ } if (fingers.size === 1) moved = 0; };
  view.onpointermove = (e) => {
    const p = fingers.get(e.pointerId);
    if (!p) return;
    const a = e.clientX - p.clientX, b = e.clientY - p.clientY;
    moved += Math.abs(a) + Math.abs(b) + (fingers.size > 1 ? 9 : 0);
    if (fingers.size === 2) {
      // Two fingers: closer or farther, round, and up or down together
      const o = [...fingers.values()].find((q) => q.pointerId !== e.pointerId), gap = (q) => Math.hypot(q.clientX - o.clientX, q.clientY - o.clientY), angle = (q) => Math.atan2(q.clientY - o.clientY, q.clientX - o.clientX);
      let twist = angle(e) - angle(p); if (Math.abs(twist) > Math.PI) twist -= Math.sign(twist) * 2 * Math.PI;
      zoom(gap(p) / Math.max(1, gap(e))); turn(twist, b * 0.0015);
    } else if (moved > 8) { if (e.pointerType === 'mouse' && (e.buttons & 2 || e.shiftKey || e.ctrlKey)) turn(-a * 0.006, b * 0.005); else pan(a, b); }
    fingers.set(e.pointerId, e);
  };
  view.onpointercancel = (e) => fingers.delete(e.pointerId);
  view.onpointerup = (e) => {
    fingers.delete(e.pointerId);
    if (moved > 8) return;
    const p = hits(e);
    if (p) onTap({ place: frame.toLonLat([p.x * KM, p.z * KM]), x: p.x * KM, y: p.z * KM, close: !!near });
  };
  view.oncontextmenu = (e) => e.preventDefault();
  view.onwheel = (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); };
  view.onkeydown = (e) => { const k = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (k) { turn(...k); e.preventDefault(); } };
  paintLand(); paintWide(); raise(); stand();
  asked = requestAnimationFrame(draw);

  return {
    /** Look closely at a place. Nothing is drawn on it yet. */
    openPlace(place, metres = 0) { Object.assign(shown, { link: null, ring: null, land: null, picks: new Set(), done: false, outlines: [], draft: [], spot: null, marks: [] }); openAt(toKm(place), metres ? Math.max(1.1, Math.min(7, (metres / KM) * 7)) : CLOSE); },
    /** Show one piece of land with the plan's pieces on it. */
    openLand(ring, land) {
      const pts = ring.map(toKm), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), [w, e, n, s] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      Object.assign(shown, { link: null, ring, land, picks: new Set(), done: false, outlines: [], draft: [], spot: null, marks: [] });
      openAt([(w + e) / 2, (n + s) / 2], Math.max(0.7, 2.1 * Math.max(e - w, s - n)));
    },
    show(next) { Object.assign(shown, next, next.picks ? { picks: new Set(next.picks) } : {}); paintClose(); },
    setYears(value) { years = value; plant(); dirty = true; },
    /** Packed rings of the parts neighbors agreed to show, and what the sign beside them says. */
    setShown(packed, words = '') {
      sharedParts = unpack(packed); reckon();
      grownSign?.el.remove(); grownSign = null;
      const first = sharedParts[0];
      if (first && words) grownSign = Object.assign(sign({ text: words, place: frame.toLonLat([0, 1].map((k) => (first.reduce((t, p) => t + p[k], 0) / first.length) * KM)) }, ' grown'), { on: [3] });
      paintWide(grown); paintClose(); },
    /** A person's own parts, each as packed rings. Nobody else sees them here. */
    setOwn(list) { ownParts = list.map(unpack); reckon(); paintWide(grown); },
    /** The layer to look at: 1 the land, 2 the plan, 3 what is growing. */
    setLayer(next) { setLayer(next, 'person'); },
    /** What is around, once it is there (VS6). */
    async setAround(file) {
      const cover = file.cover ? await picture(file.cover.picture).catch(() => null) : null;
      if (gone) return;
      around = file; keptRings = unpack(file.kept?.wild);
      if (cover) {
        const c = canvasOf(cover.width, cover.height).getContext('2d', { willReadFrequently: true }); c.drawImage(cover, 0, 0);
        const from = c.getImageData(0, 0, cover.width, cover.height), tint = canvasOf(cover.width, cover.height), woods = canvasOf(cover.width, cover.height), t = c.createImageData(cover.width, cover.height), w = c.createImageData(cover.width, cover.height);
        // Each kind of ground has its own red in the picture's palette (self-hosted/landscape-around.mjs)
        const kinds = { 62: low ? [122, 138, 88, 150] : [86, 138, 84, 175], 150: [170, 180, 120, 110], 226: [232, 214, 140, 130], 206: [214, 200, 190, 165] };
        for (let i = 0; i < from.data.length; i += 4) { const k = kinds[from.data[i]]; if (k) t.data.set(k, i); if (from.data[i] === 62) w.data.set([31, 116, 68, 205], i); }
        tint.getContext('2d').putImageData(t, 0, 0); woods.getContext('2d').putImageData(w, 0, 0); woodsNow = { tint, woods };
      }
      mainRoads = file.roads ? lineOf(unpack(file.roads.main)) : null;
      veins = (file.water?.streams ?? []).map((s, i) => [lineOf(unpack(s)), [1, 1.6, 3, 5, 8][i]]);
      for (const m of more) m.el.remove();
      const add = (list, kind, on, closer = false) => (list ?? []).filter(inValley).map((n) => Object.assign(sign(n, ` ${kind}`), { on, closer }));
      more = [...add(file.roads?.signs, 'road', [1, 2]), ...add(file.water?.signs?.slice(0, 2), 'water', [1]), ...add(file.kept?.signs, 'kept', [1, 3], true), ...add(file.peaks, 'peak', [1], true), ...add(file.water?.signs?.slice(2), 'water', [1], true)];
      paintLand(); reckon(); paintWide(grown);
    },
    setPlaces(list) { places = list; for (const s of mine) s.el.remove(); mine = list.map((place) => sign({ text: 'Your land', place }, ' mine')); if (!near) paintWide(grown); },
    home() { dropNear(); base.geometry.attributes.position.array.set(level); base.geometry.attributes.position.needsUpdate = true; paintWide(grown); fly(start()); },
    /** Fly over a town without opening one piece of ground. */
    over(place) { const [x, z] = toKm(place); dropNear(); fly({ x: Math.max(0, Math.min(W, x)), z: Math.max(0, Math.min(H, z)), d: Math.max(5, Math.max(W, H) * 0.42), el: 0.7 }); },
    settle() { if (near) fly({ x: near.x, z: near.z, d: 0.74 * near.size, el: 0.52, az: cam.az + 0.25 }); },
    zoom,
    /** For tests: where a place is on the screen. */
    at(place) { const [x, z] = toKm(place), p = base.position.clone().set(x, up(x, z), z).project(camera), r = view.getBoundingClientRect(); return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height]; },
    destroy() { gone = true; cancelAnimationFrame(asked); watcher.disconnect(); dropNear(); base.geometry.dispose(); base.material.dispose(); wt.dispose(); ct.dispose(); cone.dispose(); spire.dispose(); canopy.material.dispose(); canopy.dispose(); for (const s of [...mine, ...towns, ...more, ...(grownSign ? [grownSign] : [])]) s.el.remove(); renderer.dispose(); view.remove(); },
  };
}
