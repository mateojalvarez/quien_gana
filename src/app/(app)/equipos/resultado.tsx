import { router } from 'expo-router';
import { Pressable, Share, View } from 'react-native';

import { t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Icon } from '@/components/icons';
import { useOverlay } from '@/components/overlay';
import { Body, Button, Display, Label, Row, Screen } from '@/components/ui';
import { armar, choca, type Persona } from '@/features/equipos/rules';
import { haptic } from '@/lib/haptics';
import { useEquipos } from '@/store/equipos';
import { onPlayerColor, palette, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const COLORES = [palette.mostaza, palette.salvia, palette.rosa, palette.tomate, palette.crema, palette.azul];

const nombreEquipo = (i: number) => t(`Equipo ${i + 1}`, `Team ${i + 1}`);

export default function ResultadoEquipos() {
  const { c } = useTheme();
  const overlay = useOverlay();
  const equipos = useEquipos((s) => s.equipos);
  const desbalanceado = useEquipos((s) => s.desbalanceado);
  const gente = useEquipos((s) => s.gente);
  const restricciones = useEquipos((s) => s.restricciones);
  const cantidad = useEquipos((s) => s.cantidad);
  const { setEquipos, mover } = useEquipos.getState();

  if (!equipos) {
    return (
      <Screen title={t('Equipos', 'Teams')}>
        <Body color={c.muted} style={{ marginTop: space.lg }}>
          {t('No hay equipos armados. Volvé y tocá «Generar equipos».', 'No teams yet. Go back and tap “Make teams”.')}
        </Body>
      </Screen>
    );
  }

  function mezclar() {
    const r = armar(gente, restricciones, cantidad);
    if (r.ok) {
      haptic.success();
      setEquipos(r.equipos, r.desbalanceado);
    } else {
      haptic.warning();
      overlay.notice({ title: t('No se pudo rearmar', 'Couldn’t reshuffle'), message: r.detalle });
    }
  }

  async function tocar(persona: Persona, desde: number) {
    const otros = equipos!.map((_, i) => i).filter((i) => i !== desde);
    const destino =
      otros.length === 1
        ? otros[0]
        : await overlay.pick<number>(
            t(`Mover a ${persona.name}`, `Move ${persona.name}`),
            otros.map((i) => ({ label: nombreEquipo(i), value: i })),
          );
    if (destino === null) return;

    const conflictos = choca(persona, equipos![destino], restricciones);
    if (conflictos.length > 0) {
      const ok = await overlay.confirm({
        title: t(
          `${persona.name} no puede estar con ${conflictos.map((p) => p.name).join(' ni ')}`,
          `${persona.name} can’t be with ${conflictos.map((p) => p.name).join(' or ')}`,
        ),
        message: t(
          `Si lo movés a ${nombreEquipo(destino)} se rompe una restricción que pusiste.`,
          `Moving them to ${nombreEquipo(destino)} breaks a restriction you set.`,
        ),
        confirmLabel: t('Moverlo igual', 'Move anyway'),
        destructive: true,
      });
      if (!ok) return;
    }
    haptic.tap();
    mover(persona.id, destino);
  }

  async function compartir() {
    const texto = equipos!
      .map((eq, i) => `${nombreEquipo(i)}: ${eq.map((p) => p.name).join(', ')}`)
      .join('\n');
    await Share.share({ message: texto }).catch(() => {});
  }

  const total = equipos.flat().length;
  // Lo que se muestra es lo que hay ahora, no lo que armó el generador: si
  // alguien movió gente a mano, las restricciones pueden haber quedado rotas.
  const rotas = restricciones.filter((r) =>
    equipos.some((eq) => eq.some((p) => p.id === r.a) && eq.some((p) => p.id === r.b)),
  );

  return (
    <Screen
      title={t('Equipos listos', 'Teams ready')}
      meta={t(`${total} participantes · ${equipos.length} equipos`, `${total} participants · ${equipos.length} teams`)}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Compartir los equipos', 'Share the teams')}
          onPress={compartir}
          style={({ pressed }) => ({
            height: 44,
            paddingHorizontal: space.lg,
            borderRadius: radius.pill,
            borderWidth: 1.5,
            borderColor: c.lineStrong,
            justifyContent: 'center',
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Label color={c.ink} style={{ fontSize: 15 }}>
            {t('Compartir', 'Share')}
          </Label>
        </Pressable>
      }
      footer={
        <Row style={{ gap: space.md }}>
          <Button label={t('Mezclar de nuevo', 'Shuffle again')} icon="barajar" variant="outline" style={{ flex: 1 }} onPress={mezclar} />
          {equipos.length === 2 ? (
            <Button
              label={t('Usar en Truco', 'Use in Truco')}
              style={{ flex: 1 }}
              onPress={() =>
                router.push(
                  `/truco/nueva?e1=${encodeURIComponent(nombreEquipo(0))}&e2=${encodeURIComponent(nombreEquipo(1))}`,
                )
              }
            />
          ) : null}
        </Row>
      }
    >
      {/* Estado de las restricciones */}
      {restricciones.length > 0 ? (
        <Row style={{ marginTop: space.md, gap: 6 }}>
          <Icon name={rotas.length ? 'close' : 'check'} size={16} color={rotas.length ? c.bad : c.ok} strokeWidth={2.8} />
          <Label color={rotas.length ? c.bad : c.ok} style={{ flex: 1 }}>
            {rotas.length
              ? t(
                  `Quedó ${rotas.length === 1 ? 'una restricción rota' : `${rotas.length} restricciones rotas`} porque moviste gente a mano`,
                  `${rotas.length === 1 ? 'One restriction is' : `${rotas.length} restrictions are`} broken because you moved people by hand`,
                )
              : t(
                  `Se ${restricciones.length === 1 ? 'respetó la restricción' : `respetaron las ${restricciones.length} restricciones`}`,
                  restricciones.length === 1 ? 'The restriction was respected' : `All ${restricciones.length} restrictions were respected`,
                )}
          </Label>
        </Row>
      ) : null}

      {desbalanceado ? (
        <Body color={c.muted} style={{ marginTop: space.sm, fontSize: 14 }}>
          {t(
            'Con esas restricciones no se podían armar parejos, así que quedaron de distinto tamaño.',
            'Those restrictions didn’t allow even teams, so they’re different sizes.',
          )}
        </Body>
      ) : null}

      {/* Equipos */}
      <View style={{ marginTop: space.xl, gap: space.lg }}>
        {equipos.map((eq, i) => (
          <View
            key={i}
            style={{ borderRadius: 26, backgroundColor: COLORES[i % COLORES.length], padding: space.lg, overflow: 'hidden' }}
          >
            {i === 0 ? (
              <Clay name="corona" size={52} style={{ position: 'absolute', right: space.md, top: space.md }} />
            ) : null}
            <Row style={{ gap: space.sm, alignItems: 'baseline', paddingRight: i === 0 ? 70 : 0 }}>
              <Display style={{ fontSize: 24, lineHeight: 29 }} color={onPlayerColor} numberOfLines={1}>
                {nombreEquipo(i)}
              </Display>
              <Label color={onPlayerColor} style={{ fontVariant: ['tabular-nums'] }}>
                {eq.length}
              </Label>
            </Row>

            <Row style={{ marginTop: space.md, flexWrap: 'wrap', gap: space.sm }}>
              {eq.map((p) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={t(`Mover a ${p.name} a otro equipo`, `Move ${p.name} to another team`)}
                  onPress={() => tocar(p, i)}
                  style={({ pressed }) => ({
                    minHeight: 44,
                    borderRadius: radius.pill,
                    backgroundColor: palette.marfil,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.sm,
                    paddingLeft: 6,
                    paddingRight: space.md,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      borderWidth: 1.5,
                      borderColor: palette.tinta,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Label color={palette.tinta} style={{ fontSize: 14 }}>
                      {p.name.slice(0, 1).toUpperCase()}
                    </Label>
                  </View>
                  <Label color={palette.tinta} style={{ fontSize: 16 }}>
                    {p.name}
                  </Label>
                </Pressable>
              ))}
              {eq.length === 0 ? (
                <Label color={onPlayerColor} style={{ paddingVertical: space.sm }}>
                  {t('Vacío', 'Empty')}
                </Label>
              ) : null}
            </Row>
          </View>
        ))}
      </View>

      <Body color={c.muted} style={{ marginTop: space.md, fontSize: 13, lineHeight: 18 }}>
        {t(
          'Tocá un nombre para pasarlo a otro equipo. Si rompe una restricción, te avisamos antes de moverlo.',
          'Tap a name to move it to another team. If it breaks a restriction, we’ll warn you first.',
        )}
      </Body>

      <View style={{ height: space.huge }} />
    </Screen>
  );
}
