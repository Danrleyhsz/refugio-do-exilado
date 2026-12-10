// Usage: npm run test:fresh-start
// Personagem novo na praia inicial (g1_1): o nível salvo de um personagem apagado é esquecido.
import assert from 'node:assert/strict';
import { forgetsStaleCharacter } from '../renderer/src/web/background/fresh-start.ts';

assert.equal(forgetsStaleCharacter('g1_1', 22), true, 'personagem apagado nível 22 na praia inicial');
assert.equal(forgetsStaleCharacter('g1_1', 3), true, 'nível 3 já passou da praia');
assert.equal(forgetsStaleCharacter('g1_1', 2), false, 'nível 2 ainda pode ser o personagem atual na praia');
assert.equal(forgetsStaleCharacter('g1_1', 1), false, 'personagem novo nível 1');
assert.equal(forgetsStaleCharacter('g1_1', null), false, 'sem nível conhecido nada é esquecido');
assert.equal(forgetsStaleCharacter('g1_town', 22), false, 'cidade do Ato 1 não é recomeço');
assert.equal(forgetsStaleCharacter('g2_13', 22), false, 'outras áreas não esquecem o personagem');
assert.equal(forgetsStaleCharacter(null, 22), false, 'sem área não há esquecimento');

console.log('personagem novo na praia inicial: 8 testes OK');
