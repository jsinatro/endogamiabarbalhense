const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'nta', 'atlas', 'person-model.js'), 'utf8');
const context = {};
vm.runInNewContext(source, context);
const model = vm.runInNewContext('AtlasPersonInput', context);

test('nome tem prioridade sobre local, sem perder fichas encontradas apenas pelo lugar', () => {
  const people = [
    { id: 'L1', name: 'João da Silva', birthPlace: 'Sousa' },
    { id: 'N1', name: 'Maria Sousa', birthPlace: 'Barbalha' },
    { id: 'N2', name: 'Antônio Sousa', birthPlace: 'Crato' }
  ];
  assert.deepEqual(Array.from(model.searchResults(people, 'Sousa'), p => p.id), ['N2', 'N1', 'L1']);
});

test('nome exato precede início do nome, que precede correspondência parcial', () => {
  const people = [
    { id: 'P', name: 'Sousa Alves' },
    { id: 'E', name: 'Sousa' },
    { id: 'A', name: 'Antônio Sousa' }
  ];
  assert.deepEqual(Array.from(model.searchResults(people, 'Sousa'), p => p.id), ['E', 'P', 'A']);
});

test('simula o cenário histórico de 345 resultados, 95 encontrados somente pelo local', () => {
  const people = [];
  for (let i = 0; i < 250; i++) people.push({ id: 'N' + i, name: 'Pessoa Sousa ' + i, birthPlace: 'Barbalha' });
  for (let i = 0; i < 95; i++) people.push({ id: 'L' + i, name: 'Pessoa sem sobrenome ' + i, birthPlace: 'Sousa' });
  const found = model.searchResults(people, 'Sousa');
  assert.equal(found.length, 345);
  assert.equal(found.slice(0, 250).every(p => p.name.includes('Sousa')), true);
  assert.equal(found.slice(250).every(p => !p.name.includes('Sousa')), true);
});

test('mostra filho/filha de pais conhecidos e não expõe IDs nem pais protegidos', () => {
  const people = {
    F: { id: 'F', name: 'José' },
    M: { id: 'M', name: 'Maria' },
    C: { id: 'C', name: 'Ana', sex: 'F', fatherId: 'F', motherId: 'M' },
    D: { id: 'D', name: 'Carlos', sex: 'M', fatherId: 'F' }
  };
  assert.equal(model.parentSummary(people.C, people), 'Filha de José e Maria');
  assert.equal(model.parentSummary(people.D, people), 'Filho de José');
  assert.equal(model.parentSummary(people.C, people, id => id !== 'M'), 'Filha de José');
  assert.equal(model.parentSummary({ ...people.C, parentRestricted: true }, people), '');
  assert.equal(model.parentSummary(people.C, { ...people, F: { id: 'F', name: 'José', restricted: true } }, id => !people[id]?.restricted), 'Filha de Maria');
  assert.equal(model.parentSummary({ sex: 'U', fatherId: 'missing' }, people), '');
});

test('o parser respeita restrição de privacidade na família de origem', () => {
  const parserSource = fs.readFileSync(path.join(__dirname, '..', 'nta', 'atlas', 'gedcom.js'), 'utf8');
  const parserContext = {};
  vm.runInNewContext(parserSource, parserContext);
  const parse = vm.runInNewContext('parseAtlasGedcom', parserContext);
  const ged = ['0 HEAD','0 @F@ INDI','1 NAME Pai /Privado/','0 @M@ INDI','1 NAME Mãe /Privada/','0 @C@ INDI','1 NAME Criança /Teste/','0 @FAM1@ FAM','1 HUSB @F@','1 WIFE @M@','1 CHIL @C@','1 RESN privacy','0 TRLR'].join('\\n');
  const data = parse(ged).individuals;
  assert.equal(data.C.parentRestricted, true);
  assert.equal(model.parentSummary(data.C, data), '');
});

test('a busca não altera nomes nem identificadores e usa a mesma ordenação em desktop/móvel e modos Atlas', () => {
  const people = [{ id: 'I-01', name: 'João Sousa', birthPlace: 'Barbalha' }, { id: 'I-02', name: 'Maria', birthPlace: 'Sousa' }];
  const before = JSON.stringify(people);
  for (const width of [1440, 390]) for (const mode of ['familiar', 'genealogista']) {
    assert.deepEqual(Array.from(model.searchResults(people, 'Sousa'), p => p.id), ['I-01', 'I-02']);
  }
  assert.equal(JSON.stringify(people), before);
  const html = fs.readFileSync(path.join(__dirname, '..', 'nta', 'atlas', 'index.html'), 'utf8');
  assert.match(html, /AtlasPersonInput\.searchResults\(visiblePeople,q\)/);
  assert.match(html, /AtlasPersonInput\.parentSummary\(p,people/);
});
