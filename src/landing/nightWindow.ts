import * as THREE from 'three';

/**
 * Окна комнаты: ночная Астана за стеклом. Город — фотография (Matti Blume, CC BY-SA 4.0, Wikimedia Commons),
 * обработана под зимнюю ночь: public/landing/astana-night.jpg. Снег, иней и отражение лампы считает шейдер стекла.
 * Город стоит на DEPTH метров дальше стекла, поэтому при облёте он сдвигается относительно рамы.
 */
const CITY = `${import.meta.env.BASE_URL}landing/astana-night.jpg`;
/** Доля ширины снимка на метр стекла и отношение сторон снимка: масштаб по вертикали тот же. */
const ASPECT = 2816 / 1436;

let cityTexture: THREE.Texture | null = null;
let cityReady: Promise<unknown> = Promise.resolve();
let cityUsers = 0;

/** Снимок города загружен (или не загрузился: тогда за окном тёмное небо). */
export const nightWindowReady = () => cityReady;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vRay;
  void main() {
    vUv = uv;
    // луч от камеры к точке стекла в осях окна
    vec3 eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    vRay = position - eye;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D city;
  uniform vec4 view;
  uniform vec2 size;
  uniform float flake;
  uniform float time;
  uniform float seed;
  varying vec2 vUv;
  varying vec3 vRay;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }

  /** Слой хлопьев: cells на метр, короткий смаз по ветру, мягкий край. */
  float flakes(vec2 p, float cells, float speed, float radius, float id) {
    p += vec2(time * speed * 0.35 + sin(time * 0.3 + id * 2.1) * 0.03, time * speed);
    p *= cells;
    vec2 cell = floor(p);
    float h = hash(cell + id * 17.0 + seed);
    if (h < 0.55) return 0.0;
    vec2 at = 0.3 + 0.4 * vec2(hash(cell + 3.1 + id), hash(cell + 7.7 + id));
    vec2 d = fract(p) - at;
    d = vec2(d.x - d.y * 0.3, d.y * 0.55);
    return smoothstep(radius * h, 0.0, length(d)) * h;
  }

  void main() {
    vec2 p = (vUv - 0.5) * size;
    // точка города на продолжении луча: глубина за стеклом
    vec2 far = p + clamp(vRay.xy / max(-vRay.z, 0.35), -1.2, 1.2) * view.w;
    vec2 at = vec2(view.x + far.x * view.z, view.y + far.y * view.z * ${ASPECT.toFixed(4)});
    at.x = 1.0 - abs(1.0 - abs(at.x));
    at.y = clamp(at.y, 0.002, 0.998);
    // камера сфокусирована на столе: город чуть мягче
    vec3 color = texture2D(city, at, 0.6).rgb * 0.92;

    vec2 air = (p + far * 0.4) / flake;
    float snow = flakes(air, 22.0, 0.05, 0.16, 1.0) * 0.30;
    snow += flakes(air, 13.0, 0.08, 0.13, 2.0) * 0.42;
    snow += flakes(p / flake, 7.0, 0.12, 0.10, 3.0) * 0.55;
    color += vec3(0.62, 0.70, 0.88) * snow * 0.75;

    // иней по нижним углам и кромке стекла
    vec2 edge = 0.5 - abs(vUv - 0.5);
    vec2 m = edge * size;
    float near = min(m.x, m.y * (vUv.y < 0.5 ? 0.8 : 2.4));
    float grain = noise(p * 26.0) * 0.55 + noise(p * 70.0) * 0.3 + noise(p * 190.0) * 0.15;
    float frost = smoothstep(0.17, 0.0, near + (grain - 0.5) * 0.17) * (0.5 + grain * 0.5);
    color = mix(color, vec3(0.30, 0.38, 0.56) * (0.55 + grain * 0.7), frost * 0.55);
    // слабое тёплое отражение комнаты
    color += vec3(0.030, 0.017, 0.008) * (1.0 - vUv.y);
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

export interface CityView {
  /** Точка снимка в центре окна, доли (y снизу). */
  at: [number, number];
  /** Доля ширины снимка на метр стекла. */
  scale: number;
  /** Насколько город дальше стекла, метры. */
  depth?: number;
}

/** Окно w × h метров, центр в начале координат группы, смотрит на +Z. bars — вертикальные перекладины, flake — размер хлопьев. */
export function createNightWindow(w: number, h: number, view: CityView, bars: number, flake = 1): NightWindow {
  if (!cityTexture) {
    const loader = new THREE.TextureLoader();
    cityReady = new Promise((done) => {
      cityTexture = loader.load(CITY, done, undefined, done);
    });
    cityTexture!.colorSpace = THREE.SRGBColorSpace;
    cityTexture!.anisotropy = 8;
  }
  cityUsers++;
  const group = new THREE.Group();
  const time = { value: 0 };
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.ShaderMaterial({
      uniforms: {
        city: { value: cityTexture },
        view: { value: new THREE.Vector4(view.at[0], view.at[1], view.scale, view.depth ?? 0.5) },
        size: { value: new THREE.Vector2(w, h) },
        flake: { value: flake },
        seed: { value: Math.round(view.at[0] * 97) },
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
