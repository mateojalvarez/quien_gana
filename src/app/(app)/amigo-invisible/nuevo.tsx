import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { t } from '@/i18n';
import { Icon } from '@/components/icons';
import { Notice, useOverlay } from '@/components/overlay';
import { Body, Button, Field, Label, Row, Screen, Tag, Title, Toggle } from '@/components/ui';
import { agregarParticipantes, crearSorteo, sortearYEnviar } from '@/features/amigo-invisible/api';
import { emailValido, LIMITES, validar, type Candidato } from '@/features/amigo-invisible/rules';
import { displayName } from '@/lib/auth';
import { haptic } from '@/lib/haptics';
import { uid } from '@/lib/id';
import { useAuth } from '@/providers/auth-provider';
import { contactosDelGrupo } from '@/features/grupos/api';
import { groupById, participantesDeGrupo, useGrupos } from '@/store/grupos';
import { border, fonts, palette, radius, space, touch } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** La fila del anfitrión lleva marca propia para poder sacarla con el mismo interruptor. */
type Fila = Candidato & { yo?: boolean };

export default function NuevoSorteo() {
  const { c } = useTheme();
  const overlay = useOverlay();
  const user = useAuth().session?.user ?? null;

  const activeId = useGrupos((s) => s.activeId);
  const grupos = useGrupos((s) => s.groups);
  const locals = useGrupos((s) => s.locals);
  const grupo = groupById(grupos, activeId);

  const [nombre, setNombre] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [presupuesto, setPresupuesto] = useState('');
  const [gente, setGente] = useState<Fila[]>([]);
  const [juego, setJuego] = useState(true);
  const [revela, setRevela] = useState(false);
  const [quien, setQuien] = useState('');
  const [correo, setCorreo] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [mandando, setMandando] = useState(false);

  const lleno = gente.length >= LIMITES.max;

  // El anfitrión participa por defecto: es lo que pasa casi siempre. Al
  // apagarlo, su fila se va; al prenderlo, vuelve con los datos de su cuenta.
  function participarYo(quiero: boolean) {
    setJuego(quiero);
    setAviso(null);
    setGente((g) => {
      const sinMi = g.filter((p) => !p.yo);
      if (!quiero) return sinMi;
      return [{ id: uid(), name: displayName(user), email: user?.email ?? '', yo: true }, ...sinMi];
    });
  }

  // Se arranca con el anfitrión adentro sin que tenga que tocar nada.
  const [arrancado, setArrancado] = useState(false);
  if (!arrancado && user) {
    setArrancado(true);
    participarYo(true);
  }

  function sumar() {
    const n = quien.trim();
    const m = correo.trim();
    if (!n || !m || lleno) return;
    if (!emailValido(m)) {
      setAviso(t(`"${m}" no parece un correo.`, `"${m}" doesn’t look like an email.`));
      return;
    }
    haptic.tap();
    setGente((g) => [...g, { id: uid(), name: n, email: m }]);
    setQuien('');
    setCorreo('');
    setAviso(null);
  }

  const [trayendo, setTrayendo] = useState(false);

  /**
   * Los integrantes con cuenta vienen con su correo (la RPC sólo se lo da a
   * quien es del grupo). Vos no: tu fila la maneja el interruptor de arriba.
   * Los integrantes locales no tienen mail y quedan para completar a mano.
   */
  async function traerDelGrupo() {
    if (!grupo) return;
    haptic.tap();
    setTrayendo(true);
    let contactos: Awaited<ReturnType<typeof contactosDelGrupo>> = {};
    try {
      contactos = await contactosDelGrupo(grupo.id);
    } catch {
      setAviso(t('No se pudieron traer los correos del grupo: completalos a mano.', 'Couldn’t get the group’s emails: fill them in by hand.'));
    } finally {
      setTrayendo(false);
    }
    const nuevos = participantesDeGrupo(grupo, locals[grupo.id] ?? [], user?.id, uid)
      .filter((p) => !(p.ref?.tipo === 'cuenta' && p.ref.userId === user?.id))
      .map((p) => {
        const contacto = p.ref?.tipo === 'cuenta' ? contactos[p.ref.userId] : undefined;
        return { id: uid(), name: p.name, email: contacto?.email ?? '' };
      });
    setGente((g) => {
      const mails = new Set(g.map((p) => p.email.trim().toLowerCase()).filter(Boolean));
      const nombres = new Set(g.map((p) => p.name.trim().toLowerCase()));
      if (user?.email) mails.add(user.email.toLowerCase());
      const sumar = nuevos.filter((p) =>
        p.email ? !mails.has(p.email.toLowerCase()) : !nombres.has(p.name.trim().toLowerCase()),
      );
      return [...g, ...sumar].slice(0, LIMITES.max);
    });
  }

  const listo = validar(gente);

  async function sortear() {
    if (!nombre.trim()) {
      setAviso(t('Ponele un nombre al sorteo.', 'Give the draw a name.'));
      return;
    }
    if (!listo.ok) {
      setAviso(listo.detalle);
      return;
    }

    const ok = await overlay.confirm({
      title: t(`¿Sortear y mandar ${gente.length} correos?`, `Draw and send ${gente.length} emails?`),
      message: revela
        ? t(
            'Después de esto no se puede deshacer ni cambiar la lista. Vas a poder ver el reparto entero, y a cada uno le va a decir en su correo que vos podés verlo.',
            'After this you can’t undo it or change the list. You’ll be able to see every match, and each email will tell its reader that you can.',
          )
        : t(
            'Después de esto no se puede deshacer ni cambiar la lista. Ni vos vas a poder ver a quién le tocó cada uno, y tampoco se puede cambiar de opinión más tarde.',
            'After this you can’t undo it or change the list. Not even you will see who got whom, and you can’t change your mind later.',
          ),
      confirmLabel: t('Sortear y enviar', 'Draw and send'),
    });
    if (!ok) return;

    setMandando(true);
    setAviso(null);
    try {
      const id = await crearSorteo({
        name: nombre,
        message: mensaje,
        budget: presupuesto,
        revelaAlAnfitrion: revela,
      });
      await agregarParticipantes(id, gente, user?.id);
      const r = await sortearYEnviar(id);
      haptic.success();
      // Se reemplaza en vez de apilar: volver atrás a un formulario ya enviado
      // es la forma más fácil de sortear dos veces sin querer.
      router.replace(`/amigo-invisible/${id}`);
      if (r.fallidos.length > 0) {
        await overlay.notice({
          title: t(`Salieron ${r.enviados} de ${gente.length}`, `${r.enviados} of ${gente.length} sent`),
          message: t('Los que fallaron quedan marcados en la lista y se pueden reenviar de a uno.', 'The failed ones are marked in the list and can be resent one by one.'),
        });
      }
    } catch (e) {
      haptic.warning();
      setAviso(String((e as Error)?.message ?? e));
    } finally {
      setMandando(false);
    }
  }

  const puedeAgregar = !!quien.trim() && !!correo.trim() && !lleno;

  return (
    <Screen
      title={t('Nuevo sorteo', 'New draw')}
      meta={t('Amigo invisible', 'Secret Santa')}
      footer={
        <Button
          label={t('Sortear y enviar', 'Draw and send')}
          trailingIcon="arrowRight"
          loading={mandando}
          disabled={!listo.ok || !nombre.trim() || mandando}
          meta={gente.length < LIMITES.min ? t(`Mínimo ${LIMITES.min}`, `At least ${LIMITES.min}`) : undefined}
          onPress={sortear}
        />
      }
    >
      <Field
        label={t('Nombre del sorteo', 'Draw name')}
        value={nombre}
        onChangeText={setNombre}
        placeholder={t('Navidad en casa', 'Christmas at home')}
        maxLength={60}
        style={{ marginTop: space.xl }}
      />

      <Field
        label={t('Presupuesto (opcional)', 'Budget (optional)')}
        value={presupuesto}
        onChangeText={setPresupuesto}
        placeholder={t('hasta $20.000', 'up to $30')}
        maxLength={40}
        style={{ marginTop: space.lg }}
      />

      <Field
        label={t('Mensaje para todos (opcional)', 'Message for everyone (optional)')}
        value={mensaje}
        onChangeText={setMensaje}
        placeholder={t('Nos juntamos el 24 a las 21 en casa de Ana.', 'We meet on the 24th at 9pm at Ana’s.')}
        multiline
        maxLength={500}
        style={{ marginTop: space.lg }}
      />

      {/* Las dos decisiones que no se pueden cambiar después */}
      <Row style={{ marginTop: space.xxl, justifyContent: 'space-between', minHeight: touch + 12, gap: space.lg }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Title style={{ fontSize: 16 }}>{t('Participo yo', 'I’m taking part')}</Title>
          <Label color={c.muted} style={{ fontFamily: fonts.medium }}>
            {juego
                ? t('Entrás en el sorteo y te llega tu correo como a todos.', 'You’re in the draw and get your email like everyone else.')
                : t('Organizás pero no te toca nadie.', 'You organize but don’t get anyone.')}
          </Label>
        </View>
        <Toggle value={juego} onChange={participarYo} label={t('Participo yo', 'I’m taking part')} />
      </Row>

      <Row style={{ marginTop: space.lg, justifyContent: 'space-between', minHeight: touch + 12, gap: space.lg }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Title style={{ fontSize: 16 }}>{t('Puedo ver el reparto', 'I can see the matches')}</Title>
          <Label color={c.muted} style={{ fontFamily: fonts.medium }}>
            {revela
              ? t('Vas a ver quién le regala a quién. A cada uno se lo va a decir su correo.', 'You’ll see who gives to whom. Each email will say so.')
              : t('Nadie ve el reparto, vos tampoco.', 'Nobody sees the matches, not even you.')}
          </Label>
        </View>
        <Toggle value={revela} onChange={(v) => { setRevela(v); setAviso(null); }} label={t('Puedo ver el reparto', 'I can see the matches')} />
      </Row>

      <Body color={c.muted} style={{ marginTop: space.sm, fontSize: 14 }}>
        {t(
          'Esto se elige una sola vez: una vez sorteado no se puede cambiar, porque el correo de cada participante ' +
            'ya le dijo cuál de los dos era.',
          'You choose this once: after the draw it can’t change, because each participant’s email already told them which it was.',
        )}
      </Body>

      {juego && revela ? (
        <Body color={c.muted} style={{ marginTop: space.md, fontSize: 14 }}>
          {t(
            'Ojo: si participás y además mirás el reparto, te vas a enterar de quién te regala a vos.',
            'Heads up: if you take part and also look at the matches, you’ll find out who’s giving to you.',
          )}
        </Body>
      ) : null}

      {/* Participantes */}
      <Row style={{ marginTop: space.xxl, justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Title style={{ fontSize: 20 }}>{t('Participantes', 'Participants')}</Title>
        <Label style={{ fontVariant: ['tabular-nums'] }}>{gente.length}</Label>
      </Row>

      <Row style={{ marginTop: space.md, gap: space.sm }}>
        <View style={{ flex: 1, gap: space.sm }}>
          <View
            style={{
              minHeight: 50,
              borderRadius: radius.field,
              borderWidth: border,
              borderColor: c.lineStrong,
              paddingHorizontal: space.lg,
              justifyContent: 'center',
            }}
          >
            <TextInput
              value={quien}
              onChangeText={setQuien}
              placeholder={t('Nombre', 'Name')}
              placeholderTextColor={c.hint}
              accessibilityLabel={t('Nombre del participante', 'Participant name')}
              autoCapitalize="words"
              maxLength={40}
              style={{ fontFamily: fonts.medium, fontSize: 16, color: c.ink, paddingVertical: space.md }}
            />
          </View>
          <View
            style={{
              minHeight: 50,
              borderRadius: radius.field,
              borderWidth: border,
              borderColor: c.lineStrong,
              paddingHorizontal: space.lg,
              justifyContent: 'center',
            }}
          >
            <TextInput
              value={correo}
              onChangeText={setCorreo}
              onSubmitEditing={sumar}
              placeholder={t('Correo', 'Email')}
              placeholderTextColor={c.hint}
              accessibilityLabel={t('Correo del participante', 'Participant email')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              // Cargar diez pares nombre/correo seguidos es el caso normal.
              submitBehavior="submit"
              maxLength={254}
              style={{ fontFamily: fonts.medium, fontSize: 16, color: c.ink, paddingVertical: space.md }}
            />
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Agregar participante', 'Add participant')}
          accessibilityState={{ disabled: !puedeAgregar }}
          disabled={!puedeAgregar}
          onPress={sumar}
          style={({ pressed }) => ({
            width: 54,
            height: 54,
            borderRadius: 27,
            backgroundColor: c.inverseBg,
            alignItems: 'center',
            justifyContent: 'center',
            alignSelf: 'center',
            opacity: !puedeAgregar ? 0.35 : pressed ? 0.78 : 1,
          })}
        >
          <Icon name="plus" size={20} color={c.inverseInk} strokeWidth={2.4} />
        </Pressable>
      </Row>

      {grupo && grupo.members.length + (locals[grupo.id]?.length ?? 0) > 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(`Traer los integrantes de ${grupo.name}`, `Bring in the members of ${grupo.name}`)}
          onPress={traerDelGrupo}
          disabled={trayendo}
          style={({ pressed }) => ({ marginTop: space.md, alignSelf: 'flex-start', opacity: pressed || trayendo ? 0.6 : 1 })}
        >
          <Row style={{ gap: 6 }}>
            <Icon name="users" size={16} color={c.ink} />
            <Label color={c.ink} style={{ textDecorationLine: 'underline' }}>
              {t(`Traer los de ${grupo.name}`, `Bring in ${grupo.name}`)}
            </Label>
          </Row>
        </Pressable>
      ) : null}

      {gente.length === 0 ? (
        <Body color={c.muted} style={{ marginTop: space.lg }}>
          {t(
            'Cada uno recibe un correo con el nombre de la persona a la que le regala. Nadie más ve ese nombre.',
            'Each one gets an email with the name of the person they’re giving to. Nobody else sees that name.',
          )}
        </Body>
      ) : (
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          {gente.map((p) => {
            const falta = !emailValido(p.email);
            return (
              <Row key={p.id} style={{ gap: space.md, minHeight: 44 }}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Row style={{ gap: space.sm }}>
                    <Label color={c.ink} style={{ fontSize: 15 }} numberOfLines={1}>
                      {p.name}
                    </Label>
                    {p.yo ? <Tag label={t('Vos', 'You')} bg={palette.salvia} color={c.ink} /> : null}
                  </Row>
                  <Label color={falta ? c.bad : c.muted} style={{ fontSize: 13 }} numberOfLines={1}>
                    {p.email || t('Falta el correo', 'Email missing')}
                  </Label>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(`Poner el correo de ${p.name}`, `Set ${p.name}’s email`)}
                  hitSlop={6}
                  onPress={async () => {
                    const nuevo = await overlay.prompt({
                      title: t(`Correo de ${p.name}`, `${p.name}’s email`),
                      placeholder: t('alguien@ejemplo.com', 'someone@example.com'),
                      initial: p.email,
                    });
                    if (nuevo !== null) {
                      setGente((g) => g.map((x) => (x.id === p.id ? { ...x, email: nuevo.trim() } : x)));
                      setAviso(null);
                    }
                  }}
                  style={({ pressed }) => ({ paddingHorizontal: space.sm, opacity: pressed ? 0.5 : 1 })}
                >
                  <Icon name="sliders" size={18} color={c.muted} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(`Quitar a ${p.name}`, `Remove ${p.name}`)}
                  hitSlop={6}
                  onPress={() => {
                    haptic.light();
                    // Sacarse a uno mismo de la lista es apagar el interruptor:
                    // si no, quedaría prendido mostrando algo que no es.
                    if (p.yo) participarYo(false);
                    else setGente((g) => g.filter((x) => x.id !== p.id));
                    setAviso(null);
                  }}
                  style={({ pressed }) => ({
                    width: 36,
                    height: 36,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.5 : 1,
                  })}
                >
                  <Icon name="close" size={16} color={c.muted} strokeWidth={2.4} />
                </Pressable>
              </Row>
            );
          })}
        </View>
      )}

      {gente.length >= LIMITES.min && gente.length < LIMITES.comodo ? (
        <Body color={c.muted} style={{ marginTop: space.lg, fontSize: 14 }}>
          {t(
            `Con ${gente.length} el secreto se adivina bastante: sabiendo a quién le tocó uno, el resto se deduce ` +
              `casi solo. De ${LIMITES.comodo} para arriba se pone interesante.`,
            `With ${gente.length} the secret is easy to guess: knowing one match, the rest almost follows. ` +
              `From ${LIMITES.comodo} up it gets interesting.`,
          )}
        </Body>
      ) : null}

      {aviso ? (
        <View style={{ marginTop: space.lg }}>
          <Notice text={aviso} tone="bad" />
        </View>
      ) : null}
    </Screen>
  );
}
