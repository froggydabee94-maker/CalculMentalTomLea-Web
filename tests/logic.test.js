const assert = require('assert');
const L = require('../logic.js');

function cfg(overrides) {
  return Object.assign({
    profileId: 'p1', operation: 'ADD', level: 'MEDIUM',
    tables: [], count: 10, mode: 'CLASSIC'
  }, overrides || {});
}

// 10 questions uniques
let qs = L.generate(cfg(), 42);
assert.strictEqual(qs.length, 10);
assert.strictEqual(new Set(qs.map(q => q.operation + '|' + q.a + '|' + q.b + '|' + q.missing)).size, 10);

// Additions dans les plages
assert.ok(qs.every(q => q.result === q.a + q.b && q.answer === q.result));

// Soustractions jamais négatives, à tous les niveaux
for (const level of L.LEVELS) {
  const subs = L.generate(cfg({ operation: 'SUB', level }), 7);
  assert.ok(subs.every(q => q.result >= 1 && q.a > q.b), 'sub ' + level);
}

// Multiplications : seule la table cochée
const muls = L.generate(cfg({ operation: 'MUL', tables: [7] }), 99);
assert.ok(muls.every(q => q.targetTable === 7 && (q.a === 7 || q.b === 7) && q.result === q.a * q.b));

// Questions à trou cohérentes
const holes = L.generate(cfg({ operation: 'MIXED', tables: [2, 3, 4, 5, 10], mode: 'HOLE', count: 20 }), 123);
assert.ok(holes.every(q => q.missing !== 'NONE'));
assert.ok(holes.every(q => (q.missing === 'FIRST' ? q.a : q.b) === q.answer));

// Mode mélangé : classiques et à trou présents
const mixed = L.generate(cfg({ count: 20, mode: 'MIXED_MODE' }), 5);
assert.ok(mixed.some(q => q.missing === 'NONE'));
assert.ok(mixed.some(q => q.missing !== 'NONE'));

// Étoiles
assert.strictEqual(L.starsFor(cfg({ operation: 'ADD', level: 'EASY' }), 20000, 0), 3);
assert.strictEqual(L.starsFor(cfg({ operation: 'ADD', level: 'EASY' }), 120000, 5), 1);

// Indices non vides pour chaque opération
for (const op of ['ADD', 'SUB', 'MUL']) {
  const q = L.generate(cfg({ operation: op, tables: [3] }), 11)[0];
  assert.ok(L.hintFor(q).length > 0, 'hint ' + op);
  assert.ok(L.questionText(q).length > 0);
  assert.ok(L.classicText(q).includes('= ' + q.result));
}

// Format du chrono
assert.strictEqual(L.formatTime(65000, true), '1:05.0');
assert.strictEqual(L.formatTime(5400, true), '5.4 s');

console.log('LOGIC TESTS OK (7 groupes)');
