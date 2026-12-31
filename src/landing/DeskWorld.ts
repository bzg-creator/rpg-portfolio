import * as THREE from 'three';
import { bezier, DOLLY_EASE, orbitEase } from './easing';
import { drawScreen, type ScreenAssets } from './screen';
import { loadDeskModel, type DeskModel } from './deskModel';
import { createNightWindow, nightWindowReady, type NightWindow } from './nightWindow';

/**
 * Рабочий стол в сумерках. Главный объект — ноутбук 16″. Модели и запечённый свет собраны в Blender
 * (scripts/desk3d), в браузере их рисует deskModel.ts. Стол и ноутбук неподвижны — двигается только камера.
 * Единицы — метры; экран смотрит на +Z (и на 20° вверх).
 *
 * Где что менять:
 *  - ракурсы — POSE_BACK / POSE_FRONT ниже, подъезд к экрану — coverPose();
 *  - темп — ORBIT_MS / DOLLY_MS / CHESS_MS / PAWN_MS, кривые — orbitEase / DOLLY_EASE (easing.ts);
 *  - крупный план доски — chessPose();
 *  - модели и свет — scripts/desk3d/scene.py и bake.py, шейдеры — deskModel.ts, содержимое экрана — screen.ts.
 * Места предметов ниже повторяют scene.py: меняй их вместе.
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
  /** Выдержка: вблизи доски и кружки кадр светлее, как у камеры с автоэкспозицией. По умолчанию 1. */
  light?: number;
}

const DESK_TOP = 0.75;
const MUG_POSITION = new THREE.Vector3(-0.268, DESK_TOP, -0.15);
const MUG_CENTER = MUG_POSITION.clone().add(new THREE.Vector3(-0.004, 0.05, 0));
/**
 * Шахматы справа за ноутбуком: видны и сзади, и после облёта, не закрывают экран (экран ±0,18 м по X, шахматы правее).
 * CHESS_SQUARE — клетка 2,45 см, доска ≈23 см с рамкой; CHESS_TOP — высота клеток над столом.
 */
const CHESS_POS = new THREE.Vector3(0.345, DESK_TOP, -0.285);
const CHESS_YAW = -0.42;
const CHESS_SQUARE = 0.0245;
const CHESS_TOP = 0.0072;

/** Экран 16″, 16:10: ось шарнира, наклон 20° назад и отступ картинки от шарнира (HINGE, LEAN, SCR_* в scene.py). */
const HINGE = new THREE.Vector3(0, DESK_TOP + 0.0118, -0.1185);
const LEAN = THREE.MathUtils.degToRad(20);
const SCREEN_UP = new THREE.Vector3(0, Math.cos(LEAN), -Math.sin(LEAN));
const SCREEN_W = 0.3449;
const SCREEN_H = 0.2156;
/** Нормаль стекла (наружу, к посетителю). */
const SCREEN_N = new THREE.Vector3(1, 0, 0).cross(SCREEN_UP).normalize();
const SCREEN_CENTER = HINGE.clone().addScaledVector(SCREEN_UP, 0.0252 + SCREEN_H / 2).addScaledVector(SCREEN_N, 0.0003);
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
  private model?: DeskModel;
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
  private size = { w: 1, h: 1 };
  /** Углы шахматного набора в мире: из них — прямоугольник доски для кнопки «Сыграть в шахматы». */
  private chessCorners: THREE.Vector3[] = [];
  private windows: NightWindow[] = [];
  private mugCorners: THREE.Vector3[] = [];
  /** Центр крупного плана доски (мир). */
  private readonly chessCenter = CHESS_POS.clone().add(new THREE.Vector3(0, CHESS_TOP + CHESS_SQUARE * 0.45, 0));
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
    // цветовая кривая — в шейдерах сцены (deskModel.ts)
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.view = opts.initialView;
    this.pose = clonePose(opts.initialView === 'front' ? POSE_FRONT : POSE_BACK);

    this.screenCanvas.width = 1600;
    this.screenCanvas.height = 1000;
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

    this.scene.background = new THREE.Color(0x0b0e17);
    this.buildWindows();
    this.buildCorners();
    this.drawScreen(0);
    this.applyPose();
    this.ready = this.load();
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

  private buildWindows(): void {
    const s = this.scene;
    // Угловое остекление напротив камеры заднего ракурса: на его фоне читается крышка ноутбука.
    // Панорама продолжается через угол, поэтому доли города идут подряд.
    const corner = createNightWindow(1.5, 1.75, { at: [0.755, 0.66], scale: 0.27 });
    corner.group.position.set(-1.84, 1.47, 2.392);
    corner.group.rotation.y = Math.PI;
    const wide = createNightWindow(3.0, 1.75, { at: [0.33, 0.66], scale: 0.24 });
    wide.group.position.set(-2.592, 1.47, 0.88);
    wide.group.rotation.y = Math.PI / 2;
    // Окно за ноутбуком: видно, когда посетитель сел за стол.
    const behind = createNightWindow(3.0, 1.35, { at: [0.56, 0.62], scale: 0.26 }, 0.6);
    behind.group.position.set(0.25, 1.27, -1.492);
    this.windows = [corner, wide, behind];
    s.add(...this.windows.map((w) => w.group));
  }

  /** Углы набора и кружки в мире: по ним кнопки встают рядом с предметами. */
  private buildCorners(): void {
    const set = new THREE.Object3D();
    set.position.copy(CHESS_POS);
    set.rotation.y = CHESS_YAW;
    set.updateMatrixWorld();
    const hw = 4.77 * CHESS_SQUARE;
    this.chessCorners = [0, 1.9 * CHESS_SQUARE].flatMap((y) =>
      [-hw, hw].flatMap((x) => [-hw, hw].map((z) => set.localToWorld(new THREE.Vector3(x, y, z)))),
    );
    for (const x of [-0.075, 0.07]) for (const y of [0, 0.099]) for (const z of [-0.07, 0.07]) this.mugCorners.push(new THREE.Vector3(x, y, z).add(MUG_POSITION));
  }

  private async load(): Promise<void> {
    const cell = new THREE.Vector3(0, 0, -CHESS_SQUARE).applyAxisAngle(new THREE.Vector3(0, 1, 0), CHESS_YAW);
    const model = await loadDeskModel({ screen: this.screenTex, pawnMove: cell, pawnLift: 0.35 * CHESS_SQUARE, steamAt: MUG_POSITION.clone().add(new THREE.Vector3(0, 0.087, 0)) });
    if (this.disposed) {
      model.dispose();
      throw new Error('disposed');
    }
    this.model = model;
    this.scene.add(model.group);

    // Шейдеры и текстуры готовим до показа сцены: иначе предметы, которых нет в заднем кадре, собираются
    // посреди облёта (на D3D11 это 0,5–1,2 с на кадр: камера стоит, потом перескакивает).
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
    this.model?.setExposure(p.light ?? 1);
    // отражение на стекле: сильнее под острым углом, слабее в лоб и почти пропадает вплотную
    if (this.model) {
      const toCam = this.camera.position.clone().sub(SCREEN_CENTER);
      const dist = toCam.length();
      const facing = Math.max(0, toCam.normalize().dot(SCREEN_N));
      const fresnel = 0.18 + 0.6 * Math.pow(1 - facing, 2);
      const near = THREE.MathUtils.clamp((dist - 0.22) / 0.4, 0, 1);
      this.model.setGlass(fresnel * near);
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
    return { angle: Math.atan2(pos.x, pos.z), radius: Math.hypot(pos.x, pos.z), height: pos.y, target: this.chessCenter.clone(), shift: 0, light: 1.75 };
  }

  /** С обеих сторон стола смотрим поверх края кружки, обходя крышку ноутбука. */
  private coffeePose(): Pose {
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const d = 0.1 / Math.sin(Math.min(halfFov, Math.atan(Math.tan(halfFov) * this.camera.aspect)));
    const side = this.launchFrom === 'back' ? -1 : 1;
    const direction = new THREE.Vector3(-0.32, 0.63, side * 0.78).normalize();
    const pos = MUG_CENTER.clone().addScaledVector(direction, d);
    return { angle: Math.atan2(pos.x, pos.z), radius: Math.hypot(pos.x, pos.z), height: pos.y, target: MUG_CENTER.clone(), shift: 0, light: 1.2 };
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
    this.model?.setPawn(0);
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
      light: (from.light ?? 1) + ((to.light ?? 1) - (from.light ?? 1)) * e,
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
      light: (from.light ?? 1) + ((to.light ?? 1) - (from.light ?? 1)) * e,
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
      this.model?.setPawn(k);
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
      this.model?.drift(now / 1000);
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
        this.project(SCREEN_CENTER.clone().addScaledVector(right, sx * (SCREEN_W / 2)).addScaledVector(SCREEN_UP, (sy * SCREEN_H) / 2)),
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
    return this.project(LID_BACK.clone().addScaledVector(SCREEN_UP, -0.058));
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
    this.model?.dispose();
    this.screenTex.dispose();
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
