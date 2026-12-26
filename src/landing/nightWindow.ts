import * as THREE from 'three';

/**
 * Окна комнаты: ночная зимняя Астана за стеклом. Город рисуется один раз на canvas,
 * снег считает шейдер стекла, поэтому во время облёта ничего не загружается в видеопамять.
 * Огни и силуэты условные: Байтерек, «Хан Шатыр» и ряд домов.
 */
const CITY_W = 2048;
const CITY_H = 768;

/** Воспроизводимый «случай»: город одинаков при каждой загрузке и на снимках облегчённого режима. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawCity(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CITY_W;
  canvas.height = CITY_H;
  const c = canvas.getContext('2d')!;
  const rnd = seeded(71);
  const sky = c.createLinearGradient(0, 0, 0, CITY_H);
  sky.addColorStop(0, '#0a1024');
  sky.addColorStop(0.45, '#182444');
  sky.addColorStop(0.78, '#3a4468');
  sky.addColorStop(1, '#6d6378');
  c.fillStyle = sky;
  c.fillRect(0, 0, CITY_W, CITY_H);

  const row = (color: string, lit: string, min: number, max: number, density: number, base: number) => {
    let x = -20;
    while (x < CITY_W) {
      const w = 30 + rnd() * 52;
      const h = min + rnd() * (max - min);
      const y = base - h;
      c.fillStyle = color;
      c.fillRect(x, y, w, CITY_H - y);
      // ступень или шпиль на крыше
      if (rnd() > 0.6) c.fillRect(x + w * 0.28, y - 10, w * 0.44, 10);
      // снег на крыше
      c.fillStyle = 'rgba(200, 214, 240, 0.4)';
      c.fillRect(x, y, w, 3);
      c.fillStyle = lit;
      for (let wy = y + 10; wy < CITY_H - 6; wy += 10) {
        for (let wx = x + 6; wx < x + w - 6; wx += 8) if (rnd() < density) c.fillRect(wx, wy, 3, 4);
      }
      x += w + 3 + rnd() * 16;
    }
  };
  row('#27304c', 'rgba(255, 214, 160, 0.3)', 60, 170, 0.18, 730);

  // «Хан Шатыр»: подсвеченный шатёр с наклонной мачтой
  const tent = (x: number, y: number, w: number, h: number) => {
    const g = c.createLinearGradient(0, y - h, 0, y);
    g.addColorStop(0, '#c9b8d8');
    g.addColorStop(1, '#e8b98a');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - w * 0.5, y);
    c.quadraticCurveTo(x - w * 0.08, y - h * 0.36, x + w * 0.09, y - h);
    c.quadraticCurveTo(x + w * 0.16, y - h * 0.4, x + w * 0.5, y);
    c.fill();
    c.strokeStyle = 'rgba(50, 40, 70, 0.4)';
    c.lineWidth = 2;
    for (let i = -4; i <= 4; i++) {
      c.beginPath();
      c.moveTo(x + w * 0.09, y - h);
      c.quadraticCurveTo(x + w * (0.05 + i * 0.03), y - h * 0.4, x + (w * i) / 9, y);
      c.stroke();
    }
    c.strokeStyle = '#d9cde0';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x + w * 0.09, y - h);
    c.lineTo(x + w * 0.12, y - h * 1.22);
    c.stroke();
  };
  tent(1075, 735, 300, 200);

  // Байтерек: белый ствол, раскрытая крона и золотой шар
  const tower = (x: number, y: number, h: number) => {
    const r = h * 0.115;
    const top = y - h;
    const halo = c.createRadialGradient(x, top, r * 0.5, x, top, r * 3.4);
    halo.addColorStop(0, 'rgba(255, 196, 104, 0.5)');
    halo.addColorStop(1, 'rgba(255, 196, 104, 0)');
    c.fillStyle = halo;
    c.fillRect(x - r * 4, top - r * 4, r * 8, r * 8);
    c.strokeStyle = '#dfe4f2';
    c.lineCap = 'round';
    for (const k of [-1, -0.6, -0.2, 0.2, 0.6, 1]) {
      c.lineWidth = h * 0.011;
      c.beginPath();
      c.moveTo(x + k * h * 0.085, y);
      c.bezierCurveTo(x + k * h * 0.03, y - h * 0.34, x + k * h * 0.03, y - h * 0.62, x + k * r * 1.5, top - r * 0.1 - (1 - Math.abs(k)) * r * -0.7);
      c.stroke();
    }
    const ball = c.createRadialGradient(x - r * 0.35, top - r * 0.4, r * 0.1, x, top, r);
    ball.addColorStop(0, '#fff0c4');
    ball.addColorStop(0.5, '#f2b552');
    ball.addColorStop(1, '#a8652a');
    c.fillStyle = ball;
    c.beginPath();
    c.arc(x, top, r, 0, Math.PI * 2);
    c.fill();
  };
  tower(480, 745, 290);

  row('#121829', 'rgba(255, 201, 130, 0.8)', 24, 105, 0.26, CITY_H - 6);
  return canvas;
}

let cityTexture: THREE.CanvasTexture | null = null;
let cityUsers = 0;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Четыре слоя хлопьев в метрах стекла: дальние мелкие и медленные, ближние крупнее и мягче. */
const FRAGMENT = /* glsl */ `
  uniform sampler2D city;
  uniform vec2 range;
  uniform vec2 size;
  uniform float time;
  uniform float seed;
  varying vec2 vUv;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float flakes(vec2 p, float cells, float speed, float radius, float id) {
    p *= cells;
    p.y += time * speed * cells;
    p.x += sin(time * 0.35 + id * 2.1 + p.y * 0.35) * 0.35;
    vec2 cell = floor(p);
    float h = hash(cell + id * 17.0 + seed);
    if (h < 0.38) return 0.0;
    vec2 at = 0.25 + 0.5 * vec2(hash(cell + 3.1 + id), hash(cell + 7.7 + id));
    float d = length(fract(p) - at);
    return smoothstep(radius * (0.6 + h * 0.5), 0.0, d) * h;
  }

  void main() {
    vec3 color = texture2D(city, vec2(mix(range.x, range.y, vUv.x), vUv.y)).rgb;
    vec2 p = vUv * size;
    float snow = flakes(p, 26.0, 0.06, 0.17, 1.0) * 0.4;
    snow += flakes(p, 16.0, 0.09, 0.15, 2.0) * 0.55;
    snow += flakes(p, 10.0, 0.13, 0.1, 3.0) * 0.7;
    snow += flakes(p, 6.0, 0.17, 0.075, 4.0) * 0.6;
    color = mix(color, vec3(0.72, 0.79, 0.95), clamp(snow, 0.0, 0.85));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface NightWindow {
  group: THREE.Group;
  /** Время снега, секунды. */
  snow: (seconds: number) => void;
  dispose: () => void;
}

/** Окно w × h метров, центр в начале координат группы, смотрит на +Z. range — какая часть панорамы видна, flake — размер хлопьев. */
export function createNightWindow(w: number, h: number, range: [number, number], bars: number, flake = 1): NightWindow {
  if (!cityTexture) {
    cityTexture = new THREE.CanvasTexture(drawCity());
    cityTexture.colorSpace = THREE.SRGBColorSpace;
    cityTexture.anisotropy = 4;
    cityTexture.wrapS = THREE.RepeatWrapping;
  }
  cityUsers++;
  const group = new THREE.Group();
  const time = { value: 0 };
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.ShaderMaterial({
      uniforms: {
        city: { value: cityTexture },
        range: { value: new THREE.Vector2(...range) },
        size: { value: new THREE.Vector2(w, h).divideScalar(flake) },
        seed: { value: range[0] * 97 },
        time,
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      toneMapped: false,
      fog: false,
    }),
  );
  group.add(glass);
  const frame = new THREE.MeshStandardMaterial({ color: 0x1b1816, roughness: 0.65 });
  const bar = (bw: number, bh: number, x: number, y: number, d = 0.05) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, d), frame);
    m.position.set(x, y, d / 2);
    group.add(m);
  };
  bar(w + 0.08, 0.04, 0, h / 2);
  bar(0.04, h, -w / 2, 0);
  bar(0.04, h, w / 2, 0);
  for (let i = 1; i <= bars; i++) bar(0.024, h, -w / 2 + (w * i) / (bars + 1), 0, 0.035);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.035, 0.16), new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.7 }));
  sill.position.set(0, -h / 2 - 0.01, 0.08);
  group.add(sill);
  return {
    group,
    snow: (seconds) => {
      time.value = seconds % 3600;
    },
    dispose: () => {
      if (--cityUsers > 0) return;
      cityTexture?.dispose();
      cityTexture = null;
    },
  };
}
