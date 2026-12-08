import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Маленькие деревянные шахматы для рабочего стола. Король и конь — те же профили точения и силуэт головы,
 * что на главной шахматного тренера (chess-trainer/src/scene/HeroScene.ts), текстуры дерева рисуются на canvas
 * тем же способом. Остальные фигуры выточены по той же схеме: общий низ Staunton + свой верх.
 *
 * Единицы построения — клетка = 1; набор целиком масштабируется до метров стола (scale).
 * Позиция на доске: ферзевый гамбит, 1.d4 d5 2.c4 e6 3.Nc3 Nf6, как в уроке тренера. Ход белых:
 * по «Сыграть в шахматы» пешка делает 4.e3 (PAWN_MOVE), это легальный и обычный ход в этой позиции.
 */

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grainCanvas(w: number, h: number, base: string, dark: string, seed: number, lines = 140, vertical = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const rnd = mulberry(seed);
  const len = vertical ? h : w;
  const span = vertical ? w : h;
  for (let i = 0; i < lines; i++) {
    const pos = rnd() * span;
    const amp = 2 + rnd() * 10;
    const freq = 0.002 + rnd() * 0.01;
    const phase = rnd() * 6.28;
    g.strokeStyle = dark;
    g.globalAlpha = 0.04 + rnd() * 0.14;
    g.lineWidth = 0.6 + rnd() * 2.6;
    g.beginPath();
    for (let t = 0; t <= len; t += 8) {
      const off = pos + Math.sin(t * freq + phase) * amp + Math.sin(t * freq * 3.1) * amp * 0.25;
      if (vertical) {
        if (t === 0) g.moveTo(off, t);
        else g.lineTo(off, t);
      } else if (t === 0) g.moveTo(t, off);
      else g.lineTo(t, off);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  return c;
}

function woodTexture(base: string, dark: string, seed: number, repeat = 1) {
  const tex = new THREE.CanvasTexture(grainCanvas(256, 512, base, dark, seed, 90));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, 1);
  tex.anisotropy = 4;
  return tex;
}

function boardTexture() {
  const size = 1024;
  const cell = size / 8;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const light = grainCanvas(128, 128, '#c4a37a', '#6e4d2f', 11, 40, true);
  const lightH = grainCanvas(128, 128, '#c0a076', '#6e4d2f', 12, 40, false);
  const dark = grainCanvas(128, 128, '#4a2e1d', '#1c1009', 21, 50, true);
  const darkH = grainCanvas(128, 128, '#472c1a', '#1c1009', 22, 50, false);
  for (let f = 0; f < 8; f++) {
    for (let r = 0; r < 8; r++) {
      const isLight = (f + r) % 2 === 1;
      const src = isLight ? (r % 2 ? light : lightH) : r % 2 ? darkH : dark;
      g.drawImage(src, f * cell, (7 - r) * cell, cell, cell);
      g.strokeStyle = 'rgba(20,12,6,0.35)';
      g.lineWidth = 2;
      g.strokeRect(f * cell, (7 - r) * cell, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------- фигуры ----------

/** Сегментов меньше, чем в тренере: фигура на столе высотой ~4 см. */
const SEGMENTS = 28;

function lathe(points: [number, number][], segments = SEGMENTS) {
  const curve = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getPoints(points.length * 4).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

/** Общий низ Staunton: плинтус, валик, переход в ножку (как в HeroScene). */
const BASE: [number, number][] = [
  [0, 0], [0.355, 0], [0.37, 0.02], [0.37, 0.055], [0.35, 0.075], [0.362, 0.1], [0.345, 0.125],
  [0.3, 0.14], [0.27, 0.165], [0.285, 0.19], [0.255, 0.215],
];
const base = (k: number): [number, number][] => BASE.map(([r, y]) => [r * k, y * k]);

/** Все части фигуры без индексов и с одинаковыми атрибутами — чтобы слить в один меш. */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') n.deleteAttribute(name);
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position!.count * 2), 2));
    return n;
  });
  const g = mergeGeometries(clean);
  if (!g) throw new Error('Не удалось собрать фигуру');
  return g;
}

function kingGeometry() {
  const body = lathe([
    ...BASE,
    [0.205, 0.27], [0.165, 0.4], [0.138, 0.6], [0.122, 0.82], [0.118, 0.98],
    [0.17, 1.02], [0.205, 1.045], [0.2, 1.075], [0.15, 1.095], [0.172, 1.12], [0.14, 1.145],
    [0.14, 1.2], [0.17, 1.3], [0.215, 1.41], [0.238, 1.46], [0.232, 1.49], [0.2, 1.5],
    [0.15, 1.53], [0.09, 1.56], [0.04, 1.575], [0, 1.58],
  ]);
  const v = new THREE.BoxGeometry(0.06, 0.24, 0.06).translate(0, 1.7, 0);
  const h = new THREE.BoxGeometry(0.17, 0.06, 0.06).translate(0, 1.72, 0);
  return merge([body, v, h]);
}

function queenGeometry() {
  const body = lathe([
    ...BASE,
    [0.2, 0.27], [0.155, 0.42], [0.13, 0.62], [0.115, 0.84], [0.112, 0.96],
    [0.165, 1.0], [0.195, 1.025], [0.19, 1.05], [0.14, 1.07], [0.16, 1.1], [0.13, 1.12],
    [0.15, 1.2], [0.2, 1.3], [0.23, 1.36], [0.19, 1.38], [0.12, 1.4], [0.07, 1.42], [0, 1.43],
  ]);
  const ball = new THREE.SphereGeometry(0.06, 14, 10).translate(0, 1.47, 0);
  return merge([body, ball]);
}

function bishopGeometry() {
  return merge([
    lathe([
      ...base(0.9),
      [0.18, 0.26], [0.14, 0.42], [0.11, 0.62], [0.1, 0.72],
      [0.16, 0.75], [0.17, 0.78], [0.12, 0.8], [0.1, 0.82],
      [0.14, 0.9], [0.165, 0.99], [0.15, 1.08], [0.1, 1.15], [0.05, 1.18], [0.06, 1.22], [0.04, 1.26], [0, 1.27],
    ]),
  ]);
}

function rookGeometry() {
  return merge([
    lathe([
      ...base(0.95),
      [0.22, 0.27], [0.2, 0.45], [0.19, 0.62], [0.22, 0.68], [0.26, 0.72], [0.26, 0.84], [0.2, 0.85], [0.19, 0.8], [0, 0.8],
    ]),
  ]);
}

function pawnGeometry() {
  return merge([
    lathe([
      ...base(0.8),
      [0.16, 0.22], [0.12, 0.34], [0.1, 0.44], [0.15, 0.47], [0.15, 0.5], [0.09, 0.52],
      [0.14, 0.58], [0.16, 0.66], [0.13, 0.75], [0.07, 0.8], [0, 0.81],
    ]),
  ]);
}

function knightGeometry() {
  const foot = lathe([...BASE, [0.235, 0.25], [0.25, 0.275], [0.262, 0.3], [0.24, 0.318], [0, 0.32]]);
  const s = new THREE.Shape();
  s.moveTo(-0.215, 0.3);
  s.splineThru([
    new THREE.Vector2(-0.25, 0.46),
    new THREE.Vector2(-0.245, 0.64),
    new THREE.Vector2(-0.2, 0.82),
    new THREE.Vector2(-0.12, 0.96),
    new THREE.Vector2(-0.05, 1.06),
    new THREE.Vector2(-0.015, 1.15),
  ]);
  s.lineTo(0.03, 1.12);
  s.splineThru([
    new THREE.Vector2(0.045, 1.05),
    new THREE.Vector2(0.1, 1.0),
    new THREE.Vector2(0.2, 0.9),
    new THREE.Vector2(0.3, 0.77),
    new THREE.Vector2(0.355, 0.69),
    new THREE.Vector2(0.35, 0.635),
    new THREE.Vector2(0.3, 0.615),
    new THREE.Vector2(0.22, 0.625),
    new THREE.Vector2(0.15, 0.6),
    new THREE.Vector2(0.115, 0.54),
    new THREE.Vector2(0.13, 0.46),
    new THREE.Vector2(0.18, 0.38),
    new THREE.Vector2(0.2, 0.3),
  ]);
  s.closePath();
  const depth = 0.2;
  const head = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.03, bevelSegments: 3, curveSegments: 20 });
  head.translate(0, 0, -depth / 2);
  // морда уже затылка, как у точёного коня
  const pos = head.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const k = 1 - 0.32 * THREE.MathUtils.smoothstep(x, -0.05, 0.36) - 0.12 * THREE.MathUtils.smoothstep(y, 0.8, 1.15);
    pos.setZ(i, pos.getZ(i) * k);
  }
  head.computeVertexNormals();
  return merge([foot, head]);
}

type Kind = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';

/** 1.d4 d5 2.c4 e6 3.Nc3 Nf6: белые снизу (ближе к тому, кто сидит за ноутбуком). */
const POSITION = 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR';

function parse(fen: string): Array<{ kind: Kind; white: boolean; file: number; rank: number }> {
  const out: Array<{ kind: Kind; white: boolean; file: number; rank: number }> = [];
  fen.split('/').forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      const n = Number(ch);
      if (n) {
        file += n;
        continue;
      }
      out.push({ kind: ch.toLowerCase() as Kind, white: ch === ch.toUpperCase(), file, rank: 7 - i });
      file++;
    }
  });
  return out;
}

/** Ход пешки по «Сыграть в шахматы»: 4.e3 (e2 → e3), клетки — [вертикаль, горизонталь] от a1. */
export const PAWN_MOVE = { from: [4, 1], to: [4, 2] } as const;

export interface ChessSet {
  group: THREE.Group;
  /** Углы набора в координатах группы: по ним считается область ссылки на экране. */
  corners: THREE.Vector3[];
  /** Высота клеток над столом, м: центр кадра крупного плана. */
  top: number;
  /**
   * Пешка e2 из PAWN_MOVE: k ∈ [0, 1] — доля хода. Пешка чуть поднимается над доской и мягко встаёт на e3;
   * k = 0 — исходная клетка (ход можно проиграть заново).
   */
  setPawn(k: number): void;
}

/**
 * Доска с рамкой и 32 фигуры. Фигуры одного вида и цвета — один InstancedMesh (12 вызовов отрисовки).
 * square — сторона клетки в метрах.
 */
export function createChessSet(square: number): ChessSet {
  const group = new THREE.Group();
  const frameTex = woodTexture('#3e2617', '#140a04', 31, 4);
  const boardTex = boardTexture();
  const frameMat = new THREE.MeshStandardMaterial({ map: frameTex, roughness: 0.68 });
  const S = square;
  const boardH = 0.12;
  const board = new THREE.Mesh(new THREE.BoxGeometry(8 * S, boardH * S, 8 * S), [
    frameMat,
    frameMat,
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: 0x1b120b, roughness: 0.9 }),
    frameMat,
    frameMat,
  ]);
  board.position.y = (0.2 - boardH / 2) * S;
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(8.7 * S, 0.18 * S, 8.7 * S), frameMat);
  frame.position.y = 0.09 * S;
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);
  group.add(contactShadow(9.6 * S));
  const top = 0.2 * S;

  const boxwood = new THREE.MeshStandardMaterial({ map: woodTexture('#e2cfaa', '#a98a5c', 41, 3), roughness: 0.55 });
  const walnut = new THREE.MeshStandardMaterial({ map: woodTexture('#5a3520', '#1f0f06', 51, 3), roughness: 0.58 });
  const geos: Record<Kind, THREE.BufferGeometry> = {
    k: kingGeometry(),
    q: queenGeometry(),
    r: rookGeometry(),
    b: bishopGeometry(),
    n: knightGeometry(),
    p: pawnGeometry(),
  };
  const pieces = parse(POSITION);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const scale = new THREE.Vector3(S, S, S);
  const up = new THREE.Vector3(0, 1, 0);
  const at = (file: number, rank: number, y = top) => new THREE.Vector3((file - 3.5) * S, y, (3.5 - rank) * S);
  const isMover = (p: { kind: Kind; white: boolean; file: number; rank: number }) =>
    p.kind === 'p' && p.white && p.file === PAWN_MOVE.from[0] && p.rank === PAWN_MOVE.from[1];
  // Ходящая пешка — отдельный меш, а не экземпляр InstancedMesh: на ходу меняется только её матрица.
  // Перезагрузка буфера экземпляров вместе с пересчётом теней на D3D11 (ANGLE) стоила ~0,4 с на кадр.
  let pawn: THREE.Mesh | null = null;
  for (const kind of Object.keys(geos) as Kind[]) {
    for (const white of [true, false]) {
      const all = pieces.filter((p) => p.kind === kind && p.white === white);
      const mover = all.find(isMover);
      const list = all.filter((p) => !isMover(p));
      if (mover) {
        pawn = new THREE.Mesh(geos[kind], white ? boxwood : walnut);
        pawn.position.copy(at(mover.file, mover.rank));
        pawn.quaternion.setFromAxisAngle(up, ((mover.file * 7 + mover.rank * 3) % 5) * 0.3);
        pawn.scale.copy(scale);
        pawn.castShadow = true;
        pawn.receiveShadow = true;
        group.add(pawn);
      }
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(geos[kind], white ? boxwood : walnut, list.length);
      list.forEach((p, i) => {
        // конь вполоборота к противнику, чтобы со стула был виден силуэт головы;
        // остальные чуть повёрнуты: на настоящей доске фигуры стоят не по линейке
        const yaw = kind === 'n' ? (white ? 0.6 : Math.PI + 0.6) + (i ? 0.15 : -0.1) : ((p.file * 7 + p.rank * 3) % 5) * 0.3;
        q.setFromAxisAngle(up, yaw);
        m.compose(at(p.file, p.rank), q, scale);
        mesh.setMatrixAt(i, m);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  const hw = 4.35 * S;
  const corners = [0, 1.9 * S].flatMap((y) =>
    [-hw, hw].flatMap((x) => [-hw, hw].map((z) => new THREE.Vector3(x, y, z))),
  );
  const from = at(PAWN_MOVE.from[0], PAWN_MOVE.from[1]);
  const to = at(PAWN_MOVE.to[0], PAWN_MOVE.to[1]);
  const mover = pawn as THREE.Mesh | null;
  const setPawn = (k: number) => {
    if (!mover) return;
    const t = THREE.MathUtils.clamp(k, 0, 1);
    // путь — плавный in-out, подъём — полсинусоиды: в середине пешка на 0,35 клетки над доской, к концу мягко садится
    const e = t * t * (3 - 2 * t);
    mover.position.lerpVectors(from, to, e);
    mover.position.y = top + Math.sin(Math.PI * t) * 0.35 * S;
  };
  return { group, corners, top, setPawn };
}

/** Мягкое затемнение под доской (как у ноутбука): набор стоит на столе, а не парит над ним. */
function contactShadow(size: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.filter = 'blur(9px)';
  g.fillStyle = 'rgba(0,0,0,0.9)';
  g.fillRect(22, 22, 84, 84);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.7 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.0008;
  mesh.renderOrder = 1;
  return mesh;
}
