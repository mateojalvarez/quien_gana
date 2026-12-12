import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import QRCode from 'react-native-qrcode-svg';

import { plural, t } from '@/i18n';
import { AnuncioGanador, Planilla, ReglasPulsador } from '@/components/pulsador-parts';
import { Hoja } from '@/components/torneo-parts';

import { Avatar, Body, Button, Card, Display, Label, Row, Screen, Segmented, Spinner, Title, Toggle } from '@/components/ui';
import { marginMs } from '@/features/pulsador/logic';
import type { Mode } from '@/features/pulsador/types';
import { quality } from '@/lib/clock-sync';
import { haptic } from '@/lib/haptics';
import { publicarSala } from '@/lib/nearby';
import { sonido } from '@/lib/sonido';
import { useRoom, type Room } from '@/lib/room';
import { onPlayerColor, palette, playerColor, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Column } from '@/theme/layout';

export default function Sala() {
  const params = useLocalSearchParams<{ code?: string; name?: string; host?: string }>();
  const code = (params.code ?? '').toUpperCase();
  const asHost = params.host === '1';
  const room = useRoom({ code, name: params.name || t('Jugador', 'Player'), asHost });
  useKeepAwake();

  if (room.status === 'conectando') return <Aviso title={t('Entrando…', 'Joining…')} body={t(`Sala ${code}`, `Room ${code}`)} spinner />;
  if (room.status === 'sin-sala')
    return (
      <Aviso
        title={asHost ? t('Sala cerrada', 'Room closed') : t('No encontramos la sala', 'Room not found')}
        body={
          asHost
            ? t('Cerraste la sala.', 'You closed the room.')
            : t(
                `Nadie está esperando con el código ${code}. Revisá que esté bien escrito y que el anfitrión siga adentro.`,
                `Nobody is waiting with code ${code}. Check it’s spelled right and that the host is still in.`,
              )
        }
      />
    );
  if (room.status === 'error') return <Aviso
        title={t('Sin conexión', 'No connection')}
        body={t('No pudimos entrar a la sala. Revisá internet y probá de nuevo.', 'We couldn’t join the room. Check your internet and try again.')}
      />;
  if (room.status === 'jugando') return <Arena room={room} asHost={asHost} />;

  return <Lobby room={room} asHost={asHost} code={code} />;
}

function Aviso({ title, body, spinner }: { title: string; body: string; spinner?: boolean }) {
  const { c } = useTheme();
  return (
    <Screen title={title} scroll={false}>
      <Body color={c.muted} style={{ marginTop: space.lg }}>
        {body}
      </Body>
      {spinner ? (
        <View style={{ marginTop: space.xl }}>
          <Spinner color={c.muted} />
        </View>
      ) : (
        <Button label={t('Volver', 'Back')} variant="outline" style={{ marginTop: space.xl }} onPress={() => router.back()} />
      )}
    </Screen>
  );
}

/* ───────────── Lobby ───────────── */

/** El QR de la sala abre la app (o la web, que manda a la tienda) directo en esta sala. */
export const salaUrl = (code: string) => `https://quien-gana.app/p/${code}`;

function Lobby({ room, asHost, code }: { room: Room; asHost: boolean; code: string }) {
  const { c, scheme } = useTheme();
  const [mode, setMode] = useState<Mode>('libre');
  // Prendido de entrada: lo normal es que estén todos en el mismo wifi.
  const [visible, setVisible] = useState(true);
  const [avisoRed, setAvisoRed] = useState<string | null>(null);
  const q = quality(room.sync);

  // "Visible en esta red": la sala se anuncia por Bonjour mientras el
  // anfitrión lo tenga prendido y esté en el lobby.
  const hostName = room.me?.name ?? t('Anfitrión', 'Host');
  useEffect(() => {
    if (!asHost || !visible) return;
    let soltar: (() => void) | null = null;
    let vivo = true;
    publicarSala(code, hostName)
      .then((f) => {
        if (vivo) soltar = f;
        else f();
      })
      .catch(() => {
        setAvisoRed(t('No se pudo anunciar la sala. Revisá el wifi y el permiso de red local.', 'Couldn’t announce the room. Check Wi-Fi and the local network permission.'));
        setVisible(false);
      });
    return () => {
      vivo = false;
      soltar?.();
    };
  }, [asHost, visible, code, hostName]);

  const texto: Record<typeof q, string> = {
    midiendo: t('Midiendo el retraso contra el anfitrión…', 'Measuring the delay to the host…'),
    buena: t('Relojes sincronizados. El orden de los toques va a ser fiel.', 'Clocks in sync. Tap order will be accurate.'),
    justa: t('Sincronización justa: los toques muy parejos pueden salir empate.', 'Fair sync: very close taps may end in a tie.'),
    mala: t('Conexión inestable. Mejor probá con wifi antes de jugar en serio.', 'Unstable connection. Try Wi-Fi before playing for real.'),
  };
  const colorQ = q === 'buena' ? c.ok : q === 'mala' ? c.bad : c.muted;

  return (
    <Screen
      title={code}
      meta={t('Código de la sala', 'Room code')}
      footer={
        asHost ? (
          <Button
            label={t('Abrir ronda', 'Open round')}
            meta={`${room.players.length} ${plural(room.players.length, ['jugador', 'jugadores'], ['player', 'players'])}`}
            trailingIcon="arrowRight"
            disabled={room.players.length < 2}
            onPress={() => room.arm(mode)}
          />
        ) : (
          <Row style={{ gap: space.md, justifyContent: 'center' }}>
            <Spinner color={c.muted} />
            <Label>{t('Esperando al anfitrión…', 'Waiting for the host…')}</Label>
          </Row>
        )
      }
    >
      <Body color={c.muted} style={{ marginTop: space.sm, fontSize: 14, lineHeight: 20 }}>
        {asHost
          ? t('Pasá el código a los demás. Entran desde Pulsador → Varios equipos.', 'Share the code. Others join from Buzzer → Several phones.')
          : t('Ya estás adentro. El anfitrión abre las rondas.', 'You’re in. The host opens the rounds.')}
      </Body>

      {asHost ? (
        <Card style={{ marginTop: space.xl, padding: space.lg, gap: space.lg }}>
          <Row style={{ gap: space.lg, alignItems: 'center' }}>
            <View style={{ padding: 8, borderRadius: radius.sm, backgroundColor: palette.marfil }}>
              <QRCode value={salaUrl(code)} size={96} color={palette.tinta} backgroundColor={palette.marfil} />
            </View>
            <Body style={{ flex: 1, fontSize: 14, lineHeight: 19 }}>
              {t(
                'Que lo escaneen con la cámara o desde Pulsador → Escanear QR y entran directo.',
                'Have them scan it with the camera or from Buzzer → Scan QR to join straight away.',
              )}
            </Body>
          </Row>
          <Row style={{ gap: space.md }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Title style={{ fontSize: 16 }}>{t('Visible en esta red', 'Visible on this network')}</Title>
              <Label>{t('Los que estén en el mismo wifi con Pulsador abierto la ven aparecer.', 'Anyone on the same Wi-Fi with Buzzer open will see it appear.')}</Label>
            </View>
            <Toggle
              label={t('Visible en esta red', 'Visible on this network')}
              value={visible}
              onChange={(v) => {
                haptic.tap();
                setAvisoRed(null);
                setVisible(v);
              }}
            />
          </Row>
          {avisoRed ? <Label color={c.bad}>{avisoRed}</Label> : null}
        </Card>
      ) : null}

      <Label style={{ marginTop: space.xxl, marginBottom: space.md }}>{t('En la sala', 'In the room')}</Label>
      <View style={{ gap: space.sm }}>
        {room.players.map((p) => (
          <Row key={p.id} style={{ gap: space.md }}>
            <Avatar name={p.name} color={playerColor(p.slot, scheme)} />
            <Body style={{ flex: 1 }}>{p.name}</Body>
            {p.isHost ? <Label>{t('Árbitro', 'Referee')}</Label> : null}
            {p.id === room.me?.id ? <Label color={c.ink}>{t('Vos', 'You')}</Label> : null}
          </Row>
        ))}
      </View>

      {asHost ? (
        <>
          <Label style={{ marginTop: space.xxl, marginBottom: space.sm }}>{t('Modo', 'Mode')}</Label>
          <Segmented
            options={[
              { value: 'libre' as Mode, label: t('Libre', 'Free') },
              { value: 'senal' as Mode, label: t('Con señal', 'On signal') },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Body color={c.muted} style={{ marginTop: space.md, fontSize: 14, lineHeight: 20 }}>
            {mode === 'libre'
              ? t('Para preguntas y respuestas: abrís la ronda, leés la pregunta y gana el primero que toca.', 'For quizzes: open the round, read the question and the first to tap wins.')
              : t('Todos esperan el ¡YA!. El que se adelanta queda afuera de la ronda.', 'Everyone waits for GO! Anyone who jumps the gun is out of the round.')}
          </Body>
        </>
      ) : null}

      <Label style={{ marginTop: space.xxl, marginBottom: space.md }}>{t('Reglas', 'Rules')}</Label>
      <Card style={{ padding: space.lg }}>
        <ReglasPulsador rules={room.marcador.rules} onChange={asHost ? room.setRules : undefined} />
      </Card>
      {!asHost ? (
        <Label style={{ marginTop: space.sm }}>{t('Las define el anfitrión.', 'The host sets them.')}</Label>
      ) : null}

      <Card style={{ marginTop: space.xxl, padding: space.xl, gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Label color={colorQ}>{t('Sincronización', 'Sync')}</Label>
          {room.sync ? <Label color={colorQ}>± {Math.round(room.sync.uncertainty)} ms</Label> : null}
        </Row>
        <Body style={{ fontSize: 14, lineHeight: 20 }}>{texto[q]}</Body>
      </Card>
    </Screen>
  );
}

/* ───────────── Arena: una sola zona, a pantalla completa ───────────── */

function Arena({ room, asHost }: { room: Room; asHost: boolean }) {
  const { c, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { round, result, turn, me, players, myTapAt, goAtLocal } = room;
  // Ronda cuya señal ya sonó. Guardar el id y no un booleano evita que el ¡YA!
  // de la ronda anterior se arrastre a la siguiente.
  const [sonoEn, setSonoEn] = useState<string | null>(null);
  const [verTabla, setVerTabla] = useState(false);

  // El ¡YA! se agenda en hora local, ya corregida contra el anfitrión.
  useEffect(() => {
    if (!round || goAtLocal == null) return;
    const id = round.id;
    const h = setTimeout(
      () => {
        setSonoEn(id);
        sonido.senal();
        haptic.warning();
      },
      Math.max(0, goAtLocal - Date.now()),
    );
    return () => clearTimeout(h);
  }, [round, goAtLocal]);

  const go = round?.goAt == null || sonoEn === round?.id;

  const name = (id: string) => players.find((p) => p.id === id)?.name ?? '—';
  const myId = me?.id;
  const myFoul = result ? Boolean(myId && result.fouls.includes(myId)) : myTapAt != null && goAtLocal != null && myTapAt < goAtLocal;
  const myPlace = result && myId ? result.queue.findIndex((g) => g.playerIds.includes(myId)) : -1;

  const esperando = turn && !turn.ended && result ? result.queue[turn.index] : null;
  const meToca = Boolean(esperando && myId && esperando.playerIds.includes(myId));
  const puedoTocar = Boolean(round) && room.synced && !result && myTapAt == null && !myFoul;

  const [titulo, pie] = (() => {
    if (result) {
      if (myFoul) return [t('Te adelantaste', 'Too early'), t('Quedás afuera de esta ronda', 'You’re out of this round')];
      if (myPlace < 0) return [t('No llegaste', 'Too late'), t('Nadie registró tu toque', 'Your tap wasn’t registered')];
      if (myPlace === 0) {
        const empate = result.queue[0].playerIds.length > 1;
        const m = marginMs(result.queue);
        return [
          empate ? t('Empate', 'Tie') : t('¡Primero!', 'First!'),
          empate ? t('Demasiado parejo para desempatar', 'Too close to call') : m != null ? t(`Por ${m} ms`, `By ${m} ms`) : t('Tenés la palabra', 'You have the floor'),
        ];
      }
      return [`${myPlace + 1}º`, t(`Primero: ${name(result.queue[0].playerIds[0])}`, `First: ${name(result.queue[0].playerIds[0])}`)];
    }
    if (myTapAt != null) return [t('Listo', 'Done'), t('Registrado, esperando a los demás', 'Registered, waiting for the others')];
    if (!room.synced) return [t('Sincronizando…', 'Syncing…'), t('Tu reloj todavía no está ajustado', 'Your clock isn’t synced yet')];
    if (myFoul) return [t('Te adelantaste', 'Too early'), t('Esperá el ¡YA!', 'Wait for GO!')];
    if (!go) return [t('Esperá…', 'Wait…'), t('No toques todavía', 'Don’t tap yet')];
    if (round?.goAt != null) return [t('¡YA!', 'GO!'), t('Tocá', 'Tap')];
    return [t('Tocá', 'Tap'), t('Cuando sepas la respuesta', 'When you know the answer')];
  })();

  const color = playerColor(me?.slot ?? 0, scheme);
  const apagado = Boolean(result) && (myFoul || myPlace !== 0);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <Column style={{ flex: 1 }}>
      <View
        onTouchStart={() => {
          if (!puedoTocar) return;
          room.tap();
          sonido.clic();
          haptic.heavy();
        }}
        style={{
          flex: 1,
          margin: 6,
          borderRadius: radius.card,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          padding: space.xl,
          opacity: apagado ? 0.3 : 1,
        }}
      >
        <Label color={onPlayerColor}>{me?.name ?? t('Vos', 'You')}</Label>
        <Display color={onPlayerColor} style={{ fontSize: 52, lineHeight: 60, textAlign: 'center' }}>
          {titulo}
        </Display>
        <Body color={onPlayerColor} style={{ opacity: 0.75, textAlign: 'center' }}>
          {pie}
        </Body>
      </View>

      {result && esperando ? (
        <Card
          color={meToca ? palette.mostaza : undefined}
          style={{ marginHorizontal: space.lg, marginTop: space.sm, padding: space.lg, gap: 2 }}
        >
          <Label color={meToca ? onPlayerColor : undefined}>{t('Responde', 'Answering')}</Label>
          <Title color={meToca ? onPlayerColor : undefined}>
            {esperando.playerIds.map(name).join(' y ')}
            {esperando.playerIds.length > 1 ? t(' (empate)', ' (tie)') : ''}
          </Title>
        </Card>
      ) : null}

      {result && turn?.ended ? (
        <Card style={{ marginHorizontal: space.lg, marginTop: space.sm, padding: space.lg, gap: space.sm }}>
          <Title style={{ fontSize: 18 }}>
            {turn.ended === 'correcto'
              ? t(
                  `Ronda para ${result.queue[turn.index]?.playerIds.map(name).join(' y ') ?? '—'}`,
                  `Round to ${result.queue[turn.index]?.playerIds.map(name).join(' and ') ?? '—'}`,
                )
              : t('Nadie acertó', 'Nobody got it')}
          </Title>
          <Planilla players={players} marcador={room.marcador} meId={myId} compacta />
        </Card>
      ) : null}

      <Barra room={room} asHost={asHost} onTabla={() => setVerTabla(true)} />
      </Column>

      <Hoja
        visible={verTabla}
        onCerrar={() => setVerTabla(false)}
        titulo={t('Resultados parciales', 'Standings so far')}
        mensaje={asHost ? t('Podés cambiar las reglas en cualquier momento.', 'You can change the rules at any time.') : undefined}
      >
        <Planilla players={players} marcador={room.marcador} meId={myId} />
        <ReglasPulsador rules={room.marcador.rules} onChange={asHost ? room.setRules : undefined} />
        <Button label={t('Volver al juego', 'Back to the game')} variant="outline" onPress={() => setVerTabla(false)} />
      </Hoja>

      <AnuncioGanador
        players={players}
        marcador={room.marcador}
        meId={myId}
        asHost={asHost}
        onSeguir={room.seguir}
        onTerminar={room.terminar}
        onRevancha={room.revancha}
        onSalir={() => router.back()}
      />
    </View>
  );
}

function Barra({ room, asHost, onTabla }: { room: Room; asHost: boolean; onTabla: () => void }) {
  const { c } = useTheme();
  const { result, turn, round } = room;
  const decidiendo = asHost && result && turn && !turn.ended && result.queue.length > 0;

  if (decidiendo) {
    return (
      <Row style={{ marginHorizontal: space.lg, marginTop: space.sm, gap: space.sm }}>
        <Button label={t('Acertó', 'Right')} variant="color" color={palette.salvia} style={{ flex: 1 }} onPress={() => room.nextTurn(true)} />
        <Button label={t('Falló', 'Wrong')} variant="color" color={palette.tomate} style={{ flex: 1 }} onPress={() => room.nextTurn(false)} />
      </Row>
    );
  }

  return (
    <Row
      style={{
        marginHorizontal: space.lg,
        marginTop: space.sm,
        height: 56,
        borderRadius: radius.pill,
        backgroundColor: c.inverseBg,
        justifyContent: 'space-between',
        paddingHorizontal: space.xl,
      }}
    >
      <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.back()}>
        <Label color={c.inverseInk} style={{ fontSize: 15 }}>
          {t('Salir', 'Leave')}
        </Label>
      </Pressable>

      {asHost ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => {
            haptic.tap();
            room.arm(round?.mode ?? 'libre');
          }}
          style={{
            height: 40,
            paddingHorizontal: space.lg,
            borderRadius: radius.pill,
            backgroundColor: palette.mostaza,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Label color={onPlayerColor} style={{ fontSize: 15 }}>
            {result ? t('Otra ronda', 'Next round') : t('Anular', 'Cancel')}
          </Label>
        </Pressable>
      ) : (
        <Label color={c.inverseInk} style={{ fontSize: 15 }}>
          {result ? t('Esperá al árbitro', 'Wait for the referee') : t('En juego', 'In play')}
        </Label>
      )}

      <Pressable accessibilityRole="button" accessibilityLabel={t('Ver resultados parciales', 'See standings so far')} hitSlop={10} onPress={onTabla}>
        <Label color={c.inverseInk} style={{ fontSize: 15 }}>
          {t('Tabla', 'Table')}
        </Label>
      </Pressable>
    </Row>
  );
}
