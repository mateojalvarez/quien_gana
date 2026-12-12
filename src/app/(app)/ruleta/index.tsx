import { useRef, useState } from 'react';
import { Pressable, TextInput, useWindowDimensions, View } from 'react-native';

import { t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Icon } from '@/components/icons';
import { useOverlay } from '@/components/overlay';
import { Rueda, type Tirada } from '@/components/rueda';
import { Body, Button, Label, Row, Screen, Swatch, Title } from '@/components/ui';
import { LIMITES, premioEnAguja, simularGiro, type Premio } from '@/features/ruleta/rules';
import { haptic } from '@/lib/haptics';
import { useRuleta } from '@/store/ruleta';
import { border, fonts, playerColor, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function Ruleta() {
  const { c } = useTheme();
  const overlay = useOverlay();
  const { width } = useWindowDimensions();
  // La rueda clay luce grande: casi todo el ancho, con tope para tablets.
  const tamañoRueda = Math.min(width - space.huge * 2, 360);

  const premios = useRuleta((s) => s.premios);
  const sacados = useRuleta((s) => s.sacados);
  const anguloRueda = useRuleta((s) => s.angulo);
  const { agregar, quitar, sacar, devolver, limpiar, setAngulo } = useRuleta.getState();

  const [nombre, setNombre] = useState('');
  const [tirada, setTirada] = useState<Tirada | null>(null);
  const [girando, setGirando] = useState(false);
  // Sobrevive al re-render sin provocarlo: sólo lo lee la tirada siguiente.
  const vuelta = useRef(0);

  const lleno = premios.length >= LIMITES.maxPremios;
  const puedeGirar = premios.length >= LIMITES.minPremios && !girando;

  function sumar() {
    const limpio = nombre.trim();
    if (!limpio || lleno) return;
    haptic.tap();
    agregar(limpio);
    setNombre('');
  }

  function girar() {
    if (!puedeGirar) return;
    haptic.tap();
    // La física decide: se simula el giro entero y gana lo que quedó arriba.
    const giro = simularGiro(premios.length, useRuleta.getState().angulo);
    const ganador = premioEnAguja(giro.final, premios.length);
    vuelta.current += 1;
    setAngulo(giro.final);
    setGirando(true);
    setTirada({ ...giro, ganador, n: vuelta.current });
  }

  async function frenó(indice: number) {
    setGirando(false);
    // La lista pudo cambiar mientras giraba: se vuelve a leer, no se confía.
    const premio: Premio | undefined = useRuleta.getState().premios[indice];
    if (!premio) return;
    haptic.success();

    const que = await overlay.pick<'sacar' | 'otra'>(
      premio.name,
      [
        { label: t('Sacarlo de la ruleta', 'Remove it from the wheel'), value: 'sacar' },
        { label: t('Girar de nuevo', 'Spin again'), value: 'otra' },
      ],
      premios.length > 1 ? t(`Quedan ${premios.length} premios en la rueda.`, `${premios.length} prizes left on the wheel.`) : undefined,
    );

    if (que === 'sacar') {
      haptic.light();
      sacar(premio.id);
    } else if (que === 'otra') {
      girar();
    }
  }

  async function vaciar() {
    const ok = await overlay.confirm({
      title: t('¿Vaciar la ruleta?', 'Clear the wheel?'),
      message: t('Se borran los premios cargados y los que ya salieron.', 'All prizes, including the ones already drawn, will be removed.'),
      confirmLabel: t('Vaciar', 'Clear'),
    });
    if (ok) {
      haptic.warning();
      limpiar();
      setTirada(null);
    }
  }

  return (
    <Screen
      title={t('Ruleta', 'Wheel')}
      meta={t('Premios', 'Prizes')}
      decor={
        <View style={{ position: 'absolute', right: -4, top: 8 }} pointerEvents="none">
          <Clay name="destello" size={112} />
        </View>
      }
      footer={
        <Button
          label={girando ? t('Girando…', 'Spinning…') : t('Girar', 'Spin')}
          disabled={!puedeGirar}
          meta={premios.length < LIMITES.minPremios ? t(`Mínimo ${LIMITES.minPremios} premios`, `At least ${LIMITES.minPremios} prizes`) : undefined}
          onPress={girar}
        />
      }
    >
      {/* Agregar premios */}
      <Row style={{ marginTop: space.xxl, gap: space.sm }}>
        <Row
          style={{
            flex: 1,
            minHeight: 54,
            borderRadius: radius.field,
            borderWidth: border,
            borderColor: c.lineStrong,
            paddingHorizontal: space.lg,
          }}
        >
          <TextInput
            value={nombre}
            onChangeText={setNombre}
            onSubmitEditing={sumar}
            placeholder={t('Agregar premio', 'Add prize')}
            placeholderTextColor={c.hint}
            accessibilityLabel={t('Nombre del premio', 'Prize name')}
            returnKeyType="next"
            // El teclado no se cierra al agregar: cargar diez premios seguidos
            // es el caso normal de esta pantalla.
            submitBehavior="submit"
            autoCapitalize="sentences"
            maxLength={28}
            editable={!lleno}
            style={{ flex: 1, fontFamily: fonts.medium, fontSize: 16, color: c.ink, paddingVertical: space.md }}
          />
        </Row>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Agregar premio', 'Add prize')}
          accessibilityState={{ disabled: !nombre.trim() || lleno }}
          disabled={!nombre.trim() || lleno}
          onPress={sumar}
          style={({ pressed }) => ({
            width: 54,
            height: 54,
            borderRadius: 27,
            backgroundColor: c.inverseBg,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: !nombre.trim() || lleno ? 0.35 : pressed ? 0.78 : 1,
          })}
        >
          <Icon name="plus" size={20} color={c.inverseInk} strokeWidth={2.4} />
        </Pressable>
      </Row>

      {lleno ? (
        <Label color={c.muted} style={{ marginTop: space.sm }}>
          {t(
            `Hasta ${LIMITES.maxPremios} premios: más arriba de eso no se leen en la rueda.`,
            `Up to ${LIMITES.maxPremios} prizes: beyond that they can’t be read on the wheel.`,
          )}
        </Label>
      ) : null}

      {/* La rueda */}
      <View style={{ alignItems: 'center', marginTop: space.xl, minHeight: tamañoRueda, justifyContent: 'center' }}>
        {premios.length === 0 ? (
          <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxl }}>
            <Clay name="asteriscoTomate" size={88} />
            <Body color={c.muted} style={{ textAlign: 'center' }}>
              {t('Cargá los premios de a uno y la rueda se arma sola.', 'Add prizes one by one and the wheel builds itself.')}
            </Body>
          </View>
        ) : (
          <Rueda premios={premios} tirada={tirada} onFin={frenó} angulo={anguloRueda} size={tamañoRueda} />
        )}
      </View>

      {premios.length === 1 ? (
        <Body color={c.muted} style={{ marginTop: space.md, textAlign: 'center' }}>
          {t('Queda uno solo: agregá otro para que haya algo que sortear.', 'Only one left: add another so there’s something to draw.')}
        </Body>
      ) : null}

      {/* En la rueda */}
      {premios.length > 0 ? (
        <>
          <Row style={{ marginTop: space.xl, justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Title style={{ fontSize: 20 }}>{t('En la rueda', 'On the wheel')}</Title>
            <Label style={{ fontVariant: ['tabular-nums'] }}>{premios.length}</Label>
          </Row>
          <View style={{ marginTop: space.md, gap: space.sm }}>
            {premios.map((p, i) => (
              <Row key={p.id} style={{ gap: space.md, minHeight: 40 }}>
                <Swatch color={playerColor(i)} />
                <Label color={c.ink} style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
                  {p.name}
                </Label>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(`Quitar ${p.name}`, `Remove ${p.name}`)}
                  hitSlop={6}
                  disabled={girando}
                  onPress={() => {
                    haptic.light();
                    quitar(p.id);
                  }}
                  style={({ pressed }) => ({
                    width: 36,
                    height: 36,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: girando ? 0.3 : pressed ? 0.5 : 1,
                  })}
                >
                  <Icon name="close" size={16} color={c.muted} strokeWidth={2.4} />
                </Pressable>
              </Row>
            ))}
          </View>
        </>
      ) : null}

      {/* Ya salieron */}
      {sacados.length > 0 ? (
        <>
          <Row style={{ marginTop: space.xl, justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Title style={{ fontSize: 20 }}>{t('Ya salieron', 'Already drawn')}</Title>
            <Label style={{ fontVariant: ['tabular-nums'] }}>{sacados.length}</Label>
          </Row>
          <View style={{ marginTop: space.md, gap: space.sm }}>
            {sacados.map((p) => (
              <Row key={p.id} style={{ gap: space.md, minHeight: 40, opacity: 0.6 }}>
                <Icon name="check" size={16} color={c.muted} strokeWidth={2.4} />
                <Label color={c.ink} style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
                  {p.name}
                </Label>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(`Devolver ${p.name} a la ruleta`, `Put ${p.name} back on the wheel`)}
                  hitSlop={6}
                  disabled={girando}
                  onPress={() => {
                    haptic.light();
                    devolver(p.id);
                  }}
                  style={({ pressed }) => ({ paddingHorizontal: space.sm, opacity: pressed ? 0.5 : 1 })}
                >
                  <Label color={c.ink} style={{ textDecorationLine: 'underline' }}>
                    {t('Devolver', 'Put back')}
                  </Label>
                </Pressable>
              </Row>
            ))}
          </View>
        </>
      ) : null}

      {premios.length + sacados.length > 0 ? (
        <Button label={t('Vaciar la ruleta', 'Clear the wheel')} variant="ghost" size="sm" onPress={vaciar} style={{ marginTop: space.xl }} />
      ) : null}
    </Screen>
  );
}
