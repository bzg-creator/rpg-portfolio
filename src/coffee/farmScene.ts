import * as THREE from 'three';
import { bananaPlant, bananaTexture, canopyTexture, coffeeBush, coffeeLeafTexture, grassTuft, seeded, shadeTree, weaveTexture, type Bush } from './farmPlants';

const BASE = `${import.meta.env.BASE_URL}coffee/walk/`;

/** Природа вокруг: небо с горизонтом, почва и густота тени. */
export interface FarmLook {
  sky: 'hills' | 'savanna' | 'plain';
  ground: 'soil' | 'litter';
  /** Доля мест в ряду, где вместо кофе стоит тенистое дерево. */
  shade: number;
  /** То же для бананов. */
  banana: number;
}

/** look — куда смотрит начало ряда (доля ширины панорамы), sun — где на снимке солнце. */
const SKIES = {
  hills: { look: 0.8, sun: [0.597, 0.256], power: 3.6, haze: 0x7c8a6c },
  savanna: { look: 0.3, sun: [0.12, 0.24], power: 3.1, haze: 0x979672 },
  plain: { look: 0.62, sun: [0.4, 0.2], power: 2.2, haze: 0x7f7a70 },
} as const;

/** Сколько ягод видно в корзине: дальше она уже полная. */
const HEAP = 180;

const ROW = 2.5;
const STEP = 1.25;
const EYE = 1.62;
const REACH = 2.5;
const SPEED = 2.1;
const BODY = 0.6;
const CLUSTERS = 20;

const hash = (a: number, b: number) => (Math.imul(a ^ 0x5bd1e995, 73856093) ^ Math.imul(b + 0x3c6ef372, 19349663)) >>> 0;
const rise = (x: number, z: number) => Math.sin(x * 0.11 + 1) * 0.22 + Math.sin(z * 0.083) * 0.34 + Math.sin((x + z) * 0.05) * 0.2;

type Kind = 'bush' | 'tree' | 'banana' | 'gap';
interface Plant { key: string; kind: Kind; seed: number; variant: number; pos: THREE.Vector3; matrix: THREE.Matrix4 }
interface Cluster { key: string; pos: THREE.Vector3; ripe: boolean; from: number; size: number }

interface Options {
  look: FarmLook;
  reducedMotion: boolean;
  light: boolean;
  onPick: (total: number, added: number) => void;
  onGreen: () => void;
  onWalk: () => void;
}

/**
 * Прогулка по кофейной плантации от первого лица. Поле бесконечное: ряды строятся вокруг героя,
 * а вид каждого места зависит от его номера, поэтому, вернувшись, вы увидите те же кусты.
 */
export class FarmScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.08, 400);
  /** Корзина и летящие ягоды: отдельный проход, чтобы листья их не закрывали. */
  private hand = new THREE.Scene();
  private handCam = new THREE.PerspectiveCamera(62, 1, 0.05, 10);
  private basket = new THREE.Group();
  private heap!: THREE.InstancedMesh;
  private flying: { mesh: THREE.Mesh; from: THREE.Vector3; t: number; delay: number }[] = [];
  private sky: THREE.Mesh | null = null;
  private sun = new THREE.DirectionalLight(0xffdfae, 3);
  private sunDir = new THREE.Vector3(0.4, 0.8, 0.3);
  private ground!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private bushes: Bush[] = [];
  private near: { leaves: THREE.InstancedMesh; wood: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = [];
  private trees!: { wood: THREE.InstancedMesh; canopy: THREE.InstancedMesh; banana: THREE.InstancedMesh; grass: THREE.InstancedMesh };
  private berries!: THREE.InstancedMesh;
  private plants: Plant[] = [];
  private clusters: Cluster[] = [];
  private picked = new Set<string>();
  private time = { value: 0 };
  private pos = new THREE.Vector3(0, 0, 0);
  private vel = new THREE.Vector3();
  private yaw = 0;
  private pitch = -0.1;
  private bob = 0;
  private keys = new Set<string>();
  private goal: { pos: THREE.Vector3; cluster: Cluster | null; stuck: number } | null = null;
  private drag: { x: number; y: number; moved: number; id: number } | null = null;
  private built = new THREE.Vector3(1e9, 0, 0);
  private total = 0;
  private raf = 0;
  private last = 0;
  private slow = 0;
  private disposed = false;
  private active = true;
  private readonly counts: { near: number; rows: number; deep: number };

  constructor(private canvas: HTMLCanvasElement, private opts: Options) {
    this.counts = opts.light ? { near: 18, rows: 4, deep: 15 } : { near: 30, rows: 6, deep: 23 };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, opts.light ? 1.5 : 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('keydown', this.onKey);
    canvas.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('blur', this.onBlur);
  }

  async load(): Promise<void> {
    const { look } = this.opts;
    const loader = new THREE.TextureLoader();
    const [sky, soil, soilN] = await Promise.all([look.sky, look.ground, `${look.ground}-n`].map((n) => loader.loadAsync(`${BASE}${n}.webp`)));
    if (this.disposed) return;
    sky!.colorSpace = soil!.colorSpace = THREE.SRGBColorSpace;
    for (const t of [soil!, soilN!]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    this.addSky(sky!);
    this.addGround(soil!, soilN!);
    this.addPlants();
    this.addBasket();
    this.resize();
    this.pos.set(0, rise(0, 0), 0);
    this.rebuild();
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    if (this.disposed) return;
    if (!this.active) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private addSky(map: THREE.Texture): void {
    const s = SKIES[this.opts.look.sky];
    // снимок обрезан чуть ниже горизонта: 56% высоты полной панорамы
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(180, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.56),
      new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
    );
    const at = (u: number, v: number) => new THREE.Vector3(-Math.cos(u * 2 * Math.PI) * Math.sin(v * Math.PI), Math.cos(v * Math.PI), Math.sin(u * 2 * Math.PI) * Math.sin(v * Math.PI));
    const front = at(s.look, 0.5);
    dome.rotation.y = Math.atan2(0, -1) - Math.atan2(front.x, front.z);
    dome.renderOrder = -1;
    this.sky = dome;
    this.scene.add(dome);
    this.sunDir = at(s.sun[0], s.sun[1]).applyAxisAngle(new THREE.Vector3(0, 1, 0), dome.rotation.y);
    this.scene.fog = new THREE.Fog(s.haze, 14, 78);

    // отражения и мягкий свет: то же небо сверху, тёплая земля снизу
    const room = new THREE.Scene();
    const copy = dome.clone();
    room.add(copy, new THREE.Mesh(new THREE.SphereGeometry(170, 32, 16, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), new THREE.MeshBasicMaterial({ color: 0x4a4a2c, side: THREE.BackSide })));
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(room, 0, 0.1, 400).texture;
    pmrem.dispose();
    this.scene.environment = this.hand.environment = env;
    this.scene.environmentIntensity = 0.85;

    this.sun.intensity = s.power;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.opts.light ? 1024 : 2048);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -11;
    c.right = c.top = 11;
    c.near = 1;
    c.far = 50;
    this.sun.shadow.bias = -0.0014;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    const lamp = new THREE.DirectionalLight(0xffecd0, 2.4);
    lamp.position.set(-0.4, 1, 0.5);
    this.hand.add(lamp);
  }

  private addGround(map: THREE.Texture, normalMap: THREE.Texture): void {
    const material = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.96, normalScale: new THREE.Vector2(1.2, 1.2) });
    material.onBeforeCompile = (s) => {
      // повтор текстуры прячем: второй слой в другом масштабе и тёмная земля под кустами
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace(
        '#include <map_fragment>',
        `vec4 near = texture2D(map, vMapUv);
        vec4 wide = texture2D(map, vMapUv * 0.23 + 0.37);
        diffuseColor.rgb *= mix(near.rgb, wide.rgb, 0.38) * (0.8 + 0.5 * texture2D(map, vMapUv * 0.041).g);
        float row = abs(fract(vAt.x / ${ROW.toFixed(2)}) - 0.5) * 2.0;
        diffuseColor.rgb *= mix(vec3(0.62, 0.66, 0.5), vec3(1.08), smoothstep(0.25, 0.8, row));`,
      );
    };
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(130, 130, 72, 72).rotateX(-Math.PI / 2), material);
    this.ground.receiveShadow = true;
    this.ground.frustumCulled = false;
    this.scene.add(this.ground);
  }

  /** Лёгкий ветер: верх растения качается сильнее. */
  private sway(m: THREE.Material, height: number, power: number): void {
    if (this.opts.reducedMotion) return;
    m.onBeforeCompile = (s) => {
      s.uniforms.wind = this.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 spot = instanceMatrix[3];
        float bend = pow(clamp(position.y / ${height.toFixed(1)}, 0.0, 1.4), 1.6) * ${power.toFixed(3)};
        transformed.x += (sin(wind * 1.1 + spot.x * 0.6 + spot.z * 0.4) + 0.4 * sin(wind * 2.9 + position.z * 5.0 + spot.x)) * bend;
        transformed.z += (cos(wind * 0.9 + spot.z * 0.5) + 0.4 * sin(wind * 3.3 + position.x * 6.0)) * bend;
        transformed.y += sin(wind * 3.7 + position.x * 9.0 + position.z * 7.0 + spot.z) * bend * 0.35;`,
      );
    };
  }

  private instanced(g: THREE.BufferGeometry, m: THREE.Material, n: number, cast = false): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(g, m, n);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  private addPlants(): void {
    const leaf = new THREE.MeshStandardMaterial({ map: coffeeLeafTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.4 });
    // лист просвечивает: добавляем немного света изнутри
    leaf.emissive.set(0x7a7a1c);
    leaf.emissiveMap = leaf.map;
    leaf.emissiveIntensity = 0.26;
    const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    this.sway(leaf, 2, 0.022);
    const places = (this.counts.rows * 2 + 2) * (this.counts.deep * 2 + 1);
    this.bushes = [coffeeBush(21), coffeeBush(58)];
    this.near = this.bushes.map((b) => ({
      leaves: this.instanced(b.leaves, leaf, this.counts.near, true),
      wood: this.instanced(b.wood, bark, this.counts.near, true),
      far: this.instanced(b.far, leaf, places),
    }));
    const crown = new THREE.MeshStandardMaterial({ map: canopyTexture(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.7 });
    crown.emissive.set(0x86801e);
    crown.emissiveMap = crown.map;
    crown.emissiveIntensity = 0.3;
    this.sway(crown, 6, 0.05);
    const palm = new THREE.MeshStandardMaterial({ map: bananaTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.5 });
    this.sway(palm, 4, 0.05);
    const blades = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
    this.sway(blades, 0.4, 0.02);
    const tree = shadeTree();
    this.trees = {
      wood: this.instanced(tree.wood, bark, 160, true),
      canopy: this.instanced(tree.canopy, crown, 160, true),
      banana: this.instanced(bananaPlant(), palm, 160, true),
      grass: this.instanced(grassTuft(), blades, places * 2),
    };
    // тень листвы тоже дырявая
    this.trees.canopy.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: crown.map, alphaTest: 0.5 });
    const skin = new THREE.MeshPhysicalMaterial({ roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    this.berries = this.instanced(new THREE.SphereGeometry(1, 12, 8), skin, this.counts.near * CLUSTERS * 9);
    this.berries.setColorAt(0, new THREE.Color());
  }

  private addBasket(): void {
    const weave = new THREE.MeshStandardMaterial({ map: weaveTexture(), roughness: 0.85, side: THREE.DoubleSide });
    const profile = [[0.001, -0.1], [0.095, -0.1], [0.118, -0.05], [0.13, 0], [0.134, 0.03]].map(([x, y]) => new THREE.Vector2(x, y));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.134, 0.009, 10, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a5a2c, roughness: 0.8 }));
    rim.position.y = 0.03;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.134, 0.007, 8, 40, Math.PI), rim.material);
    handle.position.y = 0.03;
    handle.rotation.y = 0.5;
    this.basket.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 48), weave), rim, handle);
    this.heap = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), this.berries.material as THREE.Material, HEAP);
    this.heap.count = 0;
    this.heap.frustumCulled = false;
    this.basket.add(this.heap);
    this.basket.rotation.x = 0.34;
    this.basket.scale.setScalar(0.84);
    this.hand.add(this.basket);
  }

  private plantAt(i: number, j: number): Plant {
    const seed = hash(i, j);
    const r = seeded(seed);
    const dice = r();
    const { shade, banana } = this.opts.look;
    // у входа всегда кусты: с них начинается сбор
    const start = Math.abs(j) < 4 && (i === 0 || i === -1);
    const kind: Kind = start ? 'bush' : dice < shade ? 'tree' : dice < shade + banana ? 'banana' : dice > 0.95 ? 'gap' : 'bush';
    const x = (i + 0.5) * ROW + (r() - 0.5) * 0.16;
    const z = j * STEP + (r() - 0.5) * 0.2;
    const pos = new THREE.Vector3(x, rise(x, z), z);
    const size = kind === 'bush' ? 0.86 + r() * 0.26 : 0.85 + r() * 0.4;
    const matrix = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2), new THREE.Vector3(size, size, size));
    return { key: `${i},${j}`, kind, seed, variant: r() < 0.5 ? 0 : 1, pos, matrix };
  }

  /** Расставляет растения вокруг героя: ближние подробные, дальние простые. */
  private rebuild(): void {
    this.built.copy(this.pos);
    const ci = Math.round(this.pos.x / ROW);
    const cj = Math.round(this.pos.z / STEP);
    this.plants = [];
    for (let i = ci - this.counts.rows - 1; i <= ci + this.counts.rows; i++)
      for (let j = cj - this.counts.deep; j <= cj + this.counts.deep; j++) this.plants.push(this.plantAt(i, j));
    const dist = (p: Plant) => (p.pos.x - this.pos.x) ** 2 + (p.pos.z - this.pos.z) ** 2;
    this.plants.sort((a, b) => dist(a) - dist(b));

    const put = (mesh: THREE.InstancedMesh, m: THREE.Matrix4) => mesh.count < mesh.instanceMatrix.count && mesh.setMatrixAt(mesh.count++, m);
    const meshes = [...this.near.flatMap((n) => [n.leaves, n.wood, n.far]), ...Object.values(this.trees), this.berries];
    for (const m of meshes) m.count = 0;
    this.clusters = [];
    let close = 0;
    const tuft = new THREE.Matrix4();
    for (const p of this.plants) {
      if (p.kind === 'bush') {
        const n = this.near[p.variant]!;
        if (close < this.counts.near) {
          close++;
          put(n.leaves, p.matrix);
          put(n.wood, p.matrix);
          this.hang(p);
        } else put(n.far, p.matrix);
      } else if (p.kind === 'tree') {
        put(this.trees.wood, p.matrix);
        put(this.trees.canopy, p.matrix);
      } else if (p.kind === 'banana') put(this.trees.banana, p.matrix);
      const r = seeded(p.seed + 7);
      for (let k = 0; k < 2; k++) {
        const x = p.pos.x + (r() - 0.5) * 1.3;
        const z = p.pos.z + (r() - 0.5) * STEP;
        const s = 0.45 + r() * 0.75;
        put(this.trees.grass, tuft.makeRotationY(r() * 6.3).scale(new THREE.Vector3(s, s, s)).setPosition(x, rise(x, z), z));
      }
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    this.berries.instanceColor!.needsUpdate = true;

    // земля едет за героем шагами своей сетки, рисунок остаётся на месте
    const cell = 130 / 72;
    const gx = Math.round(this.pos.x / cell) * cell;
    const gz = Math.round(this.pos.z / cell) * cell;
    const at = this.ground.geometry.getAttribute('position');
    const uv = this.ground.geometry.getAttribute('uv');
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i) + gx;
      const z = at.getZ(i) + gz;
      at.setY(i, rise(x, z));
      uv.setXY(i, x / 1.9, -z / 1.9);
    }
    at.needsUpdate = uv.needsUpdate = true;
    this.ground.geometry.computeVertexNormals();
    this.ground.position.set(gx, 0, gz);
    this.sun.target.position.copy(this.pos);
    this.sun.position.copy(this.pos).addScaledVector(this.sunDir, 25);
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Ягоды одного куста: кисти на узлах веток, часть ещё зелёная. */
  private hang(p: Plant): void {
    const nodes = this.bushes[p.variant]!.nodes;
    const r = seeded(p.seed + 1);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const color = new THREE.Color();
    const used = new Set<number>();
    for (let c = 0; c < CLUSTERS; c++) {
      const n = Math.floor(r() * nodes.length);
      const ripe = r() < 0.62;
      const size = 6 + Math.floor(r() * 4);
      const key = `${p.key}:${c}`;
      const pos = nodes[n]!.clone().applyMatrix4(p.matrix);
      const skip = used.has(n) || this.picked.has(key);
      used.add(n);
      const from = this.berries.count;
      for (let k = 0; k < size; k++) {
        const a = (k / size) * Math.PI * 4 + r();
        const s = 0.0108 + r() * 0.0024;
        const at = new THREE.Vector3(Math.cos(a) * 0.02, (k % 3) * 0.014 - 0.01, Math.sin(a) * 0.02).add(pos);
        if (ripe) color.setHSL(0.985 + r() * 0.03, 0.88, 0.17 + r() * 0.13);
        else color.setHSL(0.2 + r() * 0.06, 0.5, 0.2 + r() * 0.1);
        if (skip) continue;
        this.berries.setColorAt(this.berries.count, color);
        this.berries.setMatrixAt(this.berries.count++, m.compose(at, q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), r()), new THREE.Vector3(s, s * 1.2, s)));
      }
      if (!skip) this.clusters.push({ key, pos, ripe, from, size });
    }
  }

  /** Пока открыта панорама, плантация стоит. */
  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    this.keys.clear();
    cancelAnimationFrame(this.raf);
    if (!on || !this.sky) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    for (const c of [this.camera, this.handCam]) {
      c.aspect = w / h;
      c.fov = w < h ? 72 : 62;
      c.updateProjectionMatrix();
    }
    // корзина в правом нижнем углу на любом экране
    const half = Math.tan((this.handCam.fov * Math.PI) / 360) * 0.72;
    const right = half * (w / h);
    this.basket.position.set(Math.max(0, right - (w < h ? 0.13 : 0.2)), -half + 0.085, -0.72);
  }

  /** Повернуть голову, рад. */
  private turn(dx: number, dy: number): void {
    this.yaw += dx;
    this.pitch = Math.max(-1.25, Math.min(1.1, this.pitch + dy));
  }

  private screen(p: THREE.Vector3): { x: number; y: number; ahead: boolean } {
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight, ahead: v.z < 1 };
  }

  private eye(): THREE.Vector3 {
    return this.camera.position;
  }

  private clusterAt(x: number, y: number, touch: boolean): Cluster | null {
    let best: Cluster | null = null;
    let score = Infinity;
    for (const c of this.clusters) {
      const d = c.pos.distanceTo(this.eye());
      if (d > 7) continue;
      const s = this.screen(c.pos);
      if (!s.ahead) continue;
      const off = Math.hypot(s.x - x, s.y - y);
      const radius = Math.max(touch ? 30 : 18, (this.canvas.clientHeight * 0.045) / d);
      if (off < radius && off + d * 6 < score) [best, score] = [c, off + d * 6];
    }
    return best;
  }

  /** Сорвать кисть. Зелёную оставляем дозревать. */
  private pick(c: Cluster): void {
    if (!c.ripe) return this.opts.onGreen();
    this.picked.add(c.key);
    this.clusters = this.clusters.filter((o) => o !== c);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.camera.updateMatrixWorld();
    const start = c.pos.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let k = 0; k < c.size; k++) {
      this.berries.getMatrixAt(c.from + k, m);
      this.berries.getColorAt(c.from + k, color);
      this.berries.setMatrixAt(c.from + k, zero);
      if (this.opts.reducedMotion) continue;
      const skin = (this.berries.material as THREE.MeshPhysicalMaterial).clone();
      skin.color.copy(color);
      const mesh = new THREE.Mesh(this.berries.geometry, skin);
      mesh.scale.setScalar(0.011);
      mesh.visible = false;
      this.hand.add(mesh);
      this.flying.push({ mesh, from: start.clone().add(new THREE.Vector3((k % 3) * 0.02 - 0.02, (k % 2) * 0.02, 0)), t: 0, delay: k * 45 });
    }
    this.berries.instanceMatrix.needsUpdate = true;
    this.total += c.size;
    if (this.opts.reducedMotion) this.fill(this.total);
    this.opts.onPick(this.total, c.size);
  }

  /** Горка ягод в корзине. */
  private fill(n: number): void {
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    const shown = Math.min(n, HEAP);
    for (let i = this.heap.count; i < shown; i++) {
      const r = seeded(i + 900);
      const layer = Math.min(1, i / 96);
      const wide = 0.088 + layer * 0.028;
      const d = Math.sqrt(r()) * wide;
      const a = r() * Math.PI * 2;
      const y = -0.086 + layer * 0.115 + (1 - d / wide) * 0.022 * layer + r() * 0.008;
      const s = 0.0125 + r() * 0.0025;
      m.compose(new THREE.Vector3(Math.cos(a) * d, y, Math.sin(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, 0)), new THREE.Vector3(s, s * 1.18, s));
      this.heap.setMatrixAt(i, m);
      this.heap.setColorAt(i, color.setHSL(0.985 + r() * 0.03, 0.88, 0.17 + r() * 0.13));
    }
    this.heap.count = shown;
    this.heap.instanceMatrix.needsUpdate = true;
    if (this.heap.instanceColor) this.heap.instanceColor.needsUpdate = true;
  }

  /** Ближайшая спелая кисть перед глазами: клавиши E и пробел, кнопка на экране. */
  pickNearest(): boolean {
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const list = this.clusters
      .filter((c) => c.ripe)
      .map((c) => ({ c, d: c.pos.distanceTo(this.eye()), front: c.pos.clone().sub(this.eye()).normalize().dot(dir) }))
      .filter((o) => o.front > 0.35)
      .sort((a, b) => a.d - a.front - (b.d - b.front));
    const best = list[0];
    if (!best) return false;
    if (best.d <= REACH) this.pick(best.c);
    else this.go(best.c.pos, best.c);
    return true;
  }

  private go(to: THREE.Vector3, cluster: Cluster | null): void {
    this.goal = { pos: to.clone(), cluster, stuck: 0 };
    this.opts.onWalk();
  }

  private onDown = (e: PointerEvent): void => {
    if (e.button) return;
    this.canvas.focus({ preventScroll: true });
    this.drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
    this.canvas.setPointerCapture(e.pointerId);
  };
  private onMove = (e: PointerEvent): void => {
    const box = this.canvas.getBoundingClientRect();
    if (!this.drag) {
      if (e.pointerType !== 'touch') this.canvas.style.cursor = this.clusterAt(e.clientX - box.left, e.clientY - box.top, false) ? 'pointer' : '';
      return;
    }
    if (e.pointerId !== this.drag.id) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    if (this.drag.moved < 6) return;
    const k = (this.camera.fov * Math.PI) / 180 / box.height;
    this.turn(dx * k, dy * k);
  };
  private onUp = (e: PointerEvent): void => {
    const tap = this.drag && this.drag.moved < 6;
    this.drag = null;
    if (!tap) return;
    const box = this.canvas.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    const c = this.clusterAt(x, y, e.pointerType === 'touch');
    if (c) {
      if (c.pos.distanceTo(this.eye()) <= REACH || !c.ripe) this.pick(c);
      else this.go(c.pos, c);
      return;
    }
    // шаг к точке на земле; выше горизонта просто идём вперёд
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / box.width) * 2 - 1, 1 - (y / box.height) * 2), this.camera);
    const { origin, direction } = ray.ray;
    const far = direction.y < -0.02 ? Math.min(9, (origin.y - this.pos.y) / -direction.y) : 6;
    const flat = new THREE.Vector3(direction.x, 0, direction.z).normalize();
    this.go(this.pos.clone().addScaledVector(flat, far), null);
  };
  private onCancel = (): void => {
    this.drag = null;
  };
  private onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) this.pickNearest();
      return;
    }
    if (!/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(e.code)) return;
    e.preventDefault();
    if (!this.keys.size) this.opts.onWalk();
    this.keys.add(e.code);
    this.goal = null;
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };
  private onBlur = (): void => {
    this.keys.clear();
  };

  private move(dt: number): void {
    const s = dt / 1000;
    const on = (a: string, b?: string) => (this.keys.has(a) || (b && this.keys.has(b)) ? 1 : 0);
    this.turn((on('ArrowLeft') - on('ArrowRight')) * 1.7 * s, 0);
    const want = new THREE.Vector3(on('KeyD') - on('KeyA'), 0, on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp'));
    if (want.lengthSq()) want.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiplyScalar(SPEED);
    else if (this.goal) {
      const to = this.goal.pos.clone().sub(this.pos).setY(0);
      const { cluster } = this.goal;
      const there = cluster ? cluster.pos.distanceTo(this.eye()) < REACH * 0.8 : to.length() < 0.12;
      if (there || this.goal.stuck > 450) {
        this.goal = null;
        if (cluster && cluster.pos.distanceTo(this.eye()) <= REACH + 0.6 && this.clusters.includes(cluster)) this.pick(cluster);
      } else want.copy(to.normalize().multiplyScalar(SPEED * Math.min(1, 0.35 + this.goal.pos.distanceTo(this.pos))));
    }
    this.vel.lerp(want, 1 - Math.exp(-dt / 110));
    if (this.vel.length() < 0.01) this.vel.set(0, 0, 0);
    const before = this.pos.clone();
    this.pos.addScaledVector(this.vel, s);
    for (const p of this.plants) {
      if (p.kind === 'gap') continue;
      const dx = this.pos.x - p.pos.x;
      const dz = this.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      const body = p.kind === 'bush' ? BODY + 0.12 : 0.45;
      if (d < body && d > 0.001) {
        this.pos.x += (dx / d) * (body - d);
        this.pos.z += (dz / d) * (body - d);
      }
      if (Math.abs(p.pos.x - before.x) > ROW * 2 || Math.abs(p.pos.z - before.z) > 4) break;
    }
    const gone = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    if (this.goal) this.goal.stuck = gone < SPEED * s * 0.25 ? this.goal.stuck + dt : 0;
    this.pos.y = rise(this.pos.x, this.pos.z);
    this.bob += gone * 4.4;
    if (Math.hypot(this.pos.x - this.built.x, this.pos.z - this.built.z) > 0.9) this.rebuild();
  }

  private aim(): void {
    const step = this.opts.reducedMotion ? 0 : Math.min(1, this.vel.length() / SPEED);
    this.camera.position.set(this.pos.x, this.pos.y + EYE + Math.sin(this.bob) * 0.022 * step, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, Math.sin(this.bob / 2) * 0.004 * step, 'YXZ');
    this.camera.updateMatrixWorld();
    this.basket.rotation.z = Math.sin(this.bob / 2) * 0.03 * step;
    this.sky?.position.copy(this.camera.position);
  }

  private frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = now - this.last;
    const dt = Math.min(60, raw);
    this.last = now;
    this.time.value += dt / 1000;
    // слабая видеокарта: сначала снижаем чёткость
    this.slow = raw > 30 && raw < 2000 ? this.slow + Math.min(15, raw / 30) : Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.renderer.getPixelRatio() > 0.8) {
      this.slow = 0;
      this.renderer.setPixelRatio(Math.max(0.75, this.renderer.getPixelRatio() * 0.8));
      this.resize();
    }
    this.move(dt);
    this.aim();
    if (this.flying.length) {
      const mouth = this.basket.position.clone().add(new THREE.Vector3(0, 0.03, 0));
      for (const f of this.flying) {
        f.t += dt;
        const t = Math.max(0, Math.min(1, (f.t - f.delay) / 520));
        f.mesh.visible = t > 0;
        const k = t * t * (3 - 2 * t);
        f.mesh.position.lerpVectors(f.from, mouth, k);
        f.mesh.position.y += Math.sin(Math.PI * k) * 0.12;
        if (t === 1) {
          this.hand.remove(f.mesh);
          (f.mesh.material as THREE.Material).dispose();
          this.fill(Math.min(this.total, this.heap.count + 1));
        }
      }
      this.flying = this.flying.filter((f) => f.t - f.delay < 520);
      if (!this.flying.length) this.fill(this.total);
    }
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth();
    this.renderer.render(this.hand, this.handCam);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const s of [this.scene, this.hand]) {
      s.environment?.dispose();
      s.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const mat of [m.material].flat()) {
          const t = mat as THREE.MeshStandardMaterial | undefined;
          t?.map?.dispose();
          t?.normalMap?.dispose();
          mat?.dispose();
        }
      });
    }
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
  }
}
