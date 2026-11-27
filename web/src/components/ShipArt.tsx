import type { ReactElement } from 'react';
import { SHIP_SIZES, type ShipType } from '@shared/index.js';
import type { ShipPart } from '../lib/ships';

/** Une case = 100 unités. Chaque navire est dessiné à l'horizontale, proue à droite, vu de dessus. */
const U = 100;

const C = {
  line: '#1c2633',
  hull: '#93a3b5',
  deck: '#76879a',
  light: '#d6dee7',
  dark: '#4a5868',
  steel: '#5d6b7b',
  sub: '#3d4b5b',
  subLight: '#55677a',
  mark: '#f4f7fa',
};

/** Coque : poupe arrondie à gauche, proue effilée à droite. `hw` = demi-largeur. */
function hull(w: number, hw: number, bow: number, stern = 6, r = 14) {
  const t = 50 - hw;
  const b = 50 + hw;
  return `M${stern} ${t + r}Q${stern} ${t} ${stern + r} ${t}L${w - bow} ${t}Q${w - 12} ${t} ${w - 4} 50Q${w - 12} ${b} ${w - bow} ${b}L${stern + r} ${b}Q${stern} ${b} ${stern} ${b - r}Z`;
}

/** Tourelle double ; `dir` = 1 vers la proue, -1 vers la poupe. */
function Turret({ cx, dir, r = 10 }: { cx: number; dir: 1 | -1; r?: number }) {
  const len = r * 2.6;
  return (
    <g>
      <path d={`M${cx} 46.5H${cx + dir * len}M${cx} 53.5H${cx + dir * len}`} strokeWidth={3.5} strokeLinecap="round" />
      <circle cx={cx} cy={50} r={r} fill={C.light} />
    </g>
  );
}

/** Petit avion vu de dessus, nez à droite. */
function Plane({ x, y }: { x: number; y: number }) {
  return (
    <path
      transform={`translate(${x} ${y})`}
      d="M13 0L5-2.2L1-12H-2.5L-1.5-2.2H-9L-11.5-6.5H-14L-12.5 0L-14 6.5H-11.5L-9 2.2H-1.5L-2.5 12H1L5 2.2Z"
      fill={C.light}
      strokeWidth={1.5}
    />
  );
}

const DRAWINGS: Record<ShipType, ReactElement> = {
  // Porte-avions : pont d'envol, piste, îlot à tribord, avions parqués.
  carrier: (
    <g>
      <path d="M10 20H425L492 38V62L425 80H10Z" fill={C.steel} />
      <path d="M28 50H470" stroke={C.mark} strokeWidth={2.5} strokeDasharray="16 12" />
      <path d="M50 73L270 28" stroke={C.mark} strokeWidth={2} strokeDasharray="10 10" opacity={0.75} />
      <path d="M440 30L480 42M440 70L480 58" stroke={C.mark} strokeWidth={2} opacity={0.6} />
      <rect x={300} y={70} width={62} height={18} rx={3} fill={C.hull} />
      <rect x={318} y={74} width={20} height={10} rx={2} fill={C.dark} />
      <circle cx={350} cy={79} r={3.5} fill={C.light} />
      <Plane x={70} y={34} />
      <Plane x={120} y={34} />
      <Plane x={170} y={34} />
      <Plane x={400} y={36} />
    </g>
  ),
  // Croiseur : deux tourelles avant, une arrière, superstructure et cheminée au centre.
  cruiser: (
    <g>
      <path d={hull(400, 25, 85)} fill={C.hull} />
      <path d="M24 50H300" stroke={C.deck} strokeWidth={2} />
      <rect x={145} y={37} width={110} height={26} rx={5} fill={C.light} />
      <rect x={168} y={42} width={30} height={16} rx={8} fill={C.dark} />
      <rect x={208} y={42} width={30} height={16} rx={8} fill={C.dark} />
      <rect x={258} y={40} width={22} height={20} rx={3} fill={C.light} />
      <Turret cx={78} dir={-1} />
      <Turret cx={300} dir={1} />
      <Turret cx={340} dir={1} r={8} />
    </g>
  ),
  // Contre-torpilleur : coque fine, passerelle, cheminée, tourelles avant et arrière.
  destroyer: (
    <g>
      <path d={hull(300, 20, 70)} fill={C.hull} />
      <path d="M22 50H210" stroke={C.deck} strokeWidth={2} />
      <ellipse cx={118} cy={50} rx={14} ry={8} fill={C.dark} />
      <rect x={145} y={39} width={48} height={22} rx={4} fill={C.light} />
      <path d="M158 44H182" stroke={C.dark} strokeWidth={3} strokeLinecap="round" />
      <Turret cx={55} dir={-1} r={9} />
      <Turret cx={232} dir={1} r={9} />
    </g>
  ),
  // Sous-marin : coque en cigare, kiosque au centre, gouvernails à l'arrière.
  submarine: (
    <g>
      <path d="M4 32L22 44V56L4 68Z" fill={C.dark} />
      <path d="M32 33H245Q296 33 296 50Q296 67 245 67H32Q12 67 12 50Q12 33 32 33Z" fill={C.sub} />
      <path d="M40 50H270" stroke={C.subLight} strokeWidth={2} strokeDasharray="6 8" />
      <rect x={148} y={42} width={52} height={16} rx={8} fill={C.subLight} />
      <path d="M158 50H124M190 50H214" stroke={C.subLight} strokeWidth={3} />
      <circle cx={186} cy={50} r={2.5} fill={C.light} strokeWidth={0} />
    </g>
  ),
  // Torpilleur : petite vedette, tubes lance-torpilles, cabine, canon avant.
  torpedo: (
    <g>
      <path d={hull(200, 18, 62)} fill={C.hull} />
      <rect x={18} y={38} width={44} height={8} rx={4} fill={C.dark} />
      <rect x={18} y={54} width={44} height={8} rx={4} fill={C.dark} />
      <rect x={76} y={39} width={46} height={22} rx={5} fill={C.light} />
      <path d="M108 43V57" stroke={C.dark} strokeWidth={4} strokeLinecap="round" />
      <Turret cx={155} dir={1} r={7} />
    </g>
  ),
};

function Drawing({ type }: { type: ShipType }) {
  return (
    <g stroke={C.line} strokeWidth={3} strokeLinejoin="round" fill="none">
      {DRAWINGS[type]}
    </g>
  );
}

/** Le morceau de navire qui occupe une case (tranche de 100 unités du dessin complet). */
export function ShipArt({ part }: { part: ShipPart }) {
  return (
    <svg
      viewBox={`${part.index * U} 0 ${U} ${U}`}
      className={`ship-art ${part.orientation === 'V' ? 'ship-art-v' : ''}`}
      aria-hidden="true"
    >
      <Drawing type={part.type} />
    </svg>
  );
}

/** Navire entier, à l'horizontale (palette, légendes). */
export function ShipSilhouette({ type, className = '' }: { type: ShipType; className?: string }) {
  return (
    <svg viewBox={`0 12 ${SHIP_SIZES[type] * U} 78`} className={className} aria-hidden="true">
      <Drawing type={type} />
    </svg>
  );
}
