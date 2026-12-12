// Núcleo del idioma, sin dependencias nativas: lo usan también las reglas de
// cada juego, que se prueban con Node. El idioma real lo fija `./index.ts` al
// arrancar la app (ver el `index.ts` de la raíz); en los tests queda en español.
//
// Los textos van de a pares en el mismo lugar donde se usan: `t('Volver', 'Back')`.
// Así ninguna traducción queda colgada de una clave que nadie usa, y el español
// sigue leyéndose en el código como antes.

export type Lang = 'es' | 'en';

let actual: Lang = 'es';

export function setLang(l: Lang) {
  actual = l;
}

export function getLang(): Lang {
  return actual;
}

/** Elige el texto según el idioma de la app. */
export function t(es: string, en: string): string {
  return actual === 'en' ? en : es;
}

/** Singular o plural según `n`, en el idioma de la app. */
export function plural(n: number, es: [one: string, other: string], en: [one: string, other: string]): string {
  const par = actual === 'en' ? en : es;
  return n === 1 ? par[0] : par[1];
}

/** Locale para fechas y números (`toLocaleDateString`, `Intl`). */
export function dateLocale(): string {
  return actual === 'en' ? 'en-US' : 'es-AR';
}
