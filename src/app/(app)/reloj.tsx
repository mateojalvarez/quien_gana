import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, AppState, Easing, Pressable, View } from 'react-native';

import { t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Bar, Button, Card, Display, Label, Num, Row, Screen, Stepper, Title } from '@/components/ui';
import { agendarFin, cancelarFin, prepararAviso } from '@/features/reloj/aviso';
import { haptic } from '@/lib/haptics';
import { reloj as relojAfuera, terminarReloj, type ModoReloj } from '@/live-activity';
import { sonido } from '@/lib/sonido';
import { border, onPlayerColor, palette, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const PRESETS = [30, 60, 90, 120, 180, 300];
/** Desde acá el cuadrado titila y suena un tic por segundo. */
const AVISO_MS = 5_000;

const fmt = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export default function Reloj() {
  useKeepAwake();
  const { c } = useTheme();
  const [duration, setDuration] = useState(60_000);
  const [remaining, setRemaining] = useState(60_000);
  const [running, setRunning] = useState(false);
  // Personalizado: se edita siempre, aunque esté elegido un preset.
  const [min, setMin] = useState(1);
  const [seg, setSeg] = useState(30);
  const endAt = useRef(0);
  // El aviso del final sale una sola vez por cuenta, y no depende de que un
  // tick del intervalo caiga justo en 0.
  const avisado = useRef(false);
  const ultimoTic = useRef(-1);
  // Sube cada vez que la cuenta arranca de cero estando ya en marcha: el
  // efecto del intervalo se vuelve a armar con el nuevo final.
  const [vuelta, setVuelta] = useState(0);

  // ── Afuera de la app: Live Activity / alarma del sistema / notificación ──
  // Con la pantalla bloqueada la cuenta la dibuja el sistema (avanza sola) y
  // el aviso final lo da AlarmKit (iOS 26+) o una notificación agendada.
  const modoAfuera = useRef<ModoReloj>('');
  const avisoPreparado = useRef(false);

  async function correrAfuera(finMs: number, duracionMs: number, restanteMs: number) {
    if (!avisoPreparado.current) {
      avisoPreparado.current = true;
      await prepararAviso();
    }
    const modo = await relojAfuera({ finMs, duracionMs, restanteMs, pausado: false });
    modoAfuera.current = modo;
    if (modo === 'alarma') await cancelarFin();
    else await agendarFin(finMs);
  }

  function pausarAfuera(restanteMs: number, duracionMs: number) {
    cancelarFin();
    relojAfuera({ finMs: 0, duracionMs, restanteMs, pausado: true }).then((m) => (modoAfuera.current = m));
  }

  function limpiarAfuera() {
    cancelarFin();
    terminarReloj(false, true);
    modoAfuera.current = '';
  }

  // Con la pantalla bloqueada iOS suspende este intervalo: el aviso del final
  // lo dan AlarmKit o la notificación agendada (ver correrAfuera).
  useEffect(() => {
    if (!running) return;

    const avisar = () => {
      if (avisado.current) return;
      avisado.current = true;
      setRemaining(0);
      setRunning(false);
      const enPantalla = AppState.currentState === 'active';
      // Con la app abierta avisa la pantalla y se corta la alarma del sistema;
      // bloqueado, la alarma de AlarmKit (o la notificación) es la que suena.
      terminarReloj(true, enPantalla);
      if (enPantalla) cancelarFin();
      if (enPantalla || modoAfuera.current !== 'alarma') {
        // La alarma suena en bucle unos segundos y la vibración la acompaña
        // toda, así el aviso se escucha y se siente aunque el teléfono esté en
        // el bolsillo y en silencio.
        sonido.alarma();
        haptic.alarma();
      }
    };

    const fin = setTimeout(avisar, Math.max(0, endAt.current - Date.now()));
    const id = setInterval(() => {
      const left = Math.max(0, endAt.current - Date.now());
      setRemaining(left);
      if (left === 0) {
        avisar();
        return;
      }
      // Un tic por segundo en la cuenta final, sin repetir el mismo segundo.
      const s = Math.ceil(left / 1000);
      if (left <= AVISO_MS && ultimoTic.current !== s) {
        ultimoTic.current = s;
        sonido.tic();
        haptic.tap();
      }
    }, 100);

    return () => {
      clearTimeout(fin);
      clearInterval(id);
    };
  }, [running, vuelta]);

  // Salir de la pantalla corta el aviso: nadie quiere una alarma sonando en
  // otro juego.
  useEffect(
    () => () => {
      sonido.callar();
      haptic.pararAlarma();
      limpiarAfuera();
    },
    [],
  );

  function start() {
    callar();
    const base = remaining === 0 ? duration : remaining;
    if (base === 0) return;
    avisado.current = false;
    ultimoTic.current = -1;
    endAt.current = Date.now() + base;
    setRemaining(base);
    setRunning(true);
    correrAfuera(endAt.current, duration || base, base);
  }

  /** Vuelve a la duración completa y arranca en el acto, esté corriendo o no. */
  function comenzarDeNuevo() {
    if (duration === 0) return;
    callar();
    avisado.current = false;
    ultimoTic.current = -1;
    endAt.current = Date.now() + duration;
    setRemaining(duration);
    setRunning(true);
    setVuelta((v) => v + 1);
    correrAfuera(endAt.current, duration, duration);
  }

  function pick(sec: number) {
    callar();
    limpiarAfuera();
    setRunning(false);
    avisado.current = false;
    ultimoTic.current = -1;
    setDuration(sec * 1000);
    setRemaining(sec * 1000);
  }

  /** Cargar el personalizado lo deja listo para empezar, como un preset. */
  function custom(m: number, s: number) {
    setMin(m);
    setSeg(s);
    pick(m * 60 + s);
  }

  /** Cortar el aviso del final: al pausar, reiniciar o volver a empezar. */
  function callar() {
    sonido.callar();
    haptic.pararAlarma();
  }

  const progress = duration ? remaining / duration : 0;
  const done = remaining === 0;
  const avisando = running && remaining > 0 && remaining <= AVISO_MS;
  const cardColor = done ? palette.tomate : running ? palette.mostaza : palette.crema;
  const personalizado = !PRESETS.includes(duration / 1000) && duration === (min * 60 + seg) * 1000;

  return (
    <Screen
      title={t('Reloj', 'Timer')}
      meta={t('Reloj de arena para turnos', 'An hourglass for turns')}
      footer={
        <View style={{ gap: space.sm }}>
          <Row style={{ gap: space.sm }}>
            <Button label={t('Reiniciar', 'Reset')} variant="outline" size="sm" style={{ flex: 1 }} onPress={() => pick(duration / 1000)} />
            <Button
              label={t('Comenzar nuevamente', 'Start again')}
              icon="undo"
              variant="outline"
              size="sm"
              style={{ flex: 1.6 }}
              disabled={duration === 0}
              onPress={comenzarDeNuevo}
            />
          </Row>
          <Button
            label={running ? t('Pausar', 'Pause') : done ? t('Otra vez', 'Again') : t('Empezar', 'Start')}
            icon={running ? 'pause' : 'play'}
            disabled={!running && duration === 0 && remaining === 0}
            onPress={() => {
              if (!running) return start();
              callar();
              setRunning(false);
              pausarAfuera(Math.max(0, endAt.current - Date.now()), duration);
            }}
          />
        </View>
      }
    >
      <Titilante activo={avisando}>
        <Card color={cardColor} big style={{ paddingVertical: space.xxl, alignItems: 'center' }}>
          <Clay name="relojArena" size={132} style={{ transform: [{ rotate: done ? '180deg' : '0deg' }] }} />
          <Display color={onPlayerColor} style={{ fontSize: 76, lineHeight: 91, marginTop: space.lg, letterSpacing: -2.5 }}>
            {fmt(remaining)}
          </Display>
          <Label color={onPlayerColor} style={{ fontSize: 15 }}>
            {done ? t('¡Tiempo!', 'Time’s up!') : avisando ? t('Últimos segundos', 'Last seconds') : running ? t('Corriendo', 'Running') : t('Listo', 'Ready')}
          </Label>
          <View style={{ alignSelf: 'stretch', paddingHorizontal: space.xl, marginTop: space.lg }}>
            <Bar progress={progress} color={palette.tinta} height={12} />
          </View>
        </Card>
      </Titilante>

      <Label style={{ marginTop: space.huge, marginBottom: space.sm }}>{t('Duración', 'Duration')}</Label>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {PRESETS.map((p) => {
          const active = duration === p * 1000;
          return (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                haptic.tap();
                pick(p);
              }}
              style={({ pressed }) => ({
                height: 50,
                minWidth: 92,
                paddingHorizontal: space.lg,
                borderRadius: radius.pill,
                borderWidth: border,
                borderColor: c.lineStrong,
                backgroundColor: active ? c.inverseBg : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Num color={active ? c.inverseInk : c.ink} style={{ fontSize: 17 }}>
                {fmt(p * 1000)}
              </Num>
            </Pressable>
          );
        })}
      </Row>

      {/* Personalizado: minutos y segundos a mano, sin teclado */}
      <View
        style={{
          marginTop: space.lg,
          borderRadius: radius.field,
          borderWidth: border,
          borderColor: personalizado ? c.lineStrong : c.line,
          padding: space.lg,
          gap: space.md,
        }}
      >
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Title style={{ fontSize: 16 }}>{t('Personalizado', 'Custom')}</Title>
          <Num style={{ fontSize: 17 }}>{fmt((min * 60 + seg) * 1000)}</Num>
        </Row>
        <Row style={{ justifyContent: 'space-between', gap: space.md }}>
          <View style={{ gap: space.sm, alignItems: 'center' }}>
            <Label>{t('Minutos', 'Minutes')}</Label>
            <Stepper value={min} onChange={(v) => custom(v, seg)} min={0} max={59} labelMinus={t('Un minuto menos', 'One minute less')} labelPlus={t('Un minuto más', 'One minute more')} />
          </View>
          <View style={{ gap: space.sm, alignItems: 'center' }}>
            <Label>{t('Segundos', 'Seconds')}</Label>
            <Stepper
              value={seg}
              onChange={(v) => custom(min, v)}
              min={0}
              max={55}
              step={5}
              labelMinus={t('Cinco segundos menos', 'Five seconds less')}
              labelPlus={t('Cinco segundos más', 'Five seconds more')}
            />
          </View>
        </Row>
      </View>
    </Screen>
  );
}

/** Titileo de los últimos segundos: la tarjeta se apaga y prende sola. */
function Titilante({ activo, children }: { activo: boolean; children: ReactNode }) {
  // Igual que el Toggle de ui.tsx: el valor animado vive en estado, no en un ref.
  const [anim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!activo) {
      anim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.35, duration: 300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      anim.setValue(1);
    };
  }, [activo, anim]);

  return <Animated.View style={{ marginTop: space.lg, opacity: anim }}>{children}</Animated.View>;
}
