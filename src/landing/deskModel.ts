import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { deskFile, type DeskFile } from './deskAssets';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * Стол, ноутбук, кружка, шахматы, лампа и комната: модели из Blender (scripts/desk3d/scene.py) с запечённым светом.
 * Рассеянный свет, тени и отскоки посчитаны заранее в Cycles и лежат в картах public/landing/desk/*.webp,
 * поэтому живых источников света и карт теней в сцене нет. На лету считаются только отражения:
 *  - env.webp — пять панорам комнаты (у крышки, над клавиатурой, у кружки, над столом, у доски), по четыре уровня размытия;
 *  - металл запечён вместе с отражениями так, как его видно с места остановки камеры (сзади или спереди).
 *    В пути, когда камера уходит от этой точки, картинка плавно сменяется отражением из env.webp.
 * Цвет вершины: r — отражение в лоб (F0), g — точка съёмки металла (0 — нет, 0,5 — спереди, 1 — сзади),
 * b — открытость угла, a — шероховатость.
 */
interface Meta {
  range: Record<string, number>;
  env: { names: string[]; rough: number[]; pad: [number, number]; range: number };
  wood: number;
  /** Карты с большим перепадом яркости: в файле корень яркости. */
  squared: string[];
  /** Колба лампы и точки съёмки в осях Blender (x, y — от посетителя, z — вверх). */
  bulb: [number, number, number];
  cams: { back: [number, number, number]; front: [number, number, number] };
}

const fromBlender = ([x, y, z]: [number, number, number]) => new THREE.Vector3(x, z, -y);

/** Картинка декодируется вне главного потока. v = 0 — верх, как в glTF. */
async function texture(file: DeskFile, o: { srgb?: boolean; mips?: boolean; repeat?: boolean; aniso?: number } = {}): Promise<THREE.Texture> {
  const t = new THREE.Texture(await createImageBitmap(await deskFile(file), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false;
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = o.mips !== false;
  t.minFilter = t.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = o.aniso ?? 4;
  t.needsUpdate = true;
  return t;
}

const VERTEX = /* glsl */ `
  attribute vec4 color;
  varying vec2 vUv;
  varying vec3 vAt;
  varying vec3 vNormalW;
  varying vec4 vSurface;
  #ifdef DESK
    attribute vec2 uv1;
    varying vec2 vUv1;
  #endif
  void main() {
    vUv = uv;
    #ifdef DESK
      vUv1 = uv1;
    #endif
    vec4 at = modelMatrix * vec4(position, 1.0);
    vAt = at.xyz;
    vNormalW = mat3(modelMatrix) * normal;
    vSurface = color;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

/**
 * Цвет на выходе: кривая AgX с тем же контрастом, что у рендера в Blender (AgX, Medium High Contrast; числа подогнаны
 * по 4096 цветам, расхождение около 1%). Лёгкий шум в один шаг яркости убирает полосы на тёмных стенах.
 */
const TONE = /* glsl */ `
  uniform float exposure;
  vec3 tone(vec3 c) {
    c = max(c * EXPOSURE * exposure, 0.0);
    c = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956) * c;
    c = mat3(0.856627, 0.137319, 0.111898, 0.095121, 0.761242, 0.076799, 0.048252, 0.101439, 0.811302) * c;
    c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
    vec3 c2 = c * c, c4 = c2 * c2;
    c = 15.5 * c4 * c2 - 40.14 * c4 * c + 31.96 * c4 - 6.868 * c2 * c + 0.4298 * c2 + 0.1191 * c - 0.00232;
    c = pow(max(c, 0.0), vec3(1.709));
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, SATURATION);
    c = mat3(1.127101, -0.141330, -0.141330, -0.110607, 1.157824, -0.110607, -0.016494, -0.016494, 1.251936) * c;
    c = pow(max(c, 0.0), vec3(2.2));
    return clamp(mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * c, 0.0, 1.0);
  }
  vec3 grain(vec3 c) {
    return c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  }
`;

/** Отражение комнаты из листа env.webp: столбец — точка съёмки, строка — уровень размытия. */
const ENV = /* glsl */ `
  uniform sampler2D env;
  uniform float envRange;
  uniform float envColumn;
  vec3 envLevel(vec3 r, float level) {
    vec2 p = vec2(0.5 + atan(r.x, -r.z) * 0.15915494, 0.5 - asin(clamp(r.y, -1.0, 1.0)) * 0.31830989);
    p = ENV_PAD + p * (1.0 - 2.0 * ENV_PAD);
    return texture2D(env, vec2((envColumn + p.x) / ENV_COLUMNS, (level + p.y) / 4.0)).rgb;
  }
  vec3 room(vec3 r, float rough) {
    float l = rough < 0.25 ? (rough - 0.10) / 0.15 : rough < 0.42 ? 1.0 + (rough - 0.25) / 0.17 : 2.0 + (rough - 0.42) / 0.18;
    l = clamp(l, 0.0, 3.0);
    float a = floor(l);
    return mix(envLevel(r, a), envLevel(r, min(a + 1.0, 3.0)), l - a) * envRange;
  }
  /** Доля отражённого света: приближение Лазарова для GGX. */
  float mirror(float f0, float rough, float nv) {
    vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
    vec2 k = vec2(-1.04, 1.04) * a + r.zw;
    return f0 * k.x + k.y;
  }
`;

/** Блик лампы: точечный источник в колбе. */
const LAMP = /* glsl */ `
  uniform vec3 bulb;
  vec3 lampShine(vec3 n, vec3 v, float f0, float rough) {
    vec3 l = bulb - vAt;
    float d2 = dot(l, l);
    l *= inversesqrt(d2);
    vec3 h = normalize(l + v);
    float a2 = pow(rough, 4.0), nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = clamp(dot(n, v), 0.02, 1.0);
    float d = a2 / (3.14159 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
    float f = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    return vec3(1.0, 0.58, 0.29) * (0.55 * d * f * nl / d2 / max(4.0 * nl * nv, 0.08));
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform float range;
  uniform vec3 eyeBack;
  uniform vec3 eyeFront;
  uniform float keep;
  varying vec2 vUv;
  varying vec3 vAt;
  varying vec3 vNormalW;
  varying vec4 vSurface;
  ${TONE}
  ${ENV}
  ${LAMP}
  void main() {
    vec3 color = texture2D(map, vUv).rgb;
    #ifdef SQUARED
      color *= color;
      // светодиодная лента ярче предела карты: возвращаем ей свечение
      color *= 1.0 + GLOW * smoothstep(0.80, 0.95, max(color.r, max(color.g, color.b)));
    #endif
    color *= range;
    #ifdef GLOSS
      float f0 = vSurface.r, ao = vSurface.b, rough = vSurface.a;
      if (f0 > 0.0) {
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(cameraPosition - vAt);
        float nv = clamp(dot(n, v), 0.02, 1.0);
        // в щелях и под предметами отражается сам предмет, а не комната
        float open = clamp(pow(nv + ao, exp2(-12.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
        vec3 shine = room(reflect(-v, n), rough) * mirror(f0, rough, nv);
        if (vSurface.g > 0.25) {
          vec3 w = normalize((vSurface.g > 0.75 ? eyeBack : eyeFront) - vAt);
          // лампа и мягкий свет окон в панораму не попали: добавляем их отдельно
          vec3 lit = (shine + lampShine(n, v, f0, rough) * 0.22) * open + FILL * f0;
          color = mix(lit, color, smoothstep(0.72, 0.985, dot(v, w)) * keep);
        } else color += shine * open;
      }
    #endif
    gl_FragColor = vec4(tone(color), 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb = grain(gl_FragColor.rgb);
  }
`;

/** Столешница: плитка шпона × запечённый свет, отражение окон и блик лампы на лаке. */
const DESK_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D surface;
  uniform sampler2D light;
  uniform float range;
  uniform float lightRange;
  varying vec2 vUv;
  varying vec2 vUv1;
  varying vec3 vAt;
  varying vec3 vNormalW;
  varying vec4 vSurface;
  ${TONE}
  ${ENV}
  ${LAMP}
  void main() {
    vec3 s = texture2D(surface, vUv).rgb;
    vec3 lit = texture2D(light, vUv1).rgb * lightRange;
    vec3 color = texture2D(map, vUv).rgb * range * lit;
    float rough = mix(0.27, 0.50, s.b);
    vec3 n = normalize(normalize(vNormalW) + vec3(s.r - 0.5, 0.0, 0.5 - s.g) * 0.5);
    vec3 v = normalize(cameraPosition - vAt);
    float nv = clamp(dot(n, v), 0.02, 1.0);
    float luma = dot(lit, vec3(0.30, 0.55, 0.15));
    // в тени предметов лак ничего не отражает: они и закрывают комнату
    float open = smoothstep(0.0, 0.10, luma);
    color += room(reflect(-v, n), rough) * mirror(0.04, rough, nv) * open;
    color += lampShine(n, v, 0.04, rough) * smoothstep(0.16, 0.38, luma);
    gl_FragColor = vec4(tone(color), 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb = grain(gl_FragColor.rgb);
  }
`;

/** Экран: картинка деревни точными цветами (стык с игрой) и отражение комнаты на стекле. */
const SCREEN_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform float glass;
  varying vec2 vUv;
  varying vec3 vAt;
  varying vec3 vNormalW;
  varying vec4 vSurface;
  ${ENV}
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vAt);
    vec3 color = texture2D(map, vUv).rgb;
    if (glass > 0.0) color += min(room(reflect(-v, n), 0.12), 1.2) * mirror(0.04, 0.12, clamp(dot(n, v), 0.02, 1.0)) * glass;
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Пар: две ленты шума поднимаются над кофе, плоскость всегда развёрнута к камере. */
const STEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
    gl_Position = projectionMatrix * viewMatrix * vec4(c + side * position.x + vec3(0.0, position.y, 0.0), 1.0);
  }
`;
const STEAM_FRAGMENT = /* glsl */ `
  uniform float time;
  varying vec2 vUv;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  void main() {
    float y = vUv.y;
    float bend = (noise(vec2(y * 2.2 - time * 0.28, 3.0)) - 0.5) * 0.55 * y;
    float x = (vUv.x - 0.5 + bend) / (0.16 + 0.34 * y);
    x += (noise(vec2(x * 1.7, y * 3.4 - time * 0.36)) - 0.5) * 1.3 * y;
    float wisp = noise(vec2(x * 2.4 + 4.0, y * 2.0 - time * 0.40)) * 0.56 + noise(vec2(x * 5.0, y * 4.2 - time * 0.62)) * 0.30 + noise(vec2(x * 11.0, y * 8.0 - time * 0.9)) * 0.14;
    float a = smoothstep(0.38, 0.92, wisp) * smoothstep(1.0, 0.1, abs(x)) * smoothstep(0.0, 0.22, y) * smoothstep(1.0, 0.25, y);
    gl_FragColor = vec4(0.86, 0.80, 0.74, a * 0.42);
  }
`;

export interface DeskModel {
  group: THREE.Group;
  /** Пешка e2 на ходу e2–e3: k ∈ [0, 1]. */
  setPawn(k: number): void;
  /** Габариты кружки с блюдцем в мире. */
  mug: THREE.Box3;
  /** Время пара, секунды. */
  drift(seconds: number): void;
  /** Выдержка: 1 — обычная, у доски и кружки вблизи камера подсвечивает кадр. */
  setExposure(k: number): void;
  /** Сила отражения на стекле экрана: вплотную пропадает. */
  setGlass(k: number): void;
  dispose(): void;
}

export interface DeskModelOptions {
  screen: THREE.Texture;
  /** Ход пешки в мире, м. */
  pawnMove: THREE.Vector3;
  pawnLift: number;
  /** Поверхность кофе. */
  steamAt: THREE.Vector3;
}

export async function loadDeskModel(o: DeskModelOptions): Promise<DeskModel> {
  const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const names = ['laptop', 'keys', 'mug', 'chess', 'room', 'props'] as const;
  const [meta, gltf, env, wood, surface, light, ...maps] = await Promise.all([
    deskFile('desk.json').then(async (b) => JSON.parse(await b.text()) as Meta),
    deskFile('desk.glb').then(async (b) => gltfLoader.parseAsync(await b.arrayBuffer(), '')),
    texture('env.webp', { mips: false, aniso: 1 }),
    texture('wood.webp', { repeat: true, aniso: 8 }),
    texture('wood-surface.webp', { repeat: true, srgb: false }),
    texture('desk.webp', { mips: false }),
    ...names.map((n) => texture(`${n}.webp`, n === 'keys' ? { aniso: 8 } : {})),
  ]);
  const map = Object.fromEntries(names.map((n, i) => [n, maps[i]!])) as Record<(typeof names)[number], THREE.Texture>;
  const defines: Record<string, string | number> = {
    EXPOSURE: '3.4',
    FILL: 'vec3(0.013, 0.013, 0.016)',
    SATURATION: '1.04',
    ENV_PAD: `vec2(${meta.env.pad[0].toFixed(6)}, ${meta.env.pad[1].toFixed(6)})`,
    ENV_COLUMNS: meta.env.names.length.toFixed(1),
  };
  const shared = { env: { value: env }, envRange: { value: meta.env.range }, bulb: { value: fromBlender(meta.bulb) }, exposure: { value: 1 }, keep: { value: 1 } };
  const eyes = { eyeBack: { value: fromBlender(meta.cams.back) }, eyeFront: { value: fromBlender(meta.cams.front) } };
  const column = (n: string) => ({ value: meta.env.names.indexOf(n) });
  const baked = (tex: (typeof names)[number], at: string | null) =>
    new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      defines: { ...defines, ...(at && { GLOSS: 1 }), ...(meta.squared.includes(tex) && { SQUARED: 1, GLOW: tex === 'room' ? '9.0' : '3.0' }) },
      uniforms: { map: { value: map[tex] }, range: { value: meta.range[tex] }, envColumn: column(at ?? 'desk'), ...shared, ...eyes },
    });
  const screen = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: SCREEN_FRAGMENT,
    defines,
    uniforms: { map: { value: o.screen }, glass: { value: 0.5 }, envColumn: column('deck'), ...shared },
    toneMapped: false,
  });
  const chess = baked('chess', 'chess');
  const materials: Record<string, THREE.Material> = {
    Laptop: baked('laptop', 'deck'),
    Lid: baked('laptop', 'lid'),
    Keys: baked('keys', 'deck'),
    Screen: screen,
    Mug: baked('mug', 'mug'),
    Chess: chess,
    Pawn: chess,
    Room: baked('room', null),
    Props: baked('props', 'mug'),
    Desk: new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: DESK_FRAGMENT,
      defines: { ...defines, DESK: 1 },
      uniforms: {
        map: { value: wood }, surface: { value: surface }, light: { value: light },
        range: { value: meta.wood }, lightRange: { value: meta.range.desk },
        envColumn: column('desk'), ...shared,
      },
    }),
  };

  const group = new THREE.Group();
  group.name = 'DeskSet';
  const found = new Map<string, THREE.Mesh>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((x) => {
    const mesh = x as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = Object.keys(materials).find((k) => mesh.name === k || mesh.parent?.name === k);
    if (!name) return;
    (mesh.material as THREE.Material).dispose();
    mesh.material = materials[name]!;
    mesh.name = name;
    found.set(name, mesh);
  });
  for (const name of Object.keys(materials)) if (!found.has(name)) throw new Error(`В модели стола нет «${name}»`);
  group.add(gltf.scene);

  // пешка: под ней едет мягкая тень, запечённой тени у неё нет
  const pawn = found.get('Pawn')!;
  const home = pawn.position.clone();
  const box = new THREE.Box3().setFromObject(pawn);
  const blob = document.createElement('canvas');
  blob.width = blob.height = 64;
  const g = blob.getContext('2d')!;
  const fade = g.createRadialGradient(32, 32, 6, 32, 32, 31);
  fade.addColorStop(0, 'rgba(8,4,2,0.75)');
  fade.addColorStop(0.45, 'rgba(8,4,2,0.42)');
  fade.addColorStop(1, 'rgba(8,4,2,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.026, 0.026), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blob), transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2;
  const under = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y + 0.0003, (box.min.z + box.max.z) / 2);
  group.add(shadow);
  const setPawn = (k: number) => {
    const t = THREE.MathUtils.clamp(k, 0, 1);
    // путь — плавный in-out, подъём — полсинусоиды: в середине хода пешка над доской, к концу мягко садится
    const e = t * t * (3 - 2 * t);
    const up = Math.sin(Math.PI * t) * o.pawnLift;
    pawn.position.copy(home).addScaledVector(o.pawnMove, e);
    pawn.position.y += up;
    shadow.position.copy(under).addScaledVector(o.pawnMove, e);
    shadow.scale.setScalar(1 + (up / o.pawnLift) * 0.35);
    shadow.material.opacity = 1 - (up / o.pawnLift) * 0.45;
  };
  setPawn(0);

  // свечение плафона в объективе: слабый ореол вокруг колбы
  const halo = document.createElement('canvas');
  halo.width = halo.height = 128;
  const hg = halo.getContext('2d')!;
  const ring = hg.createRadialGradient(64, 64, 4, 64, 64, 63);
  ring.addColorStop(0, 'rgba(255,196,128,0.55)');
  ring.addColorStop(0.3, 'rgba(255,170,96,0.17)');
  ring.addColorStop(1, 'rgba(255,150,80,0)');
  hg.fillStyle = ring;
  hg.fillRect(0, 0, 128, 128);
  const bloom = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(halo), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.8 }));
  bloom.position.copy(fromBlender(meta.bulb));
  bloom.scale.setScalar(0.5);
  group.add(bloom);

  const steam = new THREE.Mesh(
    new THREE.PlaneGeometry(0.085, 0.15),
    new THREE.ShaderMaterial({ vertexShader: STEAM_VERTEX, fragmentShader: STEAM_FRAGMENT, uniforms: { time: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false }),
  );
  steam.position.copy(o.steamAt).add(new THREE.Vector3(0, 0.075, 0));
  steam.renderOrder = 2;
  group.add(steam);

  return {
    group,
    setPawn,
    mug: new THREE.Box3().setFromObject(found.get('Mug')!),
    drift: (seconds) => {
      steam.material.uniforms.time!.value = seconds % 3600;
    },
    setExposure: (k) => {
      shared.exposure.value = k;
    },
    setGlass: (k) => {
      screen.uniforms.glass!.value = k;
    },
    dispose: () => {
      for (const t of [env, wood, surface, light, ...maps]) {
        t.dispose();
        (t.image as unknown as ImageBitmap).close?.();
      }
    },
  };
}
