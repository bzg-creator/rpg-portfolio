import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { getBuilding, PROJECTS, type Project } from '../data/projects';
import { hashFor } from '../site/router';

/** Снимок деревни (public/landing/village-dusk.webp) в мировых пикселях. */
const WORLD = { w: 640, h: 480 };
/** Во сколько раз мир шире окна карты в покое. */
const BASE = 1.25;
const ZOOM = 1.75;
const REST = { x: 318, y: 210 };
/** Здание на снимке: центр и размер области, на которую можно нажать. */
const SPOTS: Record<string, { x: number; y: number; w: number; h: number }> = {
  bank: { x: 320, y: 128, w: 112, h: 92 },
  cafe: { x: 407, y: 138, w: 62, h: 84 },
  'chess-club': { x: 474, y: 136, w: 70, h: 90 },
  workshop: { x: 136, y: 184, w: 76, h: 76 },
};

/** Камера карты: точка мира в центре окна, края снимка в кадр не попадают. */
function camera(at: { x: number; y: number }, zoom: number): CSSProperties {
  const axis = (p: number, size: number) => Math.min(0, Math.max(1 / BASE - zoom, 0.5 / BASE - (p / size) * zoom));
  return { transform: `translate(${axis(at.x, WORLD.w) * 100}%, ${axis(at.y, WORLD.h) * 100}%) scale(${zoom})` };
}

interface Props {
  onOpenCase: (id: string, e: MouseEvent) => void;
  children: ReactNode;
}

/** Проекты, которые живут в зданиях: список рядом приближает карту к дому, нажатие открывает кейс. */
export function VillageMap({ onOpenCase, children }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const homes = PROJECTS.filter((p) => p.buildingId in SPOTS);
  const spot = active ? SPOTS[active] : undefined;
  const watch = (p: Project) => ({
    onPointerEnter: () => setActive(p.buildingId),
    onPointerLeave: () => setActive(null),
  });
  return (
    <div className="village">
      <div className="village__map" aria-hidden="true">
        <div className="village__world" style={camera(spot ?? REST, spot ? ZOOM : 1)}>
          <img src={`${import.meta.env.BASE_URL}landing/village-dusk.webp`} alt="" loading="lazy" />
          {homes.map((p) => {
            const s = SPOTS[p.buildingId]!;
            return (
              <a
                key={p.id}
                href={hashFor({ view: 'landing', caseId: p.id })}
                tabIndex={-1}
                onClick={(e) => onOpenCase(p.id, e)}
                {...watch(p)}
                style={{
                  left: `${((s.x - s.w / 2) / WORLD.w) * 100}%`,
                  top: `${((s.y - s.h / 2) / WORLD.h) * 100}%`,
                  width: `${(s.w / WORLD.w) * 100}%`,
                  height: `${(s.h / WORLD.h) * 100}%`,
                }}
              />
            );
          })}
        </div>
      </div>
      <div className="village__side">
        <h3 className="project-title">Всё это есть в деревне</h3>
        <p className="project-text">У каждого проекта свой дом. Зайдите внутрь или поговорите с жителями: они покажут работы и расскажут об авторе.</p>
        <ul className="village__list">
          {homes.map((p) => (
            <li key={p.id} data-active={active === p.buildingId || undefined} {...watch(p)}>
              <p className="project-place">{getBuilding(p.buildingId)?.name}</p>
              <p className="village__title">
                <a
                  href={hashFor({ view: 'landing', caseId: p.id })}
                  onClick={(e) => onOpenCase(p.id, e)}
                  onFocus={() => setActive(p.buildingId)}
                  onBlur={() => setActive(null)}
                >
                  {p.title}
                </a>
              </p>
            </li>
          ))}
        </ul>
        {children}
      </div>
    </div>
  );
}
