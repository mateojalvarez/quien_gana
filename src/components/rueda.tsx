import { Image } from 'expo-image';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';

import type { Giro, Premio } from '@/features/ruleta/rules';
import { sectores } from '@/features/ruleta/rules';
import { haptic } from '@/lib/haptics';
import { fonts, onPlayerColor, palette, playerColor } from '@/theme/tokens';

const marco = require('@/assets/clay/rueda-marco.png');
const clavija = require('@/assets/clay/punto-eslabon.png');
const puntero = require('@/assets/clay/puntero.png');

/*
 Medidas de los PNG de 512 px, como fracción del radio de la rueda: el marco
 ocupa todo el cuadro, así que sus medidas valen tal cual a cualquier tamaño.
*/
/** Borde de adentro del aro crema. */
const ARO_INTERIOR = 188 / 256;
/** Radio del eje negro y tomate del centro. */
const EJE = 56 / 256;
/** Hasta dónde llegan los gajos: queda una junta oscura antes del aro. */
const GAJOS = 0.735;
/** El fondo oscuro que se ve en las juntas; se mete debajo del aro. */
const FONDO = 0.76;
/** Dónde arranca el texto, medido desde el centro: deja libre el eje. */
const DESDE_CENTRO = EJE + 0.05;

/** Las clavijas: en cada división, sobre la junta, apenas antes del filo. */
const CLAVIJA_RADIO = 0.7;
/** El PNG de la clavija es de 512 px y lo visible ocupa 338: caja = 1.5 × visible. */
const CLAVIJA_CAJA = 0.075;

/*
 El puntero (PNG de 512 px): el perno es el botón tomate, en (256, 200), y la
 punta está en y = 445. La caja se ubica para que el perno quede sobre el aro y
 la punta llegue apenas más adentro que las clavijas, que es donde las golpea.
*/
const PUNTERO_CAJA = 0.22;
const PERNO_Y = 200 / 512;
const PUNTA_Y = 445 / 512;
/** Radio al que llega la punta, en fracciones de r. */
const PUNTA_RADIO = 0.63;

/** Entre dos vibraciones, como mínimo: más seguido el motor las funde en un zumbido. */
const VIBRACION_MIN_MS = 35;

export type Tirada = Giro & {
  /** El premio que quedó bajo la aguja: lo calcula la pantalla con `premioEnAguja`. */
  ganador: number;
  /** Cambia en cada giro: es lo que dispara la animación. */
  n: number;
};

type Props = {
  premios: Premio[];
  tirada: Tirada | null;
  /** Corre cuando la rueda frenó del todo. */
  onFin: (ganador: number) => void;
  /** Dónde está la rueda quieta, antes del primer giro. */
  angulo?: number;
  size?: number;
};

/** 0° es arriba y se crece en sentido horario; SVG mide desde el eje x. */
const unitario = (grados: number) => {
  const rad = ((grados - 90) * Math.PI) / 180;
  return [Math.cos(rad), Math.sin(rad)] as const;
};

/**
 La cuña achicada `d` px hacia adentro de cada lado (y `d` desde el borde): se
 pinta con un trazo de `2·k` del mismo color y uniones redondas, así queda la
 junta entre gajos y las puntas salen redondeadas como piezas de plastilina.
*/
function gajoPath(c: number, R: number, desde: number, hasta: number, d: number) {
  const mitad = ((hasta - desde) / 2) * (Math.PI / 180);
  const [bx, by] = unitario((desde + hasta) / 2);
  const vertice = d / Math.sin(mitad);
  const ro = R - d;
  const t = Math.sqrt(Math.max(0, ro * ro - d * d));
  // Cada borde radial corrido `d` hacia el interior de la cuña.
  const esquina = (grados: number, haciaAdentro: 1 | -1) => {
    const [ux, uy] = unitario(grados);
    // Normal en sentido horario a `u` es (-uy, ux).
    const nx = -uy * haciaAdentro;
    const ny = ux * haciaAdentro;
    return [c + t * ux + d * nx, c + t * uy + d * ny] as const;
  };
  const [x1, y1] = esquina(desde, 1);
  const [x2, y2] = esquina(hasta, -1);
  return `M ${c + vertice * bx} ${c + vertice * by} L ${x1} ${y1} A ${ro} ${ro} 0 0 1 ${x2} ${y2} Z`;
}

const recortar = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function Rueda({ premios, tirada, onFin, angulo = 0, size = 280 }: Props) {
  const r = size / 2;
  // El recorrido simulado se reproduce cuadro por cuadro: `cuadro` avanza
  // parejo en el tiempo y la rueda y el puntero se leen interpolando.
  const cuadro = useSharedValue(0);
  const angulos = useSharedValue<number[]>([angulo]);
  const desvios = useSharedValue<number[]>([0]);

  useEffect(() => {
    if (!tirada) return;
    const { recorrido, golpes, ganador } = tirada;
    cancelAnimation(cuadro);
    angulos.value = recorrido.angulos;
    desvios.value = recorrido.puntero;
    cuadro.value = 0;
    const ultimo = recorrido.angulos.length - 1;
    cuadro.value = withTiming(ultimo, { duration: (ultimo / recorrido.fps) * 1000, easing: Easing.linear }, (fin) => {
      if (fin) runOnJS(onFin)(ganador);
    });

    // Una vibración por clavija, sin amontonarlas cuando la rueda va rápido.
    const timers: ReturnType<typeof setTimeout>[] = [];
    let previo = -Infinity;
    for (const ms of golpes) {
      if (ms - previo < VIBRACION_MIN_MS) continue;
      previo = ms;
      timers.push(setTimeout(haptic.tick, ms));
    }
    return () => timers.forEach(clearTimeout);
    // Sólo una tirada nueva dispara el giro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tirada?.n]);

  const leer = (lista: number[], c: number) => {
    'worklet';
    const i = Math.min(lista.length - 1, Math.max(0, Math.floor(c)));
    const j = Math.min(lista.length - 1, i + 1);
    const t = c - i;
    return lista[i] + (lista[j] - lista[i]) * t;
  };

  const estilo = useAnimatedStyle(() => ({ transform: [{ rotate: `${leer(angulos.value, cuadro.value)}deg` }] }));

  // El desvío de la punta viene en grados de rueda: se pasa a px en el radio
  // de la punta y de ahí al giro del puntero alrededor de su perno.
  const punteroCaja = size * PUNTERO_CAJA;
  const puntaY = r - r * PUNTA_RADIO;
  const punteroArriba = puntaY - punteroCaja * PUNTA_Y;
  const largo = punteroCaja * (PUNTA_Y - PERNO_Y);
  const radioPunta = r * PUNTA_RADIO;
  const estiloPuntero = useAnimatedStyle(() => {
    const corrido = (leer(desvios.value, cuadro.value) * Math.PI * radioPunta) / 180;
    // La punta va hacia la derecha (sentido horario) y cuelga del perno:
    // para el puntero eso es girar en sentido antihorario.
    return { transform: [{ rotate: `${(-Math.atan2(corrido, largo) * 180) / Math.PI}deg` }] };
  });

  const total = premios.length;
  const partes = total > 0 ? sectores(total) : [];
  const radioGajos = r * GAJOS;
  // Media junta + el radio de la esquina redondeada.
  const junta = Math.max(1.5, size * 0.006);
  const esquina = Math.max(3, size * 0.022);

  // Con muchos premios la cuña se angosta y el texto tiene que achicarse con ella.
  const base = total <= 6 ? 15 : total <= 10 ? 13 : total <= 14 ? 11 : 10;
  const fuente = Math.round(base * Math.min(1.15, size / 300));
  // El texto va del eje hasta el filo del gajo: el corte se calcula con lo que
  // entra en ese tramo, o los nombres largos se salen del gajo.
  const tramo = radioGajos - r * DESDE_CENTRO - esquina - 4;
  const letras = Math.max(4, Math.floor(tramo / (fuente * 0.56)));

  const clavijaCaja = size * CLAVIJA_CAJA;

  return (
    <View style={{ width: size, height: size }}>
      {/* Fondo oscuro: es lo que asoma en las juntas entre gajos. */}
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={r} cy={r} r={r * FONDO} fill={palette.tintaSuave} />
      </Svg>

      <Animated.View style={[{ width: size, height: size }, estilo]}>
        <Svg width={size} height={size}>
          {total === 1 ? (
            <Circle cx={r} cy={r} r={radioGajos - junta} fill={playerColor(0)} />
          ) : (
            partes.map((s, i) => {
              const d = gajoPath(r, radioGajos, s.desde, s.hasta, junta + esquina);
              return (
                <G key={premios[i].id}>
                  <Path
                    d={d}
                    fill={playerColor(i)}
                    stroke={playerColor(i)}
                    strokeWidth={esquina * 2}
                    strokeLinejoin="round"
                  />
                  {/* El brillito del canto, como en las piezas de plastilina. */}
                  <Path d={d} fill="none" stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={1.5} strokeLinejoin="round" />
                </G>
              );
            })
          )}

          {partes.map((s, i) => {
            const centro = (s.desde + s.hasta) / 2;
            // En la mitad izquierda el texto saldría cabeza abajo: se da vuelta
            // y se ancla del otro lado para que siempre se lea de corrido.
            const izquierda = centro > 180;
            const giro = izquierda ? centro + 90 : centro - 90;
            const x = izquierda ? r - r * DESDE_CENTRO : r + r * DESDE_CENTRO;
            return (
              <G key={premios[i].id} transform={`rotate(${giro}, ${r}, ${r})`}>
                <SvgText
                  x={x}
                  y={r}
                  fill={onPlayerColor}
                  fontSize={fuente}
                  fontFamily={fonts.bold}
                  textAnchor={izquierda ? 'end' : 'start'}
                  alignmentBaseline="middle"
                >
                  {recortar(premios[i].name, letras)}
                </SvgText>
              </G>
            );
          })}
        </Svg>

        {/* Las clavijas giran con la rueda: una en cada división. */}
        {total > 1
          ? partes.map((s, i) => {
              const [ux, uy] = unitario(s.desde);
              return (
                <Image
                  key={premios[i].id}
                  source={clavija}
                  style={{
                    position: 'absolute',
                    width: clavijaCaja,
                    height: clavijaCaja,
                    left: r + ux * r * CLAVIJA_RADIO - clavijaCaja / 2,
                    top: r + uy * r * CLAVIJA_RADIO - clavijaCaja / 2,
                  }}
                  contentFit="contain"
                />
              );
            })
          : null}
      </Animated.View>

      {/* Lo de acá abajo no gira: la luz, el aro y la aguja (que sólo se mece). */}
      <View style={{ position: 'absolute', width: size, height: size }} pointerEvents="none">
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Defs>
            <RadialGradient id="luz" cx="35%" cy="28%" r="70%">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.22} />
              <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={0} />
              <Stop offset="0.85" stopColor="#000000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0.18} />
            </RadialGradient>
          </Defs>
          <Circle cx={r} cy={r} r={r * ARO_INTERIOR} fill="url(#luz)" />
        </Svg>

        <Image source={marco} style={{ position: 'absolute', width: size, height: size }} contentFit="contain" />

        <Animated.View
          style={[
            {
              position: 'absolute',
              width: punteroCaja,
              height: punteroCaja,
              left: r - punteroCaja / 2,
              top: punteroArriba,
              transformOrigin: [punteroCaja / 2, punteroCaja * PERNO_Y, 0],
            },
            estiloPuntero,
          ]}
        >
          <Image source={puntero} style={{ width: punteroCaja, height: punteroCaja }} contentFit="contain" />
        </Animated.View>
      </View>
    </View>
  );
}
