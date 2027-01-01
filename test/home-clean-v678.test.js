'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('app.js','utf8'),css=fs.readFileSync('style.css','utf8'),sw=fs.readFileSync('sw.js','utf8');
test('home clean benefício prontidão marcos',()=>{for(const x of ['Você entende quanto ganhou','Sua prontidão do mês','readyDaysBar','Semana 4','V6.7.19'])assert.ok(html.includes(x),x)});
test('funções não regrediram',()=>{for(const id of ['homeSlip','punchStd','miniCalGrid','cardGross','hourlyRate','monthlySalary'])assert.ok(html.includes(id),id);assert.ok(js.includes('renderReadiness'))});
test('cache versão',()=>{assert.ok(sw.includes('msj-v6-7-19'));assert.ok(css.includes('.readinessCard'))});
