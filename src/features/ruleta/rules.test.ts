// Pruebas de la ruleta. Node 25 ejecuta TypeScript directo:  npm test
//
// Lo que se prueba acá no es decorado: el giro lo decide la física, así que
// hay que asegurar que la rueda nunca frene con una clavija debajo de la aguja
// (no se sabría qué salió), que dure lo que tiene que durar y que ningún premio
// salga más que otro.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizar, premioEnAguja, sectores, simularGiro } from './rules.ts';

/** Generador reproducible: las pruebas no pueden depender de Math.random. */
function rnd(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('sectores', () => {
  it('cubre los 360 grados sin huecos ni solapes', () => {
    for (const total of [2, 3, 5, 7, 12, 20]) {
      const s = sectores(total);
      assert.equal(s.length, total);
      assert.equal(s[0].desde, 0);
      assert.ok(Math.abs(s[total - 1].hasta - 360) < 1e-9, 'no cierra en 360');
      for (let i = 1; i < total; i++) {
        assert.ok(Math.abs(s[i].desde - s[i - 1].hasta) < 1e-9, `hueco en el sector ${i}`);
      }
    }
  });
});

describe('simularGiro', () => {
  it('dura unos segundos, da varias vueltas y nunca termina antes de donde arrancó', () => {
    const r = rnd(7);
    for (const total of [2, 6, 12, 20]) {
      for (let i = 0; i < 40; i++) {
        const desde = i * 97;
        const g = simularGiro(total, desde, r);
        const segundos = g.recorrido.angulos.length / g.recorrido.fps;
        assert.ok(segundos > 3 && segundos < 10, `total ${total}: duró ${segundos.toFixed(1)} s`);
        assert.ok(g.final - desde >= 2.5 * 360, `total ${total}: dio ${((g.final - desde) / 360).toFixed(1)} vueltas`);
        assert.equal(g.recorrido.angulos[0], desde);
        assert.equal(g.recorrido.angulos.at(-1), g.final);
      }
    }
  });

  it('nunca frena con una clavija debajo de la aguja', () => {
    const r = rnd(2024);
    for (const total of [2, 3, 6, 10, 20]) {
      const paso = 360 / total;
      for (let i = 0; i < 150; i++) {
        const g = simularGiro(total, 0, r);
        const dentro = normalizar(-g.final) % paso;
        assert.ok(Math.min(dentro, paso - dentro) > 1.5, `total ${total}: frenó a ${dentro.toFixed(2)}° de una clavija`);
      }
    }
  });

  it('cada clavija que pasa es un golpe, en orden', () => {
    const r = rnd(11);
    for (const total of [4, 12]) {
      const g = simularGiro(total, 0, r);
      const clavijas = Math.floor(g.final / (360 / total));
      assert.ok(Math.abs(g.golpes.length - clavijas) <= 4, `${g.golpes.length} golpes para ${clavijas} clavijas`);
      for (let i = 1; i < g.golpes.length; i++) assert.ok(g.golpes[i] >= g.golpes[i - 1]);
    }
  });

  it('el puntero se mueve con los golpes y vuelve a su lugar', () => {
    const g = simularGiro(6, 0, rnd(3));
    assert.ok(Math.max(...g.recorrido.puntero) > 1, 'el puntero no se movió');
    assert.ok(Math.abs(g.recorrido.puntero.at(-1)!) < 0.5, 'el puntero quedó torcido');
  });

  it('reparte parejo: ningún premio sale mucho más que otro', () => {
    const r = rnd(99);
    const total = 6;
    const veces = new Array(total).fill(0);
    let angulo = 0;
    for (let i = 0; i < 2000; i++) {
      const g = simularGiro(total, angulo, r);
      veces[premioEnAguja(g.final, total)]++;
      angulo = g.final;
    }
    for (const v of veces) assert.ok(v / 2000 > 0.12 && v / 2000 < 0.21, `reparto: ${veces.join(', ')}`);
  });
});

describe('premioEnAguja', () => {
  it('lee el gajo que está arriba', () => {
    assert.equal(premioEnAguja(0.1, 4), 3);
    assert.equal(premioEnAguja(-10, 4), 0);
    assert.equal(premioEnAguja(-100, 4), 1);
    assert.equal(premioEnAguja(360 * 5 - 10, 4), 0);
  });
});
