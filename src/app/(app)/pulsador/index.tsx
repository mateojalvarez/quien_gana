import { useKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Icon } from '@/components/icons';
import { HojaSalaCerca } from '@/components/pulsador-parts';
import { Body, Button, Card, Display, Field, Label, Row, Screen, Segmented } from '@/components/ui';
import { useApodo } from '@/features/perfil/apodo';
import { displayName } from '@/lib/auth';
import { haptic } from '@/lib/haptics';
import { useSalasCerca, type SalaCerca } from '@/lib/nearby';
import { sonido } from '@/lib/sonido';
import { makeCode, normalizeCode } from '@/lib/room';
import { useAuth } from '@/providers/auth-provider';
import { onPlayerColor, palette, playerColor, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Mode = 'libre' | 'senal';
type Status = 'armed' | 'waiting' | 'go' | 'done';
type Where = 'mesa' | 'varios';

/** Entre 1,5 y 4,5 s antes de la señal. */
const randomDelay = () => 1500 + Math.random() * 3000;

export default function Pulsador() {
  // Llega con `code` desde el QR o el enlace de una sala: directo a "Varios equipos".
  const params = useLocalSearchParams<{ code?: string }>();
  const codigoInicial = normalizeCode(params.code ?? '');
  const [playing, setPlaying] = useState(false);
  const [where, setWhere] = useState<Where>(codigoInicial ? 'varios' : 'mesa');
  const [players, setPlayers] = useState(2);
  const [mode, setMode] = useState<Mode>('libre');

  const { session } = useAuth();
  const nickname = useApodo((s) => s.nickname);
  const [name, setName] = useState(() => {
    const u = session?.user;
    if (!u || u.is_anonymous) return '';
    return displayName(u, nickname).trim().split(' ')[0].slice(0, 14);
  });

  // Se busca en la red mientras Pulsador está a la vista, en cualquiera de las
  // dos pestañas: la sala de al lado aparece aunque estés "En la mesa".
  const [enFoco, setEnFoco] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setEnFoco(true);
      return () => setEnFoco(false);
    }, []),
  );
  const cerca = useSalasCerca(enFoco && !playing);
  // Las que ya se vieron en la hoja (y se cerró) no vuelven a abrirla.
  const [descartadas, setDescartadas] = useState<ReadonlySet<string>>(new Set());
  const nuevas = cerca.salas.filter((s) => !descartadas.has(s.code));

  const go = (sala: string, host: boolean) => {
    const quien = name.trim() || t('Jugador', 'Player');
    haptic.tap();
    router.push({ pathname: '/pulsador/sala', params: { code: sala, name: quien, host: host ? '1' : '0' } });
  };
  const descartar = (salas: SalaCerca[]) => setDescartadas((d) => new Set([...d, ...salas.map((s) => s.code)]));

  if (playing) return <Arena players={players} mode={mode} onExit={() => setPlaying(false)} />;

  return (
    <View style={{ flex: 1 }}>
      <Screen
        title={t('Pulsador', 'Buzzer')}
        meta={where === 'mesa' ? t('Un teléfono, varios jugadores', 'One phone, several players') : t('Un teléfono por jugador', 'One phone per player')}
        decor={
          <View style={{ position: 'absolute', right: -4, top: 12 }} pointerEvents="none">
            <Clay name="pulsador" size={88} />
          </View>
        }
        footer={
          where === 'mesa' ? (
            <Button label={t('Jugar', 'Play')} meta={t(`${players} zonas`, `${players} zones`)} trailingIcon="arrowRight" onPress={() => setPlaying(true)} />
          ) : undefined
        }
      >
        <Segmented
          style={{ marginTop: space.lg }}
          options={[
            { value: 'mesa' as Where, label: t('En la mesa', 'At the table') },
            { value: 'varios' as Where, label: t('Varios equipos', 'Several phones') },
          ]}
          value={where}
          onChange={setWhere}
        />

        {where === 'mesa' ? (
          <Mesa players={players} setPlayers={setPlayers} mode={mode} setMode={setMode} />
        ) : (
          <Varios key={codigoInicial} codigoInicial={codigoInicial} name={name} setName={setName} cerca={cerca} go={go} />
        )}
      </Screen>

      {nuevas.length > 0 ? (
        <HojaSalaCerca
          key={nuevas.map((s) => s.code).join(',')}
          salas={nuevas}
          onCerrar={() => descartar(nuevas)}
          onUnirme={(s) => {
            descartar(nuevas);
            go(s.code, false);
          }}
        />
      ) : null}
    </View>
  );
}

/* ───────────── Un solo teléfono en el centro de la mesa ───────────── */

function Mesa({
  players,
  setPlayers,
  mode,
  setMode,
}: {
  players: number;
  setPlayers: (n: number) => void;
  mode: Mode;
  setMode: (m: Mode) => void;
}) {
  const { c } = useTheme();
  return (
    <>
      <Label style={{ marginTop: space.xl, marginBottom: space.sm }}>{t('Jugadores', 'Players')}</Label>
      <Segmented options={[2, 3, 4].map((n) => ({ value: n, label: `${n}` }))} value={players} onChange={setPlayers} />

      <Label style={{ marginTop: space.xl, marginBottom: space.sm }}>{t('Modo', 'Mode')}</Label>
      <Segmented
        options={[
          { value: 'libre' as Mode, label: t('Libre', 'Free') },
          { value: 'senal' as Mode, label: t('Con señal', 'On signal') },
        ]}
        value={mode}
        onChange={setMode}
      />

      <Card color={mode === 'libre' ? palette.salvia : palette.tomate} style={{ marginTop: space.xl, padding: space.xl, gap: space.sm }}>
        <Label color={onPlayerColor}>{mode === 'libre' ? t('Modo libre', 'Free mode') : t('Con señal', 'On signal')}</Label>
        <Body color={onPlayerColor} style={{ fontSize: 15, lineHeight: 21 }}>
          {mode === 'libre'
            ? t('Para preguntas y respuestas: el primero que toca su zona se queda con el turno.', 'For quizzes: the first to tap their zone gets the turn.')
            : t('Esperen a que la pantalla diga ¡YA! Quien toque antes queda descalificado en esa ronda.', 'Wait for the screen to say GO! Anyone who taps early is out for that round.')}
        </Body>
      </Card>

      <Body color={c.muted} style={{ marginTop: space.lg, fontSize: 14, lineHeight: 20 }}>
        {t(
          'Apoyá el teléfono en el centro de la mesa. Las zonas de arriba están giradas para quien está enfrente.',
          'Put the phone in the middle of the table. The top zones are flipped for whoever sits across.',
        )}
      </Body>
    </>
  );
}

/* ───────────── Un teléfono por jugador ───────────── */

function Varios({
  codigoInicial,
  name,
  setName,
  cerca,
  go,
}: {
  codigoInicial: string;
  name: string;
  setName: (n: string) => void;
  cerca: { salas: SalaCerca[]; error: string | null };
  go: (sala: string, host: boolean) => void;
}) {
  const { c } = useTheme();
  // Un código nuevo por enlace/QR remonta este componente (ver `key` arriba).
  const [code, setCode] = useState(codigoInicial);

  return (
    <>
      <Field
        label={t('Tu nombre', 'Your name')}
        value={name}
        onChangeText={setName}
        placeholder={t('Jugador', 'Player')}
        maxLength={14}
        autoCapitalize="words"
        style={{ marginTop: space.xl }}
      />

      <Button
        label={t('Crear sala', 'Create room')}
        trailingIcon="arrowRight"
        style={{ marginTop: space.lg }}
        onPress={() => go(makeCode(), true)}
      />

      {/* Salas en el mismo wifi, como una Jam */}
      {cerca.salas.length > 0 || cerca.error ? (
        <View style={{ marginTop: space.xxl, gap: space.sm }}>
          <Row style={{ gap: 6 }}>
            <Icon name="wifi" size={16} color={c.ink} />
            <Label color={c.ink}>{t('Salas cerca', 'Rooms nearby')}</Label>
          </Row>
          {cerca.error ? <Label color={c.bad}>{cerca.error}</Label> : null}
          {cerca.salas.map((s) => (
            <Pressable
              key={s.code}
              accessibilityRole="button"
              accessibilityLabel={t(`Unirme a la sala de ${s.host}`, `Join ${s.host}’s room`)}
              onPress={() => go(s.code, false)}
              style={({ pressed }) => ({
                minHeight: 60,
                borderRadius: radius.field,
                backgroundColor: palette.salvia,
                paddingHorizontal: space.lg,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <View style={{ flex: 1 }}>
                <Label color={onPlayerColor}>Sala {s.code}</Label>
                <Body color={onPlayerColor} style={{ fontSize: 16 }} numberOfLines={1}>
                  {s.host}
                </Body>
              </View>
              <Label color={onPlayerColor} style={{ fontSize: 15 }}>
                {t('Unirme', 'Join')}
              </Label>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Button
        label={t('Escanear QR', 'Scan QR')}
        icon="qr"
        variant="outline"
        style={{ marginTop: space.xxl }}
        onPress={() => {
          haptic.tap();
          router.push({ pathname: '/pulsador/escanear', params: { name: name.trim() || t('Jugador', 'Player') } });
        }}
      />

      <Row style={{ marginTop: space.lg, gap: space.md, alignItems: 'flex-end' }}>
        <Field
          label={t('Entrar con código', 'Join with code')}
          value={code}
          onChangeText={(t) => setCode(normalizeCode(t))}
          placeholder="ABCD"
          autoCapitalize="characters"
          autoCorrect={false}
          mono
          style={{ flex: 1 }}
        />
        <Button
          label={t('Unirme', 'Join')}
          variant="outline"
          size="sm"
          disabled={code.length < 4}
          style={{ marginBottom: 6 }}
          onPress={() => go(code, false)}
        />
      </Row>

      <Card color={palette.azul} style={{ marginTop: space.xxl, padding: space.xl, gap: space.sm }}>
        <Label color={onPlayerColor}>{t('Cómo decide', 'How it decides')}</Label>
        <Body color={onPlayerColor} style={{ fontSize: 15, lineHeight: 21 }}>
          {t(
            'Cada toque viaja con su hora, no con su orden de llegada. Los teléfonos ajustan su reloj contra el ' +
              'anfitrión al entrar, así que gana el que tocó antes aunque tenga peor señal.',
            'Each tap carries its time, not its arrival order. Phones sync their clock with the host when ' +
              'they join, so whoever tapped first wins even with a worse signal.',
          )}
        </Body>
      </Card>

      <Body color={c.muted} style={{ marginTop: space.lg, fontSize: 14, lineHeight: 20 }}>
        {t(
          'Todos necesitan internet. El que crea la sala hace de árbitro: arranca las rondas y marca si la respuesta ' +
            'fue correcta.',
          'Everyone needs internet. Whoever creates the room is the referee: they start the rounds and mark ' +
            'whether the answer was right.',
        )}
      </Body>
    </>
  );
}

function Arena({ players, mode, onExit }: { players: number; mode: Mode; onExit: () => void }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { c, scheme } = useTheme();
  const [status, setStatusState] = useState<Status>(mode === 'libre' ? 'armed' : 'waiting');
  const [winner, setWinner] = useState<number | null>(null);
  const [fouls, setFouls] = useState<number[]>([]);
  const goTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // ref espejo para que dos toques casi simultáneos no declaren dos ganadores
  const statusRef = useRef<Status>(status);
  const setStatus = (s: Status) => {
    statusRef.current = s;
    setStatusState(s);
  };

  function arm() {
    setWinner(null);
    setFouls([]);
    clearTimeout(goTimer.current);
    if (mode === 'libre') {
      setStatus('armed');
    } else {
      setStatus('waiting');
      scheduleGo();
    }
  }

  function scheduleGo() {
    goTimer.current = setTimeout(() => {
      setStatus('go');
      sonido.senal();
      haptic.warning();
    }, randomDelay());
  }

  useEffect(() => {
    if (mode === 'senal') scheduleGo();
    return () => clearTimeout(goTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function touch(i: number) {
    const st = statusRef.current;
    if (st === 'done') return;
    if (st === 'waiting') {
      // tocó antes de la señal
      if (!fouls.includes(i)) {
        haptic.warning();
        setFouls((f) => [...f, i]);
      }
      return;
    }
    if (fouls.includes(i)) return;
    setStatus('done');
    setWinner(i);
    clearTimeout(goTimer.current);
    sonido.clic();
    haptic.heavy();
  }

  const zones = Array.from({ length: players }, (_, i) => i);
  // 2 jugadores: arriba/abajo. 3–4: grilla 2×2 (la de arriba girada).
  const topRow = players === 2 ? [0] : [0, 1];
  const bottomRow = players === 2 ? [1] : zones.slice(2);

  const zone = (i: number, flipped: boolean) => {
    const color = playerColor(i, scheme);
    const isWinner = winner === i;
    const isFoul = fouls.includes(i);
    const dim = (winner !== null && !isWinner) || isFoul;
    let caption = `J${i + 1}`;
    if (isWinner) caption = t('¡Primero!', 'First!');
    else if (isFoul) caption = t('Antes de tiempo', 'Too early');
    else if (status === 'go') caption = t('¡YA!', 'GO!');
    else if (status === 'waiting') caption = t('Esperá…', 'Wait…');

    return (
      <View
        key={i}
        onTouchStart={() => touch(i)}
        style={{
          flex: 1,
          margin: 6,
          borderRadius: radius.card,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          padding: space.lg,
          opacity: dim ? 0.3 : 1,
          transform: flipped ? [{ rotate: '180deg' }] : [],
        }}
      >
        <Label color={onPlayerColor}>Jugador {i + 1}</Label>
        {/* "¡Primero!" no entra en el ancho de la zona: una sola línea que se achica sola. */}
        <Display
          color={onPlayerColor}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={{ fontSize: isWinner ? 46 : 38, lineHeight: isWinner ? 55 : 46, textAlign: 'center' }}
        >
          {caption}
        </Display>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 6 }}>
      <View style={{ flex: 1, flexDirection: 'row' }}>{topRow.map((i) => zone(i, true))}</View>

      {/* Barra central propia, en píldora */}
      <Row
        style={{
          marginHorizontal: space.lg,
          marginVertical: space.sm,
          height: 56,
          borderRadius: radius.pill,
          backgroundColor: c.inverseBg,
          justifyContent: 'space-between',
          paddingHorizontal: space.xl,
        }}
      >
        <Pressable accessibilityRole="button" hitSlop={10} onPress={onExit}>
          <Label color={c.inverseInk} style={{ fontSize: 15 }}>
            {t('Ajustes', 'Settings')}
          </Label>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => {
            haptic.tap();
            arm();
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
            {status === 'done' ? t('Otra vez', 'Again') : t('Reiniciar', 'Reset')}
          </Label>
        </Pressable>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.back()}>
          <Label color={c.inverseInk} style={{ fontSize: 15 }}>
            {t('Salir', 'Leave')}
          </Label>
        </Pressable>
      </Row>

      <View style={{ flex: 1, flexDirection: 'row' }}>{bottomRow.map((i) => zone(i, false))}</View>
    </View>
  );
}
