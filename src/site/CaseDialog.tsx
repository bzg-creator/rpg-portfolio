import { useEffect, useId, useRef } from 'react';
import { getBuilding, PROJECTS } from '../data/projects';
import { ProjectCard } from '../ui/ProjectsDialog';

interface Props {
  /** id кейса из маршрута; undefined — окно закрыто. */
  projectId?: string;
  onClose: () => void;
}

/**
 * Окно кейса. Открывается по маршруту #/case/<id> или #/play/case/<id> —
 * и с лендинга, и у банкира в игре, и по прямой ссылке. Содержимое — общий ProjectCard.
 */
export function CaseDialog({ projectId, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const downOnBackdrop = useRef(false);
  const titleId = useId();
  const open = projectId !== undefined;
  const project = PROJECTS.find((p) => p.id === projectId);
  const building = project ? getBuilding(project.buildingId) : undefined;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }
    if (!open && dialog.open) dialog.close();
  }, [open, projectId]);

  return (
    <dialog
      ref={ref}
      className="projects-dialog case-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (downOnBackdrop.current && e.target === e.currentTarget) onClose();
        downOnBackdrop.current = false;
      }}
    >
      {open && (
        <div className="panel">
          <header className="panel__header">
            <div>
              <p className="eyebrow">{building ? `Кейс · здание «${building.name}»` : 'Кейс'}</p>
              <h2 id={titleId} className="pixel-title">
                {project ? project.title : 'Кейс не найден'}
              </h2>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть кейс">
              <span aria-hidden="true">✕</span>
            </button>
          </header>
          <div className="panel__body" ref={bodyRef}>
            {project ? (
              <ProjectCard project={project} titled={false} />
            ) : (
              <p>Такого кейса нет. Посмотрите список проектов на главной странице.</p>
            )}
          </div>
          <footer className="panel__footer">
            <button type="button" className="btn btn--primary" onClick={onClose}>
              Закрыть
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
