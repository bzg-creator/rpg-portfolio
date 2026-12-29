import * as THREE from 'three';

/** Повторяемые «случайные» числа: куст с одним номером всегда одинаковый. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Лист кофе: тёмный глянцевый, светлая средняя жилка и едва заметные боковые. */
export const coffeeLeafTexture = () =>
  paint(128, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, '#3b6a27');
    g.addColorStop(0.46, '#4a7c31');
    g.addColorStop(0.54, '#427230');
    g.addColorStop(1, '#335f24');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 256);
    c.filter = 'blur(2px)';
    for (let i = 0; i < 8; i++) {
      const y = 6 + i * 30;
      for (const side of [-1, 1]) {
        for (const [dy, style, w] of [[7, 'rgba(24,54,16,0.3)', 9], [0, 'rgba(142,178,92,0.3)', 3]] as const) {
          c.strokeStyle = style;
          c.lineWidth = w;
          c.beginPath();
          c.moveTo(64, y + dy);
          c.quadraticCurveTo(64 + side * 40, y + 10 + dy, 64 + side * 62, y + 44 + dy);
          c.stroke();
        }
      }
    }
    c.filter = 'none';
    c.fillStyle = '#8fb060';
    c.fillRect(62, 0, 4, 256);
  });

/** Гроздь листьев на прозрачном фоне: кроны тенистых деревьев. */
export const canopyTexture = () =>
  paint(256, 256, (c) => {
    const r = seeded(11);
    for (let i = 0; i < 95; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 104;
      c.save();
      c.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
      c.rotate(r() * Math.PI * 2);
      c.fillStyle = `hsl(${84 + r() * 24} ${38 + r() * 14}% ${27 + r() * 18}%)`;
      c.beginPath();
      c.ellipse(0, 0, 17 + r() * 7, 6 + r() * 3, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  });

export const bananaTexture = () =>
  paint(128, 256, (c) => {
    c.fillStyle = '#5d8a35';
    c.fillRect(0, 0, 128, 256);
    const r = seeded(3);
    for (let y = 0; y < 256; y += 3) {
      c.fillStyle = r() > 0.5 ? 'rgba(34,66,18,0.28)' : 'rgba(176,204,96,0.2)';
      c.fillRect(0, y, 128, 1.5);
    }
    c.fillStyle = '#b9c878';
    c.fillRect(59, 0, 10, 256);
  });

export const weaveTexture = () => {
  const t = paint(128, 128, (c) => {
    c.fillStyle = '#4d2f16';
    c.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 4; x++) {
        const px = x * 32 + (y % 2) * 16;
        for (const ox of [0, -128]) {
          const g = c.createLinearGradient(0, y * 16, 0, y * 16 + 15);
          g.addColorStop(0, '#8d6033');
          g.addColorStop(0.4, '#c99a5c');
          g.addColorStop(1, '#6e4722');
          c.fillStyle = g;
          c.beginPath();
          c.roundRect(px + ox + 1, y * 16 + 1, 30, 13, 6);
          c.fill();
        }
      }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 2);
  return t;
};

class Mesher {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  vert(p: THREE.Vector3, u: number, v: number, c: number[]): number {
    this.pos.push(p.x, p.y, p.z);
    this.uv.push(u, v);
    this.col.push(c[0]!, c[1]!, c[2]!);
    return this.pos.length / 3 - 1;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** Лист-полоска, сложенный вдоль жилки. widths задаёт контур от черешка до кончика. */
function blade(m: Mesher, at: THREE.Vector3, dir: THREE.Vector3, len: number, half: number, widths: number[], droop: number, fold: number, c: number[]): void {
  const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
  const top = new THREE.Vector3().crossVectors(side, dir).normalize();
  const n = widths.length - 1;
  let prev: number[] | null = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const mid = at.clone().addScaledVector(dir, len * t).addScaledVector(UP, -droop * len * t * t);
    const w = half * widths[i]!;
    const row = [
      m.vert(mid.clone().addScaledVector(side, -w).addScaledVector(top, w * fold), 0.5 - widths[i]! / 2, 1 - t, c),
      m.vert(mid, 0.5, 1 - t, c),
      m.vert(mid.clone().addScaledVector(side, w).addScaledVector(top, w * fold), 0.5 + widths[i]! / 2, 1 - t, c),
    ];
    if (prev) for (const k of [0, 1]) m.idx.push(prev[k]!, prev[k + 1]!, row[k]!, prev[k + 1]!, row[k + 1]!, row[k]!);
    prev = row;
  }
}

/** Тонкая ветка: трёхгранная трубка из точки в точку. */
function twig(m: Mesher, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, c: number[], sides = 3): void {
  const d = b.clone().sub(a).normalize();
  const s = new THREE.Vector3(1, 0, 0.3).cross(d).normalize();
  const t = d.clone().cross(s);
  const base = m.pos.length / 3;
  for (let i = 0; i <= sides; i++) {
    const g = (i / sides) * Math.PI * 2;
    const o = s.clone().multiplyScalar(Math.cos(g)).addScaledVector(t, Math.sin(g));
    m.vert(a.clone().addScaledVector(o, ra), 0.5, 0, c);
    m.vert(b.clone().addScaledVector(o, rb), 0.5, 1, c);
  }
  for (let i = 0; i < sides; i++) m.idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
}

export interface Bush {
  leaves: THREE.BufferGeometry;
  wood: THREE.BufferGeometry;
  /** Упрощённый куст для дальних рядов: листья крупнее, ягоды нарисованы сразу. */
  far: THREE.BufferGeometry;
  /** Узлы веток, где висят ягоды. */
  nodes: THREE.Vector3[];
}

const LEAF = [0.05, 0.62, 0.94, 1, 0.8, 0.36, 0.02];

/** Куст арабики около двух метров: ярусы горизонтальных веток, листья парами. */
export function coffeeBush(seed: number): Bush {
  const r = seeded(seed);
  const leaves = new Mesher();
  const wood = new Mesher();
  const far = new Mesher();
  const nodes: THREE.Vector3[] = [];
  const bark = [0.34, 0.26, 0.19];
  twig(wood, new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.03, 1.95, 0.02), 0.028, 0.008, bark, 6);
  const tiers = 24;
  for (let i = 0; i < tiers; i++) {
    const h = i / (tiers - 1);
    const y = 0.2 + h * 1.72;
    const reach = (0.42 + 0.4 * Math.sin(Math.PI * Math.min(1, 0.32 + h * 0.72))) * (0.86 + r() * 0.26);
    for (const flip of [0, Math.PI]) {
      const a = i * 1.62 + flip + (r() - 0.5) * 0.5;
      const dir = new THREE.Vector3(Math.cos(a), 0.12 + h * 0.4, Math.sin(a)).normalize();
      const start = new THREE.Vector3(0, y, 0);
      const at = (t: number) => start.clone().addScaledVector(dir, reach * t).addScaledVector(UP, -0.3 * reach * t * t);
      twig(wood, start, at(0.5), 0.008, 0.005, bark);
      twig(wood, at(0.5), at(1), 0.005, 0.002, bark);
      const pairs = 8;
      for (let k = 1; k <= pairs; k++) {
        const t = k / pairs;
        const p = at(t);
        if (k >= 3 && k <= 6 && y > 0.55 && y < 1.75) nodes.push(p.clone());
        for (const s of [-1, 1]) {
          const young = k === pairs || (i >= tiers - 2 && k > 5);
          const shade = 0.72 + r() * 0.42;
          const c = young ? [1.25 * shade, 1.5 * shade, 0.85 * shade] : [shade, shade, shade * 0.95];
          const out = dir.clone().multiplyScalar(0.55 + r() * 0.35)
            .add(new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(s))
            .add(new THREE.Vector3(0, 0.2 - r() * 0.7, 0)).normalize();
          const len = (young ? 0.09 : 0.14) + r() * 0.05;
          blade(leaves, p, out, len, len * 0.215, LEAF, 0.12 + r() * 0.3, 0.22, c);
          if ((k + i + (s > 0 ? 1 : 0)) % 3 === 0) blade(far, p, out, len * 1.7, len * 0.44, [0.1, 1, 0.75, 0.04], 0.3, 0.2, c.map((v) => v * 0.94));
        }
      }
    }
  }
  return { leaves: leaves.geometry(), wood: wood.geometry(), far: far.geometry(), nodes };
}

/** Тенистое дерево: ствол, развилка и карточки листвы. */
export function shadeTree(): { wood: THREE.BufferGeometry; canopy: THREE.BufferGeometry } {
  const r = seeded(77);
  const wood = new Mesher();
  const canopy = new Mesher();
  const bark = [0.42, 0.36, 0.3];
  const fork = new THREE.Vector3(0.12, 3.1, 0.05);
  twig(wood, new THREE.Vector3(0, -0.2, 0), fork, 0.13, 0.09, bark, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r();
    const tip = new THREE.Vector3(Math.cos(a) * (1.5 + r()), 5 + r() * 1.3, Math.sin(a) * (1.5 + r()));
    twig(wood, fork, tip, 0.06, 0.02, bark, 5);
    for (let k = 0; k < 13; k++) {
      const p = tip.clone().add(new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.55, r() - 0.5).multiplyScalar(2.7));
      const n = new THREE.Vector3(r() - 0.5, 0.7 + r(), r() - 0.5).normalize();
      const u = new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, r() * 6.3).cross(n).normalize();
      const v = n.clone().cross(u);
      const s = 0.62 + r() * 0.4;
      const l = 0.75 + r() * 0.5;
      const base = canopy.pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const)
        canopy.vert(p.clone().addScaledVector(u, x * s).addScaledVector(v, y * s), (x + 1) / 2, (y + 1) / 2, [l, l, l]);
      canopy.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const crown = canopy.geometry();
  // крона освещается как объём, а не как отдельные карточки
  const at = crown.getAttribute('position');
  const n = crown.getAttribute('normal');
  const v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.set(at.getX(i) * 0.35, 1.2 + (at.getY(i) - 5) * 0.4, at.getZ(i) * 0.35).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return { wood: wood.geometry(), canopy: crown };
}

export function bananaPlant(): THREE.BufferGeometry {
  const r = seeded(9);
  const m = new Mesher();
  twig(m, new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.05, 2.1, 0), 0.12, 0.07, [0.8, 0.85, 0.55], 8);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + r() * 0.4;
    const d = new THREE.Vector3(Math.cos(a), 0.75 + r() * 0.8, Math.sin(a)).normalize();
    const l = 0.75 + r() * 0.45;
    blade(m, new THREE.Vector3(0.05, 2, 0), d, 1.9 + r() * 0.6, 0.27, [0.12, 0.7, 1, 1, 0.95, 0.75, 0.1], 0.55 + r() * 0.35, 0.35, [l, l, l * 0.9]);
  }
  return m.geometry();
}

/** Пучок травы у корней. */
export function grassTuft(): THREE.BufferGeometry {
  const r = seeded(5);
  const m = new Mesher();
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.3;
    const d = new THREE.Vector3(Math.cos(a), 1.2 + r() * 2.2, Math.sin(a)).normalize();
    const l = 0.8 + r() * 0.5;
    blade(m, new THREE.Vector3(Math.cos(a) * 0.07 * r(), -0.02, Math.sin(a) * 0.07 * r()), d, 0.16 + r() * 0.2, 0.007, [1, 0.8, 0.05], 0.35, 0.2, [0.3 * l, 0.4 * l, 0.13 * l]);
  }
  const g = m.geometry();
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}
