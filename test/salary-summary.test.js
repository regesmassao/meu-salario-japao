'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function storageFake(keys) {
  return { length: keys.length, key: (i) => keys[i] ?? null };
}
function loadSummary({ employees, keys, stats, failOn } = {}) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const start = src.indexOf('function collectSalarySummary(){');
  const end = src.indexOf('\nfunction collectBackup(){', start);
  assert.ok(start >= 0 && end > start, 'função collectSalarySummary encontrada');
  const contexts = vm.createContext({
    employees,
    localStorage: storageFake(keys),
    employeeBases: (emp) => {
      if (emp.malformed) throw new Error('perfil inválido');
      return emp.id === 'principal'
        ? { days: 'msj-v4-2-days', months: 'msj-v4-3-months', settings: 'msj-' }
        : { days: `msj-func-${emp.id}-days`, months: `msj-func-${emp.id}-months`, settings: `msj-func-${emp.id}-` };
    },
    cycleCloseDayFor: () => 15,
    todayISO: () => '2026-12-30',
    periodKeyOf: (day, close) => {
      const [y, m, d] = day.split('-').map(Number);
      const date = new Date(y, m - 1 + (d > close ? 1 : 0), 1);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    },
    periodRange: (key, close) => {
      const [y, m] = key.split('-').map(Number);
      return { start: new Date(y, m - 2, close + 1), end: new Date(y, m - 1, close) };
    },
    monthStatsFor: (emp, key) => {
      if (emp.id === failOn) throw new Error('snapshot malformado');
      return stats[`${emp.id}:${key}`] || {};
    },
    Date, String, Number, Set, Math,
  });
  return vm.runInContext(src.slice(start, end) + '\n;collectSalarySummary()', contexts);
}

test('salarySummary: períodos conhecidos, ciclo, valores exibidos e status sem promover estimativa', () => {
  const employees = [
    { id: 'principal', name: 'Reges' },
    { id: 'func2', name: 'Perfil atual' },
    { id: 'quebrado', name: 'Ignorado', malformed: true },
  ];
  const keys = [
    'msj-v4-3-months-2026-12',
    'msj-v4-2-days-2026-12-16', // fecha em janeiro no ciclo 16→15
    'msj-v4-2-days-2026-12-15', // fecha em dezembro
    'msj-func-func2-months-2026-11',
    'msj-func-func2-days-2026-11-20',
    'msj-driveKey',
    'msj-employees',
  ];
  const stats = {
    'principal:2026-12': { displayGross: 300000, displayNet: 240000, hasPayslip: true, employer: 'A Ltda.' },
    'principal:2027-01': { displayGross: 330000, displayNet: 280000, hasPayslip: false, employer: '' },
    'func2:2026-11': { displayGross: 0, displayNet: 0, hasPayslip: false },
  };
  const summary = loadSummary({ employees, keys, stats });
  assert.equal(summary.version, 1);
  assert.equal(summary.currency, 'JPY');
  assert.ok(Number.isFinite(Date.parse(summary.generatedAt)));
  assert.deepEqual(JSON.parse(JSON.stringify(summary.employees)), [
    { id: 'principal', name: 'Reges', periods: [
      { key: '2026-12', startDate: '2026-11-16', endDate: '2026-12-15', gross: 300000, net: 240000, deductions: 60000, status: 'payslip', employer: 'A Ltda.' },
      { key: '2027-01', startDate: '2026-12-16', endDate: '2027-01-15', gross: 330000, net: 280000, deductions: 50000, status: 'estimate', employer: '' },
    ] },
    { id: 'func2', name: 'Perfil atual', periods: [] },
  ]);
});

test('salarySummary: perfil cujo cálculo falha não impede exportação dos demais', () => {
  const summary = loadSummary({
    employees: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    keys: ['msj-func-a-months-2025-04', 'msj-func-b-months-2025-04'],
    stats: { 'a:2025-04': { displayGross: 100, displayNet: 80, hasPayslip: false } },
    failOn: 'b',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(summary.employees)), [
    { id: 'a', name: 'A', periods: [{ key: '2025-04', startDate: '2025-03-16', endDate: '2025-04-15', gross: 100, net: 80, deductions: 20, status: 'estimate', employer: '' }] },
  ]);
});

test('salarySummary: não inventa líquido zero quando snapshot não calcula líquido', () => {
  const summary = loadSummary({
    employees: [{ id: 'principal', name: 'Reges' }],
    keys: ['msj-v4-3-months-2026-12'],
    stats: { 'principal:2026-12': { displayGross: 300000, displayNet: null, hasPayslip: false } },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(summary.employees[0].periods)), []);
});

test('salarySummary: inclui estimativa do ciclo atual sem snapshot ou dias', () => {
  const summary = loadSummary({
    employees: [{ id: 'principal', name: 'Reges' }],
    keys: [],
    stats: { 'principal:2027-01': { displayGross: 300000, displayNet: 250000, hasPayslip: false } },
  });
  assert.equal(summary.employees[0].periods[0].key, '2027-01');
  assert.equal(summary.employees[0].periods[0].status, 'estimate');
});
