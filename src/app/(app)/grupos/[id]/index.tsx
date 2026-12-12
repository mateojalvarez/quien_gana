import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Icon } from '@/components/icons';
import { useOverlay } from '@/components/overlay';
import { Avatar, Body, Button, Card, IconButton, Label, Row, Rule, Screen, Tag, Title } from '@/components/ui';
import { deleteGroup, removeMember, renameGroup } from '@/features/grupos/api';
import { useGruposAlEnfocar, useRefreshGrupos, useSetActiveGroup } from '@/features/grupos/use-grupos';
import { haptic } from '@/lib/haptics';
import { useAuth } from '@/providers/auth-provider';
import { groupById, memberRows, SIN_LOCALES, useGrupos } from '@/store/grupos';
import { border, fonts, onPlayerColor, palette, playerColor, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function GrupoDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c, scheme } = useTheme();
  const overlay = useOverlay();
  const { session } = useAuth();
  const groups = useGrupos((s) => s.groups);
  const locals = useGrupos((s) => s.locals[id] ?? SIN_LOCALES);
  const activeId = useGrupos((s) => s.activeId);
  const loading = useGrupos((s) => s.loading);
  const addLocal = useGrupos((s) => s.addLocal);
  const renameLocal = useGrupos((s) => s.renameLocal);
  const removeLocal = useGrupos((s) => s.removeLocal);
  const refresh = useRefreshGrupos();
  const setActive = useSetActiveGroup();

  // Al entrar siempre se pide la lista de nuevo: si alguien se sumó por el
  // enlace mientras la pantalla estaba abierta en otra pestaña, acá aparece.
  useGruposAlEnfocar();

  const group = groupById(groups, id);
  const meId = session?.user.id;
  const rows = useMemo(() => (group ? memberRows(group, locals, meId) : []), [group, locals, meId]);

  if (!group) {
    return (
      <Screen title={t('Grupo', 'Group')}>
        <Body color={c.muted}>{t('Este grupo ya no está disponible.', 'This group is no longer available.')}</Body>
      </Screen>
    );
  }

  const soyAdmin = group.members.some((m) => m.userId === meId && m.role === 'admin');
  const soyDueño = group.ownerId === meId;
  const activo = group.id === activeId;

  async function editar() {
    await overlay.menu({
      title: group!.name,
      items: [
        ...(soyAdmin
          ? [
              {
                label: t('Cambiar el nombre', 'Rename'),
                icon: 'flag' as const,
                onPress: async () => {
                  const nombre = await overlay.prompt({ title: t('Nombre del grupo', 'Group name'), initial: group!.name });
                  if (!nombre) return;
                  await renameGroup(group!.id, nombre).catch(() => {});
                  refresh();
                },
              },
            ]
          : []),
        soyDueño
          ? {
              label: t('Eliminar el grupo', 'Delete group'),
              icon: 'trash' as const,
              destructive: true,
              onPress: async () => {
                const ok = await overlay.confirm({
                  title: t('Eliminar el grupo', 'Delete group'),
                  message: t('Se elimina para todos los integrantes. No se puede deshacer.', 'It’s deleted for all members. This can’t be undone.'),
                  confirmLabel: t('Eliminar', 'Delete'),
                  destructive: true,
                });
                if (!ok) return;
                await deleteGroup(group!.id).catch(() => {});
                await refresh();
                router.back();
              },
            }
          : {
              label: t('Salir del grupo', 'Leave group'),
              icon: 'undo' as const,
              destructive: true,
              onPress: async () => {
                const ok = await overlay.confirm({
                  title: t('Salir del grupo', 'Leave group'),
                  message: t('Dejás de verlo. Podés volver con una invitación nueva.', 'You’ll stop seeing it. You can come back with a new invite.'),
                  confirmLabel: t('Salir', 'Leave'),
                  destructive: true,
                });
                if (!ok || !meId) return;
                await removeMember(group!.id, meId).catch(() => {});
                await refresh();
                router.back();
              },
            },
      ],
    });
  }

  async function tocarIntegrante(row: (typeof rows)[number]) {
    if (row.kind === 'local') {
      await overlay.menu({
        title: row.name,
        message: t('Sin cuenta: sólo vos lo ves, y vive en este teléfono.', 'No account: only you see them, and they live on this device.'),
        items: [
          {
            label: t('Cambiar el nombre', 'Rename'),
            onPress: async () => {
              const nombre = await overlay.prompt({ title: t('Nombre', 'Name'), initial: row.name });
              if (nombre) renameLocal(group!.id, row.id, nombre);
            },
          },
          { label: t('Quitar', 'Remove'), destructive: true, onPress: () => removeLocal(group!.id, row.id) },
        ],
      });
      return;
    }
    if (row.isMe || !soyAdmin || row.id === group!.ownerId) return;
    await overlay.menu({
      title: row.name,
      items: [
        {
          label: t('Sacar del grupo', 'Remove from group'),
          icon: 'trash',
          destructive: true,
          onPress: async () => {
            await removeMember(group!.id, row.id).catch(() => {});
            refresh();
          },
        },
      ],
    });
  }

  async function agregarSinCuenta() {
    const nombre = await overlay.prompt({
      title: t('Agregar sin cuenta', 'Add without account'),
      message: t('Queda guardado sólo en tu teléfono. Los demás del grupo no lo ven.', 'Saved only on your device. Others in the group won’t see them.'),
      placeholder: 'Juan',
      confirmLabel: t('Agregar', 'Add'),
    });
    if (nombre) addLocal(group!.id, nombre);
  }

  return (
    <Screen
      title={group.name}
      meta={soyAdmin ? t('Grupo · lo administrás vos', 'Group · you manage it') : t('Grupo', 'Group')}
      onRefresh={refresh}
      refreshing={loading}
      right={<IconButton name="sliders" label={t('Opciones del grupo', 'Group options')} onPress={editar} />}
      footer={
        <Button
          label={t('Elegir juego para este grupo', 'Pick a game for this group')}
          trailingIcon="arrowRight"
          onPress={() => {
            setActive(group.id);
            router.push('/juegos');
          }}
        />
      }
    >
      {/* Grupo activo */}
      {activo ? (
        <Card color={palette.mostaza} style={{ marginTop: space.lg, paddingRight: 88, minHeight: 64 + space.md * 2 }}>
          <Clay name="corona" size={64} style={{ position: 'absolute', right: space.md, top: space.md }} />
          <View style={{ padding: space.lg }}>
            <Body color={onPlayerColor} style={{ fontSize: 14, lineHeight: 19, fontFamily: fonts.semibold }}>
              {t('Grupo activo: al abrir cualquier juego, sus integrantes ya aparecen cargados.', 'Active group: its members are loaded in any game you open.')}
            </Body>
          </View>
        </Card>
      ) : (
        <Button
          label={t('Usar como grupo activo', 'Set as active group')}
          variant="outline"
          style={{ marginTop: space.lg }}
          onPress={() => {
            haptic.success();
            setActive(group.id);
          }}
        />
      )}

      {/* Integrantes */}
      <Row style={{ marginTop: space.xxl, justifyContent: 'space-between' }}>
        <Row style={{ gap: 6 }}>
          <Title style={{ fontSize: 20 }}>{t('Integrantes', 'Members')}</Title>
          <Label style={{ fontFamily: fonts.semibold, fontSize: 15 }}>· {rows.length}</Label>
        </Row>
        <Button label={t('Invitar', 'Invite')} icon="plus" size="sm" variant="outline" onPress={() => router.push(`/grupos/${group.id}/invitar`)} />
      </Row>

      <View style={{ marginTop: space.xs }}>
        {rows.map((row, i) => (
          <View key={row.kind + row.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={row.name}
              onPress={() => {
                haptic.tap();
                tocarIntegrante(row);
              }}
              style={({ pressed }) => ({
                minHeight: 58,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              {row.kind === 'local' ? (
                // borde punteado: no es una cuenta, es una ficha de este teléfono
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    borderWidth: border,
                    borderStyle: 'dashed',
                    borderColor: c.lineStrong,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Label color={c.ink} style={{ fontSize: 15 }}>
                    {row.name.slice(0, 1).toUpperCase()}
                  </Label>
                </View>
              ) : (
                <Avatar name={row.name} color={playerColor(i, scheme)} size={38} uri={row.avatarUrl} />
              )}

              <View style={{ flex: 1, gap: 1 }}>
                <Title style={{ fontSize: 16 }} numberOfLines={1}>
                  {row.name}
                </Title>
                <Label numberOfLines={1}>
                  {row.kind === 'local'
                    ? t('Sin cuenta · sólo en este teléfono', 'No account · only on this device')
                    : row.isMe
                      ? t('Vos', 'You')
                      : t('Con cuenta', 'Has an account')}
                </Label>
              </View>

              {row.kind === 'local' ? (
                <Tag label="Local" bg="transparent" color={c.muted} />
              ) : row.isAdmin ? (
                <Tag label="Admin" />
              ) : null}
            </Pressable>
            <Rule />
          </View>
        ))}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          haptic.tap();
          agregarSinCuenta();
        }}
        style={({ pressed }) => ({
          minHeight: 58,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            borderWidth: border,
            borderStyle: 'dashed',
            borderColor: c.line,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="plus" size={18} color={c.muted} />
        </View>
        <Label color={c.ink} style={{ fontSize: 16, fontFamily: fonts.semibold }}>
          {t('Agregar a alguien sin cuenta', 'Add someone without an account')}
        </Label>
      </Pressable>

      <View style={{ height: space.huge }} />
    </Screen>
  );
}
