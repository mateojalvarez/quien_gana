import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { dateLocale, t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Icon } from '@/components/icons';
import { Notice, useOverlay } from '@/components/overlay';
import { Escudo, Estrellas, Hoja, TotalPartidos } from '@/components/torneo-parts';
import { Avatar, Body, Button, Chip, Field, Label, Row, Screen, Segmented, Stepper, Title, Toggle } from '@/components/ui';
import { useCatalogoFC } from '@/features/torneo/catalogo-fc';
import {
  contarPartidos,
  estrellasDe,
  filtrarCatalogo,
  iniciar,
  LIMITES,
  ligasDelCatalogo,
  SIN_REGLAS,
  sortearParejas,
  validarFormato,
  type ReglasParejas,
} from '@/features/torneo/rules';
import type {
  Deporte,
  DatosTorneo,
  EquipoAsignado,
  FiltroEquipos,
  Formato,
  Modalidad,
  OrigenEquipos,
  TipoFormato,
} from '@/features/torneo/types';
import type { Player, PlayerRef } from '@/features/types';
import { haptic } from '@/lib/haptics';
import { uid } from '@/lib/id';
import { useAuth } from '@/providers/auth-provider';
import { useGames } from '@/store/games';
import { groupById, participantesDeGrupo, SIN_LOCALES, useGrupos } from '@/store/grupos';
import { border, fonts, palette, playerColor, radius, space, touch } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Persona = { id: string; name: string; avatarUrl: string | null; ref?: PlayerRef; activo: boolean; invitado?: boolean };
type Unidad = { id: string; nombre: string; integrantes: string[] };
type Paso = 'juego' | 'gente' | 'bombos' | 'equipos' | 'formato';

const COLOR_BOMBO = [palette.mostaza, palette.salvia, palette.tomate, palette.rosa, palette.azul, palette.crema];
const ESTRELLAS_DEFAULT = [5, 4.5, 4, 3.5, 3, 2.5];
/**
 El bombo 1 son los jugadores más fuertes: por defecto les toca la calidad de
 equipo más baja y al último bombo la más alta, para emparejar.
*/
const estrellasPorDefecto = (n: number) => ESTRELLAS_DEFAULT.slice(0, n).reverse();

export default function NuevoTorneo() {
  const { c, scheme } = useTheme();
  const overlay = useOverlay();
  const { session } = useAuth();
  const meId = session?.user.id;

  const grupos = useGrupos((s) => s.groups);
  const locals = useGrupos((s) => s.locals);
  const activeId = useGrupos((s) => s.activeId);
  const fc = useCatalogoFC();

  const [paso, setPaso] = useState<Paso>('juego');

  // Juego
  const [deporte, setDeporte] = useState<Deporte>('futbol');
  const [modalidad, setModalidad] = useState<Modalidad>('individual');
  const [titulo, setTitulo] = useState('');
  const [usaEquipos, setUsaEquipos] = useState(true);

  // Gente
  const [grupoId, setGrupoId] = useState<string | null>(activeId);
  const [personas, setPersonas] = useState<Persona[]>(() => {
    const g = groupById(grupos, activeId);
    return g ? participantesDeGrupo(g, locals[g.id] ?? SIN_LOCALES, meId, uid).map((p) => ({ ...p, activo: true })) : [];
  });
  const [invitado, setInvitado] = useState('');
  const [parejas, setParejas] = useState<[string, string][]>([]);
  const [elegido, setElegido] = useState<string | null>(null);
  const [reglas, setReglas] = useState<ReglasParejas>(SIN_REGLAS);
  const [hoja, setHoja] = useState<'ligas' | 'reglas' | null>(null);

  // Bombos
  const [cantBombos, setCantBombos] = useState(2);
  const [bomboDe, setBomboDe] = useState<Record<string, number>>({});
  /** null = las de por defecto para la cantidad de bombos actual. */
  const [estrellasElegidas, setEstrellasElegidas] = useState<number[] | null>(null);

  // Equipos
  const [origen, setOrigen] = useState<OrigenEquipos>('catalogo');
  const [filtro, setFiltro] = useState<FiltroEquipos>('clubes');
  /** null = todas las ligas. */
  const [ligas, setLigas] = useState<string[] | null>(null);
  const [manuales, setManuales] = useState<EquipoAsignado[][]>([]);
  const [buscando, setBuscando] = useState<{ bombo: number; texto: string } | null>(null);

  // Formato
  const [tipo, setTipo] = useState<TipoFormato>('grupos');
  const [idaVuelta, setIdaVuelta] = useState(false);
  const [playoffIdaVuelta, setPlayoffIdaVuelta] = useState(false);
  const [finalUnica, setFinalUnica] = useState(true);
  const [cantGrupos, setCantGrupos] = useState(2);
  const [clasifican, setClasifican] = useState(2);

  const grupo = groupById(grupos, grupoId);
  const conEquipos = deporte === 'futbol' && usaEquipos;
  const pasos: Paso[] = conEquipos ? ['juego', 'gente', 'bombos', 'equipos', 'formato'] : ['juego', 'gente', 'bombos', 'formato'];
  const indice = pasos.indexOf(paso);

  const activos = personas.filter((p) => p.activo);
  const nombreDe = useMemo(() => new Map(personas.map((p) => [p.id, p.name])), [personas]);

  // Parejas válidas: sólo con gente activa.
  const activosIds = new Set(activos.map((p) => p.id));
  const parejasVivas = parejas.filter(([a, b]) => activosIds.has(a) && activosIds.has(b));
  const emparejados = new Set(parejasVivas.flat());
  const sueltos = activos.filter((p) => !emparejados.has(p.id));

  const unidades: Unidad[] =
    modalidad === 'individual'
      ? activos.map((p) => ({ id: p.id, nombre: p.name, integrantes: [p.id] }))
      : parejasVivas.map(([a, b]) => ({ id: `${a}+${b}`, nombre: `${nombreDe.get(a)} ${t('y', '&')} ${nombreDe.get(b)}`, integrantes: [a, b] }));

  const bombos = Math.max(1, Math.min(cantBombos, unidades.length || 1));
  const estrellas = estrellasElegidas ?? estrellasPorDefecto(bombos);
  const bomboPorDefecto = (i: number) => Math.min(bombos - 1, Math.floor((i * bombos) / Math.max(1, unidades.length)));
  const bomboDeUnidad = (u: Unidad, i: number) => {
    const b = bomboDe[u.id];
    return b !== undefined && b < bombos ? b : bomboPorDefecto(i);
  };
  const porBombo = Array.from({ length: bombos }, (_, b) => unidades.filter((u, i) => bomboDeUnidad(u, i) === b));

  const formato: Formato = {
    tipo,
    idaVuelta,
    playoffIdaVuelta,
    finalUnica,
    ...(tipo === 'grupos' ? { grupos: { cantidad: cantGrupos, clasificanPorGrupo: clasifican } } : {}),
  };
  const conteo = contarPartidos(formato, unidades.length);
  const errorFormato = validarFormato(formato, unidades.length);

  const ligasCatalogo = useMemo(() => ligasDelCatalogo(fc.catalogo.equipos), [fc.catalogo]);
  // Una liga guardada que ya no está en el catálogo no cuenta.
  const ligasVivas = useMemo(
    () => (ligas ? ligas.filter((l) => ligasCatalogo.some((x) => x.liga === l)) : null),
    [ligas, ligasCatalogo],
  );
  const catalogoFiltrado = useMemo(
    () => filtrarCatalogo(fc.catalogo.equipos, filtro, filtro === 'selecciones' ? null : ligasVivas),
    [fc.catalogo, filtro, ligasVivas],
  );

  // Reglas de parejas, sólo con gente activa.
  const reglasVivas: ReglasParejas = {
    fijas: reglas.fijas.filter(([a, b]) => activosIds.has(a) && activosIds.has(b)),
    prohibidas: reglas.prohibidas.filter(([a, b]) => activosIds.has(a) && activosIds.has(b)),
    cabezas: reglas.cabezas.filter((a) => activosIds.has(a)),
  };
  const cantReglas = reglasVivas.fijas.length + reglasVivas.prohibidas.length + reglasVivas.cabezas.length;
  const disponiblesPorEstrella = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of catalogoFiltrado) {
      const s = estrellasDe(e.ovr, fc.umbrales);
      m.set(s, (m.get(s) ?? 0) + 1);
    }
    return m;
  }, [catalogoFiltrado, fc.umbrales]);

  /* ───── acciones ───── */

  async function elegirGrupo() {
    const SIN = '__sin-grupo__';
    const opcion = await overlay.pick<string>(
      t('Traer participantes de…', 'Bring participants from…'),
      [...grupos.map((g) => ({ label: g.name, value: g.id })), { label: t('Sin grupo', 'No group'), value: SIN }],
    );
    if (opcion === null) return; // cerró la hoja
    const valor = opcion === SIN ? null : opcion;
    if (valor === grupoId) return;
    const g = groupById(grupos, valor);
    const delGrupo = g ? participantesDeGrupo(g, locals[g.id] ?? SIN_LOCALES, meId, uid).map((p) => ({ ...p, activo: true })) : [];
    setGrupoId(valor);
    setPersonas((ps) => [...delGrupo, ...ps.filter((p) => p.invitado)]);
    setParejas([]);
    setBomboDe({});
  }

  /** `texto` viene del evento de enviar: el estado puede ir una letra atrás si se tipea rápido. */
  function sumarInvitado(texto: string = invitado) {
    const n = texto.trim();
    if (!n) return;
    haptic.tap();
    setPersonas((ps) => [...ps, { id: uid(), name: n, avatarUrl: null, activo: true, invitado: true }]);
    setInvitado('');
  }

  function alternar(p: Persona) {
    haptic.tap();
    if (p.invitado) setPersonas((ps) => ps.filter((x) => x.id !== p.id));
    else setPersonas((ps) => ps.map((x) => (x.id === p.id ? { ...x, activo: !x.activo } : x)));
  }

  function tocarSuelto(id: string) {
    haptic.tap();
    if (!elegido) return setElegido(id);
    if (elegido === id) return setElegido(null);
    setParejas((ps) => [...ps.filter(([a, b]) => activosIds.has(a) && activosIds.has(b)), [elegido, id]]);
    setElegido(null);
  }

  function parejasAlAzar() {
    const r = sortearParejas(
      activos.map((p) => p.id),
      reglasVivas,
    );
    if (!r) {
      haptic.warning();
      overlay.notice({
        title: t('No se puede', 'Can’t do that'),
        message: t('Con estas reglas no hay forma de armar las parejas. Sacá alguna y probá de nuevo.', 'With these rules the pairs can’t be made. Remove one and try again.'),
      });
      return;
    }
    haptic.light();
    setParejas(r.parejas);
    setElegido(null);
  }

  function agregarManual(b: number, nombre: string, ovr: number | null = null, id?: string) {
    const limpio = nombre.trim();
    if (!limpio) return;
    haptic.tap();
    setManuales((ms) => {
      const copia = Array.from({ length: bombos }, (_, i) => ms[i] ?? []);
      copia[b] = [...copia[b]!, { id: id ?? uid(), nombre: limpio, ovr, estrellas: ovr !== null ? estrellasDe(ovr, fc.umbrales) : null }];
      return copia;
    });
    setBuscando(null);
  }

  function quitarManual(b: number, id: string) {
    haptic.light();
    setManuales((ms) => ms.map((l, i) => (i === b ? l.filter((e) => e.id !== id) : l)));
  }

  /* ───── validación por paso ───── */

  function problema(p: Paso): string | null {
    if (p === 'juego') return titulo.trim() ? null : t('Ponele un nombre al torneo.', 'Give the tournament a name.');
    if (p === 'gente') {
      if (modalidad === 'parejas' && sueltos.length > 0) return sueltos.length === 1 ? t(`Falta pareja para ${sueltos[0]!.name}.`, `${sueltos[0]!.name} needs a partner.`) : t('Faltan armar parejas.', 'Some pairs are still missing.');
      if (unidades.length < LIMITES.minParticipantes) return t('Hacen falta al menos 2 participantes.', 'You need at least 2 participants.');
      if (unidades.length > LIMITES.maxParticipantes) return t(`Máximo ${LIMITES.maxParticipantes} participantes.`, `At most ${LIMITES.maxParticipantes} participants.`);
      return null;
    }
    if (p === 'bombos') return porBombo.some((b) => b.length === 0) ? t('Hay bombos vacíos: sacá uno o pasá a alguien.', 'Some pots are empty: remove one or move someone.') : null;
    if (p === 'equipos') {
      if (origen === 'manual') {
        const mal = porBombo.findIndex((u, b) => (manuales[b]?.length ?? 0) !== u.length);
        return mal >= 0 ? t(`El bombo ${mal + 1} necesita ${porBombo[mal]!.length} equipos.`, `Pot ${mal + 1} needs ${porBombo[mal]!.length} teams.`) : null;
      }
      return null;
    }
    return errorFormato;
  }

  function crear() {
    const players: Player[] = activos.map((p) => ({ id: p.id, name: p.name, ...(p.ref ? { ref: p.ref } : {}) }));
    const participantes = unidades.map((u, i) => ({
      id: uid(),
      nombre: u.nombre,
      integrantes: u.integrantes,
      bombo: bomboDeUnidad(u, i),
      equipo: null,
    }));
    let datos: DatosTorneo = {
      deporte,
      modalidad,
      grupoId: grupo?.id ?? null,
      grupoNombre: grupo?.name ?? null,
      participantes,
      bombos: Array.from({ length: bombos }, (_, b) => ({ nombre: t(`Bombo ${b + 1}`, `Pot ${b + 1}`), estrellas: estrellas[b] ?? 3 })),
      usaEquipos: conEquipos,
      origenEquipos: origen,
      filtroEquipos: filtro,
      ligasEquipos: filtro === 'selecciones' ? null : ligasVivas,
      ...(conEquipos && origen === 'manual' ? { equiposManuales: Array.from({ length: bombos }, (_, b) => manuales[b] ?? []) } : {}),
      formato,
      fase: 'sorteo',
      partidos: [],
    };
    const conSorteo = conEquipos || tipo === 'grupos';
    if (!conSorteo) datos = iniciar(datos);
    const id = useGames.getState().crearTorneo(titulo.trim(), players, datos);
    haptic.success();
    router.replace((conSorteo ? `/torneo/${id}/sorteo` : `/torneo/${id}`) as Href);
  }

  function siguiente() {
    const p = problema(paso);
    if (p) {
      haptic.warning();
      overlay.notice({ title: t('Falta algo', 'Something’s missing'), message: p });
      return;
    }
    if (indice === pasos.length - 1) return crear();
    haptic.tap();
    setPaso(pasos[indice + 1]!);
  }

  const ultimo = indice === pasos.length - 1;
  const errorActual = problema(paso);

  /* ───── pantalla ───── */

  return (
    <View style={{ flex: 1 }}>
      <Screen
        title={
        {
          juego: t('Nuevo torneo', 'New tournament'),
          gente: t('Participantes', 'Participants'),
          bombos: t('Bombos', 'Pots'),
          equipos: t('Equipos', 'Teams'),
          formato: t('Formato', 'Format'),
        }[paso]
      }
        meta={t(`Torneo · paso ${indice + 1} de ${pasos.length}`, `Tournament · step ${indice + 1} of ${pasos.length}`)}
        decor={
          <View style={{ position: 'absolute', right: -4, top: 8 }} pointerEvents="none">
            <Clay name="trofeo" size={104} />
          </View>
        }
        footer={
          <Row style={{ gap: space.sm }}>
            {indice > 0 ? (
              <Button label={t('Atrás', 'Back')} variant="outline" style={{ flex: 0, paddingHorizontal: space.xl }} onPress={() => setPaso(pasos[indice - 1]!)} />
            ) : null}
            <Button
              style={{ flex: 1 }}
              label={ultimo ? t('Crear torneo', 'Create tournament') : t('Siguiente', 'Next')}
              meta={ultimo && !errorFormato ? `${conteo.total} ${t('partidos', 'matches')}` : undefined}
              trailingIcon="arrowRight"
              disabled={!!errorActual && paso !== 'gente' && paso !== 'equipos'}
              onPress={siguiente}
            />
          </Row>
        }
      >
        {paso === 'juego' ? (
          <View style={{ marginTop: space.xl, gap: space.xl }}>
            <Field
              label={t('Nombre', 'Name')}
              placeholder={deporte === 'futbol' ? t('Copa FIFA del viernes', 'Friday FIFA Cup') : t('Torneo de ping-pong', 'Ping-pong tournament')}
              value={titulo}
              onChangeText={setTitulo}
              maxLength={40}
            />
            <View style={{ gap: space.sm }}>
              <Label>{t('Juego', 'Game')}</Label>
              <Segmented
                options={[
                  { value: 'futbol', label: t('Fútbol / FIFA', 'Soccer / FIFA') },
                  { value: 'otro', label: t('Otro juego', 'Other game') },
                ]}
                value={deporte}
                onChange={setDeporte}
              />
              <Label style={{ fontSize: 13 }}>
                {deporte === 'futbol'
                  ? t('Se anotan los goles: la diferencia define la tabla.', 'Goals are recorded: goal difference decides the table.')
                  : t('Ping-pong, pool, lo que sea: se anotan puntos o sets con las mismas reglas.', 'Ping-pong, pool, anything: points or sets are recorded with the same rules.')}
              </Label>
            </View>
            <View style={{ gap: space.sm }}>
              <Label>{t('Se juega', 'Played')}</Label>
              <Segmented
                options={[
                  { value: 'individual', label: t('Individual', 'Solo') },
                  { value: 'parejas', label: t('En parejas', 'In pairs') },
                ]}
                value={modalidad}
                onChange={setModalidad}
              />
            </View>
            {deporte === 'futbol' ? (
              <Row style={{ justifyContent: 'space-between', gap: space.lg }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Title style={{ fontSize: 16 }}>{t('Cada uno con un equipo', 'Each with a team')}</Title>
                  <Label>{t('Para el FIFA: se sortean equipos por bombo.', 'For FIFA: teams are drawn by pot.')}</Label>
                </View>
                <Toggle value={usaEquipos} onChange={setUsaEquipos} label={t('Cada uno con un equipo', 'Each with a team')} />
              </Row>
            ) : null}
          </View>
        ) : null}

        {paso === 'gente' ? (
          <View style={{ marginTop: space.lg }}>
            <Pressable
              accessibilityRole="button"
              onPress={elegirGrupo}
              style={({ pressed }) => ({
                minHeight: 56,
                borderRadius: radius.field,
                borderWidth: border,
                borderColor: c.lineStrong,
                paddingHorizontal: space.lg,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Icon name="users" size={20} color={c.ink} />
              <View style={{ flex: 1 }}>
                <Label style={{ fontSize: 12 }}>{t('Grupo', 'Group')}</Label>
                <Label color={c.ink} style={{ fontSize: 16 }} numberOfLines={1}>
                  {grupo ? grupo.name : grupos.length ? t('Sin grupo', 'No group') : t('No tenés grupos', 'You have no groups')}
                </Label>
              </View>
              {grupos.length ? <Label color={c.ink}>{t('Cambiar', 'Change')}</Label> : null}
            </Pressable>

            <Row style={{ marginTop: space.xl, justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Title style={{ fontSize: 20 }}>{t('¿Quiénes juegan?', 'Who’s playing?')}</Title>
              <Label style={{ fontVariant: ['tabular-nums'] }}>{activos.length}</Label>
            </Row>

            <View style={{ marginTop: space.md, gap: space.sm }}>
              {personas.map((p, i) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: p.activo }}
                  onPress={() => alternar(p)}
                  style={({ pressed }) => ({
                    minHeight: 54,
                    borderRadius: radius.field,
                    borderWidth: border,
                    borderColor: p.activo ? c.lineStrong : c.line,
                    paddingHorizontal: space.md,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    opacity: pressed ? 0.7 : p.activo ? 1 : 0.5,
                  })}
                >
                  <Avatar name={p.name} uri={p.avatarUrl} color={playerColor(i, scheme)} size={32} />
                  <View style={{ flex: 1 }}>
                    <Label color={c.ink} style={{ fontSize: 16 }} numberOfLines={1}>
                      {p.name}
                    </Label>
                    {p.invitado ? <Label style={{ fontSize: 12 }}>{t('Invitado', 'Guest')}</Label> : null}
                  </View>
                  <Icon name={p.invitado ? 'close' : p.activo ? 'check' : 'plus'} size={18} color={c.ink} strokeWidth={2.4} />
                </Pressable>
              ))}
            </View>

            <Row style={{ marginTop: space.md, gap: space.sm }}>
              <View style={{ flex: 1, minHeight: 54, borderRadius: radius.field, borderWidth: border, borderColor: c.line, paddingHorizontal: space.lg, justifyContent: 'center' }}>
                <TextInput
                  value={invitado}
                  onChangeText={setInvitado}
                  onSubmitEditing={(e) => sumarInvitado(e.nativeEvent.text)}
                  // El teclado queda abierto para cargar a varios seguidos.
                  submitBehavior="submit"
                  placeholder={t('Sumar a alguien de afuera', 'Add someone from outside')}
                  placeholderTextColor={c.hint}
                  returnKeyType="done"
                  maxLength={24}
                  style={{ fontFamily: fonts.medium, fontSize: 16, color: c.ink, paddingVertical: space.md }}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Sumar invitado', 'Add guest')}
                disabled={!invitado.trim()}
                onPress={() => sumarInvitado()}
                style={({ pressed }) => ({
                  width: 54,
                  height: 54,
                  borderRadius: 27,
                  backgroundColor: c.inverseBg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: !invitado.trim() ? 0.35 : pressed ? 0.78 : 1,
                })}
              >
                <Icon name="plus" size={20} color={c.inverseInk} strokeWidth={2.4} />
              </Pressable>
            </Row>

            {modalidad === 'parejas' ? (
              <View style={{ marginTop: space.xxl }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <Title style={{ fontSize: 20 }}>{t('Parejas', 'Pairs')}</Title>
                  <Row style={{ gap: space.sm }}>
                    <Button
                      label={cantReglas ? `${t('Reglas', 'Rules')} · ${cantReglas}` : t('Reglas', 'Rules')}
                      size="sm"
                      variant="outline"
                      style={{ alignSelf: 'auto', paddingHorizontal: space.lg }}
                      onPress={() => setHoja('reglas')}
                    />
                    <Button label={t('Al azar', 'Random')} icon="barajar" size="sm" variant="outline" style={{ alignSelf: 'auto', paddingHorizontal: space.lg }} onPress={parejasAlAzar} />
                  </Row>
                </Row>
                <Label style={{ marginTop: space.xs }}>
                  {t('Tocá a dos para juntarlos, o armalas al azar.', 'Tap two to pair them, or pair at random.')}
                  {cantReglas
                    ? t(' El azar respeta las reglas.', ' Random respects the rules.')
                    : t(' Con Reglas fijás quién va o no va junto.', ' With Rules you set who goes together or not.')}
                </Label>
                <View style={{ marginTop: space.md, gap: space.sm }}>
                  {parejasVivas.map(([a, b]) => (
                    <Row key={`${a}+${b}`} style={{ minHeight: 48, borderRadius: radius.field, backgroundColor: c.wash, paddingLeft: space.lg, paddingRight: 4 }}>
                      <Label color={c.ink} style={{ flex: 1, fontSize: 16 }} numberOfLines={1}>
                        {nombreDe.get(a)} y {nombreDe.get(b)}
                      </Label>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('Separar pareja', 'Split pair')}
                        onPress={() => setParejas((ps) => ps.filter(([x, y]) => !(x === a && y === b)))}
                        style={{ width: touch, height: touch, alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Icon name="close" size={14} color={c.muted} strokeWidth={2.4} />
                      </Pressable>
                    </Row>
                  ))}
                </View>
                <Row style={{ marginTop: space.md, flexWrap: 'wrap', gap: space.sm }}>
                  {sueltos.map((p) => (
                    <Chip key={p.id} label={p.name} active={elegido === p.id} onPress={() => tocarSuelto(p.id)} />
                  ))}
                </Row>
              </View>
            ) : null}

            {errorActual ? (
              <View style={{ marginTop: space.lg }}>
                <Notice text={errorActual} />
              </View>
            ) : null}
          </View>
        ) : null}

        {paso === 'bombos' ? (
          <View style={{ marginTop: space.lg }}>
            <Body color={c.muted}>
              {t('Separá por nivel: el bombo 1 son los más fuertes.', 'Split by level: pot 1 is the strongest.')}{' '}
              {conEquipos
                ? t(
                    'A cada bombo le toca un equipo de distinta calidad, así el mejor no se lleva el mejor equipo.',
                    'Each pot gets teams of a different quality, so the best player doesn’t get the best team.',
                  )
                : ''}
              {tipo === 'grupos' ? t(' En fase de grupos, el bombo 1 son las cabezas de serie.', ' In the group stage, pot 1 are the seeds.') : ''}
            </Body>
            <Row style={{ marginTop: space.xl, justifyContent: 'space-between' }}>
              <Title style={{ fontSize: 16 }}>{t('Cantidad de bombos', 'Number of pots')}</Title>
              <Stepper value={bombos} min={1} max={Math.min(LIMITES.maxBombos, unidades.length)} onChange={(n) => { setCantBombos(n); setBomboDe({}); setEstrellasElegidas(null); }} />
            </Row>

            <View style={{ marginTop: space.lg, gap: space.sm }}>
              {unidades.map((u, i) => {
                const b = bomboDeUnidad(u, i);
                return (
                  <Row key={u.id} style={{ minHeight: 52, gap: space.sm }}>
                    <View style={{ width: 10, alignSelf: 'stretch', borderRadius: 5, backgroundColor: COLOR_BOMBO[b] }} />
                    <Label color={c.ink} style={{ flex: 1, fontSize: 16 }} numberOfLines={1}>
                      {u.nombre}
                    </Label>
                    <Row style={{ gap: 6 }}>
                      {Array.from({ length: bombos }, (_, k) => (
                        <Pressable
                          key={k}
                          accessibilityRole="button"
                          accessibilityLabel={t(`${u.nombre} al bombo ${k + 1}`, `${u.nombre} to pot ${k + 1}`)}
                          accessibilityState={{ selected: k === b }}
                          onPress={() => {
                            haptic.tap();
                            setBomboDe((m) => ({ ...Object.fromEntries(unidades.map((x, j) => [x.id, bomboDeUnidad(x, j)])), ...m, [u.id]: k }));
                          }}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 19,
                            borderWidth: border,
                            borderColor: k === b ? 'transparent' : c.line,
                            backgroundColor: k === b ? COLOR_BOMBO[k] : 'transparent',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Label color={k === b ? palette.tinta : c.muted} style={{ fontFamily: fonts.bold, fontSize: 15 }}>
                            {k + 1}
                          </Label>
                        </Pressable>
                      ))}
                    </Row>
                  </Row>
                );
              })}
            </View>

            <Row style={{ marginTop: space.lg, flexWrap: 'wrap', gap: space.md }}>
              {porBombo.map((u, b) => (
                <Label key={b} style={{ fontVariant: ['tabular-nums'] }}>
                  {t('Bombo', 'Pot')} {b + 1}: {u.length}
                </Label>
              ))}
            </Row>
            {errorActual ? (
              <View style={{ marginTop: space.lg }}>
                <Notice text={errorActual} tone="bad" />
              </View>
            ) : null}
          </View>
        ) : null}

        {paso === 'equipos' ? (
          <View style={{ marginTop: space.lg, gap: space.lg }}>
            <Segmented
              options={[
                { value: 'catalogo', label: t('Sortear por estrellas', 'Draw by stars') },
                { value: 'manual', label: t('Cargar a mano', 'Enter by hand') },
              ]}
              value={origen}
              onChange={setOrigen}
            />

            {origen === 'catalogo' ? (
              <>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Label style={{ flex: 1 }}>
                    {t('Datos', 'Data')} {fc.catalogo.edicion} · {fc.catalogo.equipos.length} {t('equipos', 'teams')}
                    {fc.revisado ? ` · ${t('revisado', 'checked')} ${new Date(fc.revisado).toLocaleDateString(dateLocale())}` : ''}
                  </Label>
                  <Pressable accessibilityRole="button" onPress={fc.actualizar} disabled={fc.actualizando} hitSlop={8}>
                    <Label color={c.ink} style={{ textDecorationLine: 'underline' }}>
                      {fc.actualizando ? t('Actualizando…', 'Updating…') : t('Actualizar', 'Update')}
                    </Label>
                  </Pressable>
                </Row>
                <Segmented
                  options={[
                    { value: 'clubes', label: t('Clubes', 'Clubs') },
                    { value: 'selecciones', label: t('Selecciones', 'National teams') },
                    { value: 'todos', label: t('Todos', 'All') },
                  ]}
                  value={filtro}
                  onChange={setFiltro}
                />
                {filtro !== 'selecciones' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Elegir ligas', 'Choose leagues')}
                    onPress={() => {
                      haptic.tap();
                      setHoja('ligas');
                    }}
                    style={({ pressed }) => ({
                      minHeight: 56,
                      borderRadius: radius.field,
                      borderWidth: border,
                      borderColor: c.line,
                      paddingHorizontal: space.lg,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Title style={{ fontSize: 16 }}>{t('Ligas', 'Leagues')}</Title>
                      <Label numberOfLines={1}>
                        {!ligasVivas
                          ? t('Todas las ligas', 'All leagues')
                          : ligasVivas.length === 1
                            ? ligasVivas[0]
                            : t(`${ligasVivas.length} ligas · ${catalogoFiltrado.length} equipos`, `${ligasVivas.length} leagues · ${catalogoFiltrado.length} teams`)}
                      </Label>
                    </View>
                    <Icon name="chevronRight" size={18} color={c.muted} />
                  </Pressable>
                ) : null}
                {porBombo.map((u, b) => {
                  const s = estrellas[b] ?? 3;
                  const hay = disponiblesPorEstrella.get(s) ?? 0;
                  return (
                    <View key={b} style={{ borderRadius: radius.card, backgroundColor: COLOR_BOMBO[b], padding: space.lg, gap: space.sm }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <View style={{ gap: 2 }}>
                          <Title style={{ fontSize: 18 }} color={palette.tinta}>
                            {t('Bombo', 'Pot')} {b + 1}
                          </Title>
                          <Label color={palette.tinta}>
                            {u.length} {u.length === 1 ? 'equipo' : 'equipos'} · {hay} disponibles
                          </Label>
                        </View>
                        <Stepper
                          value={s}
                          min={0.5}
                          max={5}
                          step={0.5}
                          size={38}
                          onColored
                          labelMinus={t('Media estrella menos', 'Half a star less')}
                          labelPlus={t('Media estrella más', 'Half a star more')}
                          onChange={(n) => setEstrellasElegidas(estrellas.map((x, i) => (i === b ? n : x)))}
                        />
                      </Row>
                      <Estrellas valor={s} size={18} color={palette.tinta} />
                      {hay < u.length ? (
                        <Label color={palette.tinta} style={{ fontSize: 13 }}>
                          {t('No alcanzan: se completa con equipos de media estrella arriba o abajo.', 'Not enough: filled with teams half a star above or below.')}
                        </Label>
                      ) : null}
                    </View>
                  );
                })}
              </>
            ) : (
              <>
                <Body color={c.muted}>
              {t('Cargá los equipos de cada bombo. El sorteo sólo decide quién se queda con cuál.', 'Enter each pot’s teams. The draw only decides who gets which.')}
            </Body>
                {porBombo.map((u, b) => {
                  const lista = manuales[b] ?? [];
                  const texto = buscando?.bombo === b ? buscando.texto : '';
                  const sugerencias =
                    texto.trim().length >= 2
                      ? fc.catalogo.equipos.filter((e) => e.nombre.toLowerCase().includes(texto.trim().toLowerCase())).slice(0, 5)
                      : [];
                  return (
                    <View key={b} style={{ borderRadius: radius.card, borderWidth: border, borderColor: c.line, padding: space.lg, gap: space.md }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <Row style={{ gap: space.sm }}>
                          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: COLOR_BOMBO[b] }} />
                          <Title style={{ fontSize: 18 }}>Bombo {b + 1}</Title>
                        </Row>
                        <Label style={{ fontVariant: ['tabular-nums'] }}>
                          {lista.length}/{u.length}
                        </Label>
                      </Row>
                      {lista.map((e) => (
                        <Row key={e.id} style={{ gap: space.md }}>
                          <Escudo nombre={e.nombre} size={30} />
                          <Label color={c.ink} style={{ flex: 1, fontSize: 16 }} numberOfLines={1}>
                            {e.nombre}
                          </Label>
                          <Pressable accessibilityRole="button" accessibilityLabel={t(`Quitar ${e.nombre}`, `Remove ${e.nombre}`)} onPress={() => quitarManual(b, e.id)} hitSlop={8}>
                            <Icon name="close" size={14} color={c.muted} strokeWidth={2.4} />
                          </Pressable>
                        </Row>
                      ))}
                      {lista.length < u.length ? (
                        <>
                          <TextInput
                            value={texto}
                            onChangeText={(t) => setBuscando({ bombo: b, texto: t })}
                            onSubmitEditing={() => agregarManual(b, texto)}
                            placeholder={t('Nombre del equipo', 'Team name')}
                            placeholderTextColor={c.hint}
                            returnKeyType="done"
                            maxLength={30}
                            style={{
                              fontFamily: fonts.medium,
                              fontSize: 16,
                              color: c.ink,
                              minHeight: 48,
                              borderRadius: radius.sm,
                              borderWidth: border,
                              borderColor: c.line,
                              paddingHorizontal: space.md,
                            }}
                          />
                          {sugerencias.map((e) => (
                            <Pressable
                              key={e.id}
                              accessibilityRole="button"
                              onPress={() => agregarManual(b, e.nombre, e.ovr, `fc-${e.id}`)}
                              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.6 : 1 })}
                            >
                              <Escudo nombre={e.nombre} size={26} />
                              <Label color={c.ink} style={{ flex: 1 }} numberOfLines={1}>
                                {e.nombre}
                              </Label>
                              <Estrellas valor={estrellasDe(e.ovr, fc.umbrales)} size={12} />
                            </Pressable>
                          ))}
                        </>
                      ) : null}
                    </View>
                  );
                })}
                {errorActual ? <Notice text={errorActual} /> : null}
              </>
            )}
          </View>
        ) : null}

        {paso === 'formato' ? (
          <View style={{ marginTop: space.lg, gap: space.xl }}>
            <Segmented
              options={[
                { value: 'liga', label: t('Liga', 'League') },
                { value: 'grupos', label: t('Grupos', 'Groups') },
                { value: 'playoff', label: 'Playoff' },
              ]}
              value={tipo}
              onChange={setTipo}
            />
            <Body color={c.muted}>
              {tipo === 'liga'
                ? t('Todos contra todos. Gana el que suma más puntos.', 'Round robin. Most points wins.')
                : tipo === 'grupos'
                  ? t(
                      'Grupos con cabezas de serie (bombo 1) y los mejores de cada grupo pasan al playoff.',
                      'Seeded groups (pot 1) and the best of each group go to the playoff.',
                    )
                  : t(
                      'Eliminación directa. Si no son potencia de 2, los mejores del bombo 1 pasan directo.',
                      'Knockout. If it’s not a power of 2, the best of pot 1 get a bye.',
                    )}
            </Body>

            {tipo === 'grupos' ? (
              <>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Title style={{ fontSize: 16 }}>{t('Grupos', 'Groups')}</Title>
                  <Stepper value={cantGrupos} min={2} max={Math.max(2, Math.min(LIMITES.maxGrupos, Math.floor(unidades.length / 2)))} onChange={setCantGrupos} />
                </Row>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Title style={{ fontSize: 16 }}>{t('Clasifican por grupo', 'Qualify per group')}</Title>
                  <Stepper value={clasifican} min={1} max={4} onChange={setClasifican} />
                </Row>
              </>
            ) : null}

            {tipo !== 'playoff' ? (
              <Row style={{ justifyContent: 'space-between', gap: space.lg }}>
                <Title style={{ fontSize: 16, flex: 1 }}>{tipo === 'liga' ? t('Ida y vuelta', 'Home and away') : t('Grupos a ida y vuelta', 'Home-and-away groups')}</Title>
                <Toggle value={idaVuelta} onChange={setIdaVuelta} label={t('Ida y vuelta', 'Home and away')} />
              </Row>
            ) : null}

            {tipo !== 'liga' ? (
              <>
                <Row style={{ justifyContent: 'space-between', gap: space.lg }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Title style={{ fontSize: 16 }}>{t('Playoff a ida y vuelta', 'Two-legged playoff')}</Title>
                    <Label>{t('Primero se juegan todas las idas y después todas las vueltas.', 'All first legs are played first, then all second legs.')}</Label>
                  </View>
                  <Toggle value={playoffIdaVuelta} onChange={setPlayoffIdaVuelta} label={t('Playoff a ida y vuelta', 'Two-legged playoff')} />
                </Row>
                {playoffIdaVuelta ? (
                  <Row style={{ justifyContent: 'space-between', gap: space.lg }}>
                    <Title style={{ fontSize: 16, flex: 1 }}>{t('Final a un solo partido', 'Single-match final')}</Title>
                    <Toggle value={finalUnica} onChange={setFinalUnica} label={t('Final a un solo partido', 'Single-match final')} />
                  </Row>
                ) : null}
              </>
            ) : null}

            {errorFormato ? <Notice text={errorFormato} tone="bad" /> : <TotalPartidos total={conteo.total} detalle={conteo.detalle} />}
            <Label style={{ fontSize: 13 }}>
              {t(
                'Tabla: 3 puntos por ganar y 1 por empatar. Si hay igualdad, define la diferencia de gol, después el que recibió menos y, ' +
                  'si siguen iguales, un sorteo o un partido desempate. En el playoff, si el global queda igual, penales.',
                'Table: 3 points for a win and 1 for a draw. Ties are broken by goal difference, then fewest conceded, ' +
                  'then a draw or a play-off match. In the playoff, if the aggregate is level, penalties.',
              )}
            </Label>
          </View>
        ) : null}

        <View style={{ height: space.huge }} />
      </Screen>

      <Hoja
        visible={hoja === 'ligas'}
        onCerrar={() => setHoja(null)}
        titulo={t('Ligas', 'Leagues')}
        mensaje={
          filtro === 'todos'
            ? t('Las selecciones entran igual: esto sólo recorta los clubes.', 'National teams are still in: this only trims clubs.')
            : t('De qué ligas salen los clubes del sorteo.', 'Which leagues the drawn clubs come from.')
        }
      >
        <HojaLigas ligas={ligasCatalogo} elegidas={ligasVivas} onChange={setLigas} />
        <Button label={t('Listo', 'Done')} onPress={() => setHoja(null)} />
      </Hoja>

      <Hoja
        visible={hoja === 'reglas'}
        onCerrar={() => setHoja(null)}
        titulo={t('Reglas de parejas', 'Pair rules')}
        mensaje={t('El sorteo al azar las respeta.', 'The random draw respects them.')}
      >
        <HojaReglas personas={activos} reglas={reglasVivas} onChange={setReglas} />
        <Button
          label={t('Sortear parejas', 'Draw pairs')}
          icon="barajar"
          onPress={() => {
            setHoja(null);
            parejasAlAzar();
          }}
        />
      </Hoja>
    </View>
  );
}

/* ───────────── Hoja: ligas ───────────── */

function HojaLigas({
  ligas,
  elegidas,
  onChange,
}: {
  ligas: { liga: string; equipos: number }[];
  elegidas: string[] | null;
  onChange: (l: string[] | null) => void;
}) {
  const { c } = useTheme();
  const set = new Set(elegidas ?? []);
  const alternar = (l: string) => {
    const nuevo = new Set(set);
    if (nuevo.has(l)) nuevo.delete(l);
    else nuevo.add(l);
    // Todas marcadas o ninguna = sin filtro.
    onChange(nuevo.size === 0 || nuevo.size === ligas.length ? null : [...nuevo]);
  };
  return (
    <View style={{ gap: space.md }}>
      <Row style={{ gap: space.sm }}>
        <Chip label={t('Todas', 'All')} active={!elegidas} onPress={() => onChange(null)} />
        <Label style={{ flex: 1, textAlign: 'right' }}>
          {elegidas ? t(`${elegidas.length} de ${ligas.length}`, `${elegidas.length} of ${ligas.length}`) : t(`${ligas.length} ligas`, `${ligas.length} leagues`)}
        </Label>
      </Row>
      <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {ligas.map(({ liga, equipos }) => (
          <Chip key={liga} label={`${liga} · ${equipos}`} active={set.has(liga)} onPress={() => alternar(liga)} />
        ))}
      </ScrollView>
      {!elegidas ? <Label color={c.muted}>{t('Tocá una o más para limitar el sorteo.', 'Tap one or more to limit the draw.')}</Label> : null}
    </View>
  );
}

/* ───────────── Hoja: reglas de parejas ───────────── */

type TipoRegla = 'fijas' | 'prohibidas' | 'cabezas';

function HojaReglas({
  personas,
  reglas,
  onChange,
}: {
  personas: Persona[];
  reglas: ReglasParejas;
  onChange: (r: ReglasParejas) => void;
}) {
  const { c } = useTheme();
  const [tipo, setTipo] = useState<TipoRegla>('fijas');
  const [primero, setPrimero] = useState<string | null>(null);
  const nombre = (id: string) => personas.find((p) => p.id === id)?.name ?? '—';
  const enFija = new Set(reglas.fijas.flat());

  const tocar = (id: string) => {
    if (tipo === 'cabezas') {
      const ya = reglas.cabezas.includes(id);
      onChange({ ...reglas, cabezas: ya ? reglas.cabezas.filter((x) => x !== id) : [...reglas.cabezas, id] });
      return;
    }
    if (!primero) return setPrimero(id);
    if (primero === id) return setPrimero(null);
    const par: [string, string] = [primero, id];
    const igual = ([a, b]: [string, string]) => (a === par[0] && b === par[1]) || (a === par[1] && b === par[0]);
    // Un par no puede estar a la vez en "juntos" y "separados".
    const fijas = reglas.fijas.filter((p) => !igual(p));
    const prohibidas = reglas.prohibidas.filter((p) => !igual(p));
    if (tipo === 'fijas') {
      // Cada uno puede tener una sola pareja fija.
      onChange({ ...reglas, prohibidas, fijas: [...fijas.filter(([a, b]) => !par.includes(a) && !par.includes(b)), par] });
    } else {
      onChange({ ...reglas, fijas, prohibidas: [...prohibidas, par] });
    }
    haptic.success();
    setPrimero(null);
  };

  const pares = tipo === 'fijas' ? reglas.fijas : reglas.prohibidas;
  const quitar = (i: number) =>
    onChange(tipo === 'fijas' ? { ...reglas, fijas: reglas.fijas.filter((_, j) => j !== i) } : { ...reglas, prohibidas: reglas.prohibidas.filter((_, j) => j !== i) });

  const ayuda: Record<TipoRegla, string> = {
    fijas: t('Tocá a dos que tienen que ir juntos.', 'Tap two who must go together.'),
    prohibidas: t('Tocá a dos que no pueden ir juntos.', 'Tap two who can’t go together.'),
    cabezas: t('Marcá a los fuertes: cada pareja va a tener uno.', 'Mark the strong ones: each pair will get one.'),
  };

  return (
    <View style={{ gap: space.md }}>
      <Segmented
        options={[
          { value: 'fijas' as TipoRegla, label: `${t('Juntos', 'Together')}${reglas.fijas.length ? ` ${reglas.fijas.length}` : ''}` },
          { value: 'prohibidas' as TipoRegla, label: `${t('Separados', 'Apart')}${reglas.prohibidas.length ? ` ${reglas.prohibidas.length}` : ''}` },
          { value: 'cabezas' as TipoRegla, label: `${t('Nivel', 'Level')}${reglas.cabezas.length ? ` ${reglas.cabezas.length}` : ''}` },
        ]}
        value={tipo}
        onChange={(t) => {
          setTipo(t);
          setPrimero(null);
        }}
      />
      <Label>{ayuda[tipo]}</Label>

      {tipo !== 'cabezas' && pares.length > 0 ? (
        <View style={{ gap: space.xs }}>
          {pares.map(([a, b], i) => (
            <Row key={`${a}+${b}`} style={{ minHeight: 44, borderRadius: radius.field, backgroundColor: c.wash, paddingLeft: space.lg, paddingRight: 4 }}>
              <Icon name={tipo === 'fijas' ? 'check' : 'close'} size={14} color={tipo === 'fijas' ? c.ok : c.bad} strokeWidth={2.4} />
              <Label color={c.ink} style={{ flex: 1, fontSize: 15, marginLeft: space.sm }} numberOfLines={1}>
                {nombre(a)} {tipo === 'fijas' ? t('con', 'with') : t('no con', 'not with')} {nombre(b)}
              </Label>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Quitar regla', 'Remove rule')}
                onPress={() => quitar(i)}
                style={{ width: touch, height: touch, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="close" size={14} color={c.muted} strokeWidth={2.4} />
              </Pressable>
            </Row>
          ))}
        </View>
      ) : null}

      <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {personas.map((p) => {
          const activo = tipo === 'cabezas' ? reglas.cabezas.includes(p.id) : primero === p.id;
          const ocupado = tipo === 'fijas' && enFija.has(p.id) && primero !== p.id;
          return (
            <Chip
              key={p.id}
              label={ocupado ? `${p.name} ✓` : tipo === 'cabezas' && activo ? `★ ${p.name}` : p.name}
              active={activo}
              onPress={() => tocar(p.id)}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}
