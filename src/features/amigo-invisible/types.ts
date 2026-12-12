export type EstadoSorteo = 'draft' | 'drawing' | 'drawn' | 'error';
import { getLang, t } from '@/i18n';

export type Sorteo = {
  id: string;
  name: string;
  message: string;
  eventDate: string | null;
  budget: string | null;
  status: EstadoSorteo;
  /**
   * Sorteo a la vista: el anfitrión puede pedir el reparto. Se decide al
   * crearlo y no se puede cambiar después — el correo que ya recibieron los
   * participantes dice cuál de los dos modos es.
   */
  revelaAlAnfitrion: boolean;
  drawnAt: string | null;
  createdAt: string;
  /** Cuántos participantes tiene. Lo trae el listado. */
  cuantos: number;
};

export type Participante = {
  id: string;
  name: string;
  email: string;
  /** La fila del propio anfitrión, cuando decidió participar. */
  esElAnfitrion: boolean;
  sentAt: string | null;
  sendError: string | null;
  attempts: number;
  openedAt: string | null;
  opens: number;
  openedUnreliable: boolean;
  /** Tocó el botón "ya me llegó" del correo. Esto sí es un acuse de recibo. */
  receivedAt: string | null;
};

/**
 * Sólo hay un estado que es una afirmación: `confirmado`, cuando la persona
 * tocó el botón del correo. La apertura es una señal ruidosa, no un acuse de
 * recibo, y por eso tiene estados propios: ver el comentario largo en
 * supabase/functions/amigo-invisible-pixel/index.ts.
 */
export type EstadoMail =
  | 'sin-enviar'
  | 'fallo'
  | 'enviado'
  | 'abierto-dudoso'
  | 'abierto'
  | 'confirmado';

export function estadoMail(p: Participante): EstadoMail {
  if (!p.sentAt) return p.sendError ? 'fallo' : 'sin-enviar';
  // La confirmación le gana a todo lo demás: si la persona avisó que le llegó,
  // ya no importa qué dijo el pixel.
  if (p.receivedAt) return 'confirmado';
  if (!p.openedAt) return 'enviado';
  return p.openedUnreliable ? 'abierto-dudoso' : 'abierto';
}

/** El texto que se le muestra al anfitrión. Nunca dice "lo leyó". */
export const ETIQUETA: Record<EstadoMail, string> = {
  'sin-enviar': t('Sin enviar', 'Not sent'),
  fallo: t('No salió', 'Failed'),
  enviado: t('Enviado', 'Sent'),
  'abierto-dudoso': t('Señal automática', 'Automatic signal'),
  abierto: t('Señal de apertura', 'Opened signal'),
  confirmado: t('Le llegó', 'Received'),
};

export const EXPLICACION: Record<EstadoMail, string> = {
  'sin-enviar': t('Todavía no se mandó.', 'Not sent yet.'),
  fallo: t('No se pudo entregar. Revisá la dirección y reenviá.', 'It couldn’t be delivered. Check the address and resend.'),
  enviado: t('Puede que ya lo haya leído: muchos programas de correo ocultan esta señal.', 'They may have read it already: many email apps hide this signal.'),
  'abierto-dudoso': t('El correo se abrió solo, probablemente una precarga del teléfono y no la persona.', 'The email opened by itself, probably a phone preload rather than the person.'),
  abierto: t('El correo se abrió. Es una señal, no una confirmación.', 'The email was opened. It’s a signal, not a confirmation.'),
  confirmado: t('Avisó desde el correo que le llegó. Es la única confirmación de verdad.', 'They confirmed from the email that it arrived. That’s the only real confirmation.'),
};

export type Match = { de: string; para: string };

export const fechaCorta = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  // En inglés va mes/día, como lo lee cualquiera en EE. UU.
  return `${getLang() === 'en' ? `${mes}/${dia}` : `${dia}/${mes}`} ${String(
    d.getHours(),
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
