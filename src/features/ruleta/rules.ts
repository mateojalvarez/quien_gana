// Ruleta de premios: todo lo que no es dibujo ni animación.
//
// La rueda se gira de verdad: se le da un empujón al azar y frena sola, por
// rozamiento y por los golpes de las clavijas contra el puntero. Gana el gajo
// que quedó bajo la aguja. Para que el cartel nunca cante un premio distinto al
// que se ve, el giro entero se calcula ANTES de animarlo (`simularGiro`): la
// animación sólo reproduce esos cuadros, y el ganador sale de `premioEnAguja`
// con el último de ellos — el mismo ángulo con el que se dibuja la rueda quieta.

export type Premio = { id: string; name: string };

export const LIMITES = { minPremios: 2, maxPremios: 20 } as const;

/** 0 grados es arriba (las 12), donde está la aguja, y se crece en sentido horario. */
export const normalizar = (grados: number): number => ((grados % 360) + 360) % 360;

/** Arranque y fin de cada sector en la rueda sin rotar. */
export function sectores(total: number): { desde: number; hasta: number }[] {
  const paso = 360 / total;
  return Array.from({ length: total }, (_, i) => ({ desde: i * paso, hasta: (i + 1) * paso }));
}

/** Qué sector quedó bajo la aguja con la rueda rotada `angulo`. */
export function premioEnAguja(angulo: number, total: number): number {
  const paso = 360 / total;
  return Math.min(total - 1, Math.floor(normalizar(-angulo) / paso));
}

// ─── El giro ────────────────────────────────────────────────────────────────

/*
 Unidades: grados y segundos. La rueda gira en sentido horario (ángulo
 creciente). Las clavijas están en cada división, `k·paso`, y con la rueda
 rotada `θ` quedan en `k·paso + θ` respecto de la aguja (0 = las 12).

 La punta del puntero es una lengüeta con resorte: su desvío `s` se mide en los
 mismos grados que las clavijas. Cuando una clavija se le mete encima (están a
 menos de `ANCHO` grados), se empujan las dos — a la punta hacia afuera y a la
 rueda para atrás. Con envión la clavija pasa y la punta salta de vuelta; sin
 envión, la rueda rebota y queda apoyada contra la clavija.
*/
const FISICA = {
  /** Medio ancho de la punta, en grados de rueda. */
  ancho: 3.5,
  /** Dureza del choque clavija–punta. */
  dureza: 9000,
  /** Lo que el choque se come: sin esto la rueda rebota de clavija en clavija. */
  choque: 15,
  /** Cuánto del choque siente la rueda (es mucho más pesada que la punta). */
  sobreRueda: 0.016,
  /** Resorte y amortiguación de la punta. */
  resorte: 2400,
  amortiguacion: 34,
  /** Rozamiento de la rueda: fijo y proporcional a la velocidad. */
  rozamiento: 100,
  viscoso: 0.12,
  /** Empujón inicial, grados por segundo. */
  envion: { min: 780, max: 1100 },
  /** Hasta cuánto se puede doblar la punta. */
  desvioMax: 10,
} as const;

const PASO_SIM = 1 / 480;
const FPS = 60;
const TOPE_S = 14;

export type Recorrido = { fps: number; angulos: number[]; puntero: number[] };
export type Giro = {
  recorrido: Recorrido;
  /** Milisegundos desde el arranque en que cada clavija pasó la punta. */
  golpes: number[];
  /** Ángulo acumulado donde quedó la rueda. */
  final: number;
};

/** De -180 a 180: dónde está algo respecto de la aguja. */
const relativo = (grados: number) => normalizar(grados + 180) - 180;

/**
 Simula el giro completo desde el ángulo `desde` y devuelve un cuadro cada
 1/60 s. Es determinista para un `rnd` dado; el único azar es el empujón.
*/
export function simularGiro(
  total: number,
  desde: number,
  rnd: () => number = Math.random,
  ajustes: Partial<typeof FISICA> = {},
): Giro {
  const f = { ...FISICA, ...ajustes };
  // Con más clavijas cada golpe pesa menos: si no, una rueda de 20 premios
  // frenaría en una vuelta y una de 2 no sentiría los golpes.
  const acople = f.sobreRueda * (6 / total) ** 0.85;
  const paso = 360 / total;
  let th = desde;
  let w = f.envion.min + rnd() * (f.envion.max - f.envion.min);
  let s = 0;
  let vs = 0;

  const angulos: number[] = [th];
  const puntero: number[] = [0];
  const golpes: number[] = [];
  const cada = Math.round(1 / (FPS * PASO_SIM));
  let quieto = 0;
  // De qué lado de la punta estaba cada clavija, para contar los golpes.
  let lado = new Map<number, number>();

  for (let n = 1; n * PASO_SIM < TOPE_S; n++) {
    // La única clavija que puede tocar la punta es la más cercana a la aguja.
    const k = Math.round(-th / paso);
    const x = relativo(k * paso + th);
    const d = f.ancho - Math.abs(x - s);
    let fuerza = 0;
    if (d > 0) fuerza = f.dureza * d * (s >= x ? 1 : -1) - f.choque * (vs - w);

    // Con una clavija apoyada en la punta no hay rozamiento seco que la sostenga:
    // así la rueda nunca queda frenada con la clavija debajo de la aguja, que
    // es justo el caso en que no se sabe qué premio salió.
    const roce = d > 0 ? f.viscoso * 8 * w : Math.abs(w) > 1e-3 ? f.rozamiento * Math.sign(w) + f.viscoso * w : 0;
    const aw = -fuerza * acople - roce;
    const as = fuerza - f.resorte * s - f.amortiguacion * vs;

    // Euler semi-implícito: estable con este paso.
    const wAntes = w;
    w += aw * PASO_SIM;
    // El rozamiento frena, nunca empuja para el otro lado.
    if (fuerza === 0 && Math.sign(w) !== Math.sign(wAntes) && Math.abs(wAntes) < f.rozamiento * PASO_SIM * 2) w = 0;
    th += w * PASO_SIM;
    vs += as * PASO_SIM;
    s = Math.max(-f.desvioMax, Math.min(f.desvioMax, s + vs * PASO_SIM));

    // Golpe = la clavija cruzó el centro de la punta.
    const ahora = Math.sign(relativo(k * paso + th) - s) || 1;
    const antes = lado.get(k);
    if (antes !== undefined && antes !== ahora) golpes.push(Math.round(n * PASO_SIM * 1000));
    if (lado.size > 4) lado = new Map();
    lado.set(k, ahora);

    if (n % cada === 0) {
      angulos.push(th);
      puntero.push(s);
    }

    quieto = d <= 0 && Math.abs(w) < 0.5 && Math.abs(vs) < 2 && Math.abs(s) < 0.3 ? quieto + 1 : 0;
    if (quieto * PASO_SIM > 0.25) break;
  }

  // El último cuadro es exactamente el estado final: ahí se lee el ganador.
  if (angulos[angulos.length - 1] !== th) {
    angulos.push(th);
    puntero.push(s);
  }
  return { recorrido: { fps: FPS, angulos, puntero }, golpes, final: th };
}
