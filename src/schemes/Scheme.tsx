import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SchemeDef } from './data';
import './scheme.css';

const NODE_H = 64;
const GAP = 20;
/** Уже этой ширины на слой схема встаёт вертикально. */
const LAYER_MIN = 176;

interface Box { x: number; y: number; w: number }

/** Раскладка по слоям: слева направо, если хватает ширины, иначе сверху вниз. */
function layout(def: SchemeDef, width: number): { boxes: Map<string, Box>; height: number; across: boolean } {
  const across = width >= def.layers.length * LAYER_MIN;
  const boxes = new Map<string, Box>();
  const deepest = Math.max(...def.layers.map((l) => l.length));
  if (across) {
    const gap = Math.min(88, (width / def.layers.length) * 0.28);
    const w = (width - gap * (def.layers.length - 1)) / def.layers.length;
    const height = deepest * NODE_H + (deepest - 1) * GAP;
    def.layers.forEach((layer, i) => {
      const own = layer.length * NODE_H + (layer.length - 1) * GAP;
      layer.forEach((node, j) => boxes.set(node.id, { x: i * (w + gap), y: (height - own) / 2 + j * (NODE_H + GAP), w }));
    });
    return { boxes, height, across };
  }
  // слой стоит одним рядом, пока узлы не уже 100 px; иначе переносится по два
  const fits = Math.floor((width + 12) / 112);
  let y = 0;
  for (const layer of def.layers) {
    const per = layer.length <= fits ? layer.length : 2;
    for (let k = 0; k < layer.length; k += per) {
      const row = layer.slice(k, k + per);
      const w = row.length === 1 ? Math.min(width, Math.max(width * 0.62, 180)) : (width - 12 * (row.length - 1)) / row.length;
      row.forEach((node, j) => boxes.set(node.id, { x: row.length === 1 ? (width - w) / 2 : j * (w + 12), y, w }));
      y += NODE_H + 12;
    }
    y += 24;
  }
  return { boxes, height: y - 36, across };
}

function curve(a: Box, b: Box, across: boolean): string {
  // узлы одного слоя соединяются напрямую
  if (across && a.x === b.x) {
    const down = b.y > a.y;
    return `M${a.x + a.w / 2} ${down ? a.y + NODE_H : a.y}L${b.x + b.w / 2} ${down ? b.y : b.y + NODE_H}`;
  }
  if (!across && a.y === b.y) return `M${a.x + a.w} ${a.y + NODE_H / 2}L${b.x} ${b.y + NODE_H / 2}`;
  if (across) {
    const [x1, y1, x2, y2] = [a.x + a.w, a.y + NODE_H / 2, b.x, b.y + NODE_H / 2];
    const m = (x1 + x2) / 2;
    return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
  }
  const [x1, y1, x2, y2] = [a.x + a.w / 2, a.y + NODE_H, b.x + b.w / 2, b.y];
  const m = (y1 + y2) / 2;
  return `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
}

/** Схема проекта. Шаг из списка подсвечивает свой путь. */
export function Scheme({ def }: { def: SchemeDef }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState({ id: def.id, step: 0 });
  const step = picked.id === def.id ? picked.step : 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { boxes, height, across } = useMemo(() => layout(def, width || 320), [def, width]);
  const path = def.steps[step]!.path;
  const lit = (a: string, b: string) => path.some((id, i) => id === a && path[i + 1] === b);
  const edges = [...def.edges].sort((x, y) => Number(lit(...x)) - Number(lit(...y)));

  return (
    <div className="scheme" data-testid={`scheme-${def.id}`}>
      <div ref={ref} className="scheme__plan" style={{ height }} role="img" aria-label={`Схема «${def.title}»: ${def.layers.flat().map((x) => x.name).join(', ')}`}>
        <svg width={width} height={height} aria-hidden="true">
          {width > 0 && edges.map(([a, b]) => (
            <path key={`${def.id}${a}${b}`} className={lit(a, b) ? 'is-lit' : undefined} d={curve(boxes.get(a)!, boxes.get(b)!, across)} />
          ))}
        </svg>
        {def.layers.flat().map((node) => {
          const b = boxes.get(node.id)!;
          return (
            <div key={node.id} className={`scheme__node${path.includes(node.id) ? ' is-lit' : ''}`} style={{ left: b.x, top: b.y, width: b.w, height: NODE_H }}>
              <span>{node.name}</span>
              {node.tech && <small>{node.tech}</small>}
            </div>
          );
        })}
      </div>
      <ol className="scheme__steps">
        {def.steps.map((s, i) => (
          <li key={s.text}>
            <button type="button" aria-pressed={i === step} onClick={() => setPicked({ id: def.id, step: i })}>{s.text}</button>
          </li>
        ))}
      </ol>
    </div>
  );
}
