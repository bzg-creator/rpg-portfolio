import { useEffect, useId, useRef } from 'react';
import { Scheme } from '../schemes/Scheme';
import { schemeById } from '../schemes/data';
import { PROJECTS, getBuilding, projectsForBuilding, type Project } from '../data/projects';
import { ProjectPicture } from './ProjectPicture';

interface Props {
  open: boolean;
  /** Если задано, доска показывает проекты этого здания. */
  buildingId?: string;
  onClose: () => void;
  onOpenCase: (projectId: string) => void;
}

/** Доска проектов в деревне: картинки с подписями, нажатие открывает кейс. */
export function ProjectsDialog({ open, buildingId, onClose, onOpenCase }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const downOnBackdrop = useRef(false);
  const titleId = useId();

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

  return (
    <dialog
      ref={ref}
      className="projects-dialog board-dialog"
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
          <h2 id={titleId} className="pixel-title">
            {building ? building.name : 'Все проекты'}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть карточку проектов">
            <span aria-hidden="true">✕</span>
          </button>
        </header>

        <div className="panel__body" ref={bodyRef}>
          <ul className="board">
            {projects.map((p) => (
              <li key={p.id} className="board__item" data-project={p.id}>
                <ProjectPicture project={p} plain />
                <p className="board__place">{getBuilding(p.buildingId)?.name}</p>
                <h3>
                  <button type="button" onClick={() => onOpenCase(p.id)}>{p.title}</button>
                </h3>
                {p.tagline && <p>{p.tagline}</p>}
              </li>
            ))}
          </ul>
        </div>

        <footer className="panel__footer">
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Вернуться в игру
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/**
 * Содержимое кейса. Одна и та же карточка открывается у жителей деревни, с доски проектов,
 * на главной и по прямой ссылке. Пустые поля (src/data/projects.ts) не выводятся.
 */
export function ProjectCard({ project: p }: { project: Project }) {
  const scheme = schemeById(p.id);
  const links = [p.demo, p.code].filter((l): l is NonNullable<typeof l> => !!l);
  return (
    <article className="project" data-project={p.id}>
      <div className="project__top">
        <ProjectPicture project={p} />
        <div className="project__lead">
          {p.tagline && <p className="project__tagline">{p.tagline}</p>}
          {(links.length > 0 || p.linkStatus) && (
            <div className="project__links">
              {links.map((l) =>
                l.href.startsWith('#') ? (
                  <a key={l.href} className="btn" href={l.href}>{l.label}</a>
                ) : (
                  <a key={l.href} className="btn" href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.label}
                    <span className="sr-only">&nbsp;(откроется в новой вкладке)</span>
                  </a>
                ),
              )}
              {p.linkStatus && <span className="links__status">{p.linkStatus}</span>}
            </div>
          )}
          {p.description && <p className="project__about">{p.description}</p>}
          {p.role && <p className="project__stack"><b>Моя роль:</b> {p.role}</p>}
          {p.stack && p.stack.length > 0 && <p className="project__stack"><b>Стек:</b> {p.stack.join(', ')}</p>}
          {!p.tagline && !p.description && <p className="project__soon">Подробности кейса скоро появятся.</p>}
        </div>
      </div>

      {scheme && (
        <section className="project__how">
          <h3>Как устроено</h3>
          <Scheme def={scheme} />
        </section>
      )}
    </article>
  );
}
