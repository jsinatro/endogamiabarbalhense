// Fixtures sintéticas: o GEDCOM mestre do usuário não é incluído no repositório.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const modelSource = fs.readFileSync(path.join(__dirname, '..', 'nta', 'atlas', 'studio-model.js'), 'utf8');
const context = { AtlasSources: {}, AtlasRecords: {}, Map, Set, Math, String, Object, Array };
vm.runInNewContext(modelSource, context);
const model = vm.runInNewContext('AtlasStudioModel', context);

function cousinFixture() {
  return { graph: new Map([
    ['GDCS-81Y', ['P1', 'P2']], ['GDV6-D15', ['P3', 'P4']],
    ['P1', ['CAPITAO-REINALDO', 'AVO-2']],
    ['P3', ['CAPITAO-REINALDO', 'AVO-2']],
    ['P2', []], ['P4', []], ['CAPITAO-REINALDO', []], ['AVO-2', []]
  ]) };
}

test('identifica primos em primeiro grau pelo Capitão Reinaldo documentado', () => {
  const result = model.documentedCommonAncestors(cousinFixture(), 'GDCS-81Y', 'GDV6-D15');
  const reinaldo = result.common.find(x => x.id === 'CAPITAO-REINALDO');
  assert.ok(reinaldo);
  assert.deepEqual(Array.from(reinaldo.closest), [2, 2]);
  assert.equal(model.relationshipLabel(...reinaldo.closest), 'Primos de 1º grau');
});

test('não inventa ancestral comum entre ramos independentes', () => {
  const data = { graph: new Map([['A', ['A1']], ['B', ['B1']], ['A1', []], ['B1', []]]) };
  const result = model.documentedCommonAncestors(data, 'A', 'B');
  assert.equal(result.common.length, 0);
  assert.equal(result.incomplete, true);
});

test('dados incompletos são sinalizados, sem afirmar ausência de parentesco', () => {
  const data = { graph: new Map([['A', ['PA']], ['B', ['PB']], ['PA', []], ['PB', []]]) };
  const result = model.documentedCommonAncestors(data, 'A', 'B', 8);
  assert.equal(result.common.length, 0);
  assert.equal(result.incomplete, true);
});

test('limita a busca a oito gerações mesmo quando recebe profundidade maior', () => {
  const graph = new Map();
  graph.set('A', ['A1']); graph.set('B', ['B1']);
  let a = 'A1', b = 'B1';
  for (let i = 2; i <= 9; i++) {
    const nextA = 'A' + i, nextB = 'B' + i;
    graph.set(a, [nextA]); graph.set(b, [nextB]); a = nextA; b = nextB;
  }
  graph.set(a, ['ANCESTRAL-9']); graph.set(b, ['ANCESTRAL-9']); graph.set('ANCESTRAL-9', []);
  const result = model.documentedCommonAncestors({ graph }, 'A', 'B', 12);
  assert.equal(result.depth, 8);
  assert.equal(result.common.length, 0);
  assert.equal(result.depthLimited, true);
});

test('a descoberta está integrada à Família e à ferramenta Parentescos nos modos Atlas', () => {
  const person = fs.readFileSync(path.join(__dirname, '..', 'nta', 'atlas', 'person-ui.js'), 'utf8');
  const studio = fs.readFileSync(path.join(__dirname, '..', 'nta', 'atlas', 'studio-ui.js'), 'utf8');
  assert.match(person, /coupleKinship\(id,spouse\)/);
  assert.match(person, /documentedCommonAncestors/);
  assert.match(studio, /documentedCommonAncestors/);
  assert.match(studio, /for\(let n=2;n<=8;n\+\+\)/);
});
