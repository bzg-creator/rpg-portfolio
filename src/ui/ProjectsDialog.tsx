import { useEffect, useId, useRef, type ReactNode } from 'react';
import { BUILDINGS, PROJECTS, getBuilding, projectsForBuilding, type Project } from '../data/projects';

interface Props {
  open: boolean;
  /** Если задано — карточка показывает проекты этого здания. */
  buildingId?: string;
  onClose: () => void;
}

/** Модальная карточка проектов на нативном <dialog>: ловушка фокуса и Esc из коробки. */
export function ProjectsDialog({ open, buildingId, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const downOnBackdrop = useRef(false);
  const titleId = useId();
  const upcomingId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const building = buildingId ? getBuilding(buildingId) : undefined;
  const projects = building ? projectsForBuilding(building.id) : PROJECTS;
  const upcoming = BUILDINGS.filter((b) => projectsForBuilding(b.id).length === 0);

  return (
    <dialog
      ref={ref}
      className="projects-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        // закрываем только если и нажатие, и отпускание пришлись на подложку
        // (выделение текста, начатое в панели, окно не закрывает)
        if (downOnBackdrop.current && e.target === e.currentTarget) onClose();
        downOnBackdrop.current = false;
      }}
    >
      <div className="panel">
        <header className="panel__header">
          <div>
            <p className="eyebrow">{building ? `Здание · ${building.name}` : 'Доска проектов'}</p>
            <h2 id={titleId} className="pixel-title">
              {building ? building.name : 'Все проекты'}
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть карточку проектов">
            <span aria-hidden="true">✕</span>
          </button>
        </header>

        <div className="panel__body" ref={bodyRef}>
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}

          {!building && upcoming.length > 0 && (
            <section className="upcoming" aria-labelledby={upcomingId}>
              <h3 id={upcomingId} className="section-title">Скоро в деревне</h3>
              <ul>
                {upcoming.map((b) => (
                  <li key={b.id}>
                    <strong>{b.name}</strong>: {b.blurb}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <footer className="panel__footer">
          <button type="button" className="btn btn--primary" onClick={onClose}>
            {building ? 'Вернуться в зал' : 'Вернуться в игру'}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/**
 * Содержимое кейса. Одна и та же карточка показывается у банкира в игре,
 * на доске проектов и по прямой ссылке с лендинга.
 * Показываем только заполненные поля (src/data/projects.ts): пустые не выводятся заглушками.
 * titled=false — заголовок уже есть у окна (диалог кейса).
 */
export function ProjectCard({ project: p, titled = true }: { project: Project; titled?: boolean }) {
  const facts: Array<[string, ReactNode]> = [];
  if (p.description) facts.push(['Описание', p.description]);
  if (p.role) facts.push(['Моя роль', p.role]);
  if (p.stack && p.stack.length > 0)
    facts.push([
      'Стек',
      <ul className="chips">
        {p.stack.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>,
    ]);
  const links = [p.code, p.demo].filter((l): l is NonNullable<typeof l> => !!l);
  if (links.length || p.linkStatus)
    facts.push([
      'Ссылки',
      <span className="links">
        {links.map((l) => (
          <a key={l.href} className="btn" href={l.href} target="_blank" rel="noopener noreferrer">
            {l.label}
            <span className="sr-only">&nbsp;(откроется в новой вкладке)</span>
          </a>
        ))}
        {p.linkStatus && (
          <span className="links__status">
            {p.linkStatus}
          </span>
        )}
      </span>,
    ]);
  return (
    <article className="project" data-project={p.id}>
      {titled && (
        <div className="project__head">
          <h3 className="project__title">{p.title}</h3>
        </div>
      )}
      {p.tagline && <p className="project__tagline">{p.tagline}</p>}

      {p.screenshot && (
        <figure className="project__shot">
          <img src={p.screenshot.src} alt={p.screenshot.alt} loading="lazy" />
        </figure>
      )}

      {facts.length > 0 ? (
        <dl className="project__facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="project__soon">Подробности кейса скоро появятся.</p>
      )}
    </article>
  );
}
