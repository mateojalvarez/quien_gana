// Idioma de la app: inglés si el sistema está en inglés; cualquier otro idioma
// queda en español (el de siempre). Se decide una vez al arrancar, antes de
// cargar las pantallas (lo importa primero el `index.ts` de la raíz): iOS
// reinicia la app cuando cambia el idioma, así que no hace falta escuchar cambios.

import { getLocales } from 'expo-localization';

import { setLang, type Lang } from './core';

function detectar(): Lang {
  try {
    return getLocales()[0]?.languageCode === 'en' ? 'en' : 'es';
  } catch {
    return 'es';
  }
}

setLang(detectar());

export * from './core';
