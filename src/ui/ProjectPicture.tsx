import type { Project } from '../data/projects';
import './project.css';

const INK = '#f6ead9';
const SOFT = '#a89b8e';
const LAMP = '#ffc37d';

/** Расходы: факт, граница «сегодня» и три прогноза. Рисунок по устройству проекта, не снимок экрана. */
function FintechArt() {
  const grid = [90, 160, 230, 300];
  return (
    <svg viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Рисунок: график расходов и три прогноза, ARIMA, LSTM и Prophet">
      <rect width="640" height="400" fill="#14181d" />
      {grid.map((y) => <path key={y} d={`M32 ${y}H608`} stroke="#ffffff12" />)}
      <path d="M32 262C60 250 78 268 104 240S150 206 176 224s46 34 72 10 40-70 70-62 44 40 72 14V330H32Z" fill="#ffc37d1f" />
      <path d="M32 262C60 250 78 268 104 240S150 206 176 224s46 34 72 10 40-70 70-62 44 40 72 14" fill="none" stroke={LAMP} strokeWidth="4" strokeLinecap="round" />
      <path d="M390 66V330" stroke="#ffffff40" strokeDasharray="4 6" />
      <g fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 9">
        <path d="M390 186C430 160 460 196 500 172" stroke="#7f9bff" />
        <path d="M390 186C428 150 462 150 500 112" stroke={LAMP} />
        <path d="M390 186C430 190 460 236 500 232" stroke="#7fc4b0" />
      </g>
      <circle cx="390" cy="186" r="7" fill={LAMP} stroke="#14181d" strokeWidth="3" />
      <g fontSize="20" fontWeight="500">
        <text x="512" y="119" fill={LAMP}>LSTM</text>
        <text x="512" y="179" fill="#9db2ff">ARIMA</text>
        <text x="512" y="239" fill="#8fd2be">Prophet</text>
        <text x="32" y="50" fill={INK} fontSize="24">Расходы по неделям</text>
        <text x="402" y="82" fill={SOFT} fontSize="18">прогноз</text>
        <text x="32" y="372" fill={SOFT} fontSize="20">Где данные кончаются, считают три модели</text>
      </g>
    </svg>
  );
}

/** Заказ такси: карта, маршрут и роли. Тоже рисунок. */
function TaxiArt() {
  return (
    <svg viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Рисунок: маршрут такси на карте города, от точки А до точки Б">
      <rect width="640" height="400" fill="#17201f" />
      <path d="M-10 300C120 250 190 330 320 290S520 190 650 214V320C520 292 430 372 320 372S130 340 -10 392Z" fill="#1e3a4c" />
      <path d="M404 26h150v86H404Z" fill="#23402f" />
      <g fill="#ffffff0d">
        <path d="M36 34h96v66H36ZM156 34h110v66H156ZM290 34h90v66H290ZM36 132h96v84H36ZM156 132h52v84h-52ZM232 132h148v52H232ZM404 140h90v44h-90ZM520 140h90v36h-90Z" />
      </g>
      <g fill="none" stroke="#ffffff1f" strokeWidth="10">
        <path d="M-10 116H650M144-10V270M278-10V290M392-10V260M-10 232C100 226 180 240 280 226S480 168 650 190" />
        <path d="M506 116V420" />
      </g>
      <path d="M84 116H144V232C200 238 240 232 280 224S340 210 392 197V116H506V330" fill="none" stroke="#17201f" strokeWidth="12" strokeLinejoin="round" />
      <path d="M84 116H144V232C200 238 240 232 280 224S340 210 392 197V116H506V330" fill="none" stroke={LAMP} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <g transform="translate(300 219) rotate(-13)">
        <rect x="-26" y="-13" width="52" height="26" rx="8" fill="#ffd23f" stroke="#17201f" strokeWidth="3" />
        <path d="M-12-9h20v18h-20Z" fill="#2b2a26" />
        <path d="M-5-9h5v18h-5Z" fill="#ffd23f" />
      </g>
      {[[84, 116, 'А'], [506, 330, 'Б']].map(([x, y, t]) => (
        <g key={t} transform={`translate(${x} ${y})`}>
          <circle r="20" fill={INK} stroke="#17201f" strokeWidth="4" />
          <text y="8" textAnchor="middle" fontSize="23" fontWeight="600" fill="#2b1d14">{t}</text>
        </g>
      ))}
      <text x="36" y="372" fill={INK} fontSize="22" fontWeight="500">Клиент, водитель, администратор</text>
    </svg>
  );
}

const ART: Record<string, () => React.ReactElement> = { fintech: FintechArt, taxi: TaxiArt };

/** Картинка проекта: снимок экрана, а если его нет, рисунок с честной подписью. */
export function ProjectPicture({ project: p, plain = false }: { project: Project; plain?: boolean }) {
  const Art = ART[p.id];
  if (p.screenshot) {
    return (
      <figure className="project__shot">
        <img src={p.screenshot.src} alt={plain ? '' : p.screenshot.alt} loading="lazy" />
      </figure>
    );
  }
  if (!Art) return null;
  return (
    <figure className="project__shot project__shot--art">
      <Art />
      {!plain && <figcaption>Иллюстрация, данные условные</figcaption>}
    </figure>
  );
}
