import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { plural, t } from '@/i18n';
import type { Game, Player } from '@/features/types';
import { haptic } from '@/lib/haptics';
import { summary as trucoSummary } from '@/features/truco/rules';
import { useGames } from '@/store/games';
import { border, fonts, onPlayerColor, palette, playerColor, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Clay } from './clay';
import { useOverlay } from './overlay';
import { Avatar, Bar, Card, Display, Label, Num, Row, Title } from './ui';

const NOMBRE = {
  anotador: t('Anotador', 'Scorekeeper'),
  corazones: t('Corazones', 'Hearts'),
  truco: 'Truco',
  generala: 'Generala',
  burako: 'Burako',
  calaveras: 'Calaveras y piratas',
} as const;

function resumen(game: Game): string {
  if (game.kind === 'truco') return `Truco · ${trucoSummary(game)}`;
  if (game.kind === 'generala') return `Generala · ${game.players.length} ${t('jugadores', 'players')}`;
  if (game.kind === 'torneo') return t(`Torneo · ${game.participantes.length} participantes`, `Tournament · ${game.participantes.length} participants`);
  const n = game.rounds.length;
  return `${NOMBRE[game.kind]} · ${n} ${plural(n, ['ronda', 'rondas'], ['round', 'rounds'])}`;
}

/**
 * Las acciones de una partida, en una hoja propia (nunca el ActionSheet del
 * sistema). La usan el botón "Opciones" adentro de la partida y el mantener
 * apretada una tarjeta en la lista de Partidas.
 */
export function useGameMenu() {
  const overlay = useOverlay();

  return async function abrirMenu(game: Game, opts: { enLista?: boolean; onAbrir?: () => void } = {}) {
    const { undoRound, finish, remove, rename } = useGames.getState();
    // En Generala cada anotación cierra una categoría y pasa el turno: no hay
    // nada que deshacer sin reescribir la planilla de otro. Los torneos tienen
    // su propio menú adentro.
    const deshacer =
      game.kind === 'generala' || game.kind === 'torneo' || opts.enLista
        ? []
        : [
            {
              label: game.kind === 'truco' ? t('Deshacer el último punto', 'Undo last point') : t('Deshacer última ronda', 'Undo last round'),
              icon: 'undo' as const,
              onPress: () => undoRound(game.id),
            },
          ];

    await overlay.menu({
      title: game.title,
      message: resumen(game),
      items: [
        ...(opts.onAbrir ? [{ label: t('Abrir', 'Open'), icon: 'arrowRight' as const, onPress: opts.onAbrir }] : []),
        ...deshacer,
        ...(game.kind === 'torneo'
          ? [
              {
                label: t('Compartir y permisos', 'Sharing and permissions'),
                icon: 'share' as const,
                onPress: () => router.push(`/torneo/${game.id}/compartir` as Href),
              },
            ]
          : []),
        {
          label: t('Cambiar el nombre', 'Rename'),
          icon: 'pencil',
          onPress: async () => {
            const nuevo = await overlay.prompt({
              title: t('Nombre de la partida', 'Game name'),
              initial: game.title,
              confirmLabel: t('Guardar', 'Save'),
              maxLength: 40,
            });
            if (nuevo) {
              rename(game.id, nuevo);
              haptic.success();
            }
          },
        },
        {
          label: game.finishedAt ? t('Reabrir partida', 'Reopen game') : t('Terminar partida', 'End game'),
          icon: 'flag',
          onPress: () => finish(game.id, !game.finishedAt),
        },
        {
          label: t('Eliminar partida', 'Delete game'),
          icon: 'trash',
          destructive: true,
          onPress: async () => {
            const ok = await overlay.confirm({
              title: t('¿Eliminar la partida?', 'Delete this game?'),
              message:
                game.kind === 'truco'
                  ? t('Se borra el tanteador. No se puede deshacer.', 'The scoreboard will be deleted. This can’t be undone.')
                  : game.kind === 'torneo'
                    ? t('Se borran sus partidos y su cuadro. No se puede deshacer.', 'Its matches and bracket will be deleted. This can’t be undone.')
                    : t('Se borran sus rondas y su tabla. No se puede deshacer.', 'Its rounds and table will be deleted. This can’t be undone.'),
              confirmLabel: t('Eliminar', 'Delete'),
              destructive: true,
            });
            if (!ok) return;
            haptic.warning();
            remove(game.id);
            if (!opts.enLista) router.back();
          },
        },
      ],
    });
  };
}

/** Botón "Opciones" de adentro de una partida. */
export function GameMenu({ game }: { game: Game }) {
  const { c } = useTheme();
  const abrirMenu = useGameMenu();
  const open = () => abrirMenu(game);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Opciones de la partida', 'Game options')}
      onPress={() => {
        haptic.tap();
        open();
      }}
      style={({ pressed }) => ({
        height: 44,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: border,
        borderColor: c.lineStrong,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Label color={c.ink} style={{ fontSize: 15 }}>
        {t('Opciones', 'Options')}
      </Label>
    </Pressable>
  );
}

/** Cierre de partida: tarjeta oscura con podio, como la pantalla de Ganador. */
export function WinnerBanner({
  name,
  total,
  podium,
}: {
  name: string;
  total: number;
  podium?: { name: string; total: number; color: string }[];
}) {
  const { scheme } = useTheme();
  const top = (podium ?? []).slice(0, 3);
  const max = Math.max(1, ...top.map((p) => p.total));
  const orden = top.length === 3 ? [1, 0, 2] : top.map((_, i) => i);

  return (
    // en oscuro la tarjeta sube un paso para despegarse del fondo tinta
    <Card color={scheme === 'dark' ? palette.tintaSuave : palette.tinta} big style={{ marginTop: space.lg, padding: space.xl }}>
      <Clay name="destello" size={44} style={{ position: 'absolute', right: 18, top: 14 }} />
      <Row style={{ gap: space.lg }}>
        <Clay name="corona" size={76} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label color={palette.mostaza}>{t('Partida terminada', 'Game over')}</Label>
          <Display color={palette.marfil} style={{ fontSize: 36, lineHeight: 43 }} numberOfLines={1}>
            {t(`¡Ganó ${name}!`, `${name} wins!`)}
          </Display>
          <Num color={palette.marfil} style={{ fontSize: 16, fontFamily: fonts.medium }}>
            {total} {t('puntos', 'points')}
          </Num>
        </View>
      </Row>

      {top.length >= 2 ? (
        <Row style={{ marginTop: space.xl, gap: space.sm, alignItems: 'flex-end', height: 120 }}>
          {orden.map((idx) => {
            const p = top[idx];
            if (!p) return null;
            const h = 62 + Math.round((p.total / max) * 56);
            return (
              <View
                key={p.name + idx}
                style={{
                  flex: 1,
                  height: h,
                  borderTopLeftRadius: 20,
                  borderTopRightRadius: 20,
                  borderBottomLeftRadius: 8,
                  borderBottomRightRadius: 8,
                  backgroundColor: p.color,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Label color={onPlayerColor} style={{ fontSize: 13 }} numberOfLines={1}>
                  {idx + 1} · {p.name}
                </Label>
                <Num color={onPlayerColor} style={{ fontSize: idx === 0 ? 24 : 19, fontFamily: fonts.black }}>
                  {p.total}
                </Num>
              </View>
            );
          })}
        </Row>
      ) : null}
    </Card>
  );
}

/** Tabla de posiciones: líder destacado y barras con borde, como el mockup. */
export function StandingsList({
  rows,
  players,
  note,
  leaderKicker = t('Va ganando', 'Leading'),
  leaderExtra,
}: {
  rows: { player: Player; total: number }[];
  players: Player[];
  note?: (p: Player, total: number) => string | null;
  leaderKicker?: string;
  leaderExtra?: string;
}) {
  const { c, scheme } = useTheme();
  if (rows.length === 0) return null;

  const leader = rows[0];
  const leaderIdx = players.findIndex((p) => p.id === leader.player.id);
  const leaderColor = playerColor(leaderIdx, scheme);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.total)));
  const gap = rows.length > 1 ? leader.total - rows[1].total : 0;

  return (
    <View>
      <Card color={leaderColor} big style={{ marginTop: space.lg, height: 150 }}>
        <Clay name="trofeo" size={112} style={{ position: 'absolute', right: space.md, top: space.lg }} />
        <View style={{ padding: space.xl, gap: 2 }}>
          <Label color={onPlayerColor}>{leaderKicker}</Label>
          <Display color={onPlayerColor} style={{ fontSize: 38, lineHeight: 46, maxWidth: 200 }} numberOfLines={1} adjustsFontSizeToFit>
            {leader.player.name}
          </Display>
          <Row style={{ gap: 6 }}>
            <Num color={onPlayerColor} style={{ fontSize: 15 }}>
              {leader.total} pts
            </Num>
            {rows.length > 1 ? (
              <Label color={onPlayerColor} style={{ fontFamily: fonts.medium, fontSize: 14 }}>
                · {gap >= 0 ? `+${gap}` : gap} sobre {rows[1].player.name}
              </Label>
            ) : null}
          </Row>
          {leaderExtra ? (
            <Label color={onPlayerColor} style={{ fontFamily: fonts.medium, fontSize: 13 }}>
              {leaderExtra}
            </Label>
          ) : null}
        </View>
      </Card>

      <View style={{ marginTop: space.xl, gap: space.lg }}>
        {rows.map((r, i) => {
          const colorIndex = players.findIndex((p) => p.id === r.player.id);
          const extra = note?.(r.player, r.total);
          return (
            <Row key={r.player.id} style={{ gap: space.md }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  borderWidth: border,
                  borderColor: c.lineStrong,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Num style={{ fontSize: 14 }}>{i + 1}</Num>
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <Title style={{ fontSize: 17 }} numberOfLines={1}>
                    {r.player.name}
                  </Title>
                  {extra ? <Label style={{ fontVariant: ['tabular-nums'] }}>{extra}</Label> : null}
                </Row>
                <Bar progress={Math.abs(r.total) / max} color={playerColor(colorIndex, scheme)} />
              </View>
              <Num style={{ width: 54, textAlign: 'right', fontSize: 24, fontFamily: fonts.black }}>{r.total}</Num>
            </Row>
          );
        })}
      </View>
    </View>
  );
}

/** Historial: filas = rondas, columnas = jugadores. Caja redondeada con scroll. */
export function HistoryTable({
  players,
  rows,
  onLongPressRow,
}: {
  players: Player[];
  rows: (string | number)[][];
  onLongPressRow?: (i: number) => void;
}) {
  const { c, scheme } = useTheme();
  const colW = 78;
  return (
    <View style={{ borderRadius: radius.card, borderWidth: border, borderColor: c.line, overflow: 'hidden' }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <Row style={{ backgroundColor: c.wash, paddingHorizontal: space.md }}>
            <View style={{ width: 38, paddingVertical: space.md }}>
              <Label style={{ fontSize: 12 }}>R</Label>
            </View>
            {players.map((p, i) => (
              <Row key={p.id} style={{ width: colW, paddingVertical: space.md, gap: 6 }}>
                <Avatar name={p.name} color={playerColor(i, scheme)} size={20} />
                <Label color={c.ink} style={{ fontSize: 12, flexShrink: 1 }} numberOfLines={1}>
                  {p.name.slice(0, 5)}
                </Label>
              </Row>
            ))}
          </Row>
          {rows.map((cells, ri) => (
            <Pressable
              key={ri}
              accessibilityRole="button"
              accessibilityLabel={t(`Ronda ${ri + 1}`, `Round ${ri + 1}`)}
              onLongPress={() => {
                haptic.light();
                onLongPressRow?.(ri);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                paddingHorizontal: space.md,
                borderTopWidth: 1,
                borderColor: c.line,
                backgroundColor: pressed ? c.wash : 'transparent',
              })}
            >
              <View style={{ width: 38, paddingVertical: 11 }}>
                <Num style={{ fontSize: 13 }} color={c.muted}>
                  {ri + 1}
                </Num>
              </View>
              {cells.map((v, ci) => (
                <View key={ci} style={{ width: colW, paddingVertical: 11 }}>
                  <Text style={{ fontFamily: fonts.medium, fontSize: 13.5, color: c.ink, fontVariant: ['tabular-nums'] }}>
                    {v}
                  </Text>
                </View>
              ))}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** Aviso de bonus/estado: tarjeta mostaza con ilustración, como la ronda del mockup. */
export function BonusCard({ title, kicker, note, clay }: { title: string; kicker: string; note?: string; clay?: 'cinta' | 'destello' }) {
  return (
    <Card color={palette.mostaza} style={{ height: 100, marginTop: space.lg }}>
      <Clay name={clay ?? 'cinta'} size={76} style={{ position: 'absolute', right: space.md, top: space.md }} />
      <View style={{ padding: space.xl, paddingRight: 100, gap: 2 }}>
        <Label color={onPlayerColor}>{kicker}</Label>
        <Display color={onPlayerColor} style={{ fontSize: 27, lineHeight: 32 }}>
          {title}
        </Display>
        {note ? (
          <Label color={onPlayerColor} style={{ fontFamily: fonts.medium, fontSize: 13 }}>
            {note}
          </Label>
        ) : null}
      </View>
    </Card>
  );
}

/** Fila de carga de puntos: avatar, nombre, dato y stepper. */
export function PlayerRow({
  name,
  color,
  caption,
  captionColor,
  right,
  tag,
}: {
  name: string;
  color: string;
  caption?: string;
  captionColor?: string;
  right: React.ReactNode;
  tag?: string;
}) {
  const { c } = useTheme();
  return (
    <Row style={{ minHeight: 66, gap: space.md, borderBottomWidth: 1, borderColor: c.line }}>
      <Avatar name={name} color={color} size={36} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Row style={{ gap: space.sm }}>
          <Title style={{ fontSize: 17 }} numberOfLines={1}>
            {name}
          </Title>
          {tag ? <Label style={{ fontSize: 12 }}>{tag}</Label> : null}
        </Row>
        {caption ? (
          <Label color={captionColor} style={{ fontFamily: fonts.medium, fontVariant: ['tabular-nums'] }}>
            {caption}
          </Label>
        ) : null}
      </View>
      {right}
    </Row>
  );
}

/** Pastilla de ronda del encabezado de Corazones. */
export function RoundPills({
  rounds,
  current,
}: {
  rounds: { n: number; cards: number }[];
  current: number;
}) {
  const { c } = useTheme();
  return (
    <Row style={{ gap: space.sm, marginTop: space.lg }}>
      {rounds.map((r) => {
        const done = r.n < current;
        const now = r.n === current;
        return (
          <View
            key={r.n}
            style={{
              flex: 1,
              height: 56,
              borderRadius: radius.pill,
              borderWidth: border,
              borderColor: c.lineStrong,
              backgroundColor: now ? c.inverseBg : done ? c.wash : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Label color={now ? c.inverseInk : c.muted} style={{ fontFamily: fonts.medium, fontSize: 11 }}>
              {done ? 'hecha' : now ? 'ahora' : 'ronda'}
            </Label>
            <Num color={now ? c.inverseInk : c.ink} style={{ fontSize: 17 }}>
              {r.n}
            </Num>
          </View>
        );
      })}
    </Row>
  );
}
