// Catálogo único de juegos: antes vivía como un array local en el hub.
// Lo comparten Inicio (favoritos y frecuentes) y la pestaña Juegos.
// Los ids son claves estables: los favoritos y el conteo de aperturas se guardan por id.

import type { Href } from 'expo-router';

import { t } from '@/i18n';
import type { ClayName } from '@/components/clay';
import { palette } from '@/theme/tokens';

export type Categoria = 'anotadores' | 'torneos' | 'dados' | 'tiempo' | 'reaccion' | 'sorteos';

export type Tool = {
  id: string;
  name: string;
  /** Una línea para la fila del catálogo. */
  sub: string;
  /** Palabra corta para la tarjeta de favoritos. */
  kicker: string;
  /** Lo que hace el botón de su fila: en Equipos no se "juega", se genera. */
  cta: string;
  clay: ClayName;
  color: string;
  categoria: Categoria;
  /** null cuando el juego todavía no existe. */
  href: Href | null;
  /** Se ve en el catálogo pero apagado: llega en una etapa posterior. */
  pronto?: boolean;
};

export const CATEGORIAS: { value: Categoria; label: string }[] = [
  { value: 'anotadores', label: t('Anotadores', 'Scorekeepers') },
  { value: 'torneos', label: t('Torneos', 'Tournaments') },
  { value: 'dados', label: t('Dados y azar', 'Dice and chance') },
  { value: 'tiempo', label: t('Tiempo', 'Time') },
  { value: 'reaccion', label: t('Reacción', 'Reaction') },
  { value: 'sorteos', label: t('Sorteos', 'Draws') },
];

export const TOOLS: Tool[] = [
  {
    id: 'corazones',
    name: t('Corazones', 'Hearts'),
    sub: t('Pedidos, bazas y bonus', 'Bids, tricks and bonuses'),
    kicker: t('Anotador', 'Scorekeeper'),
    cta: t('Anotar', 'Score'),
    clay: 'corazon',
    color: palette.mostaza,
    categoria: 'anotadores',
    href: '/nueva?kind=corazones',
  },
  {
    id: 'truco',
    name: 'Truco',
    sub: t('A 15 o a 30, con fósforos', 'To 15 or 30, with matchsticks'),
    kicker: t('Anotador', 'Scorekeeper'),
    cta: t('Anotar', 'Score'),
    clay: 'cartaEspada',
    color: palette.salvia,
    categoria: 'anotadores',
    href: '/truco/nueva',
  },
  {
    id: 'generala',
    name: 'Generala',
    sub: t('Dados y planilla juntos', 'Dice and scoresheet together'),
    kicker: t('Anotador', 'Scorekeeper'),
    cta: t('Anotar', 'Score'),
    clay: 'generala',
    color: palette.crema,
    categoria: 'anotadores',
    href: '/nueva?kind=generala',
  },
  {
    id: 'burako',
    name: 'Burako',
    sub: t('Canastas, corte y fichas, a 3000', 'Canastas, going out and tiles, to 3000'),
    kicker: t('Anotador', 'Scorekeeper'),
    cta: t('Anotar', 'Score'),
    clay: 'burako',
    color: palette.tomate,
    categoria: 'anotadores',
    href: '/nueva?kind=burako',
  },
  {
    id: 'calaveras',
    name: 'Calaveras y piratas',
    sub: t('Pedidos, bazas y bonus piratas', 'Bids, tricks and pirate bonuses'),
    kicker: t('Anotador', 'Scorekeeper'),
    cta: t('Anotar', 'Score'),
    clay: 'calavera',
    color: palette.salvia,
    categoria: 'anotadores',
    href: '/nueva?kind=calaveras',
  },
  {
    id: 'anotador',
    name: t('Anotador libre', 'Free scorekeeper'),
    sub: t('Puntos por ronda, cualquier juego', 'Points per round, any game'),
    kicker: t('Libre', 'Free'),
    cta: t('Anotar', 'Score'),
    clay: 'lapiz',
    color: palette.rosa,
    categoria: 'anotadores',
    href: '/nueva?kind=anotador',
  },
  {
    id: 'torneo',
    name: t('Torneo', 'Tournament'),
    sub: t('Liga, grupos o playoff, con bombos', 'League, groups or playoff, with seeded pots'),
    kicker: t('Torneo', 'Tournament'),
    cta: t('Armar', 'Set up'),
    clay: 'trofeo',
    color: palette.mostaza,
    categoria: 'torneos',
    href: '/torneo/nuevo',
  },
  {
    id: 'dados',
    name: t('Dados', 'Dice'),
    sub: t('De 4 a 20 caras, hasta 6', '4 to 20 sides, up to 6'),
    kicker: t('Azar', 'Chance'),
    cta: t('Tirar', 'Roll'),
    clay: 'dado',
    color: palette.tomate,
    categoria: 'dados',
    href: '/dados',
  },
  {
    id: 'reloj',
    name: t('Reloj', 'Timer'),
    sub: t('Turnos con cuenta regresiva', 'Turns with a countdown'),
    kicker: t('Turnos', 'Turns'),
    cta: t('Arrancar', 'Start'),
    clay: 'relojArena',
    color: palette.crema,
    categoria: 'tiempo',
    href: '/reloj',
  },
  {
    id: 'pulsador',
    name: t('Pulsador', 'Buzzer'),
    sub: t('El primero que toca gana', 'First to tap wins'),
    kicker: t('Rapidez', 'Speed'),
    cta: t('Jugar', 'Play'),
    clay: 'pulsador',
    color: palette.salvia,
    categoria: 'reaccion',
    href: '/pulsador',
  },
  {
    id: 'equipos',
    name: t('Equipos', 'Teams'),
    sub: t('Generar equipos al azar', 'Make random teams'),
    kicker: t('Sorteo', 'Draw'),
    cta: t('Generar', 'Generate'),
    clay: 'esferas',
    color: palette.rosa,
    categoria: 'sorteos',
    href: '/equipos',
  },
  {
    id: 'ruleta',
    name: t('Ruleta', 'Wheel'),
    sub: t('Cargá premios y girá', 'Add prizes and spin'),
    kicker: t('Sorteo', 'Draw'),
    cta: t('Girar', 'Spin'),
    clay: 'destello',
    color: palette.tomate,
    categoria: 'sorteos',
    href: '/ruleta',
  },
  {
    id: 'amigo-invisible',
    name: t('Amigo invisible', 'Secret Santa'),
    sub: t('Por correo, secreto hasta para vos', 'By email, secret even from you'),
    kicker: t('Sorteo', 'Draw'),
    cta: t('Sortear', 'Draw'),
    clay: 'regalo',
    color: palette.salvia,
    categoria: 'sorteos',
    href: '/amigo-invisible',
  },
];

export const toolById = (id: string): Tool | undefined => TOOLS.find((t) => t.id === id);

export const labelOf = (categoria: Categoria): string =>
  CATEGORIAS.find((c) => c.value === categoria)?.label ?? '';

/** Los que ya se pueden jugar: el único conjunto que cuenta para favoritos. */
export const jugables = TOOLS.filter((t) => !t.pronto);
