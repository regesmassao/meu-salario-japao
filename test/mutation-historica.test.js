'use strict';
/* Mutation histórica (2026-12-24): protege os bugs reais já acontecidos.
   Gate executado em vm com DOM/localStorage falsos; funções puras do
   app.js extraídas por marcadores e executadas de verdade (sem cópia
   da lógica no teste). Rodar: node --test test/mutation-historica.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const raiz = path.join(__dirname, '..');
const ler = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

function storageFake(inicial) {
  const m = new Map(Object.entries(inicial || {}));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}
function rodarGate({ dados = {}, fetchImpl } = {}) {
  const localStorage = storageFake(dados);
  const sessionStorage = storageFake();
  const registro = new Map();
  const classes = new Set();
  const ouvintes = {};
  function elemento(tag) {
    const el = {
      tag, id: '', className: '', style: {}, value: '', textContent: '',
      children: [],
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      appendChild(filho) { if (filho.id) registro.set(filho.id, filho); this.children.push(filho); return filho; },
      remove() { if (this.id) registro.delete(this.id); },
      focus() {},
    };
    let html = '';
    Object.defineProperty(el, 'innerHTML', {
      get: () => html,
      set: (v) => {
        html = v;
        for (const mm of v.matchAll(/id="([^"]+)"/g)) {
          if (!registro.has(mm[1])) { const e = elemento('div'); e.id = mm[1]; registro.set(mm[1], e); }
        }
      },
    });
    return el;
  }
  const document = {
    readyState: 'complete',
    documentElement: elemento('html'),
    head: elemento('head'),
    body: elemento('body'),
    createElement: (tag) => elemento(tag),
    getElementById: (id) => registro.get(id) || null,
    addEventListener: (ev, fn) => { (ouvintes[ev] = ouvintes[ev] || []).push(fn); },
  };
  document.documentElement.classList = {
    add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
  };
  const ctx = vm.createContext({
    localStorage, sessionStorage, document, console,
    location: { hash: '', pathname: '/', search: '' },
    history: { replaceState() {} },
    fetch: fetchImpl || (() => Promise.reject(new Error('sem rede no teste'))),
    Date, JSON, Promise, setTimeout,
  });
  vm.runInContext(ler('gate.js'), ctx);
  for (const fn of ouvintes.DOMContentLoaded || []) fn();
  return { localStorage, registro, travado: () => classes.has('salro-travado') };
}
const esperar = () => new Promise((r) => setImmediate(r));
const fetchConta = (liberados) => () => Promise.resolve({
  status: 200,
  json: () => Promise.resolve({ email: 'a@b.c', liberados }),
});

test('gate: visitante novo sem dados e sem compra fica travado, nada é apagado', () => {
  const g = rodarGate();
  assert.equal(g.travado(), true);
  const trava = g.registro.get('salroTrava');
  assert.ok(trava, 'tela da trava aparece');
  assert.match(trava.innerHTML, /R\$ 49,60 <span>lançamento/);
  assert.equal(g.localStorage.length, 0);
});

test('gate: casal com dias salvos entra direto (sem trava), dados intactos', () => {
  const dados = { 'msj-v4-2-days-2026-12-01': '{"in":"08:00","out":"17:00"}' };
  const g = rodarGate({ dados });
  assert.equal(g.travado(), false);
  assert.equal(g.localStorage.getItem('msj-v4-2-days-2026-12-01'), dados['msj-v4-2-days-2026-12-01']);
});

test('gate: dado vazio ({}) não conta como uso — visitante continua travado', () => {
  const g = rodarGate({ dados: { 'msj-v4-2-days-2026-12-01': '{}' } });
  assert.equal(g.travado(), true);
});

test('gate: conta com Salário liberado entra', async () => {
  const g = rodarGate({
    dados: { 'sm-conta': JSON.stringify({ email: 'a@b.c', token: 'tok' }) },
    fetchImpl: fetchConta(['salario']),
  });
  await esperar(); await esperar();
  assert.equal(g.travado(), false);
});

test('gate: conta sem liberação + dados neste celular = entra (não quebra o casal)', async () => {
  const g = rodarGate({
    dados: {
      'sm-conta': JSON.stringify({ email: 'a@b.c', token: 'tok' }),
      'msj-deviceOwner': 'principal',
    },
    fetchImpl: fetchConta([]),
  });
  await esperar(); await esperar();
  assert.equal(g.travado(), false);
});

test('gate: conta sem liberação e sem dados = trava com motivo', async () => {
  const g = rodarGate({
    dados: { 'sm-conta': JSON.stringify({ email: 'a@b.c', token: 'tok' }) },
    fetchImpl: fetchConta(['recibos']),
  });
  await esperar(); await esperar();
  assert.equal(g.travado(), true);
  assert.match(g.registro.get('salroTrava').innerHTML, /ainda não tem o Salário liberado/);
});

test('gate: sem internet + dados neste celular = entra', async () => {
  const g = rodarGate({
    dados: {
      'sm-conta': JSON.stringify({ email: 'a@b.c', token: 'tok' }),
      'msj-driveUrl': 'https://exemplo.invalid/ponte',
    },
  });
  await esperar(); await esperar();
  assert.equal(g.travado(), false);
});

test('olho de valores nunca borra o login da trava (V6.7.1)', () => {
  const css = ler('style.css');
  assert.match(css, /#salroTrava input:not\(\[type="password"\]\)\{-webkit-text-security:none!important/);
  assert.match(css, /#salroTrava input\[type="password"\]\{-webkit-text-security:disc/);
  const html = ler('index.html');
  assert.match(html, /body\.salro-valores-ocultos input[^{]*:not\(#salroTrava input\)/);
});

/* ---- funções puras do app.js, extraídas e executadas ---- */
function extrair(inicio, fim, extras, nomes) {
  const src = ler('app.js');
  const a = src.indexOf(inicio);
  const b = src.indexOf(fim, a);
  assert.ok(a >= 0 && b > a, 'marcadores: ' + inicio);
  const ctx = vm.createContext(Object.assign({ console, Date, Math, JSON }, extras || {}));
  return vm.runInContext(src.slice(a, b) + '\n;({' + nomes.join(',') + '})', ctx);
}

test('ciclo editável: início = dia seguinte ao fechamento, sem buraco nem dobra', () => {
  const f = extrair('const CYCLE_DEFAULT_CLOSE', 'function esc(',
    { localStorage: storageFake(), LOCALES: { pt: 'pt-BR' }, LANG: 'pt', SETTINGS_PREFIX: 'msj-', viewDate: new Date() },
    ['cycleStartDayForClose', 'cycleCloseDayForStart', 'cycleCloseDayFor',
     'periodKeyOf', 'periodRange', 'periodDayKeys']);
  for (let d = 1; d <= 31; d++) {
    assert.equal(f.cycleCloseDayForStart(f.cycleStartDayForClose(d)), d, 'fecha ' + d);
  }
  assert.equal(f.cycleStartDayForClose(15), 16);
  assert.equal(f.cycleStartDayForClose(31), 1);
  /* fronteira: fecha 15 -> dia 15 é deste período, dia 16 do seguinte */
  assert.equal(f.periodKeyOf('2026-12-15', 15), '2026-12');
  assert.equal(f.periodKeyOf('2026-12-16', 15), '2027-01');
  /* mês curto: fecha 31 em fevereiro fecha no último dia */
  assert.equal(f.periodKeyOf('2027-02-28', 31), '2027-02');
  assert.equal(f.periodKeyOf('2027-03-01', 31), '2027-03');
  /* calendário explícito (null) e padrão sem configuração (15) */
  assert.equal(f.periodKeyOf('2026-12-31', null), '2026-12');
  const ls = storageFake();
  const f2 = extrair('const CYCLE_DEFAULT_CLOSE', 'function esc(',
    { localStorage: ls, LOCALES: { pt: 'pt-BR' }, LANG: 'pt', SETTINGS_PREFIX: 'msj-', viewDate: new Date() },
    ['cycleCloseDayFor']);
  assert.equal(f2.cycleCloseDayFor('msj-'), 15);
  ls.setItem('msj-cycleCloseDay', '0');
  assert.equal(f2.cycleCloseDayFor('msj-'), null);
  ls.setItem('msj-cycleCloseDay', '25');
  assert.equal(f2.cycleCloseDayFor('msj-'), 25);
  ls.setItem('msj-cycleCloseDay', '99');
  assert.equal(f2.cycleCloseDayFor('msj-'), 15);
  /* períodos vizinhos particionam o ano: fim de um + 1 dia = início do outro */
  const dez = f.periodRange('2026-12', 15);
  const jan = f.periodRange('2027-01', 15);
  assert.equal(dez.end.getDate(), 15);
  assert.equal(jan.start.getTime() - dez.end.getTime(), 86400000);
  assert.equal(f.periodDayKeys('2027-01', 15).length, 31);
});

test('porcentagem: parte do todo, 1 casa, <0,1% ínfimo, todo zero sem %', () => {
  const f = extrair('function money(', 'function dayDataFor(',
    { decSep: () => ',', esc: (s) => s, t: (k, v) => v.pct },
    ['formatarPorcento', 'formatarPctNumero', 'timeMinutes', 'duration']);
  assert.equal(f.formatarPorcento(1, 4), '25,0%');
  assert.equal(f.formatarPorcento(0, 100), '0,0%');
  assert.equal(f.formatarPorcento(1, 10000), '<0,1%');
  assert.equal(f.formatarPorcento(5, 0), null);
  assert.equal(f.formatarPorcento(null, 10), null);
  assert.equal(f.formatarPorcento(1, 3), '33,3%');
  assert.equal(f.timeMinutes('08:30'), 510);
  assert.equal(f.duration(1320, 300), 420); /* vira a noite */
});

test('calcDay: 8h normais, extra depois, intervalo desconta, folga sem divisão', () => {
  const f = extrair('function nightOverlap(', 'function fmtHours(',
    { /* timeMinutes/duration vêm do bloco anterior: injeta de verdade */
      timeMinutes: (t) => { if (!t) return null; const p = t.split(':').map(Number); return p[0] * 60 + p[1]; },
      duration: (a, b) => { let d = b - a; if (d < 0) d += 1440; return d; } },
    ['calcDay', 'nightOverlap']);
  const dia = f.calcDay({ in: '08:00', out: '18:00', breaks: [{ out: '12:00', in: '13:00' }] });
  assert.equal(dia.worked, 540);
  assert.equal(dia.normal, 8);
  assert.equal(dia.overtime, 1);
  const folga = f.calcDay({ in: '08:00', out: '12:00', off: 35 });
  assert.equal(folga.off, 4);
  assert.equal(folga.normal, 0);
  assert.equal(f.calcDay({}).worked, 0);
  assert.equal(f.nightOverlap(1320, 300), 420); /* 22h-5h */
});

test('divisor fixo: taxa mensal = salário / horas-base, yukiu não infla', () => {
  /* hourlyRate lê mode/val do app; injeta os dois e executa a função real */
  const src = ler('app.js');
  const a = src.indexOf('function hourlyRate(){');
  const b = src.indexOf('\n}', a) + 2;
  assert.ok(a >= 0);
  const campos = { monthlySalary: 300000, baseHours: 160, hourlyRate: 1200 };
  const ctx = vm.createContext({
    mode: 'monthly', val: (id) => campos[id] || 0, Math,
  });
  const hourlyRate = vm.runInContext(src.slice(a, b) + '\n;hourlyRate', ctx);
  assert.equal(hourlyRate(), 1875);
  campos.baseHours = 0; /* guarda: nunca divide por zero */
  assert.equal(hourlyRate(), 300000);
});

test('yukiu: saldo sai dos dias marcados (1 e 0,5), apagar devolve', () => {
  const ls = storageFake({
    'msj-v4-2-days-2026-12-01': '{"yukiu":1}',
    'msj-v4-2-days-2026-12-02': '{"yukiu":0.5}',
    'msj-v4-2-days-2026-12-03': '{"in":"08:00"}',
    'outra-chave': '{"yukiu":9}',
  });
  const f = extrair('function yukiuUsedFor(', 'function fmtDays(',
    { localStorage: ls }, ['yukiuUsedFor']);
  assert.equal(f.yukiuUsedFor({ days: 'msj-v4-2-days' }), 1.5);
  ls.removeItem('msj-v4-2-days-2026-12-01');
  assert.equal(f.yukiuUsedFor({ days: 'msj-v4-2-days' }), 0.5);
});

test('gate: card da trava abre com <p> válido e preço exato', () => {
  const g = rodarGate();
  assert.match(g.registro.get('salroTrava').innerHTML,
    /<p class="salroTravaPreco">R\$ 49,60 <span>lançamento/);
});

test('funcionário ativo/dono do aparelho: abre no perfil certo, bases separadas', () => {
  const ls = storageFake({
    'msj-employees': JSON.stringify([
      { id: 'principal', name: 'Um', color: '#111' },
      { id: 'func2', name: 'Dois', color: '#222' },
    ]),
    'msj-activeEmployee': 'func2',
  });
  const f = extrair('const $=', 'const ACTIVE_BASES=',
    { localStorage: ls, document: { getElementById: () => null } },
    ['activeEmployee', 'employeeBases', 'employees']);
  assert.equal(f.activeEmployee.id, 'func2');
  assert.equal(f.employeeBases(f.employees[0]).days, 'msj-v4-2-days');
  assert.equal(f.employeeBases(f.employees[1]).days, 'msj-func-func2-days');
});

test('fmtHours, normalização do holerite, faixa de dedução e hora extra 1,25', () => {
  const h = extrair('function fmtHours(', 'function monthLabel(', {}, ['fmtHours', 'fmtHoursShort']);
  assert.equal(h.fmtHours(1.5), '1h 30m');
  assert.equal(h.fmtHoursShort(8), '8h');
  const p = extrair('function psLineNorm(', 'function psLineSlots(', {}, ['psLineNorm']);
  assert.equal(p.psLineNorm(null), '');
  assert.equal(p.psLineNorm('基 本 給 ２３９, ８００'), '基本給239,800');
  const d = extrair('function salaryIncomeDeduction(', 'function payslipEstimates(', {},
    ['salaryIncomeDeduction']);
  assert.equal(d.salaryIncomeDeduction(3600000), 1160000);
  assert.ok(Math.abs(d.salaryIncomeDeduction(3600001) - 1160000.2) < 1e-9);
  assert.equal(d.salaryIncomeDeduction(0), 0);
  const w = extrair('function driveFmtWhen(', 'function driveRenderSync(',
    { LOCALES: { pt: 'pt-BR' }, LANG: 'pt', t: () => 'nunca' }, ['driveFmtWhen']);
  assert.equal(w.driveFmtWhen(null), 'nunca');
  assert.notEqual(w.driveFmtWhen(1766000000000), 'nunca');
  const c = extrair('function monthComposition(', 'function openMonthCalc(',
    {
      dayRateForMonth: () => 1000,
      periodDayKeys: () => ['2026-12-01'],
      dayData: () => ({ in: '08:00' }),
      calcDayFor: () => ({ worked: 600, normal: 8, overtime: 2, off: 0, offRate: null, night: 0, nightDay: false }),
      ot60Pay: () => 0,
      dayPay: () => 10500,
      val: () => 0,
    }, ['monthComposition']);
  const comp = c.monthComposition('2026-12');
  assert.equal(comp.base, 8000);
  assert.equal(comp.overtime, 2500);
  assert.equal(comp.total, 10500);
});

test('OCR holerite tabela: posição casa coluna, fuzzy, sinal pela conta (V6.7.3)', () => {
  // Layout sintético (valores fictícios): rótulo em cima, valor embaixo
  // na mesma coluna, coluna vazia no meio, 1 kanji trocado pelo OCR,
  // valor quebrado em fragmentos e imposto devolvido sem o sinal.
  const p = extrair('const PAYSLIP_TERMS=', '// ---------- V5.7: OCR', {}, ['parsePayslip']);
  const W = (text, x0, y0, x1, y1) => ({ text, bbox: { x0, y0, x1, y1 } });
  const words = [
    W('出勤日数', 190, 260, 275, 280), W('20.0', 255, 293, 300, 310),
    W('基本給', 180, 400, 285, 425), W('食事手当', 660, 400, 765, 425),
    W('200,', 220, 460, 260, 478), W('000', 268, 460, 300, 478),
    W('3,000', 708, 460, 764, 478),
    W('残業手当', 1400, 488, 1540, 508),
    W('50,', 1460, 544, 1498, 562), W('000', 1506, 544, 1538, 562),
    W('健康保険料', 180, 564, 300, 590), W('厚生年金保険', 325, 564, 475, 590),
    W('殿用保険料', 645, 564, 767, 590), W('所得税', 807, 564, 924, 590),
    W('10,', 235, 629, 260, 648), W('000', 268, 629, 300, 648),
    W('20,000', 388, 629, 456, 648), W('1,000', 708, 629, 764, 648),
    W('5,', 852, 630, 878, 648), W('000', 886, 629, 919, 648),
    W('総支給金額', 490, 738, 612, 772), W('控除合計額', 648, 738, 767, 772),
    W('差引支給額', 807, 738, 920, 772),
    W('253,000', 531, 799, 610, 818), W('26,000', 700, 799, 765, 818),
    W('227,000', 844, 799, 920, 818),
  ];
  const lines = [
    { words: words.slice(0, 1) }, { words: words.slice(2, 4) },
    { words: words.slice(7, 8) }, { words: words.slice(10, 14) },
    { words: words.slice(20, 23) },
  ];
  const texto = '出勤日数 20.0 基本給 食事手当 200,000 3,000 残業手当 50,000 ' +
    '健康保険料 厚生年金保険 殿用保険料 所得税 10,000 20,000 1,000 5,000 ' +
    '総支給金額 控除合計額 差引支給額 253,000 26,000 227,000';
  const out = p.parsePayslip(texto, { words, lines });
  assert.equal(out.days, 20);
  assert.equal(out.gross, 253000);
  assert.equal(out.dedTotal, 26000);
  assert.equal(out.net, 227000);
  const earn = Object.fromEntries(out.earnings.map((l) => [l.term, l.amount]));
  assert.deepEqual(earn, { basePay: 200000, mealAllow: 3000, overtimePay: 50000 });
  const ded = Object.fromEntries(out.deductions.map((l) => [l.term, l.amount]));
  // imposto devolvido: sinal só vira porque 10+20+1-5 = 26 fecha exato
  assert.deepEqual(ded, { healthIns: 10000, pension: 20000, employmentIns: 1000, incomeTax: -5000 });
});

test('V6.7.4: jornada 7h45, folga +25 e faixa acima de 60h (holerite dez/2026)', () => {
  const ls = storageFake({
    'msj-stdIn': '08:00', 'msj-stdOut': '17:00',
    'msj-stdBreaks': JSON.stringify([{ out: '12:00', in: '13:15' }]),
    'msj-factoryCal': JSON.stringify({
      pattern: ['off', 'work', 'work', 'work', 'work', 'work', 'off'],
      months: {}, planned: [],
    }),
  });
  const f = extrair('function nightOverlap(', 'function fmtHours(',
    { localStorage: ls, SETTINGS_PREFIX: 'msj-',
      timeMinutes: (t) => { if (!t) return null; const p = t.split(':').map(Number); return p[0] * 60 + p[1]; },
      duration: (a, b) => { let d = b - a; if (d < 0) d += 1440; return d; },
      parseKey: (key) => { const [y, m, d] = key.split('-').map(Number); return { y, m: m - 1, d }; },
      jpHoliday: (y, m, d) => m === 0 && d === 1 },
    ['calcDay', 'calcDayFor', 'normalDayMinutesFor', 'ot60Hours', 'ot60Pay']);
  /* jornada normal sai do horário padrão: 9h de presença − 1h15 = 7h45 */
  assert.equal(f.normalDayMinutesFor('msj-'), 465);
  const dia = f.calcDayFor('2026-12-14', { in: '08:00', out: '18:15', breaks: [{ out: '12:00', in: '13:15' }] });
  assert.equal(dia.normal, 7.75);
  assert.equal(dia.overtime, 1.25);
  /* campo explícito em Ajustes vence o horário padrão */
  ls.setItem('msj-normalDayMinutes', '480');
  assert.equal(f.normalDayMinutesFor('msj-'), 480);
  ls.removeItem('msj-normalDayMinutes');
  /* sem horário padrão nem campo: 8h da lei */
  assert.equal(f.normalDayMinutesFor('outro-'), 480);
  assert.equal(f.calcDay({ in: '08:00', out: '17:00', breaks: [{ out: '12:00', in: '13:00' }] }).normal, 8);
  /* sábado trabalhado sem marcação = folga +25 (calendário salvo) */
  const sab = f.calcDayFor('2026-11-28', { in: '08:00', out: '17:00', breaks: [{ out: '12:00', in: '13:15' }] });
  assert.equal(sab.offRate, 25);
  assert.equal(sab.off, 7.75);
  assert.equal(sab.normal, 0);
  /* +35 marcado em folga programada vira +25; em feriado legal fica +35 */
  assert.equal(f.calcDayFor('2026-11-21', { in: '08:00', out: '12:00', off: 35 }).offRate, 25);
  assert.equal(f.calcDayFor('2027-01-01', { in: '08:00', out: '12:00', off: 35 }).offRate, 35);
  /* sem calendário salvo, sábado NÃO ganha folga automática */
  const semCal = f.calcDayFor('2026-11-28', { in: '08:00', out: '17:00' }, { settings: 'novo-' });
  assert.equal(semCal.off, 0);
  /* faixa acima de 60h: extras + folga, +25% da taxa só no excedente */
  assert.equal(f.ot60Hours(50, 20), 10);
  assert.equal(f.ot60Hours(40, 10), 0);
  assert.ok(Math.abs(f.ot60Hours(84.1, 0) - 24.1) < 1e-9);
  assert.equal(f.ot60Pay(1000, 50, 20), 2500);
});

test('V6.7.4: migração de ciclo 25→15 roda uma vez, dados intactos', () => {
  const ls = storageFake({
    'msj-cycleCloseDay': '25', 'msj-cycleStartDay': '26', 'msj-offPercent': '35',
    'msj-v4-2-days-2026-12-01': '{"in":"08:00","out":"17:00"}',
  });
  let refreshes = 0;
  const f = extrair('function applyCycleFixV674(', 'employees.forEach(emp=>applyCycleFixV674(emp));',
    { localStorage: ls,
      employeeBases: () => ({ settings: 'msj-' }),
      refreshAllEstimatesFor: () => { refreshes++; } },
    ['applyCycleFixV674']);
  assert.equal(f.applyCycleFixV674({ id: 'principal' }), true);
  assert.equal(ls.getItem('msj-cycleCloseDay'), '15');
  assert.equal(ls.getItem('msj-cycleStartDay'), '16');
  assert.equal(ls.getItem('msj-offPercent'), '25');
  assert.equal(ls.getItem('msj-v4-2-days-2026-12-01'), '{"in":"08:00","out":"17:00"}');
  assert.equal(refreshes, 1);
  /* quem volta pra 25 nos Ajustes fica: segunda abertura não força */
  ls.setItem('msj-cycleCloseDay', '25');
  assert.equal(f.applyCycleFixV674({ id: 'principal' }), false);
  assert.equal(ls.getItem('msj-cycleCloseDay'), '25');
});

test('V6.7.5: print de tela corta barra preta; leitura só completa se a conta fecha', () => {
  const p = extrair('const PAYSLIP_TERMS=', '// ---------- V5.7: OCR', {},
    ['psScreenshotCrop', 'psParsedFecha']);
  // print sintético 400x500: barra preta em cima (100px, com relógio
  // branco), moldura preta dos lados (10px), folha branca no meio
  const w = 400, h = 500, lum = new Uint8Array(w * h).fill(240);
  for (let y = 0; y < 100; y++) for (let x = 0; x < w; x++) lum[y * w + x] = 5;
  for (let y = 0; y < h; y++) for (let x = 0; x < 10; x++) { lum[y * w + x] = 5; lum[y * w + w - 1 - x] = 5; }
  for (let y = 40; y < 60; y++) for (let x = 30; x < 90; x++) lum[y * w + x] = 255; // relógio
  const corte = p.psScreenshotCrop(lum, w, h);
  assert.ok(corte, 'print tem corte');
  assert.equal(corte.y, 100);
  assert.equal(corte.x, 10);
  assert.equal(corte.width, 380);
  // foto de papel (sem barra) não é cortada
  assert.equal(p.psScreenshotCrop(new Uint8Array(w * h).fill(235), w, h), null);
  // conta fechada x pedaço lido como se fosse o todo
  assert.equal(p.psParsedFecha({ gross: 253000, net: 227000, dedTotal: 26000,
    earnings: [{ amount: 200000 }, { amount: 53000 }],
    deductions: [{ amount: 26000 }] }), true);
  assert.equal(p.psParsedFecha({ gross: 3500, net: 227000, dedTotal: null,
    earnings: [{ amount: 3500 }], deductions: [] }), false);
  assert.equal(p.psParsedFecha({ gross: 253000, net: 227000, dedTotal: 26000,
    earnings: [{ amount: 3500 }], deductions: [{ amount: 26000 }] }), false);
});
