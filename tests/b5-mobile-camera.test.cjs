const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'arvore.html'), 'utf8');
const match = html.match(/function initialTreeView\\(section\\)\\{[\\s\\S]*?\\n\\}/);
assert.ok(match, 'initialTreeView deve existir no Atlas');
const initialTreeViewSource = match[0];

function fixture(width, mode, hasRoot = true) {
  const viewport = {
    clientWidth: width,
    clientHeight: 300,
    dispatchEvent(event) { this.lastEvent = event; }
  };
  const root = { id: mode === 'fan' ? 'fan-center' : 'tree-root' };
  const canvas = { style: {} };
  const calls = [];
  const context = {
    treeMode: mode,
    treeZoom: 0.3,
    mapX: 12,
    mapY: 18,
    Event: class { constructor(type) { this.type = type; } }
  };
  context.fitTree = () => { calls.push('fit'); context.treeZoom = 0.3; };
  context.applyCamera = () => { calls.push('apply'); };
  context.focusTreeElement = (section, element) => {
    calls.push(['focus', element]);
    const centerX = mode === 'fan' ? 500 : 875;
    const centerY = mode === 'fan' ? 400 : 535;
    context.mapX = viewport.clientWidth / 2 - centerX;
    context.mapY = viewport.clientHeight / 2 - centerY;
  };
  const section = {
    querySelector(selector) {
      if (selector === '.tree-viewport') return viewport;
      if (selector === '.tree-canvas') return canvas;
      if (selector === '[data-fan-slot="1"]' && mode === 'fan' && hasRoot) return root;
      if (selector === '.tree-card.root' && mode !== 'fan' && hasRoot) return root;
      return null;
    }
  };
  const run = vm.runInNewContext('(' + initialTreeViewSource + ')', context);
  run(section);
  return { context, viewport, root, calls };
}

for (const mode of ['ancestors', 'descendants']) {
  test(`celular centraliza a pessoa raiz em ${mode} com zoom de 100%`, () => {
    const result = fixture(390, mode);
    assert.equal(result.context.treeZoom, 1);
    assert.equal(result.calls[0], 'apply');
    assert.equal(result.calls[1][0], 'focus');
    assert.equal(result.calls[1][1], result.root);
    assert.equal(result.context.mapX, -680);
    assert.equal(result.context.mapY, -385);
    assert.equal(result.viewport.lastEvent.type, 'camera-reset-size');
  });
}

test('celular centraliza o núcleo do leque em zoom de 100%', () => {
  const result = fixture(390, 'fan');
  assert.equal(result.context.treeZoom, 1);
  assert.equal(result.calls[1][1], result.root);
  assert.equal(result.context.mapX, -305);
  assert.equal(result.context.mapY, -250);
});

test('desktop continua usando ajuste integral da árvore', () => {
  const result = fixture(1366, 'ancestors');
  assert.deepEqual(result.calls, ['fit']);
});

test('sem pessoa raiz, usa ajuste integral como alternativa segura', () => {
  const result = fixture(390, 'ancestors', false);
  assert.ok(result.calls.includes('fit'));
  assert.ok(!result.calls.some(call => Array.isArray(call) && call[0] === 'focus'));
});

test('controles de zoom e gestos de pan continuam ligados ao viewport', () => {
  assert.match(html, /if\\(action==='minus'\\)setTreeZoom\\(section,treeZoom\\/1\\.25\\)/);
  assert.match(html, /if\\(action==='plus'\\)setTreeZoom\\(section,treeZoom\\*1\\.25\\)/);
  assert.match(html, /v\\.addEventListener\\('pointerdown'/);
  assert.match(html, /v\\.addEventListener\\('pointermove'/);
});
