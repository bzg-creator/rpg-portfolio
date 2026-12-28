import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { bezier, DOLLY_EASE, orbitEase } from './easing';
import { drawScreen, type ScreenAssets } from './screen';
import { createChessSet, type ChessSet } from './chessSet';
import { createCoffeeMug } from './coffeeMug';
import { createNightWindow, nightWindowReady, type NightWindow } from './nightWindow';

/**
 * Рабочий стол в сумерках. Главный объект — ноутбук 15,6″ (CC0, Innerscene, public/landing/models/laptop.glb):
 * отдельные корпус, крышка, рамка, шарнир, клавиши, трекпад и стекло экрана. Стол и ноутбук неподвижны —
 * двигается только камера. Единицы — метры; экран смотрит на +Z (и на 20° вверх).
 *
 * Где что менять:
 *  - ракурсы — POSE_BACK / POSE_FRONT ниже, подъезд к экрану — coverPose();
 *  - темп — ORBIT_MS / DOLLY_MS / CHESS_MS / PAWN_MS, кривые — orbitEase / DOLLY_EASE (easing.ts);
 *  - крупный план доски — chessPose();
 *  - модель — MODEL_URL (заменяемый файл), содержимое экрана — screen.ts.
 */
/**
 * turning — облёт к экрану, returning — тот же облёт обратно, к крышке,
 * chess — подлёт к доске и ход пешки перед переходом на сайт тренера.
 */
export type DeskView = 'back' | 'turning' | 'front' | 'returning' | 'entering' | 'chess' | 'coffee';
type CameraMove = 'orbit' | 'dolly' | 'chess' | 'coffee';

interface Pose {
  /** Угол орбиты от +Z вокруг вертикали, радианы. */
  angle: number;
  radius: number;
  height: number;
  target: THREE.Vector3;
  /** Сдвиг кадра вбок (м): > 0 — ноутбук правее центра, слева место для заголовка. */
  shift: number;
}

const BASE = import.meta.env.BASE_URL;
export const MODEL_URL = `${BASE}landing/models/laptop.glb`;

const DESK_TOP = 0.75;
const MUG_POSITION = new THREE.Vector3(-0.249, DESK_TOP, -0.158);
const MUG_CENTER = MUG_POSITION.clone().add(new THREE.Vector3(-0.008, 0.053, 0));
/**
 * Шахматы справа за ноутбуком: видны и сзади, и после облёта, не закрывают экран (экран ±0,18 м по X, шахматы правее).
 * CHESS_SQUARE — клетка 2,45 см, доска ≈21 см с рамкой (было 2,1 см, +17%): дорожный набор рядом с 15,6″ ноутбуком.
 * Доска и фигуры масштабируются вместе (createChessSet). Центр сдвинут вправо-назад ровно настолько,
 * чтобы набор не задевал корпус ноутбука (зазор проверен по габаритам модели, см. PROGRESS.md, v3.6).
 */
const CHESS_POS = new THREE.Vector3(0.335, DESK_TOP, -0.285);
const CHESS_YAW = -0.42;
const CHESS_SQUARE = 0.0245;

/** Экран модели (меш Screen): углы снаружи стекла, см. asset-packs/innerscene-laptop. */
const SCREEN = {
  top: new THREE.Vector3(0, DESK_TOP + 0.2411, -0.1959),
  bottom: new THREE.Vector3(0, DESK_TOP + 0.0586, -0.1294),
  halfW: 0.1727,
};
const SCREEN_CENTER = SCREEN.top.clone().add(SCREEN.bottom).multiplyScalar(0.5);
const SCREEN_UP = SCREEN.top.clone().sub(SCREEN.bottom).normalize();
const SCREEN_H = SCREEN.top.distanceTo(SCREEN.bottom);
const SCREEN_W = SCREEN.halfW * 2;
/** Нормаль стекла (наружу, к посетителю). */
const SCREEN_N = new THREE.Vector3(1, 0, 0).cross(SCREEN_UP).normalize();
/** Центр задней крышки — на него смотрит камера в заднем ракурсе. */
const LID_BACK = SCREEN_CENTER.clone().addScaledVector(SCREEN_N, -0.014);

/**
 * Задний ракурс: человек подходит к столу — уровень глаз чуть выше крышки, сзади-сбоку (~30°),
 * крышка — крупный силуэт правее центра, край стола — линия через кадр.
 */
const POSE_BACK: Pose = {
  angle: Math.PI * 0.807,
  radius: 1.17,
  height: DESK_TOP + 0.242,
  target: LID_BACK.clone().add(new THREE.Vector3(0, -0.022, 0)),
  shift: 0.196,
};

/** Посетитель сел за стол: глаза чуть выше экрана, взгляд немного вниз, экран ≈ 47% ширины кадра. */
const POSE_FRONT: Pose = {
  angle: 0,
  radius: SCREEN_CENTER.z + 0.74,
  height: SCREEN_CENTER.y + 0.15,
  target: SCREEN_CENTER.clone().add(new THREE.Vector3(0, -0.02, 0)),
  shift: 0,
};

/**
 * Облёт: одна дуга за 3,1 с. Ровно, чтобы успеть разглядеть крышку, бок ноутбука и край стола.
 * Разгон ≈0,43 с, ровный ход ≈1,9 с, торможение ≈0,75 с (orbitEase). Часы анимации идут с клика (anim.last).
 */
const ORBIT_MS = 3100;
/** Подъезд к экрану до «экран закрыл окно»: экран растёт равномерно на глаз (расстояние — по логарифму). */
const DOLLY_MS = 1500;
/** Подлёт к доске по «Сыграть в шахматы»: та же кривая и логарифм расстояния, что у подъезда к экрану. */
const CHESS_MS = 1200;
/** Ход пешки после остановки камеры и короткая пауза на клетке перед переходом на сайт. */
const PAWN_MS = 400;
const PAWN_HOLD_MS = 160;
/**
 * Самый длинный шаг анимации за кадр. Если браузер подвис (сборка шейдера, GC, загрузка игры),
 * камера продолжает с того же места, а не перескакивает вперёд. Порог — не меньше полутора средних кадров:
 * на стабильно медленном устройстве (программный WebGL) движение идёт по часам, срезаются только всплески.
 */
const MAX_STEP_MS = 50;

export interface DeskWorldOptions {
  initialView: 'back' | 'front';
  reducedMotion: boolean;
  onView: (v: DeskView) => void;
  /** Каждый кадр — для HTML-кнопок, привязанных к ноутбуку. */
  onFrame?: () => void;
}

export class DeskWorld {
  readonly renderer: THREE.WebGLRenderer;
  /** Модель загружена, сцена готова к показу. */
  readonly ready: Promise<void>;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.03, 30);
  private readonly screenCanvas = document.createElement('canvas');
  private readonly screenCtx: CanvasRenderingContext2D;
  private readonly screenTex: THREE.CanvasTexture;
  private screenMat?: THREE.MeshStandardMaterial;
  private screenLight?: THREE.RectAreaLight;
  private assets: ScreenAssets | null = null;
  private view: DeskView;
  private pose: Pose;
  private raf = 0;
  private running = false;
  private lastScreenDraw = 0;
  private pointer = new THREE.Vector2();
  private parallax = new THREE.Vector2();
  private anim: {
    kind: CameraMove;
    from: Pose;
    to: Pose;
    /** Время анимации, мс: копится по кадрам с ограничением MAX_STEP_MS. */
    elapsed: number;
    /** Время прошлого шага анимации: первый шаг считается от запуска, а не от кадра до клика. */
    last: number;
    ms: number;
    ease: (t: number) => number;
    lift: number;
    done: () => void;
  } | null = null;
  private disposed = false;
  private envRT?: THREE.WebGLRenderTarget;
  private spot?: THREE.SpotLight;
  private size = { w: 1, h: 1 };
  /** Углы шахматного набора в мире: из них — прямоугольник доски для кнопки «Сыграть в шахматы». */
  private chessCorners: THREE.Vector3[] = [];
  private readonly mug = createCoffeeMug();
  private windows: NightWindow[] = [];
  private mugCorners: THREE.Vector3[] = [];
  private chess?: ChessSet;
  /** Центр крупного плана доски (мир). */
  private chessCenter = new THREE.Vector3();
  /** Ход пешки: доля хода копится по кадрам, как у камеры. */
  private pawn: { elapsed: number; last: number; done: () => void } | null = null;
  /** С какого ракурса начался подлёт к выбранному предмету на столе. */
  private launchFrom: 'back' | 'front' = 'back';
  /** Сколько раз пешка дошла до e3 (для e2e). */
  pawnMoves = 0;
  /** Размер окна браузера — под него рисуется кадр игры на экране. */
  private viewport = { w: window.innerWidth, h: window.innerHeight };
  private wide = true;
  private dpr = 1;
  /** Скользящее среднее времени кадра — для адаптивного разрешения на слабом железе. */
  private frameMs = 16;
  private lastFrame = 0;

  constructor(canvas: HTMLCanvasElement, private readonly opts: DeskWorldOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'default' });
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // стол, ноутбук и лампа неподвижны — двигается только камера: тени считаем один раз, а не каждый кадр
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.view = opts.initialView;
    this.pose = clonePose(opts.initialView === 'front' ? POSE_FRONT : POSE_BACK);

    this.screenCanvas.width = 1600;
    this.screenCanvas.height = 900;
    // Холст экрана — в памяти процессора: каждые 100 мс он уходит в WebGL-текстуру, а с ускоренного
    // на GPU холста браузер сначала читает картинку обратно (на Iris Xe — 200–550 мс, камера дёргалась).
    const ctx2d = this.screenCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx2d) {
      this.renderer.dispose();
      throw new Error('Canvas 2D недоступен');
    }
    this.screenCtx = ctx2d;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex.flipY = false; // UV экрана в модели: v = 0 — верх
    this.screenTex.generateMipmaps = false;
    this.screenTex.minFilter = THREE.LinearFilter;
    this.screenTex.anisotropy = 4;

    RectAreaLightUniformsLib.init();
    this.scene.background = new THREE.Color(0x0b0e17);
    this.scene.fog = new THREE.Fog(0x0b0e17, 2.8, 7);
    this.buildRoom();
    this.buildDesk();
    this.buildLamp();
    this.buildProps();
    this.buildChess();
    this.buildReflections();
    this.drawScreen(0);
    this.applyPose();
    this.ready = this.loadLaptop();
  }

  setAssets(a: ScreenAssets): void {
    this.assets = a;
    this.drawScreen(performance.now());
  }

  get currentView(): DeskView {
    return this.view;
  }

  /** Размер окна, в котором откроется игра (обычно = окну браузера). */
  setViewport(w: number, h: number): void {
    this.viewport = { w: Math.max(1, w), h: Math.max(1, h) };
    this.drawScreen(performance.now());
  }

  // ------------------------------------------------------------------ сцена

  private buildRoom(): void {
    const s = this.scene;
    // холодный рассеянный свет сумерек
    s.add(new THREE.HemisphereLight(0x45598a, 0x140d08, 0.55));

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x232838, roughness: 0.95 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), wallMat);
    back.position.set(0, 2, -1.5);
    back.receiveShadow = true;
    s.add(back);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshStandardMaterial({ color: 0x18140f, roughness: 0.95 }));
    front.position.set(0, 2, 2.4);
    front.rotation.y = Math.PI;
    s.add(front);
    for (const x of [-2.6, 2.6]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), wallMat);
      side.position.set(x, 2, 0.45);
      side.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      s.add(side);
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);

    // Угловое остекление напротив камеры заднего ракурса: на его фоне читается крышка ноутбука.
    // Панорама продолжается через угол, поэтому доли города идут подряд.
    const corner = createNightWindow(1.5, 1.75, { at: [0.755, 0.66], scale: 0.27 }, 1);
    corner.group.position.set(-1.84, 1.47, 2.38);
    corner.group.rotation.y = Math.PI;
    const wide = createNightWindow(3.0, 1.75, { at: [0.33, 0.66], scale: 0.24 }, 2);
    wide.group.position.set(-2.58, 1.47, 0.88);
    wide.group.rotation.y = Math.PI / 2;
    // Окно за ноутбуком: видно, когда посетитель сел за стол.
    const behind = createNightWindow(2.1, 1.1, { at: [0.62, 0.62], scale: 0.3 }, 2, 0.6);
    behind.group.position.set(0.56, 1.15, -1.48);
    this.windows = [corner, wide, behind];
    s.add(...this.windows.map((w) => w.group));
    const spill = new THREE.PointLight(0x6f8be0, 1.1, 2.4, 2);
    spill.position.set(-2.1, 1.4, 1.7);
    s.add(spill);
    // холодный свет окна на задней крышке, фигурах и кромке стола
    const moon = new THREE.DirectionalLight(0x93a9f0, 1.15);
    moon.position.set(0.9, 1.45, -1.4);
    moon.target.position.set(0, DESK_TOP, 0);
    s.add(moon, moon.target);
  }

  private buildDesk(): void {
    // шпон американского ореха (CC0, Poly Haven), плитка 1×1 м — масштаб рисунка как у настоящего стола
    const loader = new THREE.TextureLoader();
    const tex = (name: string, srgb: boolean) => {
      const t = loader.load(`${BASE}landing/textures/${name}.jpg`);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1.9, 0.92);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const top = new THREE.Mesh(
      new RoundedBoxGeometry(1.9, 0.04, 0.92, 3, 0.012),
      new THREE.MeshStandardMaterial({
        map: tex('walnut_diff', true),
        normalMap: tex('walnut_nor_gl', false),
        roughnessMap: tex('walnut_rough', false),
        // серый шпон тонируем в тёплый тёмный орех
        color: 0x8c5e3e,
        roughness: 0.9,
        normalScale: new THREE.Vector2(0.6, 0.6),
      }),
    );
    top.position.set(0, DESK_TOP - 0.02, 0);
    top.receiveShadow = true;
    this.scene.add(top);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 0.7 });
    for (const [x, z] of [[-0.88, -0.4], [0.88, -0.4], [-0.88, 0.4], [0.88, 0.4]] as const) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, DESK_TOP - 0.04, 0.05), legMat);
      leg.position.set(x, (DESK_TOP - 0.04) / 2, z);
      this.scene.add(leg);
    }

    // контактная тень: мягкое затемнение под корпусом — ноутбук стоит на столе, а не парит
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.filter = 'blur(18px)';
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(40, 52, 176, 152);
    const shadowTex = new THREE.CanvasTexture(c);
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.36),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.75 }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.set(0, DESK_TOP + 0.0008, -0.004);
    contact.renderOrder = 1;
    this.scene.add(contact);
  }

  private async loadLaptop(): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
    if (this.disposed) {
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.MeshStandardMaterial | undefined;
        mat?.map?.dispose();
        mat?.dispose();
      });
      throw new Error('disposed');
    }
    const laptop = gltf.scene;
    laptop.position.set(0, DESK_TOP, 0);
    laptop.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial;
      switch (m.name) {
        case 'Base':
        case 'Lid':
          // матовый графит вместо чёрного пластика: детали читаются и в тени
          mat.map = null;
          // крышка светлее корпуса: на фоне ночного окна она не проваливается в чёрное
          mat.color.set(m.name === 'Lid' ? 0x7a828e : 0x4a4f58);
          mat.roughness = 0.5;
          mat.metalness = 0.3;
          mat.needsUpdate = true;
          break;
        case 'Hinge':
          mat.color.set(0x2a2d33);
          break;
        case 'Trackpad':
          mat.map = null;
          mat.color.set(0x474b53);
          mat.roughness = 0.35;
          mat.metalness = 0.35;
          mat.needsUpdate = true;
          break;
        case 'Keyboard keys':
          mat.roughness = 0.6;
          break;
        case 'Screen': {
          // стекло: изображение — излучение (точные цвета для стыка с игрой), сверху — отражение комнаты
          const glass = new THREE.MeshStandardMaterial({
            color: 0x000000,
            emissive: 0xffffff,
            emissiveMap: this.screenTex,
            emissiveIntensity: 1,
            roughness: 0.08,
            metalness: 0,
            envMap: this.envRT?.texture ?? null,
            envMapIntensity: 0.5,
            toneMapped: false,
          });
          mat.dispose();
          m.material = glass;
          m.castShadow = false;
          this.screenMat = glass;
          break;
        }
      }
    });
    this.scene.add(laptop);

    // холодный свет дисплея на ближайших клавишах
    const panel = new THREE.RectAreaLight(0xa9bdff, 2.2, SCREEN_W, SCREEN_H);
    panel.position.copy(SCREEN_CENTER).addScaledVector(SCREEN_N, 0.004);
    panel.lookAt(SCREEN_CENTER.clone().addScaledVector(SCREEN_N, 1));
    this.scene.add(panel);
    this.screenLight = panel;
    this.renderer.shadowMap.needsUpdate = true;

    // Шейдеры всех предметов собираем до показа сцены. Иначе лампа, кружка, полка и стекло экрана,
    // которых нет в заднем кадре, компилируются в момент, когда попадают в кадр, — посреди облёта
    // (на D3D11 это 0,5–1,2 с на кадр: камера стоит, потом перескакивает).
    await nightWindowReady();
    this.renderer.initTexture(this.screenTex);
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      // без параллельной сборки шейдеры соберутся при первом кадре, как раньше
    }
    if (this.disposed) throw new Error('disposed');
    this.warmUp();
    this.applyPose();
    this.renderOnce();
  }

  /**
   * ANGLE (Chrome на Windows, D3D11) доделывает шейдер только при первой настоящей отрисовке объекта.
   * Пока сцена скрыта, рисуем один кадр, где ничто не отсекается по кадру, — так каждый предмет и
   * текстура проходят через GPU заранее, а облёт и наезд не ждут драйвер.
   */
  private warmUp(): void {
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
    const saved = this.pose;
    for (const pose of [POSE_FRONT, this.coverPose(), this.chessPose()]) {
      this.pose = clonePose(pose);
      this.applyPose();
      this.renderer.render(this.scene, this.camera);
    }
    culled.forEach((o) => (o.frustumCulled = true));
    this.pose = saved;
  }

  private buildLamp(): void {
    const metal = new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.4, metalness: 0.75 });
    const brass = new THREE.MeshStandardMaterial({ color: 0x9a7444, roughness: 0.35, metalness: 0.85 });
    const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 12), metal);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.castShadow = true;
      this.scene.add(m);
    };
    const joint = (p: THREE.Vector3) => {
      const j = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 10), brass);
      j.position.copy(p);
      this.scene.add(j);
    };
    // один мягкий тёплый источник сбоку: лампа на левом краю стола, вне кадра «за столом»
    const foot = new THREE.Vector3(-0.68, DESK_TOP, 0.2);
    const elbow = new THREE.Vector3(-0.74, DESK_TOP + 0.32, 0.14);
    const head = new THREE.Vector3(-0.47, DESK_TOP + 0.38, 0.08);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.018, 32), metal);
    base.position.copy(foot).add(new THREE.Vector3(0, 0.009, 0));
    base.castShadow = true;
    this.scene.add(base);
    rod(foot.clone().add(new THREE.Vector3(0, 0.018, 0)), elbow, 0.007);
    rod(elbow, head, 0.006);
    joint(elbow);
    joint(head);
    const aim = new THREE.Vector3(-0.08, DESK_TOP, -0.02);
    const dir = aim.clone().sub(head).normalize();
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.07, 0.1, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x23201e, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }),
    );
    shade.position.copy(head.clone().add(dir.clone().multiplyScalar(0.05)));
    shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    this.scene.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffdcaa, toneMapped: false }));
    bulb.position.copy(head.clone().add(dir.clone().multiplyScalar(0.07)));
    this.scene.add(bulb);

    const spot = new THREE.SpotLight(0xffb36a, 4.2, 2.6, 0.95, 0.85, 1.4);
    spot.position.copy(bulb.position);
    spot.target.position.copy(aim);
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.bias = -0.0003;
    spot.shadow.normalBias = 0.01;
    spot.shadow.radius = 4;
    spot.shadow.camera.near = 0.05;
    this.spot = spot;
    this.scene.add(spot, spot.target);
    const warm = new THREE.PointLight(0xffa860, 0.4, 2.4, 2);
    warm.position.copy(bulb.position).add(new THREE.Vector3(0, 0.08, -0.05));
    this.scene.add(warm);
  }

  private buildProps(): void {
    const s = this.scene;
    const { group, bounds } = this.mug;
    group.position.copy(MUG_POSITION);
    s.add(group);
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          this.mugCorners.push(new THREE.Vector3(x, y, z).add(MUG_POSITION));
        }
      }
    }
    const pad = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.009, 0.21, 2, 0.003), new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.9 }));
    pad.position.set(-0.56, DESK_TOP + 0.0045, -0.3);
    pad.rotation.y = 0.32;
    pad.castShadow = true;
    pad.receiveShadow = true;
    s.add(pad);
    const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.17, 6), new THREE.MeshStandardMaterial({ color: 0xd8a63c, roughness: 0.6 }));
    pencil.position.set(-0.5, DESK_TOP + 0.013, -0.28);
    pencil.rotation.set(Math.PI / 2, 0, 0.9);
    pencil.castShadow = true;
    s.add(pencil);
    // полка на стене напротив — глубина в заднем ракурсе
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 0.22), new THREE.MeshStandardMaterial({ color: 0x2a1d15, roughness: 0.8 }));
    shelf.position.set(-0.3, 1.55, 2.28);
    s.add(shelf);
    for (let i = 0; i < 9; i++) {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.18 + (i % 3) * 0.03, 0.15),
        new THREE.MeshStandardMaterial({ color: [0x4b3a2a, 0x2f4256, 0x5a2d24, 0x3c4a35][i % 4], roughness: 0.9 }),
      );
      book.position.set(-0.8 + i * 0.045, 1.66 + (i % 3) * 0.015, 2.28);
      s.add(book);
    }
    // тёплый отсвет на стене напротив: в заднем ракурсе на нём читается силуэт крышки
    const sconce = new THREE.PointLight(0xffa860, 1.3, 2.6, 2);
    sconce.position.set(0.15, 1.3, 2.15);
    s.add(sconce);
  }

  private buildChess(): void {
    const set = createChessSet(CHESS_SQUARE);
    set.group.position.copy(CHESS_POS);
    set.group.rotation.y = CHESS_YAW;
    this.scene.add(set.group);
    set.group.updateMatrixWorld(true);
    this.chess = set;
    this.chessCorners = set.corners.map((c) => set.group.localToWorld(c.clone()));
    this.chessCenter.copy(CHESS_POS).add(new THREE.Vector3(0, set.top + CHESS_SQUARE * 0.45, 0));
    // тёплый отсвет лампы доходит и сюда: без него тёмные фигуры сливаются с холодным столом
    const fill = new THREE.PointLight(0xffa860, 0.22, 0.9, 2);
    fill.position.copy(CHESS_POS).add(new THREE.Vector3(-0.22, 0.32, 0.16));
    this.scene.add(fill);
  }

  /** Отражения: снимок этой же комнаты (окно, лампа) с места посетителя — в стекле видно то, что вокруг. */
  private buildReflections(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(this.scene, 0.02, 0.05, 20, { position: new THREE.Vector3(0, DESK_TOP + 0.3, 0.45) });
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
  }

  // ------------------------------------------------------------------ экран

  private drawScreen(t: number): void {
    drawScreen(this.screenCtx, this.screenCanvas.width, this.screenCanvas.height, t, this.assets, this.viewport);
    this.screenTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ камера

  private applyPose(): void {
    const p = this.pose;
    const px = Math.sin(p.angle) * p.radius;
    const pz = Math.cos(p.angle) * p.radius;
    this.camera.position.set(px + this.parallax.x, p.height + this.parallax.y, pz);
    // горизонт стабилен: камера всегда смотрит с up = +Y, без крена
    const target = p.target.clone();
    if (p.shift) {
      const forward = target.clone().sub(this.camera.position).setY(0).normalize();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      // На телефоне оставляем левый край доски в кадре. На планшете бережём ручку кружки справа.
      const framing = this.wide ? Math.min(1, this.camera.aspect / 1.48) : 0.14;
      target.addScaledVector(right, -p.shift * framing);
    }
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
    // отражение на стекле: сильнее под острым углом, слабее в лоб и почти пропадает вплотную
    if (this.screenMat) {
      const toCam = this.camera.position.clone().sub(SCREEN_CENTER);
      const dist = toCam.length();
      const facing = Math.max(0, toCam.normalize().dot(SCREEN_N));
      const fresnel = 0.18 + 0.6 * Math.pow(1 - facing, 2);
      const near = THREE.MathUtils.clamp((dist - 0.22) / 0.4, 0, 1);
      this.screenMat.envMapIntensity = fresnel * near;
    }
  }

  setPointer(nx: number, ny: number): void {
    this.pointer.set(nx, ny);
  }

  /**
   * Облёт стола одной дугой ~150° по свободной правой стороне: мягкий разгон и торможение,
   * взгляд плавно переводится с крышки на экран, горизонт не заваливается.
   */
  // Облёт показываем всем, и при prefers-reduced-motion тоже: это решение владельца сайта
  // (движение спокойное, без рывков, и запускается только по клику).
  turnToFront(): Promise<void> {
    if (this.view !== 'back') return Promise.resolve();
    this.setView('turning');
    return this.animate('orbit', POSE_FRONT, ORBIT_MS, 0.04).then(() => {
      if (this.view === 'turning') this.setView('front');
    });
  }

  /** Та же дуга в обратную сторону и в том же темпе: от экрана к крышке. */
  turnToBack(): Promise<void> {
    if (this.view !== 'front') return Promise.resolve();
    this.setView('returning');
    return this.animate('orbit', POSE_BACK, ORBIT_MS, 0.04).then(() => {
      if (this.view === 'returning') this.setView('back');
    });
  }

  /**
   * Ракурс «экран закрыл окно»: камера на нормали экрана на таком расстоянии,
   * что дисплей ровно покрывает кадр (как coverZ в jonathan-portfolio).
   */
  private coverPose(): Pose {
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const d = Math.min(SCREEN_H / 2 / t, SCREEN_W / 2 / (this.camera.aspect * t)) * 0.995;
    const pos = SCREEN_CENTER.clone().addScaledVector(SCREEN_N, d);
    return { angle: 0, radius: pos.z, height: pos.y, target: SCREEN_CENTER.clone(), shift: 0 };
  }

  /** Подъезд к экрану: рамка постепенно уходит за края окна, экран становится окном игры. */
  /** Возвращает true, если камера действительно встала в «экран закрыл окно» (не прервана). */
  async dollyToScreen(): Promise<boolean> {
    if (this.view !== 'front') return false;
    this.setView('entering');
    if (!this.opts.reducedMotion) await this.animate('dolly', this.coverPose(), DOLLY_MS, 0);
    if (this.disposed || (this.view as DeskView) !== 'entering') return false;
    // финальная поза — по текущему размеру окна (мог измениться во время подъезда)
    this.finishAnim();
    this.pose = this.coverPose();
    this.applyPose();
    this.drawScreen(performance.now());
    this.renderOnce();
    return true;
  }

  /**
   * Крупный план доски: камера сбоку от доски (со стороны вертикали h, чуть ближе к белым) и сверху под ≈40°.
   * Видны обе армии и вся позиция; ноутбук и лампа остаются в глубине кадра, свет тот же.
   * Расстояние — чтобы набор с фигурами целиком помещался в кадр при любом соотношении сторон.
   */
  private chessPose(): Pose {
    const local = new THREE.Vector3(1, 0, 0.32).normalize();
    const flat = local.applyAxisAngle(new THREE.Vector3(0, 1, 0), CHESS_YAW);
    const elev = THREE.MathUtils.degToRad(40);
    const dir = new THREE.Vector3(flat.x * Math.cos(elev), Math.sin(elev), flat.z * Math.cos(elev));
    const vHalf = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * this.camera.aspect);
    // радиус набора в плане (рамка 8,7 клетки). Сверху под 40° доска в кадре ниже, чем её диагональ,
    // поэтому камера ближе описанной сферы: набор с фигурами занимает около 70% меньшей стороны кадра
    const r = 4.35 * Math.SQRT2 * CHESS_SQUARE;
    const d = (r / Math.sin(Math.min(vHalf, hHalf))) * 0.84;
    const pos = this.chessCenter.clone().addScaledVector(dir, d);
    return { angle: Math.atan2(pos.x, pos.z), radius: Math.hypot(pos.x, pos.z), height: pos.y, target: this.chessCenter.clone(), shift: 0 };
  }

  /** С обеих сторон стола смотрим поверх края кружки, обходя крышку ноутбука. */
  private coffeePose(): Pose {
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const d = 0.097 / Math.sin(Math.min(halfFov, Math.atan(Math.tan(halfFov) * this.camera.aspect)));
    const side = this.launchFrom === 'back' ? -1 : 1;
    const direction = new THREE.Vector3(-0.32, 0.63, side * 0.78).normalize();
    const pos = MUG_CENTER.clone().addScaledVector(direction, d);
    return { angle: Math.atan2(pos.x, pos.z), radius: Math.hypot(pos.x, pos.z), height: pos.y, target: MUG_CENTER.clone(), shift: 0 };
  }

  async approachCoffee(): Promise<boolean> {
    if (this.view !== 'back' && this.view !== 'front') return false;
    this.launchFrom = this.view;
    this.setView('coffee');
    if (!this.opts.reducedMotion) {
      await this.animate('coffee', this.coffeePose(), 1200, 0);
      await new Promise((resolve) => setTimeout(resolve, 160));
    }
    return !this.disposed && this.currentView === 'coffee';
  }

  /**
   * «Сыграть в шахматы»: камера из текущего ракурса подлетает к доске (CHESS_MS), затем пешка e2 делает ход
   * на e3 (PAWN_MS). true — всё доиграно и можно открывать сайт; false — прервано (размонтирование, сброс).
   * Повторный вызов во время подлёта ничего не запускает.
   */
  async playChess(): Promise<boolean> {
    if (this.view !== 'back' && this.view !== 'front') return false;
    this.launchFrom = this.view;
    this.setView('chess');
    if (!this.opts.reducedMotion) {
      await this.animate('chess', this.chessPose(), CHESS_MS, 0);
      if (this.disposed || (this.view as DeskView) !== 'chess') return false;
      this.pose = this.chessPose();
      await new Promise<void>((done) => {
        this.pawn = { elapsed: 0, last: performance.now(), done };
        this.start();
      });
      if (this.disposed || (this.view as DeskView) !== 'chess') return false;
      this.pawnMoves++;
      await new Promise((r) => setTimeout(r, PAWN_HOLD_MS));
    }
    return !this.disposed && (this.view as DeskView) === 'chess';
  }

  /** Вернулись со страницы тренера (кэш «Назад»): пешка снова на e2, камера в том ракурсе, откуда начинали. */
  resetChess(): void {
    if (this.view !== 'chess') return;
    this.finishAnim();
    this.finishPawn();
    this.chess?.setPawn(0);
    this.renderer.shadowMap.needsUpdate = true;
    this.snap(this.launchFrom);
  }

  private finishPawn(): void {
    const p = this.pawn;
    this.pawn = null;
    p?.done();
  }

  /** Кадр, который сейчас на канвасе, — держим его поверх, пока игра готовится. */
  captureFrame(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  /**
   * Кадр облёта в точке e ∈ [0, 1] (0 — сзади, 1 — спереди) без смены ракурса посетителя.
   * Нужен scripts/capture-previews.mjs: из этих кадров собран облегчённый режим (StaticDesk).
   */
  previewOrbit(e: number): {
    screen: { x: number; y: number; w: number; h: number };
    hint: { x: number; y: number };
    chess: { x: number; y: number; w: number; h: number };
    coffee: { x: number; y: number; w: number; h: number };
  } {
    this.finishAnim();
    this.parallax.set(0, 0);
    this.pose = this.orbitPose(POSE_BACK, POSE_FRONT, orbitEase(Math.min(1, Math.max(0, e))), 0.04);
    this.applyPose();
    this.renderOnce();
    return { screen: this.screenRect(), hint: this.hintPoint(), chess: this.chessRect(), coffee: this.coffeeRect() };
  }

  snap(v: 'back' | 'front'): void {
    this.finishAnim();
    this.pose = clonePose(v === 'front' ? POSE_FRONT : POSE_BACK);
    this.setView(v);
    this.applyPose();
    this.renderOnce();
  }

  private setView(v: DeskView): void {
    if (this.view === v) return;
    this.view = v;
    this.opts.onView(v);
  }

  /** Прервать текущее движение, не оставив висящих промисов. */
  private finishAnim(): void {
    const a = this.anim;
    this.anim = null;
    a?.done();
  }

  private animate(kind: CameraMove, to: Pose, ms: number, lift: number): Promise<void> {
    this.finishAnim();
    return new Promise((done) => {
      const ease = kind === 'orbit' ? orbitEase : bezier(DOLLY_EASE);
      // отсчёт — с первого кадра анимации: долгий кадр сразу после клика не съедает начало движения
      this.anim = { kind, from: clonePose(this.pose), to, elapsed: 0, last: performance.now(), ms, ease, lift, done };
      this.start();
    });
  }

  /** Облёт: угол, радиус и высота по орбите вокруг стола, кратчайшим путём через свободную правую сторону. */
  private orbitPose(from: Pose, to: Pose, e: number, lift: number): Pose {
    // Дуга идёт вокруг экрана ноутбука, а не вокруг начала координат: иначе вращение «вокруг ноутбука»
    // на глаз то быстрее, то медленнее (37 → 28°/с), хотя угол мира меняется ровно. Крайние позы те же.
    const px = SCREEN_CENTER.x;
    const pz = SCREEN_CENTER.z;
    const polar = (p: Pose) => {
      const x = Math.sin(p.angle) * p.radius - px;
      const z = Math.cos(p.angle) * p.radius - pz;
      return { a: Math.atan2(x, z), r: Math.hypot(x, z) };
    };
    const f = polar(from);
    const t = polar(to);
    let da = t.a - f.a;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    const a = f.a + da * e;
    const r = f.r + (t.r - f.r) * e;
    const x = px + Math.sin(a) * r;
    const z = pz + Math.cos(a) * r;
    return {
      angle: e >= 1 ? to.angle : Math.atan2(x, z),
      radius: e >= 1 ? to.radius : Math.hypot(x, z),
      height: from.height + (to.height - from.height) * e + Math.sin(Math.PI * e) * lift,
      target: from.target.clone().lerp(to.target, e),
      shift: from.shift + (to.shift - from.shift) * e,
    };
  }

  /**
   * Наезд: расстояние до экрана меняется по логарифму, поэтому видимый размер дисплея растёт
   * с постоянной «скоростью на глаз» (при линейном расстоянии он сначала почти стоит, а в конце взрывается).
   * Направление плавно поворачивается на нормаль экрана.
   */
  private dollyPose(from: Pose, to: Pose, e: number, focus: THREE.Vector3): Pose {
    const p0 = posePosition(from).sub(focus);
    const p1 = posePosition(to).sub(focus);
    const d0 = p0.length();
    const d1 = p1.length();
    const dir = p0.divideScalar(d0).lerp(p1.divideScalar(d1), e).normalize();
    const pos = focus.clone().addScaledVector(dir, d0 * Math.pow(d1 / d0, e));
    return {
      angle: Math.atan2(pos.x, pos.z),
      radius: Math.hypot(pos.x, pos.z),
      height: pos.y,
      target: from.target.clone().lerp(to.target, e),
      shift: from.shift + (to.shift - from.shift) * e,
    };
  }

  private step(now: number): void {
    const maxStep = Math.max(MAX_STEP_MS, this.frameMs * 1.5);
    const dt = this.lastFrame ? Math.min(Math.max(0, now - this.lastFrame), maxStep) : 1000 / 60;
    const a = this.anim;
    if (a && this.view === 'entering') a.to = this.coverPose();
    if (a && a.kind === 'chess') a.to = this.chessPose();
    if (a && a.kind === 'coffee') a.to = this.coffeePose();
    if (a) {
      // на медленном устройстве кадр до клика мог длиться сотни мс — его не засчитываем в облёт
      a.elapsed += Math.min(Math.max(0, now - a.last), maxStep);
      a.last = now;
      const k = Math.min(1, a.elapsed / a.ms);
      const e = a.ease(k);
      this.pose = a.kind === 'orbit'
        ? this.orbitPose(a.from, a.to, e, a.lift)
        : this.dollyPose(a.from, a.to, e, a.to.target);
      if (k >= 1) {
        this.anim = null;
        this.pose = clonePose(a.to);
        a.done();
      }
    }
    const pw = this.pawn;
    if (pw) {
      pw.elapsed += Math.min(Math.max(0, now - pw.last), maxStep);
      pw.last = now;
      const k = Math.min(1, pw.elapsed / PAWN_MS);
      this.chess?.setPawn(k);
      // тени статичны (autoUpdate выключен): пока пешка идёт, её тень пересчитываем каждый кадр
      this.renderer.shadowMap.needsUpdate = true;
      if (k >= 1) {
        this.pawn = null;
        pw.done();
      }
    }
    // в покое — лёгкий параллакс от курсора (только в заднем ракурсе; передний кадр стоит неподвижно)
    const idle = !this.anim && this.view === 'back' && !this.opts.reducedMotion;
    const tx = idle ? this.pointer.x * 0.03 : 0;
    const ty = idle ? -this.pointer.y * 0.015 : 0;
    // сглаживание по времени, а не по кадрам: одинаково на 60 и 144 Гц (постоянная ≈ 270 мс)
    const follow = 1 - Math.exp(-dt / 270);
    this.parallax.x += (tx - this.parallax.x) * follow;
    this.parallax.y += (ty - this.parallax.y) * follow;
    this.applyPose();
    // экран перерисовываем 10 раз в секунду, только когда он виден и камера стоит: на ходу замершие
    // жители незаметны, а заливка текстуры посреди движения — лишняя работа в кадре
    // у доски экран не перерисовываем: он почти вне кадра, а первая перерисовка после заднего вида
    // (кадр игры на canvas и загрузка текстуры) — это ~0,6 с, ход пешки встал бы на месте
    if (!this.opts.reducedMotion) {
      this.mug.drift(now / 1000);
      for (const w of this.windows) w.snow(now / 1000);
    }
    if (this.view === 'front' && !this.anim && now - this.lastScreenDraw > 100) {
      this.lastScreenDraw = now;
      this.drawScreen(now);
    }
    // адаптивное разрешение: если кадры стабильно дольше 34 мс — снижаем плотность пикселей
    if (this.lastFrame) this.frameMs += (now - this.lastFrame - this.frameMs) * 0.05;
    this.lastFrame = now;
    // разрешение меняем только в покое: смена размера буфера посреди движения сама даёт рывок
    if (this.frameMs > 34 && this.dpr > 1 && !this.anim) {
      this.dpr = Math.max(1, this.dpr - 0.25);
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(this.size.w, this.size.h, false);
      this.frameMs = 20;
    }
  }

  // ------------------------------------------------------------------ цикл

  setSize(w: number, h: number): void {
    if (w < 2 || h < 2) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.wide = this.camera.aspect > 1.2;
    // горизонтальный угол обзора ≈ 44°: на узком экране ноутбук целиком в кадре
    const hHalf = (22 * Math.PI) / 180;
    this.camera.fov = Math.max(34, (2 * Math.atan(Math.tan(hHalf) / this.camera.aspect) * 180) / Math.PI);
    this.camera.updateProjectionMatrix();
    // после изменения окна подъезд нацеливается на новое «экран закрыл окно», крупный план доски — так же
    if (this.view === 'entering' && !this.anim) this.pose = this.coverPose();
    if (this.view === 'chess' && !this.anim) this.pose = this.chessPose();
    if (this.view === 'coffee' && !this.anim) this.pose = this.coffeePose();
    this.applyPose();
    this.renderOnce();
  }

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      this.step(now);
      this.renderer.render(this.scene, this.camera);
      this.opts.onFrame?.();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    this.lastFrame = 0;
    cancelAnimationFrame(this.raf);
  }

  renderOnce(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    this.opts.onFrame?.();
  }

  /** Прямоугольник дисплея в CSS-пикселях канваса. */
  screenRect(): { x: number; y: number; w: number; h: number } {
    const right = new THREE.Vector3(1, 0, 0);
    const pts = [-1, 1].flatMap((sx) =>
      [-1, 1].map((sy) =>
        this.project(SCREEN_CENTER.clone().addScaledVector(right, sx * SCREEN.halfW).addScaledVector(SCREEN_UP, (sy * SCREEN_H) / 2)),
      ),
    );
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  /** Точка на задней крышке — там лежит кнопка «Открыть ноутбук». */
  hintPoint(): { x: number; y: number } {
    return this.project(LID_BACK.clone().add(new THREE.Vector3(-0.04, 0.02, 0)));
  }

  /** Прямоугольник шахматного набора в CSS-пикселях канваса (кнопка «Сыграть в шахматы» встаёт рядом). */
  chessRect(): { x: number; y: number; w: number; h: number } {
    return this.projectBounds(this.chessCorners);
  }

  coffeeRect(): { x: number; y: number; w: number; h: number } {
    return this.projectBounds(this.mugCorners);
  }

  private projectBounds(corners: THREE.Vector3[]) {
    const pts = corners.map((c) => this.project(c.clone()));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  private project(v: THREE.Vector3): { x: number; y: number } {
    const p = v.project(this.camera);
    const { w, h } = this.size;
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.finishAnim();
    this.finishPawn();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
        for (const v of Object.values(x)) if (v instanceof THREE.Texture) textures.add(v);
        x.dispose();
      });
    });
    textures.forEach((t) => t.dispose());
    this.windows.forEach((w) => w.dispose());
    this.spot?.shadow.dispose();
    this.screenLight?.dispose();
    this.screenTex.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

function posePosition(p: Pose): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(p.angle) * p.radius, p.height, Math.cos(p.angle) * p.radius);
}

function clonePose(p: Pose): Pose {
  return { ...p, target: p.target.clone() };
}
