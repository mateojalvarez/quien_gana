// Layout para pantallas anchas (iPad, ventanas grandes). En teléfono nada de
// esto cambia: el ancho nunca llega a los topes, así que todo se ve igual.

import { createElement, type ReactNode } from 'react';
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';

/** Ancho máximo de la columna de contenido. */
export const CONTENT_MAX = 600;
/** Ancho máximo de hojas y avisos que suben desde abajo. */
export const SHEET_MAX = 520;
/** Ancho máximo de la barra de pestañas. */
export const TAB_BAR_MAX = 420;
/** Desde este ancho la ventana se trata como "ancha" (iPad, no teléfono). */
export const WIDE_MIN = 700;

/** Estilo de una columna centrada con tope de ancho. */
export const columnStyle = (max: number = CONTENT_MAX): ViewStyle => ({
  width: '100%',
  maxWidth: max,
  alignSelf: 'center',
});

export function useLayout() {
  const { width, height } = useWindowDimensions();
  return { width, height, wide: width >= WIDE_MIN };
}

/** Columna centrada: en teléfono ocupa todo el ancho, en iPad queda en el medio. */
export function Column({
  children,
  max = CONTENT_MAX,
  style,
}: {
  children?: ReactNode;
  max?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return createElement(View, { style: [columnStyle(max), style] }, children);
}

/**
 * Forma de las hojas que suben desde abajo. En teléfono: pegadas al borde, con
 * el safe area adentro (como siempre). En iPad: tarjeta centrada y flotante.
 * `bottomPad` es lo que hay que sumar al padding de abajo de la hoja.
 */
export function useSheetFrame(insetBottom: number, cornerRadius: number, gap: number) {
  const { wide } = useLayout();
  if (!wide) {
    return { frame: {} as ViewStyle, bottomPad: insetBottom };
  }
  const frame: ViewStyle = {
    width: '100%',
    maxWidth: SHEET_MAX,
    alignSelf: 'center',
    borderBottomLeftRadius: cornerRadius,
    borderBottomRightRadius: cornerRadius,
    marginBottom: insetBottom + gap,
  };
  return { frame, bottomPad: 0 };
}
