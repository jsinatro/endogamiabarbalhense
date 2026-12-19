const test = require('node:test');
const assert = require('node:assert/strict');
const Dates = require('../genealogy-dates.js');

test('ABT year is displayed as circa, not as an exact year', () => {
  assert.equal(Dates.formatQualifiedDate('ABT 1802'), 'c. 1802');
  assert.equal(Dates.forEvent({ birthYear: null, birthDate: 'ABT 1802' }, 'birth'), 'c. 1802');
});

test('BEF and AFT preserve the directional qualifier', () => {
  assert.equal(Dates.formatQualifiedDate('BEF 1881'), 'antes de 1881');
  assert.equal(Dates.formatQualifiedDate('AFT 1922'), 'depois de 1922');
});

test('full approximate dates retain the qualifier and localized month', () => {
  assert.equal(Dates.formatQualifiedDate('ABT 14 JUL 1981'), 'c. 14 de julho de 1981');
  assert.equal(Dates.formatQualifiedDate('AFT MAY 1910'), 'depois de maio de 1910');
});

test('a populated birthYear/deathYear takes precedence without mutation', () => {
  const person = { birthYear: 1802, birthDate: 'ABT 1802', deathYear: null, deathDate: 'BEF 1881' };
  const before = structuredClone(person);
  assert.equal(Dates.forEvent(person, 'birth'), '1802');
  assert.equal(Dates.forEvent(person, 'death'), 'antes de 1881');
  assert.deepEqual(person, before);
});

test('unqualified ranges and unrelated GEDCOM qualifiers are not converted', () => {
  assert.equal(Dates.formatQualifiedDate('BET 1952 AND 1962'), '');
  assert.equal(Dates.formatQualifiedDate('de 1713 a 1714'), '');
  assert.equal(Dates.formatQualifiedDate('ABT'), '');
});

test('date line uses honest labels and unknown placeholders', () => {
  assert.equal(Dates.line({ birthYear: null, birthDate: 'ABT 1802', deathYear: null, deathDate: 'BEF 1881' }), 'c. 1802 — antes de 1881');
  assert.equal(Dates.line({ birthYear: 1802, deathYear: null, deathDate: 'AFT 1881' }), '1802 — depois de 1881');
  assert.equal(Dates.line({ birthYear: null, deathYear: null }), '? — ?');
});
