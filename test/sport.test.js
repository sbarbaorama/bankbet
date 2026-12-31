import './aiuto.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/store.js';

const con = (settings) => store.merge({ settings }, { settings: {} }).settings.sports;

test('Il ping pong entra una volta sola negli sport già salvati', () => {
  assert.deepEqual(con({ sports: ['Calcio', 'Tennis'], updatedAt: 1 }), ['Calcio', 'Tennis', 'Ping pong']);
  assert.deepEqual(con({ sports: ['Calcio', 'Ping Pong'], updatedAt: 1 }), ['Calcio', 'Ping Pong']);
  assert.deepEqual(con({ sports: ['Calcio'], sportAggiunti: 1, updatedAt: 1 }), ['Calcio']); // tolto dalle Impostazioni
});
