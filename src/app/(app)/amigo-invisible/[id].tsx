import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { t } from '@/i18n';
import { Icon } from '@/components/icons';
import { useOverlay } from '@/components/overlay';
import { Avatar, Body, Button, Label, Row, Screen, Spinner, Tag, Title } from '@/components/ui';
import {
  borrarSorteo,
  getSorteo,
  listParticipantes,
  reenviar as reenviarApi,
  verReparto,
} from '@/features/amigo-invisible/api';
import {
  ETIQUETA,
  EXPLICACION,
  estadoMail,
  fechaCorta,
  type EstadoMail,
  type Match,
  type Participante,
  type Sorteo,
} from '@/features/amigo-invisible/types';
import { haptic } from '@/lib/haptics';
import { palette, playerColor, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function EstadoSorteo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const overlay = useOverlay();

  const [sorteo, setSorteo] = useState<Sorteo | null>(null);
  const [gente, setGente] = useState<Participante[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [reparto, setReparto] = useState<Match[] | null>(null);

  const refrescar = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([getSorteo(id), listParticipantes(id)]);
      setSorteo(s);
      setGente(p);
      setError(null);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      refrescar();
    }, [refrescar]),
  );

  // `confirmado` es el único que se pinta fuerte: es el único que no es una
  // suposición. Las señales del pixel quedan en tonos suaves a propósito.
  const colorDe = (e: EstadoMail) =>
    e === 'fallo'
      ? { bg: c.bad, fg: c.onColor }
      : e === 'confirmado'
        ? { bg: c.ok, fg: c.onColor }
        : e === 'abierto'
          ? { bg: palette.salvia, fg: c.ink }
          : e === 'abierto-dudoso'
            ? { bg: palette.crema, fg: c.ink }
            : { bg: c.wash, fg: c.muted };

  async function reenviar(p: Participante) {
    setOcupado(true);
    try {
      const r = await reenviarApi(id, p.id);
      haptic.success();
      await refrescar();
      if (r.fallidos.length > 0) {
        await overlay.notice({ title: t('No salió', 'Not sent'), message: r.fallidos[0].error });
      }
    } catch (e) {
      haptic.warning();
      await overlay.notice({ title: t('No se pudo reenviar', 'Couldn’t resend'), message: String((e as Error)?.message ?? e) });
    } finally {
      setOcupado(false);
    }
  }

  async function abrirFila(p: Participante) {
    const e = estadoMail(p);
    const que = await overlay.pick<'reenviar'>(
      p.name,
      [{ label: p.sentAt ? t('Reenviar el correo', 'Resend the email') : t('Mandarlo ahora', 'Send it now'), value: 'reenviar' }],
      `${p.email}\n${EXPLICACION[e]}${p.sendError ? `\n\n${p.sendError}` : ''}`,
    );
    if (que === 'reenviar') reenviar(p);
  }

  async function mostrarReparto() {
    if (reparto) {
      setReparto(null);
      return;
    }
    setOcupado(true);
    try {
      setReparto(await verReparto(id));
    } catch (e) {
      await overlay.notice({ title: t('No se pudo abrir', 'Couldn’t open it'), message: String((e as Error)?.message ?? e) });
    } finally {
      setOcupado(false);
    }
  }

  async function borrar() {
    const ok = await overlay.confirm({
      title: t('¿Borrar el sorteo?', 'Delete the draw?'),
      message: t(
        'Se borra la lista y el resultado cifrado. Los correos que ya salieron no se pueden deshacer.',
        'The list and the encrypted result will be deleted. Emails already sent can’t be undone.',
      ),
      confirmLabel: t('Borrar', 'Delete'),
    });
    if (!ok) return;
    try {
      await borrarSorteo(id);
      haptic.warning();
      router.back();
    } catch (e) {
      await overlay.notice({ title: t('No se pudo borrar', 'Couldn’t delete'), message: String((e as Error)?.message ?? e) });
    }
  }

  const sinSalir = gente.filter((p) => !p.sentAt).length;

  return (
    <Screen
      title={sorteo?.name ?? t('Sorteo', 'Draw')}
      meta={t('Amigo invisible', 'Secret Santa')}
      footer={
        sinSalir > 0 ? (
          <Button
            label={t(`Reintentar los ${sinSalir} que faltan`, `Retry the ${sinSalir} remaining`)}
            loading={ocupado}
            disabled={ocupado}
            onPress={async () => {
              setOcupado(true);
              try {
                await reenviarApi(id);
                await refrescar();
              } catch (e) {
                await overlay.notice({ title: t('No se pudo', 'It didn’t work'), message: String((e as Error)?.message ?? e) });
              } finally {
                setOcupado(false);
              }
            }}
          />
        ) : undefined
      }
    >
      {error ? (
        <Body color={c.bad} style={{ marginTop: space.xxl }}>
          {error}
        </Body>
      ) : !sorteo ? (
        <View style={{ marginTop: space.huge, alignItems: 'center' }}>
          <Spinner color={c.muted} />
        </View>
      ) : (
        <>
          <Body color={c.muted} style={{ marginTop: space.lg }}>
            {sorteo.status === 'drawn'
              ? sorteo.revelaAlAnfitrion
                ? t(
                    `Sorteado el ${fechaCorta(sorteo.drawnAt)}. Es un sorteo a la vista: podés ver el reparto, y el correo de cada uno se lo dijo.`,
                    `Drawn on ${fechaCorta(sorteo.drawnAt)}. It’s an open draw: you can see the matches, and each email said so.`,
                  )
                : t(
                    `Sorteado el ${fechaCorta(sorteo.drawnAt)}. Cada uno recibió su nombre por correo; acá no está guardado en claro ni para vos.`,
                    `Drawn on ${fechaCorta(sorteo.drawnAt)}. Each one got their name by email; it isn’t stored readably here, not even for you.`,
                  )
              : sorteo.status === 'error'
                ? t('El sorteo quedó a medias. Probá de nuevo desde la lista.', 'The draw didn’t finish. Try again from the list.')
                : t('Todavía no se sorteó.', 'It hasn’t been drawn yet.')}
          </Body>

          {sorteo.status === 'drawn' && sorteo.revelaAlAnfitrion ? (
            <>
              <Button
                label={reparto ? t('Ocultar el reparto', 'Hide the matches') : t('Ver el reparto', 'See the matches')}
                variant="outline"
                icon="sobre"
                disabled={ocupado}
                onPress={mostrarReparto}
                style={{ marginTop: space.lg }}
              />
              {reparto ? (
                <View style={{ marginTop: space.lg, gap: space.sm }}>
                  {reparto.map((m) => (
                    <Row key={m.de} style={{ gap: space.sm, minHeight: 32 }}>
                      <Label color={c.ink} style={{ fontSize: 15 }} numberOfLines={1}>
                        {m.de}
                      </Label>
                      <Icon name="arrowRight" size={14} color={c.muted} />
                      <Label color={c.ink} style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
                        {m.para}
                      </Label>
                    </Row>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          <Row style={{ marginTop: space.xxl, justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Title style={{ fontSize: 20 }}>{t('Correos', 'Emails')}</Title>
            <Label style={{ fontVariant: ['tabular-nums'] }}>{gente.length}</Label>
          </Row>

          {/* Decirlo acá y no en letra chica: si no, el anfitrión le reclama a
              alguien que sí leyó el mail. */}
          <Body color={c.muted} style={{ marginTop: space.sm, fontSize: 14 }}>
            {t(
              '«Le llegó» es la única marca segura: la persona tocó el botón del correo. Las demás son ' +
                'orientativas — algunos correos se marcan solos y otros nunca se marcan aunque los hayan leído. ' +
                'Ante la duda, reenviá.',
              '“Received” is the only sure mark: the person tapped the button in the email. The others are ' +
                'only hints — some emails mark themselves and others never do even if they were read. ' +
                'When in doubt, resend.',
            )}
          </Body>

          <View style={{ marginTop: space.lg, gap: space.sm }}>
            {gente.map((p, i) => {
              const e = estadoMail(p);
              const col = colorDe(e);
              return (
                <Row
                  key={p.id}
                  style={{ gap: space.md, minHeight: 56 }}
                  // La fila entera es el objetivo: el menú de reenviar está ahí.
                >
                  <Avatar name={p.name} color={playerColor(i)} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Row style={{ gap: space.sm }}>
                      <Label color={c.ink} style={{ fontSize: 15 }} numberOfLines={1}>
                        {p.name}
                      </Label>
                      {p.esElAnfitrion ? <Tag label={t('Vos', 'You')} bg={palette.salvia} color={c.ink} /> : null}
                    </Row>
                    <Label color={c.muted} style={{ fontSize: 13 }} numberOfLines={1}>
                      {p.email}
                      {p.receivedAt
                        ? ` · ${fechaCorta(p.receivedAt)}`
                        : p.openedAt
                          ? ` · ${fechaCorta(p.openedAt)}`
                          : ''}
                    </Label>
                  </View>
                  <Tag label={ETIQUETA[e]} bg={col.bg} color={col.fg} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t(`${ETIQUETA[e]}. Opciones del correo de ${p.name}`, `${ETIQUETA[e]}. Options for ${p.name}’s email`)}
                    hitSlop={6}
                    disabled={ocupado}
                    onPress={() => abrirFila(p)}
                    style={({ pressed }) => ({
                      width: 36,
                      height: 36,
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: ocupado ? 0.3 : pressed ? 0.5 : 1,
                    })}
                  >
                    <Icon name="sobre" size={18} color={c.muted} />
                  </Pressable>
                </Row>
              );
            })}
          </View>

          <Button label={t('Borrar el sorteo', 'Delete the draw')} variant="ghost" size="sm" onPress={borrar} style={{ marginTop: space.xxl }} />
        </>
      )}
    </Screen>
  );
}
