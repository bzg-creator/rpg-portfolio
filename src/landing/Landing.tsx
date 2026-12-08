import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import type React from 'react';
import { getBuilding, PROJECTS } from '../data/projects';
import { displayName, displayRole, FALLBACK, PROFILE } from '../data/profile';
import { hashFor, navigate } from '../site/router';
import { liteDefault, saveLitePref, StaticDesk, type EnterRequest, type LiteView } from './StaticDesk';

const DeskStage = lazy(() => import('./DeskStage'));

/** Ракурс стола переживает уход в деревню: вернувшись, посетитель снова сидит перед экраном. */
let lastView: 'back' | 'front' = 'back';

/** Кадр здания на снимке деревни (public/landing/village-dusk.png, 640×480): центр в мировых пикселях. */
const BUILDING_SHOT: Record<string, { x: number; y: number }> = {
  bank: { x: 320, y: 128 },
  workshop: { x: 136, y: 184 },
  library: { x: 112, y: 338 },
  'chess-club': { x: 472, y: 136 },
};

function shotStyle(buildingId: string): React.CSSProperties | undefined {
  const c = BUILDING_SHOT[buildingId];
  if (!c) return undefined;
  // окно 160×100 мировых пикселей вокруг здания
  const w = 160;
  const h = 100;
  const x = Math.min(640 - w, Math.max(0, c.x - w / 2));
  const y = Math.min(480 - h, Math.max(0, c.y - h / 2));
  return {
    backgroundImage: `url(${import.meta.env.BASE_URL}landing/village-dusk.png)`,
    backgroundSize: `${(640 / w) * 100}% ${(480 / h) * 100}%`,
    backgroundPosition: `${(x / (640 - w)) * 100}% ${(y / (480 - h)) * 100}%`,
  };
}

/** Одна фраза-факт для первого экрана — из данных, без выдумки. */
function heroFact(): string {
  const first = PROJECTS[0];
  if (!first) return 'Первый проект скоро появится в деревне.';
  if (PROJECTS.length === 1) {
    const b = getBuilding(first.buildingId);
    const title = first.title.charAt(0).toLowerCase() + first.title.slice(1);
    return b ? `Сейчас открыт ${b.name.toLowerCase()}, в нём ${title}.` : `Сейчас в деревне ${title}.`;
  }
  const names = [...new Set(PROJECTS.map((p) => getBuilding(p.buildingId)?.name.toLowerCase()).filter(Boolean))];
  if (names.length < 2) return `Сейчас в деревне проектов: ${PROJECTS.length}.`;
  return `Сейчас открыты ${names.slice(0, -1).join(', ')} и ${names[names.length - 1]}.`;
}

interface Props {
  visible: boolean;
  onEnter: (req: EnterRequest) => void;
  onOpenCase: (projectId: string) => void;
  /** Наведение на «Войти в деревню» — игру можно запускать заранее. */
  onPrewarm: () => void;
  /** Посетитель сел перед экраном — заранее скачиваем картинки игры, не запуская её. */
  onPreload: () => void;
}

function scrollToId(e: MouseEvent, id: string): void {
  e.preventDefault();
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  el.focus({ preventScroll: true });
}

export function Landing({ visible, onEnter, onOpenCase, onPrewarm, onPreload }: Props) {
  const [mode] = useState(liteDefault);
  /** Облегчённый режим: без three.js, три снимка стола. Без WebGL выбора нет. */
  const [lite, setLite] = useState(mode.lite);
  // 3D-сцена монтируется, только когда лендинг впервые на экране: прямая ссылка в деревню её не грузит
  const [stageWanted, setStageWanted] = useState(visible);
  useEffect(() => {
    if (visible) setStageWanted(true);
  }, [visible]);
  const [deskView, setDeskView] = useState<LiteView>(lastView);
  /** Счётчик кликов «Вид сзади»: сцена обходит стол обратно на каждое новое значение. */
  const [backSignal, setBackSignal] = useState(0);
  /** Строка под сценой для «Сыграть в шахматы», когда рядом с доской нет места (узкий экран). */
  const [dock, setDock] = useState<HTMLDivElement | null>(null);

  // Ушли в деревню — вернёмся к экрану ноутбука («К рабочему столу» и «Назад» ведут к переднему виду).
  // Вернулись — первый экран снова в окне.
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (!visible) {
      lastView = 'front';
      // сцена сядет перед экраном при возвращении; подписи первого экрана — сразу под этот вид
      if (deskView !== 'entering') setDeskView('front');
    }
    else if (!wasVisible.current) {
      // Вернулись: экран ноутбука сразу в окне. На компьютере сцена — весь первый экран,
      // на телефоне она под текстом, поэтому докручиваем до строки с «Вид сзади» под сценой.
      const row = document.querySelector('.hero__front');
      if (window.matchMedia('(max-width: 860px)').matches && row) row.scrollIntoView({ block: 'end', behavior: 'instant' as ScrollBehavior });
      else window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
    wasVisible.current = visible;
  }, [visible]);
  const atScreen = deskView === 'front' || deskView === 'entering';
  /** Во время входа в кадре только экран: текст вокруг уходит, как в референсе. */
  const entering = deskView === 'entering';

  const onView = (v: LiteView) => {
    setDeskView(v);
    if (v === 'front') {
      lastView = 'front';
      onPreload();
    }
    if (v === 'back') lastView = 'back';
  };

  const toggleLite = () => {
    if (entering || deskView === 'chess') return; // экран уже раскрывается в игру или открывается тренер
    const next = !lite;
    if (lastView === 'front') onPreload(); // новая сцена смонтируется сразу перед экраном
    setLite(next);
    saveLitePref(next);
    // ракурс сохраняется, а подъезд или облёт на полпути начинаются заново
    setDeskView(lastView);
  };

  return (
    <div className="site" data-testid="landing" aria-hidden={!visible} inert={!visible}>
      <a className="skip-link" href="#projects" onClick={(e) => scrollToId(e, 'projects')}>
        К проектам
      </a>
      <header className="site-nav">
        <a
          className="site-nav__brand"
          href="#/"
          aria-label="Мой путь, в начало"
          onClick={(e) => {
            e.preventDefault();
            navigate({ view: 'landing' });
            // назад к началу: первый экран и ноутбук снова крышкой к посетителю (тот же облёт в обратную сторону)
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
            if (deskView === 'front') setBackSignal((n) => n + 1);
          }}
        >
          <span className="site-nav__mark" aria-hidden="true" />
          Мой путь
        </a>
        <nav aria-label="Разделы">
          <ul className="site-nav__links">
            <li><a href="#projects" onClick={(e) => scrollToId(e, 'projects')}>Проекты</a></li>
            <li><a href="#about" onClick={(e) => scrollToId(e, 'about')}>Обо мне</a></li>
            <li><a href="#contacts" onClick={(e) => scrollToId(e, 'contacts')}>Контакты</a></li>
          </ul>
        </nav>
      </header>

      <main>
        <section
          className={`hero${atScreen ? ' hero--front' : ''}${entering ? ' hero--entering' : ''}${deskView === 'returning' ? ' hero--returning' : ''}${deskView === 'chess' ? ' hero--chess' : ''}${lite ? ' hero--lite' : ''}`}
          aria-labelledby="hero-title"
        >
          <div className="hero__copy" data-enter>
            {displayRole && <p className="hero__role">{displayRole}</p>}
            <h1 id="hero-title" className="hero__title">{displayName}</h1>
            <p className="hero__lede">
              {PROFILE.intro ?? 'Я собрал свои проекты в пиксельную деревню.'} {heroFact()}
            </p>
            <div className="hero__actions">
              <a className="l-btn l-btn--primary" href="#projects" onClick={(e) => scrollToId(e, 'projects')}>
                Смотреть проекты
              </a>
              <button type="button" className="l-btn l-btn--ghost" onClick={() => onEnter({ kind: 'quick' })} onPointerEnter={lite ? undefined : onPrewarm}>
                Войти в деревню
              </button>
            </div>
          </div>

          {/* за столом: одна подсказка вместо заголовка */}
          <div className="hero__front" inert={!atScreen}>
            <p className="hero__note">На экране сама деревня. Нажмите «Открыть сайт», и можно гулять по ней.</p>
            <button
              type="button"
              className="desk-btn hero__back"
              onClick={() => setBackSignal((n) => n + 1)}
              disabled={deskView !== 'front'}
            >
              <svg className="desk-btn__icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
                <path d="M3.5 3.5v4.5H8" />
              </svg>
              Вид сзади
            </button>
          </div>

          <div className="hero__stage">
            {!stageWanted ? null : lite ? (
              <StaticDesk visible={visible} initialView={lastView} onViewChange={onView} onEnter={onEnter} backSignal={backSignal} dock={dock} />
            ) : (
              <Suspense fallback={<div className="stage stage--loading" aria-busy="true"><span>Зажигаем лампу…</span></div>}>
                <DeskStage visible={visible} initialView={lastView} onViewChange={onView} onEnter={onEnter} onFallback={() => setLite(true)} backSignal={backSignal} dock={dock} />
              </Suspense>
            )}
          </div>
          <div ref={setDock} className="hero__dock" />

          {!mode.forced && (
            <button type="button" className="lite-toggle" aria-pressed={lite} onClick={toggleLite} disabled={entering || deskView === 'chess'}>
              <span className="lite-toggle__switch" aria-hidden="true" />
              Облегчённый режим
            </button>
          )}
        </section>

        <section id="projects" className="section" tabIndex={-1} aria-labelledby="projects-title">
          <h2 id="projects-title" className="section__title">Проекты</h2>
          <ul className="cards">
            {PROJECTS.map((p) => {
              const b = getBuilding(p.buildingId);
              return (
                <li key={p.id}>
                  <a
                    className="card"
                    href={hashFor({ view: 'landing', caseId: p.id })}
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenCase(p.id);
                    }}
                  >
                    {p.screenshot ? (
                      <img className="card__shot card__shot--img" src={p.screenshot.src} alt={p.screenshot.alt} loading="lazy" />
                    ) : (
                      <span className="card__shot" style={shotStyle(p.buildingId)} aria-hidden="true" />
                    )}
                    <span className="card__title">{p.title}</span>
                    <span className="card__text">{p.tagline ?? 'Описание скоро появится.'}</span>
                    {p.stack && <span className="card__stack">{p.stack.join(', ')}</span>}
                    <span className="card__foot">
                      {b && <span className="card__place">В деревне: {b.name.toLowerCase()}</span>}
                      <span className="card__more" aria-hidden="true">Открыть кейс →</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>

        {PROFILE.experience.length > 0 && (
          <section id="experience" className="section section--experience" tabIndex={-1} aria-labelledby="experience-title">
            <h2 id="experience-title" className="section__title">Опыт</h2>
            <ol className="jobs">
              {PROFILE.experience.map((j) => (
                <li key={j.company} className="job">
                  <div className="job__head">
                    <h3 className="job__role">{j.role}</h3>
                    <p className="job__company">{j.company}, {j.place}</p>
                    <p className="job__period">{j.period}</p>
                  </div>
                  <ul className="job__points">
                    {j.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section id="about" className="section section--about" tabIndex={-1} aria-labelledby="about-title">
          <div className="about">
            <div className="about__col">
              <h2 id="about-title" className="section__title">Обо мне</h2>
              {PROFILE.fullName && <p className="about__name">{PROFILE.fullName}</p>}
              <p className="section__body">{PROFILE.about ?? FALLBACK.about}</p>
              {PROFILE.skills.length > 0 && (
                <dl className="skills">
                  {PROFILE.skills.map((g) => (
                    <div key={g.label} className="skills__row">
                      <dt>{g.label}</dt>
                      <dd>{g.items.join(', ')}</dd>
                    </div>
                  ))}
                  {PROFILE.languages && (
                    <div className="skills__row">
                      <dt>Языки общения</dt>
                      <dd>{PROFILE.languages}</dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
            <div className="about__col">
              {PROFILE.education.length > 0 && (
                <>
                  <h3 className="about__subtitle">Образование</h3>
                  <ul className="studies">
                    {PROFILE.education.map((e) => (
                      <li key={e.title}>
                        <span className="studies__title">{e.title}</span>
                        <span className="studies__detail">{e.detail}</span>
                        <span className="studies__period">{e.period}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {PROFILE.courses.length > 0 && (
                <>
                  <h3 className="about__subtitle">Курсы</h3>
                  <ul className="courses">
                    {PROFILE.courses.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </>
              )}
              <div id="contacts" className="contacts-block" tabIndex={-1}>
                <h2 id="contacts-title" className="section__title section__title--small">Контакты</h2>
                {PROFILE.contacts.length ? (
                  <ul className="contacts">
                    {PROFILE.contacts.map((c) => (
                      <li key={c.href}>
                        <a href={c.href} {...(c.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                          {c.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="section__body">{FALLBACK.contacts}</p>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span>Графика деревни: TheTogi (Starter Village). Слизень: Tiny Tileset. Ноутбук: Innerscene (CC0).</span>
      </footer>
    </div>
  );
}
