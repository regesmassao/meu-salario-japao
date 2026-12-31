// V6.7.12 — Início curto: atalhos + toque-abre, zero função removida.
const test=require("node:test");const assert=require("node:assert");
const fs=require("node:fs");const path=require("node:path");
const root=path.join(__dirname,"..");
const idx=fs.readFileSync(path.join(root,"index.html"),"utf8");
const css=fs.readFileSync(path.join(root,"style.css"),"utf8");
test("atalhos calendario/calculadora/holerite/casal no Inicio",()=>{
  for(const s of ["jornada","calculadora","casal"])assert.ok(idx.includes(`homeShortcut" data-screen="${s}"`),s);
  assert.ok(idx.includes("fold-holerite"));
});
test("detalhes em toque-abre",()=>{
  for(const id of ["fold-holerite","fold-ponto","fold-calendario","fold-painel"])
    assert.ok(idx.includes(`<details class="homeFold" id="${id}">`),id);
});
test("funcoes preservadas por ID",()=>{
  for(const id of ["homeNet","readyDaysBar","punchBtn","miniCalGrid","homeGrid","homeSlipLines","payslipCard","payslipBtn","factoryImport2027Btn","homeDash","monthlyDashboard","driveKey"])
    assert.ok(idx.includes(`id="${id}"`),id);
});
test("versao e css do inicio curto",()=>{
  assert.ok(idx.includes("V6.7.16"));assert.ok(css.includes(".homeShortcuts"));assert.ok(css.includes(".homeFold>summary"));
});
