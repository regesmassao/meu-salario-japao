'use strict';
/* V6.7.11: ícone escuro papel claro (aprovado 2026-12-31).
   Fundo #090E1C, isotipo #FFF8EC, faísca cobre Salário #CD9264.
   Confere referências, tamanhos reais dos PNGs e versão em sincronia.
   Nenhum dado do usuário é tocado por esta versão. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function pngSize(p) {
  const b = fs.readFileSync(path.join(root, p));
  assert.deepEqual([...b.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], p + ' assinatura PNG');
  assert.equal(b.toString('ascii', 12, 16), 'IHDR', p + ' IHDR');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('PNGs do ícone existem nos tamanhos certos', () => {
  assert.deepEqual(pngSize('icon-180.png'), [180, 180]);
  assert.deepEqual(pngSize('icon-192.png'), [192, 192]);
  assert.deepEqual(pngSize('icon-512.png'), [512, 512]);
  assert.deepEqual(pngSize('icon-512-maskable.png'), [512, 512]);
});

test('index aponta favicon e apple-touch novos, tema escuro, versão 6.7.11', () => {
  const html = read('index.html');
  assert.match(html, /rel="apple-touch-icon" href="\/meu-salario-japao\/icon-180\.png" sizes="180x180"/);
  assert.match(html, /rel="icon" href="\/meu-salario-japao\/icon-192\.png" type="image\/png" sizes="192x192"/);
  assert.match(html, /rel="icon" href="\/meu-salario-japao\/icon\.svg" type="image\/svg\+xml"/);
  assert.match(html, /name="theme-color" content="#090E1C"/);
  assert.match(html, /V6\.7\.13/);
  assert.match(html, /style\.css\?v=6\.7\.13/);
  assert.match(html, /app\.js\?v=6\.7\.13/);
});

test('manifest: 192/512 any + 512 maskable, cores escuras, atalhos intactos', () => {
  const m = JSON.parse(read('manifest.json'));
  assert.equal(m.theme_color, '#090E1C');
  assert.equal(m.background_color, '#090E1C');
  const bySrc = Object.fromEntries(m.icons.map((i) => [i.src, i]));
  assert.equal(bySrc['/meu-salario-japao/icon-192.png'].purpose, 'any');
  assert.equal(bySrc['/meu-salario-japao/icon-192.png'].sizes, '192x192');
  assert.equal(bySrc['/meu-salario-japao/icon-512.png'].purpose, 'any');
  assert.equal(bySrc['/meu-salario-japao/icon-512.png'].sizes, '512x512');
  assert.equal(bySrc['/meu-salario-japao/icon-512-maskable.png'].purpose, 'maskable');
  assert.equal(bySrc['/meu-salario-japao/icon-512-maskable.png'].sizes, '512x512');
  assert.deepEqual(m.shortcuts.map((s) => s.name), ['Ponto', 'Calendário', 'Calculadora']);
});

test('service worker: cache novo e shell com os ícones novos', () => {
  const sw = read('sw.js');
  assert.match(sw, /const CACHE = "msj-v6-7-14";/);
  for (const f of ['icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png']) {
    assert.ok(sw.includes('"' + f + '"'), 'shell inclui ' + f);
  }
});

test('funções do casal não regrediram e manual/status da versão existem', () => {
  const html = read('index.html');
  for (const id of ['homeSlip', 'punchStd', 'miniCalGrid', 'cardGross', 'hourlyRate', 'monthlySalary']) {
    assert.ok(html.includes(id), id);
  }
  assert.match(read('manual-salario-v6.7.9.md'), /ícone escuro papel claro/);
  assert.match(read('STATUS.md'), /V6\.7\.13/);
});
