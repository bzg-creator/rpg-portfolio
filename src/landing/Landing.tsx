import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import { PROJECTS } from '../data/projects';
import { displayName, displayRole, FALLBACK, PROFILE } from '../data/profile';
import { hashFor, navigate } from '../site/router';
import { Schemes } from '../schemes/SchemesSection';
import { ProjectPicture } from '../ui/ProjectPicture';
import { preloadDesk } from './deskAssets';
import { VillageMap } from './VillageMap';
import { WorkResults } from './WorkResults';
import { hasWebGL, liteDefault, saveLitePref, StaticDesk, type EnterRequest, type LiteView } from './StaticDesk';

const DeskStage = lazy(() => {
  preloadDesk();
  return import('./DeskStage');
});
const ChessLesson = lazy(() => import('../chess/ChessLesson'));

const chess = PROJECTS.find((p) => p.id === 'chess')!;
const coffee = PROJECTS.find((p) => p.id === 'coffee')!;
/** Рабочие проекты стоят первыми, рядом и на равных. */
const duo = PROJECTS.filter((p) => p.id === 'fintech' || p.id === 'taxi');

/** Ракурс стола переживает уход в деревню: вернувшись, посетитель снова сидит перед экраном. */
let lastView: 'back' | 'front' = 'back';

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
  const [copyStatus, setCopyStatus] = useState('');
  const email = PROFILE.contacts.find(c => c.href.startsWith('mailto:'))?.href.slice(7);
  async function copyAddress() {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopyStatus('Адрес скопирован');
    } catch {
      setCopyStatus('Выделите адрес и скопируйте вручную');
    }
  }
  /** Меню закрепляется сверху, когда первый экран прокручен. */
  const [scrolled, setScrolled] = useState(false);
  /** Доска урока грузится, когда до неё остаётся около экрана прокрутки. */
  const [lessonWanted, setLessonWanted] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const lessonRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hero = heroRef.current;
    const slot = lessonRef.current;
    if (!hero || !slot) return;
    const top = new IntersectionObserver(([e]) => e && setScrolled(!e.isIntersecting), { rootMargin: '-72px 0px 0px' });
    const near = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      setLessonWanted(true);
      near.disconnect();
    }, { rootMargin: '900px 0px' });
    top.observe(hero);
    near.observe(slot);
    return () => {
      top.disconnect();
      near.disconnect();
    };
  }, []);

  const openCase = (id: string, e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpenCase(id);
  };
  const [mode, setMode] = useState(liteDefault);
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
  const launching = deskView === 'chess' || deskView === 'coffee';

  const onView = (v: LiteView) => {
    setDeskView(v);
    if (v === 'front') {
      lastView = 'front';
      onPreload();
    }
    if (v === 'back') lastView = 'back';
  };

  /** 3D не запустилась: показываем снимки. Нет WebGL совсем — убираем и переключатель режима. */
  const onFallback = () => {
    setLite(true);
    if (!hasWebGL()) setMode({ lite: true, forced: true });
  };

  const toggleLite = () => {
    if (entering || launching) return;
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
      <header className={`site-nav${scrolled ? ' site-nav--solid' : ''}`}>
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
          <span className="site-nav__mark" aria-hidden="true">bz</span>
          Мой путь
        </a>
        <nav aria-label="Разделы">
          <ul className="site-nav__links">
            <li><a href="#projects" onClick={(e) => scrollToId(e, 'projects')}>Проекты</a></li>
            {PROFILE.experience.length > 0 && <li className="site-nav__experience"><a href="#experience" onClick={(e) => scrollToId(e, 'experience')}>Опыт</a></li>}
            <li><a href="#about" onClick={(e) => scrollToId(e, 'about')}>Обо мне</a></li>
            <li><a className="site-nav__contact" href="#contacts" onClick={(e) => scrollToId(e, 'contacts')}>Контакты <span aria-hidden="true">↗</span></a></li>
          </ul>
        </nav>
      </header>

      <main>
        <section
          ref={heroRef}
          className={`hero${atScreen ? ' hero--front' : ''}${entering ? ' hero--entering' : ''}${deskView === 'returning' ? ' hero--returning' : ''}${launching ? ' hero--chess' : ''}${lite ? ' hero--lite' : ''}`}
          aria-labelledby="hero-title"
        >
          <div className="hero__copy" data-enter>
            {displayRole && <p className="hero__role">{displayRole}</p>}
            <h1 id="hero-title" className="hero__title">{displayName.split(' ').map((word, index) =>
              <span key={index}>{index > 0 && ' '}{word}</span>
            )}</h1>
            <p className="hero__lede">
              {PROFILE.intro ?? 'Я собрал свои проекты в пиксельную деревню.'}
            </p>
            <div className="hero__actions">
              <a className="l-btn l-btn--primary" href="#projects" onClick={(e) => scrollToId(e, 'projects')}>
                Смотреть проекты <span aria-hidden="true">↓</span>
              </a>
              <button type="button" className="l-btn l-btn--ghost" onClick={() => onEnter({ kind: 'quick' })} onPointerEnter={lite ? undefined : onPrewarm}>
                Войти в деревню
              </button>
            </div>
          </div>

          {/* за столом: одна подсказка вместо заголовка */}
          <div className="hero__front" inert={!atScreen}>
            <p className="hero__note">За экраном целая деревня. Загляните в банк, кофейню или шахматный клуб и поговорите с жителями.</p>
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
                <DeskStage visible={visible} initialView={lastView} onViewChange={onView} onEnter={onEnter} onFallback={onFallback} backSignal={backSignal} dock={dock} />
              </Suspense>
            )}
          </div>
          <div ref={setDock} className="hero__dock" />

          {!mode.forced && (
            <button type="button" className="lite-toggle" aria-pressed={lite} onClick={toggleLite} disabled={entering || launching}>
              <span className="lite-toggle__switch" aria-hidden="true" />
              Облегчённый режим
            </button>
          )}
        </section>

        <section id="projects" className="section" tabIndex={-1} aria-labelledby="projects-title">
          <h2 id="projects-title" className="section__title">Проекты</h2>

          <div className="duo">
            {duo.map((p) => (
              <article key={p.id} className="duo__item">
                <ProjectPicture project={p} plain />
                <h3 className="project-title">
                  <a href={hashFor({ view: 'landing', caseId: p.id })} onClick={(e) => openCase(p.id, e)}>{p.title}</a>
                </h3>
                <p className="project-text">{p.tagline}</p>
                {p.stack && <p className="project-stack">{p.stack.join(', ')}</p>}
                <span className="duo__more" aria-hidden="true">Подробнее</span>
              </article>
            ))}
          </div>

          <article className="chess-project">
            <header className="chess-project__head">
              <h3 className="project-title">
                <a href={hashFor({ view: 'landing', caseId: chess.id })} onClick={(e) => openCase(chess.id, e)}>{chess.title}</a>
              </h3>
              <div>
                <p className="project-text">{chess.tagline} Ниже урок из тренера, его можно сыграть прямо здесь.</p>
                {chess.stack && <p className="project-stack">{chess.stack.join(', ')}</p>}
              </div>
            </header>
            <div ref={lessonRef} className="chess-project__slot">
              {lessonWanted && (
                <Suspense fallback={null}>
                  <ChessLesson />
                </Suspense>
              )}
            </div>
          </article>

          <article className="coffee-project">
            <img src={coffee.screenshot!.src} alt={coffee.screenshot!.alt} loading="lazy" />
            <div className="coffee-project__copy">
              <h3 className="project-title">
                <a href={hashFor({ view: 'landing', caseId: coffee.id })} onClick={(e) => openCase(coffee.id, e)}>{coffee.title}</a>
              </h3>
              <p className="project-text">{coffee.tagline}</p>
              <a
                className="l-btn l-btn--ghost"
                href={hashFor({ view: 'coffee' })}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
                  e.preventDefault();
                  navigate({ view: 'coffee' });
                }}
              >
                Открыть глобус
              </a>
            </div>
          </article>

          <VillageMap onOpenCase={openCase}>
            <button type="button" className="l-btn l-btn--ghost" onClick={() => onEnter({ kind: 'quick' })} onPointerEnter={lite ? undefined : onPrewarm}>
              Прогуляться по деревне
            </button>
          </VillageMap>
        </section>

        <section id="schemes" className="section" tabIndex={-1} aria-labelledby="schemes-title">
          <h2 id="schemes-title" className="section__title">Как это устроено</h2>
          <Schemes />
        </section>

        {PROFILE.experience.length > 0 && (
          <section id="experience" className="section section--experience" tabIndex={-1} aria-labelledby="experience-title">
            <h2 id="experience-title" className="section__title">Опыт</h2>
            <WorkResults />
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
                      <li key={pt.text}>
                        {pt.title && <h4>{pt.title}</h4>}
                        <p>{pt.text}</p>
                      </li>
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
            </div>
          </div>
        </section>

        <section id="contacts" className="section section--contacts" tabIndex={-1} aria-labelledby="contacts-title">
          <img className="contacts__city" src={`${import.meta.env.BASE_URL}landing/astana-night.webp`} alt="" loading="lazy" />
          <h2 id="contacts-title" className="section__title section__title--small">Контакты</h2>
          {email && <a className="contacts__mail" href={`mailto:${email}`}>{email}</a>}
          <ul className="contacts">
            {email && (
              <li>
                <button type="button" onClick={copyAddress}>
                  <span role="status">{copyStatus || 'Скопировать почту'}</span>
                </button>
              </li>
            )}
            {PROFILE.contacts.filter((c) => !c.href.startsWith('mailto:')).map((c) => (
              <li key={c.href}>
                <a href={c.href} target="_blank" rel="noopener noreferrer">{c.label} <span aria-hidden="true">↗</span></a>
              </li>
            ))}
          </ul>
          {!PROFILE.contacts.length && <p className="section__body">{FALLBACK.contacts}</p>}
        </section>
      </main>

      <footer className="site-footer">
        <span>Графика деревни: TheTogi (Starter Village). Слизень: Tiny Tileset. Предметы на столе: Poly Haven (CC0). Шахматные фигуры: Colin M.L. Burnett (CC BY-SA 3.0). Ночная Астана: <a href="https://commons.wikimedia.org/wiki/File:Night_at_Esil_District,_Astana_(P1190721).jpg" target="_blank" rel="noopener noreferrer">Matti Blume</a> (CC BY-SA 4.0), обработка. Снимок Земли: NASA.</span>
      </footer>
    </div>
  );
}
