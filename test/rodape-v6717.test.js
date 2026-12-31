const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const crypto = require('node:crypto');

const ler = (p) => fs.readFileSync(__dirname + '/../' + p, 'utf8');
const html = ler('index.html');
const css = ler('style.css');
const rodape = html.slice(html.indexOf('<footer class="salroFooter">'), html.indexOf('</footer>'));

test('rodapé assina com o isotipo oficial sozinho, sem ícone do app', () => {
  assert.ok(!rodape.includes('icon-192.png'), 'ícone quadrado do app fora do rodapé');
  const m = rodape.match(/class="footerIsotipo" src="data:image\/png;base64,([A-Za-z0-9+/=]+)"/);
  assert.ok(m, 'asset isotipo oficial embutido');
  const sha = crypto.createHash('sha256').update(Buffer.from(m[1], 'base64')).digest('hex');
  assert.equal(sha, 'c615c3afaac09c8493f08a4248f5be8e472831f8a6f2ca6d7e7322ee9e2864a0');
  assert.ok(!/>Salro</.test(rodape), 'sem nome Salro ao lado do isotipo');
  assert.match(css, /\.footerSpark\{[^}]*background:#CD9264/, 'cobre só no detalhe gráfico');
});

test('frase só no rodapé e versão visível legível', () => {
  assert.equal(html.split('Valorizando cada momento.').length - 1, 1);
  assert.ok(rodape.includes('Valorizando cada momento.'));
  assert.ok(rodape.includes('Meu Salário Japão 🇯🇵 — V6.7.18'));
  assert.match(css, /\.footerPhrase\{[^}]*font-size:16px/);
  assert.match(css, /\.footerVersion\{[^}]*font-size:14px/);
});

test('suporte no rodapé pelo canal existente, sem contato inventado', () => {
  assert.ok(rodape.includes('Falar com o suporte'));
  assert.ok(html.includes("fetch('https://salro-auth.salro.workers.dev/suporte'"));
  assert.ok(html.includes("produto:'salario'"));
  assert.ok(html.includes('armadilha:trap.value'));
  assert.ok(!/mailto:|wa\.me|whatsapp/i.test(rodape), 'nenhum contato novo inventado');
});

test('versão 6.7.18 em cache, manual, README e STATUS', () => {
  assert.ok(ler('sw.js').includes('msj-v6-7-18'));
  assert.ok(html.includes('style.css?v=6.7.18'));
  assert.ok(html.includes('app.js?v=6.7.18'));
  assert.ok(ler('manual-salario-v6.7.18.md').includes('v6.7.18'));
  assert.ok(ler('README.md').includes('Versão atual: 6.7.18'));
  assert.ok(ler('STATUS.md').includes('V6.7.18'));
});

test('rodapé centrado no meio (V6.7.18, padrão Manual)', () => {
  assert.match(css, /\.salroFooter\{display:flex;flex-direction:column;align-items:center;/);
  assert.match(css, /\.footerIsotipo\{width:auto;height:64px;[^}]*margin:0 auto/);
  assert.match(css, /\.footerSupportBtn\{display:block;min-height:48px/);
  assert.ok(rodape.includes('width="33" height="64"'));
});
