'use strict';
/* V6.7.13 login memorizado só na primeira vez + manifest absoluto. */
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const ler=(p)=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('manifest start_url/scope/icones/shortcuts absolutos (sem 404)',()=>{
  const m=JSON.parse(ler('manifest.json'));
  assert.equal(m.start_url,'/meu-salario-japao/');
  assert.equal(m.scope,'/meu-salario-japao/');
  for(const ic of m.icons)assert.match(ic.src,/^\/meu-salario-japao\/icon/);
  for(const sh of m.shortcuts)assert.match(sh.url,/^\/meu-salario-japao\/index\.html/);
  const html=ler('index.html');
  assert.match(html,/rel="manifest" href="\/meu-salario-japao\/manifest\.json"/);
  assert.match(html,/apple-touch-icon" href="\/meu-salario-japao\/icon-180\.png"/);
  assert.ok(html.includes('V6.7.18'));
  assert.ok(ler('sw.js').includes('msj-v6-7-18'));
});
test('gate abre direto apos 1a liberacao, confere em segundo plano',()=>{
  const g=ler('gate.js');
  assert.match(g,/salro-liberado-salario/);
  assert.match(g,/liberadoNesteAparelho/);
  assert.match(g,/navigator\.storage\.persist/);
  assert.match(g,/status === 401/);
  assert.doesNotMatch(g,/console\./);
  assert.doesNotMatch(g,/localStorage\.setItem\([^)]*senha/i);
});
test('entrar sem senha: link magico pedir + #acesso',()=>{
  const g=ler('gate.js');
  assert.match(g,/\/conta\/link-magico\/pedir/);
  assert.match(g,/\/conta\/link-magico'/);
  assert.match(g,/salroLinkMagico/);
  assert.match(g,/sm-ultimo-email/);
});
test('chave secreta continua mascarada com olho',()=>{
  const html=ler('index.html');
  assert.match(html,/id="driveKey" type="password" autocomplete="off"/);
  assert.match(html,/id="driveKeyToggle"/);
  const g=ler('gate.js');
  assert.match(g,/id="salroSenha" type="password" autocomplete="off"/);
  assert.match(g,/salroSenhaToggle/);
});
