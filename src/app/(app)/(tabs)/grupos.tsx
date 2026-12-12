import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { plural, t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Icon } from '@/components/icons';
import { useOverlay } from '@/components/overlay';
import { TAB_BAR_SPACE } from '@/components/tab-bar';
import { Avatar, Body, Button, Display, Label, Row, Spinner, Tag, Title } from '@/components/ui';
import { createGroup } from '@/features/grupos/api';
import { useGruposSync, useRefreshGrupos, useSetActiveGroup } from '@/features/grupos/use-grupos';
import { haptic } from '@/lib/haptics';
import { useAuth } from '@/providers/auth-provider';
import { useGrupos } from '@/store/grupos';
import { onPlayerColor, palette, playerColor, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { columnStyle } from '@/theme/layout';

const COLORES = [palette.mostaza, palette.salvia, palette.rosa, palette.tomate, palette.crema];

export default function Grupos() {
  const { c, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const overlay = useOverlay();
  const { session } = useAuth();
  const groups = useGrupos((s) => s.groups);
  const locals = useGrupos((s) => s.locals);
  const activeId = useGrupos((s) => s.activeId);
  const loading = useGrupos((s) => s.loading);
  const refresh = useRefreshGrupos();
  const setActive = useSetActiveGroup();
  const [creando, setCreando] = useState(false);

  useGruposSync();

  const esInvitado = !!session?.user.is_anonymous;

  async function crear() {
    if (esInvitado) {
      await overlay.notice({
        title: t('Primero vinculá una cuenta', 'Link an account first'),
        message: t(
          'Como invitado, todo lo tuyo vive sólo en este teléfono y se pierde al cerrar sesión. ' +
            'Un grupo es compartido: vinculá Apple o Google desde Perfil y volvé.',
          'As a guest, everything lives only on this device and is lost when you sign out. ' +
            'A group is shared: link Apple or Google from Profile and come back.',
        ),
        okLabel: t('Ir a Perfil', 'Go to Profile'),
      });
      router.push('/perfil');
      return;
    }
    const nombre = await overlay.prompt({
      title: t('Nuevo grupo', 'New group'),
      message: t('Después vas a poder invitar por enlace o QR.', 'You’ll be able to invite by link or QR afterwards.'),
      placeholder: t('Los del viernes', 'Friday crew'),
      confirmLabel: t('Crear grupo', 'Create group'),
    });
    if (!nombre) return;
    setCreando(true);
    try {
      const id = await createGroup(nombre);
      await refresh();
      setActive(id);
      router.push(`/grupos/${id}`);
    } catch {
      await overlay.notice({
        title: t('No se pudo crear', 'Couldn’t create it'),
        message: t('Revisá la conexión y probá de nuevo.', 'Check your connection and try again.'),
      });
    } finally {
      setCreando(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={c.muted} />}
        contentContainerStyle={{
          paddingTop: space.lg,
          paddingHorizontal: space.xl,
          paddingBottom: insets.bottom + TAB_BAR_SPACE,
          ...columnStyle(),
        }}
      >
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Label>{t('Tus jugadores de siempre', 'Your regular players')}</Label>
            <Display>{t('Grupos', 'Groups')}</Display>
          </View>
          {groups.length > 0 ? (
            <Button label={t('Crear', 'Create')} icon="plus" size="sm" loading={creando} onPress={crear} />
          ) : null}
        </Row>

        {groups.length === 0 ? (
          <View style={{ marginTop: space.huge, alignItems: 'center', gap: space.lg }}>
            <Clay name="composicion" size={200} />
            <Body color={c.muted} style={{ textAlign: 'center' }}>
              {t(
                'Un grupo guarda a los que juegan siempre.\nAl elegirlo, aparecen cargados en cada juego.',
                'A group keeps the people you always play with.\nPick it and they’re loaded into every game.',
              )}
            </Body>
            <Button label={t('Crear grupo', 'Create group')} icon="plus" loading={creando} onPress={crear} style={{ marginTop: space.sm }} />
          </View>
        ) : (
          <View style={{ marginTop: space.xl, gap: space.lg }}>
            {groups.map((g, i) => {
              const color = COLORES[i % COLORES.length];
              const sinCuenta = (locals[g.id] ?? []).length;
              const total = g.members.length + sinCuenta;
              const activo = g.id === activeId;
              return (
                <Pressable
                  key={g.id}
                  accessibilityRole="button"
                  accessibilityLabel={g.name}
                  onPress={() => {
                    haptic.tap();
                    router.push(`/grupos/${g.id}`);
                  }}
                  style={({ pressed }) => ({
                    borderRadius: radius.card,
                    backgroundColor: color,
                    padding: space.lg,
                    opacity: pressed ? 0.85 : 1,
                  })}
                >
                  <Row style={{ gap: space.sm }}>
                    <Title style={{ fontSize: 22, flexShrink: 1 }} color={onPlayerColor} numberOfLines={1}>
                      {g.name}
                    </Title>
                    {activo ? <Tag label={t('Activo', 'Active')} /> : null}
                  </Row>
                  <Label color={onPlayerColor} style={{ marginTop: 2 }}>
                    {total} {plural(total, ['integrante', 'integrantes'], ['member', 'members'])}
                    {sinCuenta > 0 ? t(` · ${sinCuenta} sin cuenta`, ` · ${sinCuenta} without an account`) : ''}
                  </Label>
                  <Row style={{ marginTop: space.md, justifyContent: 'space-between' }}>
                    <Row>
                      {g.members.slice(0, 5).map((m, j) => {
                        // un avatar del mismo color que su tarjeta se perdería
                        const col = playerColor(j, scheme);
                        return (
                          <Avatar
                            key={m.userId}
                            name={m.name}
                            uri={m.avatarUrl}
                            color={col === color ? palette.marfil : col}
                            size={32}
                            ring={color}
                            style={{ marginRight: -7 }}
                          />
                        );
                      })}
                    </Row>
                    <Icon name="chevronRight" size={20} color={onPlayerColor} />
                  </Row>
                </Pressable>
              );
            })}
            {loading ? (
              <Row style={{ justifyContent: 'center', paddingVertical: space.md }}>
                <Spinner color={c.muted} />
              </Row>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
