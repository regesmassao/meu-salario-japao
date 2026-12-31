'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('style.css','utf8'),sw=fs.readFileSync('sw.js','utf8');
test('OJO líquido maior papel claro cobre',()=>{for(const x of ['Você vai receber','V6.7.11'])assert.ok(html.includes(x),x);for(const x of ['#FFF8EC','clamp(44px,13vw,56px)','min-height:58px','min-height:56px','box-shadow:none'])assert.ok(css.includes(x),x)});
test('zero função removida',()=>{for(const id of ['homeSlip','punchStd','miniCalGrid','cardGross','hourlyRate','monthlySalary','globalSearchInput','driveKey'])assert.ok(html.includes(id),id)});
test('cache e chave mascarada',()=>{assert.ok(sw.includes('msj-v6-7-11'));assert.match(html,/id="driveKey"[^>]*type="password"|type="password"[^>]*id="driveKey"/)});
