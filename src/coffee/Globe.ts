import * as THREE from 'three';
import borders from './borders.json';
import { ORIGINS, SHOPS, type Lot } from './origins';

const BASE = `${import.meta.env.BASE_URL}coffee/`;
const DEG = Math.PI / 180;
/** Перелёт к стране, мс. */
const FLY_MS = 1300;
const TROPIC = 23.44;
const SMALL = new Set(['rwanda', 'guatemala', 'salvador', 'honduras', 'nicaragua', 'costa-rica', 'burundi', 'panama', 'jamaica', 'hawaii', 'galapagos', 'st-helena', 'canary', 'reunion']);

const point = (lat: number, lon: number, r = 1) => {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
};
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export interface GlobeLabel {
  id: string;
  x: number;
  y: number;
  /** 0 — на обратной стороне, 1 — перед зрителем. */
  shown: number;
}

interface Options {
  reducedMotion: boolean;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
  onLabels: (labels: GlobeLabel[]) => void;
}

/**
 * Глобус с кофейными странами. Снимок Земли — NASA Blue Marble, границы — Natural Earth.
 * Страны рисуются на canvas поверх снимка: красный канал — все страны с кофе, зелёный — выбранная, синий — под курсором.
 */
export class Globe {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  private earth = new THREE.Group();
  private clouds!: THREE.Mesh;
  private pins = new Map<string, THREE.Object3D>();
  private map = document.createElement('canvas');
  private mapTex: THREE.CanvasTexture;
  private uniforms = {
    land: { value: null as THREE.Texture | null },
    mark: { value: 0 },
    tropic: { value: Math.sin(TROPIC * DEG) },
  };
  private outline: THREE.LineSegments | null = null;
  private route: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial> | null = null;
  private routeStart = 0;
  private selected: string | null = null;
  private hovered: string | null = null;
  private spot = { lat: 6, lon: 20 };
  private zoom = 1;
  private fly: { t: number; ms: number; from: { lat: number; lon: number; zoom: number }; to: { lat: number; lon: number; zoom: number } } | null = null;
  private drag: { x: number; y: number; moved: number; id: number } | null = null;
  private spin = { lat: 0, lon: 0 };
  private touched = false;
  private raf = 0;
  private last = 0;
  private visible = true;
  private size = { w: 1, h: 1 };
  private shift = { x: 0, y: 0, fit: 1 };
  private disposed = false;

  constructor(private canvas: HTMLCanvasElement, private opts: Options) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.map.width = 4096;
    this.map.height = 2048;
    this.mapTex = new THREE.CanvasTexture(this.map);
    this.mapTex.anisotropy = 8;
    this.scene.add(this.earth);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('pointerleave', this.onLeave);
  }

  async load(): Promise<void> {
    const loader = new THREE.TextureLoader();
    const [day, relief, clouds] = await Promise.all(['earth', 'relief', 'clouds'].map((n) => loader.loadAsync(`${BASE}${n}.webp`)));
    if (this.disposed) return;
    day!.colorSpace = THREE.SRGBColorSpace;
    for (const t of [day!, relief!, clouds!]) t.anisotropy = 8;
    this.paint();
    this.uniforms.land.value = this.mapTex;

    const surface = new THREE.MeshStandardMaterial({ map: day, bumpMap: relief, bumpScale: 5, roughness: 0.82, metalness: 0 });
    surface.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLat = normalize(position).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D land;\nuniform float mark;\nuniform float tropic;\nvarying float vLat;')
        .replace(
          '#include <map_fragment>',
          /* glsl */ `#include <map_fragment>
          vec3 coffee = texture2D(land, vMapUv).rgb;
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          float sea = smoothstep(0.0, 0.05, diffuseColor.b - diffuseColor.r) * smoothstep(0.34, 0.16, lum);
          // тёплая печать: суша к песку и зелени, океан к глубокому сине-зелёному
          vec3 warm = mix(diffuseColor.rgb * vec3(1.5, 1.28, 0.98), vec3(lum) * vec3(1.5, 1.22, 0.86), 0.28);
          vec3 water = vec3(0.012, 0.040, 0.058) + diffuseColor.rgb * vec3(0.35, 0.62, 0.62);
          diffuseColor.rgb = mix(min(warm, vec3(0.78, 0.74, 0.68)), water, sea);
          // кофейный пояс между тропиками чуть светлее остальной Земли
          float belt = smoothstep(tropic + 0.035, tropic - 0.035, abs(vLat));
          diffuseColor.rgb *= mix(0.66, 1.12, belt);
          vec3 gold = vec3(0.95, 0.50, 0.14);
          diffuseColor.rgb = mix(diffuseColor.rgb, gold * (0.28 + lum * 1.7), coffee.r * 0.42 + coffee.b * 0.22 + coffee.g * mark * 0.3);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gold * (coffee.r * 0.035 + coffee.b * 0.07 + coffee.g * mark * 0.17);',
        );
    };
    this.earth.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), surface));

    this.clouds = new THREE.Mesh(
      new THREE.SphereGeometry(1.012, 96, 64),
      new THREE.MeshLambertMaterial({ color: 0xfff3e2, alphaMap: clouds, transparent: true, opacity: 0.32, depthWrite: false }),
    );
    this.earth.add(this.clouds);

    // тонкая атмосфера по краю диска
    this.scene.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(1.045, 96, 64),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position,1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }',
          fragmentShader:
            'varying vec3 vN; varying vec3 vP; void main(){ float d = max(dot(normalize(vN), normalize(vP)), 0.0); float lit = 0.25 + 0.75 * smoothstep(-0.5, 0.8, dot(-vN, normalize(vec3(0.6,-0.5,-0.4)))); gl_FragColor = vec4(vec3(0.62,0.74,0.95) * lit, 1.0) * pow(d * 3.0, 2.0) * 0.55; }',
        }),
      ),
    );

    this.addTropics();
    this.addPins();
    const sun = new THREE.DirectionalLight(0xffe2bd, 3.4);
    sun.position.set(-2.4, 1.8, 2.6);
    const rim = new THREE.DirectionalLight(0x6f8fd0, 0.9);
    rim.position.set(3, -0.6, -1);
    this.scene.add(sun, rim, new THREE.HemisphereLight(0xc9d2e6, 0x2c1c12, 0.75));
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    if (this.disposed) return;
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private addTropics(): void {
    const material = new THREE.LineDashedMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.42, dashSize: 0.014, gapSize: 0.014 });
    for (const lat of [TROPIC, -TROPIC]) {
      const pts = Array.from({ length: 361 }, (_, i) => point(lat, i - 180, 1.004));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), material);
      line.computeLineDistances();
      this.earth.add(line);
    }
  }

  private addPins(): void {
    const dot = new THREE.SphereGeometry(0.0095, 20, 14);
    const ring = new THREE.RingGeometry(0.0155, 0.0185, 40);
    for (const origin of ORIGINS) {
      const { lat, lon } = origin.lots[0]!;
      const pin = new THREE.Group();
      const core = new THREE.Mesh(dot, new THREE.MeshBasicMaterial({ color: 0xffe9c4, toneMapped: false }));
      const halo = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }));
      pin.add(core, halo);
      pin.position.copy(point(lat, lon, 1.008));
      pin.lookAt(pin.position.clone().multiplyScalar(2));
      this.pins.set(origin.id, pin);
      this.earth.add(pin);
    }
  }

  /** Страны на развёртке. Перерисовывается только при смене выбора. */
  private paint(): void {
    const c = this.map.getContext('2d')!;
    const { width: w, height: h } = this.map;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const draw = (id: string, color: string) => {
      c.fillStyle = color;
      c.beginPath();
      for (const ring of (borders as unknown as Record<string, [number, number][][]>)[id] ?? []) {
        ring.forEach(([lon, lat], i) => c[i ? 'lineTo' : 'moveTo'](((lon + 180) / 360) * w, ((90 - lat) / 180) * h));
        c.closePath();
      }
      c.fill();
    };
    for (const o of ORIGINS) draw(o.id, '#f00');
    if (this.selected) draw(this.selected, '#0f0');
    if (this.hovered && this.hovered !== this.selected) draw(this.hovered, '#00f');
    this.mapTex.needsUpdate = true;
  }

  private drawOutline(id: string | null): void {
    if (this.outline) {
      this.earth.remove(this.outline);
      this.outline.geometry.dispose();
      (this.outline.material as THREE.Material).dispose();
      this.outline = null;
    }
    if (!id) return;
    const pts: THREE.Vector3[] = [];
    for (const ring of (borders as unknown as Record<string, [number, number][][]>)[id] ?? [])
      for (let i = 0; i + 1 < ring.length; i++) pts.push(point(ring[i]![1], ring[i]![0], 1.0045), point(ring[i + 1]![1], ring[i + 1]![0], 1.0045));
    this.outline = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.95, toneMapped: false }),
    );
    this.earth.add(this.outline);
  }

  /** Дуга от фермы к городу, где зерно обжарили. */
  private drawRoute(lot: Lot | null): void {
    if (this.route) {
      this.earth.remove(this.route);
      this.route.geometry.dispose();
      this.route.material.dispose();
      this.route = null;
    }
    if (!lot) return;
    const a = point(lot.lat, lot.lon);
    const shop = SHOPS[lot.shop];
    const b = point(shop.lat, shop.lon);
    const angle = a.angleTo(b);
    // ферма продаёт сама: везти некуда
    if (angle < 0.02) return;
    const lift = Math.min(0.2, 0.05 + angle * 0.09);
    const pts = Array.from({ length: 65 }, (_, i) => {
      const t = i / 64;
      return a.clone().multiplyScalar(Math.sin((1 - t) * angle)).add(b.clone().multiplyScalar(Math.sin(t * angle)))
        .divideScalar(Math.sin(angle)).multiplyScalar(1.006 + lift * 4 * t * (1 - t));
    });
    this.route = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 128, 0.0024, 6),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { grown: { value: 0 }, time: { value: 0 } },
        vertexShader: 'varying float vT; void main(){ vT = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader:
          'uniform float grown; uniform float time; varying float vT; void main(){ if (vT > grown) discard; float p = smoothstep(0.10, 0.0, abs(vT - fract(time))) * step(0.999, grown); gl_FragColor = vec4(mix(vec3(1.0,0.66,0.30), vec3(1.0,0.95,0.82), p), 0.75 + p * 0.25); }',
      }),
    );
    this.earth.add(this.route);
    this.routeStart = performance.now();
  }

  /** Показать страну и лот. null — вся Земля. */
  select(id: string | null, lot: Lot | null): void {
    const changed = id !== this.selected;
    this.selected = id;
    if (changed) {
      this.paint();
      this.drawOutline(id);
      this.uniforms.mark.value = 0;
    }
    this.drawRoute(lot);
    const pin = id ? this.pins.get(id) : null;
    if (pin && lot) {
      pin.position.copy(point(lot.lat, lot.lon, 1.008));
      pin.lookAt(this.earth.localToWorld(pin.position.clone().multiplyScalar(2)));
    }
    if (!lot) return;
    this.touched = true;
    this.spin = { lat: 0, lon: 0 };
    // смещаем взгляд к маршруту, чтобы дуга не уходила сразу за край
    const east = SHOPS[lot.shop].lon - lot.lon;
    // мелкие страны и острова: подлетаем ближе, чтобы метки разошлись
    const small = SMALL.has(id!);
    const to = { lat: lot.lat + (small ? 3 : 7), lon: lot.lon + (small ? 5 : Math.min(16, east * 0.12)), zoom: small ? 2.3 : 1.2 };
    let dLon = (to.lon - this.spot.lon) % 360;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    to.lon = this.spot.lon + dLon;
    if (this.opts.reducedMotion) {
      this.spot = { lat: to.lat, lon: to.lon };
      this.zoom = to.zoom;
      this.uniforms.mark.value = 1;
    } else this.fly = { t: 0, ms: FLY_MS, from: { ...this.spot, zoom: this.zoom }, to };
  }

  /** Нырнуть к ферме: шар быстро растёт, поверх открывается сама поездка. */
  dive(lot: Lot, ms: number): void {
    const lon = lot.lon + Math.round((this.spot.lon - lot.lon) / 360) * 360;
    this.spin = { lat: 0, lon: 0 };
    this.fly = { t: 0, ms, from: { ...this.spot, zoom: this.zoom }, to: { lat: lot.lat, lon, zoom: 7 } };
  }

  /** Куда поставить центр шара: доли размера холста, и доля меньшей стороны на диаметр. */
  place(x: number, y: number, fit: number): void {
    this.shift = { x, y, fit };
    this.resize();
  }

  resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setVisible(on: boolean): void {
    if (on === this.visible) return;
    this.visible = on;
    if (on && this.clouds) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    } else cancelAnimationFrame(this.raf);
  }

  private frame = (now: number): void => {
    if (this.disposed || !this.visible) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(50, now - this.last);
    this.last = now;
    if (this.fly) {
      this.fly.t = Math.min(1, this.fly.t + dt / this.fly.ms);
      const k = ease(this.fly.t);
      const { from, to } = this.fly;
      this.spot = { lat: from.lat + (to.lat - from.lat) * k, lon: from.lon + (to.lon - from.lon) * k };
      // на середине пути чуть отъезжаем
      this.zoom = from.zoom + (to.zoom - from.zoom) * k - Math.sin(Math.PI * k) * 0.16 * Math.min(1, (Math.abs(to.lon - from.lon) + Math.abs(to.lat - from.lat)) / 40);
      if (this.fly.t === 1) this.fly = null;
    } else if (!this.drag) {
      this.spot.lon += this.spin.lon * dt;
      this.spot.lat = Math.max(-65, Math.min(65, this.spot.lat + this.spin.lat * dt));
      const slow = Math.exp(-dt / 320);
      this.spin.lat *= slow;
      this.spin.lon *= slow;
      if (!this.touched && !this.opts.reducedMotion) this.spot.lon -= dt * 0.0035;
    }
    this.uniforms.mark.value += (1 - this.uniforms.mark.value) * (1 - Math.exp(-dt / 220));
    if (!this.opts.reducedMotion) this.clouds.rotation.y += dt * 0.0000035;
    if (this.route) {
      const grown = this.opts.reducedMotion ? 1 : ease(Math.min(1, Math.max(0, (now - this.routeStart - 500) / 1300)));
      this.route.material.uniforms.grown!.value = grown;
      this.route.material.uniforms.time!.value = this.opts.reducedMotion ? -1 : (now - this.routeStart - 1800) / 4200;
    }
    this.render();
  };

  private render(): void {
    const { w, h } = this.size;
    // расстояние, при котором диск занимает нужную долю холста
    const diameter = Math.min(w, h) * this.shift.fit * this.zoom;
    const half = Math.tan((this.camera.fov * DEG) / 2);
    this.camera.position.set(0, 0, Math.sqrt(1 + (h / (diameter * half)) ** 2));
    this.camera.setViewOffset(w, h, (0.5 - this.shift.x) * w, (0.5 - this.shift.y) * h, w, h);
    this.earth.rotation.set(this.spot.lat * DEG, (-90 - this.spot.lon) * DEG, 0);
    const grow = 1 / this.zoom ** 0.8;
    for (const [id, pin] of this.pins) pin.scale.setScalar(grow * (id === this.selected ? 1.5 : id === this.hovered ? 1.3 : 1));
    this.renderer.render(this.scene, this.camera);
    this.opts.onLabels(
      [...this.pins].map(([id, pin]) => {
        const p = pin.getWorldPosition(new THREE.Vector3());
        const facing = p.clone().normalize().dot(this.camera.position.clone().sub(p).normalize());
        p.project(this.camera);
        return { id, x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h, shown: Math.max(0, Math.min(1, (facing - 0.12) / 0.2)) };
      }),
    );
  }

  /** Страна под точкой экрана. */
  private at(e: PointerEvent): string | null {
    const box = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.camera);
    const hit = ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3());
    if (!hit) return null;
    const p = this.earth.worldToLocal(hit);
    const lat = 90 - Math.acos(p.y) / DEG;
    const lon = ((Math.atan2(p.z, -p.x) / DEG - 180 + 540) % 360) - 180;
    // сначала ближайшая метка (мелкие страны трудно поймать), потом контур страны
    let best: string | null = null;
    let min = (e.pointerType === 'touch' ? 0.09 : 0.045) / this.zoom;
    for (const [id, pin] of this.pins) {
      const d = pin.position.distanceTo(p);
      if (d < min) [min, best] = [d, id];
    }
    if (best) return best;
    for (const o of ORIGINS)
      for (const ring of (borders as unknown as Record<string, [number, number][][]>)[o.id] ?? []) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, yi] = ring[i]!;
          const [xj, yj] = ring[j]!;
          if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (inside) return o.id;
      }
    return null;
  }

  private hover(id: string | null): void {
    if (id === this.hovered) return;
    this.hovered = id;
    this.paint();
    this.opts.onHover(id);
  }

  private onDown = (e: PointerEvent): void => {
    if (e.button) return;
    this.drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
    this.canvas.setPointerCapture(e.pointerId);
    this.spin = { lat: 0, lon: 0 };
  };
  private onMove = (e: PointerEvent): void => {
    if (!this.drag) {
      if (e.pointerType !== 'touch' && this.clouds) this.hover(this.at(e));
      return;
    }
    if (e.pointerId !== this.drag.id) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    if (this.drag.moved < 5) return;
    this.touched = true;
    this.fly = null;
    const perPixel = 115 / (Math.min(this.size.w, this.size.h) * this.shift.fit * this.zoom);
    this.spot.lon -= dx * perPixel;
    this.spot.lat = Math.max(-65, Math.min(65, this.spot.lat + dy * perPixel));
    this.spin = this.opts.reducedMotion ? this.spin : { lon: (-dx * perPixel) / 16, lat: (dy * perPixel) / 16 };
  };
  private onUp = (e: PointerEvent): void => {
    const tap = this.drag && this.drag.moved < 5;
    this.drag = null;
    if (!tap) return;
    const id = this.at(e);
    if (id) this.opts.onPick(id);
  };
  private onCancel = (): void => {
    this.drag = null;
  };
  private onLeave = (): void => {
    if (!this.drag) this.hover(null);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of [m.material].flat()) {
        const tex = mat as THREE.MeshStandardMaterial | undefined;
        tex?.map?.dispose();
        tex?.bumpMap?.dispose();
        tex?.alphaMap?.dispose();
        mat?.dispose();
      }
    });
    this.mapTex.dispose();
    this.renderer.dispose();
  }
}
