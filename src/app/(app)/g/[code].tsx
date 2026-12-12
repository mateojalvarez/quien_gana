// Pantalla de unirse. Llega por el enlace universal https://quien-gana.app/g/<code>
// o por el esquema quiengana://g/<code>.

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { plural, t } from '@/i18n';
import { Clay } from '@/components/clay';
import { Body, Button, Card, Display, Label, Row, Screen, Spinner, Title } from '@/components/ui';
import { joinByCode, previewInvite } from '@/features/grupos/api';
import { codeFromInput, type InvitePreview } from '@/features/grupos/types';
import { useRefreshGrupos, useSetActiveGroup } from '@/features/grupos/use-grupos';
import { haptic } from '@/lib/haptics';
import { useAuth } from '@/providers/auth-provider';
import { onPlayerColor, palette, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/**
 * La RPC `preview_group_invite` devuelve vacío tanto si el código no existe
 * como si la invitación venció, así que un solo texto tiene que cubrir los dos
 * casos sin mentir en ninguno.
 */
const NO_ENCONTRADO = {
  titulo: t('No se pudo encontrar el grupo', 'Couldn’t find the group'),
  detalle: t(
    'El código puede estar mal copiado, o la invitación puede haber vencido: duran 7 días. Pedile al grupo que te mande una nueva.',
    'The code may be miscopied, or the invite may have expired: they last 7 days. Ask the group for a new one.',
  ),
};

type Estado =
  | { paso: 'cargando' }
  | { paso: 'lista'; preview: InvitePreview }
  | { paso: 'uniendo' }
  | { paso: 'error'; titulo: string; detalle: string; accion?: 'perfil' };

export default function Unirse() {
  const { code: raw } = useLocalSearchParams<{ code: string }>();
  const { c } = useTheme();
  const { session } = useAuth();
  const refresh = useRefreshGrupos();
  const setActive = useSetActiveGroup();
  const code = codeFromInput(raw ?? '');
  const esInvitado = !!session?.user.is_anonymous;

  const [estado, setEstado] = useState<Estado>(() =>
    code
      ? { paso: 'cargando' }
      : {
          paso: 'error',
          titulo: t('No se pudo encontrar el grupo', 'Couldn’t find the group'),
          detalle: t('Ese enlace no tiene un código de invitación. Fijate de haberlo copiado entero.', 'That link has no invite code. Make sure you copied all of it.'),
        },
  );

  useEffect(() => {
    if (!code) return;
    let vivo = true;
    previewInvite(code)
      .then((p) => {
        if (!vivo) return;
        setEstado(
          p
            ? { paso: 'lista', preview: p }
            : {
                paso: 'error',
                titulo: NO_ENCONTRADO.titulo,
                detalle: NO_ENCONTRADO.detalle,
              },
        );
      })
      .catch(() => {
        if (vivo)
          setEstado({ paso: 'error', titulo: t('No se pudo abrir', 'Couldn’t open it'), detalle: t('Revisá la conexión y probá de nuevo.', 'Check your connection and try again.') });
      });
    return () => {
      vivo = false;
    };
  }, [code]);

  async function unirse() {
    if (!code) return;
    setEstado({ paso: 'uniendo' });
    const r = await joinByCode(code);
    if ('error' in r) {
      const textos: Record<typeof r.error, { titulo: string; detalle: string; accion?: 'perfil' }> = {
        necesita_cuenta: {
          titulo: t('Primero vinculá una cuenta', 'Link an account first'),
          detalle: t(
            'Como invitado todo vive sólo en este teléfono. Vinculá Apple o Google desde Perfil y volvé a abrir el enlace.',
            'As a guest everything lives only on this device. Link Apple or Google from Profile and open the link again.',
          ),
          accion: 'perfil',
        },
        invitacion_invalida: NO_ENCONTRADO,
        desconocido: { titulo: t('No se pudo entrar', 'Couldn’t join'), detalle: t('Revisá la conexión y probá de nuevo.', 'Check your connection and try again.') },
      };
      setEstado({ paso: 'error', ...textos[r.error] });
      return;
    }
    haptic.success();
    await refresh();
    setActive(r.groupId);
    router.replace(`/grupos/${r.groupId}`);
  }

  return (
    <Screen title={t('Invitación', 'Invitation')} back>
      {estado.paso === 'cargando' ? (
        <Row style={{ marginTop: space.huge, justifyContent: 'center' }}>
          <Spinner color={c.muted} />
        </Row>
      ) : estado.paso === 'error' ? (
        <View style={{ marginTop: space.xl, alignItems: 'center', gap: space.lg }}>
          <Clay name="asteriscoTomate" size={120} />
          <Title style={{ fontSize: 22, textAlign: 'center' }}>{estado.titulo}</Title>
          <Body color={c.muted} style={{ textAlign: 'center' }}>
            {estado.detalle}
          </Body>
          <Button
            label={estado.accion === 'perfil' ? t('Ir a Perfil', 'Go to Profile') : t('Volver al inicio', 'Back to home')}
            style={{ marginTop: space.sm }}
            onPress={() => router.replace(estado.accion === 'perfil' ? '/perfil' : '/')}
          />
        </View>
      ) : (
        <>
          <Card color={palette.mostaza} style={{ marginTop: space.lg, paddingRight: 90 }}>
            <Clay name="composicion" size={72} style={{ position: 'absolute', right: space.md, top: space.md }} />
            <View style={{ padding: space.xl, gap: 2 }}>
              <Label color={onPlayerColor}>
                {estado.paso === 'lista' && estado.preview.inviter
                  ? t(`${estado.preview.inviter} te invitó a`, `${estado.preview.inviter} invited you to`)
                  : t('Te invitaron a', 'You’re invited to')}
              </Label>
              <Display style={{ fontSize: 30, lineHeight: 36 }} color={onPlayerColor} numberOfLines={2}>
                {estado.paso === 'lista' ? estado.preview.groupName : ''}
              </Display>
              <Label color={onPlayerColor} style={{ marginTop: 2 }}>
                {estado.paso === 'lista'
                  ? `${estado.preview.members} ${plural(estado.preview.members, ['integrante', 'integrantes'], ['member', 'members'])}`
                  : ''}
              </Label>
            </View>
          </Card>

          <Body color={c.muted} style={{ marginTop: space.xl }}>
            {t(
              'Al entrar, los integrantes del grupo aparecen cargados cada vez que empezás una partida.',
              'Once you join, the group’s members are loaded every time you start a game.',
            )}
          </Body>

          {esInvitado ? (
            <Body color={c.bad} style={{ marginTop: space.md, fontSize: 14 }}>
              {t(
              'Estás como invitado. Vinculá una cuenta desde Perfil para poder entrar a un grupo.',
              'You’re a guest. Link an account from Profile to join a group.',
            )}
            </Body>
          ) : null}

          <Button
            label={t('Entrar al grupo', 'Join the group')}
            style={{ marginTop: space.xl }}
            loading={estado.paso === 'uniendo'}
            onPress={unirse}
          />
          <Button label={t('Ahora no', 'Not now')} variant="ghost" style={{ marginTop: space.xs }} onPress={() => router.replace('/')} />
        </>
      )}
    </Screen>
  );
}
