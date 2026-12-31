const $=id=>document.getElementById(id);
const parseNum=s=>{s=String(s==null?"":s).trim();if(s.includes(",")&&s.includes("."))s=s.replace(/\./g,"").replace(",",".");else if(s.includes(","))s=s.replace(",",".");return s;};
const val=id=>{
  const el=$(id);
  if(!el)return 0;
  const raw=String(el.value||"").trim();
  if(id==="overtimeHours" && /h/i.test(raw)){
    const m=raw.match(/^(\d+)h(?:\s*(\d+)min)?$/i);
    if(m)return Number(m[1])+(Number(m[2]||0)/60);
  }
  const n=Number(parseNum(raw));
  return Number.isFinite(n)?n:0;
};
let mode="hourly";
let viewDate=new Date();
viewDate.setDate(1); // ajustado pro período de hoje logo abaixo (V6.6.1)
let selectedKey=null;
// ---------- Funcionários ----------
// Cada funcionário tem seus próprios dias, meses e configurações.
// O funcionário "principal" usa as chaves históricas do app, então
// nenhum dado já salvo muda de lugar. Funcionários novos ganham um
// prefixo próprio (msj-func-<id>-...).
const EMPLOYEES_KEY="msj-employees";
const ACTIVE_EMPLOYEE_KEY="msj-activeEmployee";
const EMPLOYEE_COLORS=["#2563eb","#db2777","#059669","#d97706","#7c3aed","#0891b2"];
function loadEmployees(){
  try{
    const list=JSON.parse(localStorage.getItem(EMPLOYEES_KEY)||"null");
    if(Array.isArray(list)&&list.length&&list.every(e=>e&&e.id&&e.name))return list;
  }catch(e){/* dado guardado inválido: segue com o padrão seguro */}
  return [{id:"principal",name:"Reges",color:EMPLOYEE_COLORS[0]}];
}
const employees=loadEmployees();
function saveEmployees(){localStorage.setItem(EMPLOYEES_KEY,JSON.stringify(employees))}
// Dono do aparelho (V6.1.3): chave só DESTE aparelho (fora de todo
// backup). Se estiver definido, o app sempre abre no perfil do dono —
// é o que separa o celular de cada um num casal que compartilha os dados.
const DEVICE_OWNER_KEY="msj-deviceOwner";
let activeEmployee=employees.find(e=>e.id===localStorage.getItem(ACTIVE_EMPLOYEE_KEY))||employees[0];
const deviceOwnerEmp=employees.find(e=>e.id===localStorage.getItem(DEVICE_OWNER_KEY));
if(deviceOwnerEmp){
  activeEmployee=deviceOwnerEmp;
  localStorage.setItem(ACTIVE_EMPLOYEE_KEY,deviceOwnerEmp.id);
}
function employeeBases(emp){
  if(emp.id==="principal")return {days:"msj-v4-2-days",months:"msj-v4-3-months",settings:"msj-"};
  return {days:`msj-func-${emp.id}-days`,months:`msj-func-${emp.id}-months`,settings:`msj-func-${emp.id}-`};
}
const ACTIVE_BASES=employeeBases(activeEmployee);
const STORAGE=ACTIVE_BASES.days;
const MONTHLY_STORAGE=ACTIVE_BASES.months;
const SETTINGS_PREFIX=ACTIVE_BASES.settings;
// ---------- V6.6.1: início e fechamento do ciclo editáveis ----------
// Correção dele (2026-12-20), mesmo mecanismo do Recibos 1.34.1:
// cada pessoa começa e fecha o seu mês num dia diferente — quem é
// autônomo também. Os dois dias moram em ⚙️ Ajustes e andam LIGADOS
// (início = dia seguinte ao fechamento: começa 16, fecha 15), porque
// é isso que garante o ano inteiro sem buraco e sem dobra: cada dia
// lançado cai em exatamente um período. Padrão sem configuração =
// o ciclo dele: fecha dia 15 (começa dia 16). Quem vive pelo mês do
// calendário escolhe isso no botão do cartão (fica gravado "0").
// A chave do período continua "AAAA-MM" = mês em que o ciclo FECHA,
// então holerite, bônus, gráficos e navegação seguem a mesma régua
// sem trocar de formato e sem mover nenhum registro: os dias já
// lançados ficam onde estão, só o agrupamento dos totais muda.
// Mês curto: fechamento 31 em fevereiro fecha no último dia do mês
// e o período seguinte começa no dia seguinte. A configuração é por
// funcionário (prefixo dele) e viaja no backup/sync como as outras
// configurações — cada um com o seu ciclo.
const CYCLE_DEFAULT_CLOSE=15;
function cycleStartDayForClose(D){return D>=31?1:D+1}
function cycleCloseDayForStart(S){return S<=1?31:S-1}
function cycleCloseDayFor(settingsPrefix){
  try{
    const raw=localStorage.getItem(settingsPrefix+"cycleCloseDay");
    if(raw==null)return CYCLE_DEFAULT_CLOSE;
    if(raw==="0")return null; // mês do calendário, escolha explícita
    const n=parseInt(raw,10);
    return (n>=1&&n<=31)?n:CYCLE_DEFAULT_CLOSE;
  }catch(e){return CYCLE_DEFAULT_CLOSE}
}
function cycleCloseDay(){return cycleCloseDayFor(SETTINGS_PREFIX)}
function cycleStartDay(){
  const D=cycleCloseDay();
  return D?cycleStartDayForClose(D):null;
}
function cycleLastDay(y,m){return new Date(y,m+1,0).getDate()}
function cycleClosingDay(y,m,D){return Math.min(D,cycleLastDay(y,m))}
// Período (início/fim inclusivos, como Date) da chave "AAAA-MM".
// D omitido = ciclo do funcionário ativo; D null = calendário.
function periodRange(key,D){
  const [y,m]=key.split("-").map(Number);
  if(D===undefined)D=cycleCloseDay();
  if(!D)return {start:new Date(y,m-1,1),end:new Date(y,m-1,cycleLastDay(y,m-1))};
  const end=new Date(y,m-1,cycleClosingDay(y,m-1,D));
  const prev=new Date(y,m-2,1);
  const start=new Date(prev.getFullYear(),prev.getMonth(),cycleClosingDay(prev.getFullYear(),prev.getMonth(),D)+1);
  return {start,end};
}
function periodDayKeys(key,D){
  const {start,end}=periodRange(key,D);
  const keys=[];
  for(let d=new Date(start);d<=end&&keys.length<62;d.setDate(d.getDate()+1))
    keys.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`);
  return keys;
}
// Chave do período ("AAAA-MM", mês do fechamento) de um dia lançado.
function periodKeyOf(dayKey,D){
  if(D===undefined)D=cycleCloseDay();
  if(!D)return dayKey.slice(0,7);
  const [y,m,d]=dayKey.split("-").map(Number);
  if(d<=cycleClosingDay(y,m-1,D))return dayKey.slice(0,7);
  const nd=new Date(y,m,1);
  return `${nd.getFullYear()}-${String(nd.getMonth()+1).padStart(2,"0")}`;
}
// "16 nov – 15 dez" no idioma da tela (com ano quando cruza o ano).
function periodLabel(key,D){
  const {start,end}=periodRange(key,D);
  const cross=start.getFullYear()!==end.getFullYear();
  const fmt=dt=>dt.toLocaleDateString(LOCALES[LANG],{day:"numeric",month:"short",...(cross?{year:"numeric"}:{})}).replace(/\./g,"").replace(" de "," ");
  return `${fmt(start)} – ${fmt(end)}`;
}
// O app abre no período de HOJE (quem fecha dia 15, no dia 20 já está
// no período que fecha dia 15 do mês que vem) — igual ao Recibos.
function viewPeriodOf(dayKey){
  const [y,m]=periodKeyOf(dayKey).split("-").map(Number);
  viewDate=new Date(y,m-1,1);
}
{const n=new Date();viewPeriodOf(`${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,"0")}-${String(n.getDate()).padStart(2,"0")}`)}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

// ---------- Idiomas (V5.6) ----------
// O app fala 5 idiomas: português (original), japonês, inglês,
// vietnamita e nepalês — pensado nos colegas estrangeiros das
// fábricas no Japão. O idioma é do APARELHO (chave msj-lang), não
// do funcionário: cada pessoa usa o app no seu celular, no seu
// idioma. Trocar o idioma recarrega o app, como trocar de
// funcionário. Textos que faltarem num idioma caem pro português.
const LANG_KEY="msj-lang";
const LOCALES={pt:"pt-BR",ja:"ja-JP",en:"en-US",ne:"ne-NP",vi:"vi-VN",es:"es-ES",si:"si-LK"};
const I18N={
pt:{
appSubtitle:"Calculadora e controle de jornada",
cycleTitle:"🗓️ Início e fechamento do seu ciclo",
cycleDesc:"Cada pessoa começa e fecha o mês num dia diferente — quem é autônomo também. Se o seu ciclo fecha, por exemplo, no dia 15, o seu mês de verdade começa no dia 16 e fecha no dia 15 do mês seguinte — não do dia 1 ao último dia do calendário. Escolha aqui os dois dias: o dia de início e o dia de fechamento. Mexeu num, o outro acompanha sozinho, pra nenhum dia ficar de fora nem entrar duas vezes. Os totais do app (Início, Jornada, Calculadora, Casal e Excel) somam nesse período, e o período aparece escrito na tela onde o total aparece. Se o dia não existir no mês (dia 31 em fevereiro), o ciclo fecha no último dia do mês e o seguinte começa no dia seguinte. Os dias que você já lançou não são apagados nem movidos: só muda o agrupamento dos totais. Os valores de holerite já salvos também não mudam.",
cycleStartLbl:"🗓️ Dia de início do seu mês (1 a 31)",
cycleCloseLbl:"🗓️ Dia de fechamento do seu mês (1 a 31)",
cycleSaveBtn:"Salvar início e fechamento",
cycleCalendarBtn:"Usar o mês do calendário (dia 1 ao último dia)",
cycleExample:"Exemplo: começando no dia {start} e fechando no dia {close}, o período de agora vai de {range}. Um dia trabalhado no dia de início já entra no período novo.",
cycleExampleCalendar:"Mês do calendário: o período de agora vai de {range}.",
cycleSavedMsg:"Pronto ✔ Seu mês agora começa no dia {start} e fecha no dia {close}. Os totais já somam nesse período ({range}).",
cycleCalendarMsg:"Pronto ✔ Voltou pro mês do calendário: do dia 1 ao último dia do mês ({range}).",
cycleInvalidMsg:"Digite dias de 1 a 31 — o início é sempre o dia seguinte ao fechamento (ex.: começa 16, fecha 15).",
cycleNote:"Vale para o funcionário ativo ({name}): cada pessoa pode ter o seu ciclo. Sem mexer aqui, o padrão é começar dia 16 e fechar dia 15.",
normalDayLbl:"⏱️ Horas normais por dia (jornada)",normalDayNote:"É a jornada normal do seu contrato: o que passar dela vira hora extra. Ex.: 7h45 no holerite = 07:45 aqui. Sem mexer, o app usa o seu horário padrão (entrada − saída − intervalos); sem horário padrão, 8h. Vale para o funcionário ativo e não apaga nem move nenhum dia lançado.",
copyrightLine:"© 2026 Reges Massao da Costa — Todos os direitos reservados",
employerNameLbl:"🏭 Empresa atual",
employerNamePh:"Nome da empresa onde você trabalha agora",
psEmployerLbl:"Empresa deste holerite",
pairTapHint:"Toque num mês para ver os valores",
pairCombined:"Juntos",
sumDayPay:" · 💴 {v}",
totalsEarned:" · 💴 Acumulado do mês: {v}",
slipCardTitle:"🧾 Holerite do mês",
slipIntro:"Ao receber o holerite, fotografe ele aqui: o app lê os totais, grava o mês com os valores oficiais e explica cada linha.",
slipBtn:"📷 Ler holerite de {month}",
slipHint:"Dica de foto: aproxime bem os quadros de totais (parte de cima do holerite), com boa luz e a folha reta. A foto fica só no seu aparelho.",
raioxBtn:"🔍 Raio-X deste mês",
slipChecked:"✔️ Mês conferido pelo holerite em {date}",
ocrEngine:"Baixando o leitor de japonês… (só na primeira vez; precisa de internet)",
ocrReading:"Lendo a foto… {pct}%",
ocrFail:"Não consegui ler tudo desta foto. Confira e complete os valores abaixo — dá pra salvar mesmo assim.",
reviewTitle:"Confira a leitura e corrija o que estiver errado",
psGrossLbl:"Bruto total (¥)",
psNetLbl:"Líquido (¥)",
psDaysLbl:"Dias trabalhados",
psOtLbl:"Horas extras (h)",
psNightLbl:"Horas noturnas (h)",
psEarnTitle:"💴 Pagamentos",
psDedTitle:"🧾 Descontos",
psAddLine:"＋ Adicionar linha",
psCustom:"Outro (digitar o nome)",
psLineName:"Nome da linha (como está no holerite)",
psSaveBtn:"Salvar leitura do mês",
psCancelBtn:"Cancelar",
psCheckOk:"✔️ As contas fecham com os totais.",
psCheckWarn:"⚠️ Diferença de {diff} entre as linhas e os totais — confira no holerite original.",
slipDisclaimer:"Guarde o holerite original (papel ou PDF da empresa). Este app apenas organiza e explica as informações — ele não substitui o documento oficial. Para prefeitura, impostos ou qualquer questão com o empregador, vale sempre o original.",
raioxTitle:"🔍 Raio-X de {month}",
raioxUnknown:"Item não reconhecido",
raioxUnknownNote:"Confira este item no holerite original ou pergunte ao empregador.",
raioxDisclaimer:"Explicação educativa, a partir da leitura salva. Não substitui o holerite original nem orientação profissional (contador, advogado ou Hello Work).",
raioxClose:"Fechar",
psSavedMsg:"Leitura salva! O mês agora usa os valores do holerite.",
psNeedValues:"Preencha pelo menos o bruto e o líquido para salvar.",
themeToggle:"Alternar tema",
prevMonth:"Mês anterior",
nextMonth:"Próximo mês",
closeEditor:"Fechar",
navHome:"Início",navCalc:"Calculadora",navWork:"Jornada",navCouple:"Casal",navSettings:"Ajustes",
homeNetMonth:"Líquido do mês",
punchTitle:"⏰ Ponto de hoje",
punchThumbHint:"👇 O botão do ponto fica fixo embaixo, perto do polegar.",
punchStdBtn:"Lançar o dia pelo horário padrão",
metricGross:"💴 Bruto",metricDays:"📅 Dias trabalhados",metricHours:"⏱️ Horas",metricOvertime:"➕ Extras",
yukiuTitle:"🏖️ Yukiu",yukiuLeftWord:"restam",
dashTitle:"📈 Evolução mensal",dashSubtitle:"Comparação automática com o mês anterior.",
loadingDash:"Carregando evolução mensal…",
backupNowBtn:"Fazer backup agora",
vsPrevMonth:"vs. mês anterior",
homeYukiuUsedOf:"{used} usado(s) de {total} dia(s) cadastrados",
homeYukiuRegister:"Cadastre o total de dias de yukiu na aba Jornada.",
punchOutBtn:"🔴 Registrar saída · agora {time}",
punchInBtn:"🟢 Registrar entrada · agora {time}",
punchOpenToday:"🟢 Entrada registrada às {time} — você está trabalhando. Os intervalos do padrão entram sozinhos quando você bater a saída.",
punchOpenYesterday:"🟢 Entrada de ontem às {time} ainda em aberto — bata a saída pra fechar aquele dia.",
punchYukiuBtn:"✏️ Hoje é yukiu — tocar pra ver",
punchYukiuStatus:"Yukiu de {days} dia já lançado hoje.",
punchClosedBtn:"✏️ Hoje fechado — tocar pra editar",
punchClosedStatus:"✔️ {in} → {out} · {hours} trabalhadas{ot}.",
punchClosedOt:" · {hours} de hora extra",
punchIdleStatus:"Toque ao chegar: a entrada fica gravada com a hora do relógio e os intervalos do padrão entram automaticamente.",
decisionQuestion:"O dia {date} ficou sem saída (entrada às {time}). Quer corrigir esse dia?",
decisionFix:"✏️ Corrigir esse dia",
decisionLater:"Deixar pra depois",
decisionNote:"Corrigir abre o dia no editor, pra você pôr a saída certa. Nada é apagado e nenhum horário é inventado.",
calcTitle:"💴 Calculadora salarial",
modeHourly:"💴 Por hora",modeMonthly:"👔 Mensal / Seishain",
hourlyRate:"Valor por hora (¥)",monthlySalary:"Salário mensal (¥)",baseHours:"Horas-base / mês",
normalHours:"Horas normais",overtimeHours:"Horas extras (25%)",
offHours:"Horas em folga trabalhada",offPercent:"Adicional da folga — dia todo (%)",
nightPercent:"Adicional noturno (%)",nightHours:"Horas noturnas",
nightFixed:"Adicional noturno por dia (¥)",nightDays:"Dias de trabalho noturno",
mealMonthly:"Refeição / benefício mensal (¥)",otherAllowance:"Outros adicionais (¥)",
summerBonus:"Bônus de verão (¥)",summerBonusMonth:"Bônus de verão cai em",
winterBonus:"Bônus de inverno (¥)",winterBonusMonth:"Bônus de inverno cai em",
deductionMode:"Modo de descontos",dedModePercent:"Estimativa (%)",dedModeDetailed:"Detalhado (¥)",
deductionPct:"Descontos estimados (%)",
detailedTitle:"🧾 Descontos detalhados",detailedHint:"Use esta opção quando quiser reproduzir o holerite real.",
employmentInsurance:"Seguro emprego (¥)",incomeTax:"Imposto de renda (¥)",advanceSalary:"Salário adiantado (¥)",
utilities:"Água / luz / gás (¥)",rentDeduction:"Aluguel (¥)",otherDeduction:"Outros descontos (¥)",
resOff:"Folga trabalhada",resBonus:"Bônus do mês (parcela)",resGross:"Bruto mensal",
resOtherDed:"Outros descontos",resTotalDed:"Total de descontos",resNet:"Líquido estimado",resRate:"Hora-base calculada",
dedMandatory:"Descontos obrigatórios",dedEstimated:"Descontos estimados",
calcBtn:"Calcular",
month1:"janeiro",month2:"fevereiro",month3:"março",month4:"abril",month5:"maio",month6:"junho",month7:"julho",month8:"agosto",month9:"setembro",month10:"outubro",month11:"novembro",month12:"dezembro",
workTitle:"📅 Controle de Jornada",workSubtitle:"Registre entrada, intervalo e saída de cada dia.",
yukiuTotalLabel:"Dias de yukiu cadastrados",
yukiuNote:"Marque o yukiu no editor do dia (toque no dia no calendário): o saldo diminui sozinho. Se apagar ou desmarcar o dia, o saldo volta.",
stdTitle:"⏰ Horário padrão — registro rápido",
labelIn:"Entrada",labelOut:"Saída",
stdBreaksTitle:"Intervalos padrão",addBreakBtn:"+ Adicionar intervalo",
stdNote:"Salvo automaticamente. Estes horários e intervalos entram sozinhos quando você bate o ponto (entrada/saída pelo relógio) ou lança o dia pelo horário padrão na tela Início. Cada funcionário tem o seu.",
wd0:"Dom",wd1:"Seg",wd2:"Ter",wd3:"Qua",wd4:"Qui",wd5:"Sex",wd6:"Sáb",
dayYukiuLabel:"🏖️ Yukiu neste dia",yukiuNo:"Não",yukiuFull:"Dia inteiro",yukiuHalf:"Meio dia",
dayOffLabel:"💪 Tipo do dia",offNormal:"Dia normal",offAsNormal:"Folga trabalhada — paga como dia normal",off25:"Folga trabalhada — +25% o dia todo",off35:"Folga trabalhada — +35% o dia todo",
breaksTitle:"⏸️ Intervalos (kyukei) — não remunerados",
noteLabel:"Observação (opcional)",notePlaceholder:"Ex.: turno noturno",
saveDayBtn:"💾 Salvar dia",deleteBtn:"🗑️ Excluir",
historyTitle:"📋 Histórico do mês",
yukiuRegisterPrompt:"🏖️ Cadastre acima o total de dias de yukiu deste funcionário para acompanhar o saldo.",
yukiuBalance:"🏖️ Yukiu: usados {used} · restam {left} de {total} dia(s)",
ariaBreakStart:"Início do intervalo",ariaBreakEnd:"Fim do intervalo",
ariaBreakStartStd:"Saída para o intervalo",ariaBreakEndStd:"Retorno do intervalo",ariaRemoveBreak:"Remover intervalo",
editorYukiuSummary:"🏖️ Dia de yukiu ({label}) — será descontado do saldo ao salvar. Não precisa preencher entrada e saída.",
halfDay:"meio dia",fullDay:"dia inteiro",
sumWorked:"⏱️ Trabalhado: {hours}",sumBreak:" · intervalo {hours}",sumOvertime:" · Extra: {hours}",
sumOff:" · 💪 Folga trabalhada (+{rate}% o dia todo)",sumNight:" · 🌙 Noturno: {hours}",sumNightDay:" · 1 dia noturno",
sumYukiu:" · 🏖️ Yukiu: {label}",sumFillInOut:"Preencha entrada e saída para calcular.",
alertInOut:"Informe pelo menos a entrada e a saída.",
histEmpty:"Nenhum dia registrado neste mês.",
histOffNormal:" · 💪 folga (como dia normal)",histOffPct:" · 💪 folga +{rate}%",
histYukiu:" · 🏖️ yukiu ({label})",histYukiuOnly:"🏖️ Yukiu ({label})",
totalsLine:"{days} dia(s) · {hours} · Normais: {normal} · Extras: {overtime}{off} · Noturnas: {night} · Dias noturnos: {nightDays}{yukiu}",
totalsOff:" · 💪 Folga: {hours}",totalsYukiu:" · 🏖️ Yukiu no mês: {days} dia(s)",
viewDaysTitle:"Ver os dias deste mês",
metricGrossMonth:"💴 Bruto mensal",metricNetMonth:"💰 Líquido mensal",metricHoursWorked:"⏱️ Horas trabalhadas",
metricOt:"➕ Horas extras",metricNight:"🌙 Horas noturnas",metricDaysWorked:"📅 Dias trabalhados",
chartGross:"💴 Bruto por mês",chartNet:"💰 Líquido por mês",chartHours:"⏱️ Horas trabalhadas por mês",
chartOt:"➕ Horas extras por mês",chartNight:"🌙 Horas noturnas por mês",chartDays:"📅 Dias trabalhados por mês",
dashNote:"Mostrando os últimos 6 meses até <strong>{month}</strong>. As horas e dias vêm dos dias lançados em cada período do ciclo. Bruto e líquido usam o valor salvo em cada mês; no mês selecionado, se ainda não houver histórico salvo, o painel usa o cálculo atual da calculadora. <strong>Toque em um mês em qualquer gráfico</strong> para abrir os dias dele no controle de jornada (entrada, saída e intervalos).",
coupleTitle:"👥 Funcionários — visão do casal",coupleSubtitle:"Líquido de cada funcionário no mês selecionado e o total dos dois juntos.",
empActiveSuffix:" (ativo)",empActiveBadge:"ativo",
coupleCardLine:"bruto {gross} · {days} dia(s) no mês",
coupleTotalTitle:"💑 Total do casal — {month}",
coupleNoData:"sem dados de {names}",coupleSumNote:"soma dos líquidos do mês selecionado",
coupleNote:"Últimos 6 meses até <strong>{month}</strong>, cada funcionário na sua cor. Meses passados usam o valor salvo ao tocar em <strong>Calcular</strong>; sem valor salvo, o painel estima pelas configurações e dias de cada funcionário. Toque num mês para abrir os dias do funcionário ativo.",
manageTitle:"⚙️ Gerenciar funcionários",
btnRename:"Renomear",btnDeleteEmp:"Excluir",btnAddEmp:"＋ Adicionar funcionário",
promptEmpName:"Nome do funcionário:",promptEmpRename:"Novo nome:",
alertPrincipalDelete:"O funcionário principal não pode ser excluído.",
alertActiveDelete:"Troque o funcionário ativo antes de excluir este.",
confirmDeleteEmp:"Excluir {name} e todos os dados dele(a)? Não tem volta — exporte um backup antes, se precisar.",
loadingEmployees:"Carregando funcionários…",
annualTitle:"📆 Resumo anual",annualSubtitle:"Totais do ano por funcionário — útil na declaração de fim de ano.",
annGross:"💴 Bruto no ano",annNet:"💰 Líquido no ano",annDays:"📅 Dias trabalhados",annHours:"⏱️ Horas",annOt:"➕ Extras",annYukiu:"🏖️ Yukiu usado",
annYukiuVal:"{v} dia(s)",
annCoupleTotal:"💑 Total do casal em {year} (líquido)",annCoupleGross:"Bruto somado: {gross}",
annNote:"Bruto e líquido somam o valor salvo de cada período do ciclo de cada funcionário (ou a estimativa das configurações, quando o período ainda não foi salvo na calculadora). Dias e horas somam os 12 períodos que fecham no ano; o yukiu conta o ano do calendário.",
activeEmployeeLabel:"👤 Funcionário ativo",
ownerLabel:"📱 Este aparelho é de",
ownerNone:"— sem dono definido —",
ownerNote:"O app abre sempre no perfil do dono deste aparelho, e o texto do Salro Link avisa a IA de quem são os dados. O dono fica salvo só neste aparelho — não viaja no backup.",
employeeNote:"Tudo o que você preencher — calculadora e controle de jornada — fica salvo para este funcionário. Para lançar os dados da outra pessoa, troque o funcionário aqui.",
langTitle:"🌐 Idioma",langNote:"O idioma escolhido vale só para este aparelho.",langLabel:"Idioma do aplicativo",
backupTitle:"💾 Backup dos dados",
backupDesc:"Seus dias registrados e configurações ficam salvos só neste aparelho. Exporte um arquivo de backup e guarde em local seguro (Arquivos, e-mail ou nuvem). Se um dia precisar, importe o arquivo e tudo volta como estava.",
exportBtn:"⬇️ Exportar backup",importBtn:"⬆️ Importar backup",mergeBtn:"🔀 Juntar backup de outro celular",
backupNoneYet:"⚠️ Você ainda não exportou nenhum backup. Seus registros ficam só neste aparelho — exporte um arquivo e guarde em local seguro.",
backupOld:"⚠️ Último backup em {when} — já faz {age} dia(s). Exporte um novo pra manter seus registros protegidos.",
backupOk:"✔️ Último backup em {when} (há {age} dia(s)). Tudo certo por aqui.",
homeBackupNever:"Você tem dias registrados e ainda não exportou nenhum backup. Se o aparelho der problema, o histórico se perde.",
homeBackupOld:"Faz {age} dia(s) que você não exporta um backup (último em {when}). Toque no botão pra exportar e manter o histórico protegido.",
exportDone:"Backup exportado com {days} dia(s) registrados. Guarde o arquivo em local seguro.",
unknownDate:"data desconhecida",
importConfirm:"Importar o backup de {when}, com {days} dia(s) registrados? Os dados atuais serão substituídos pelos do arquivo.",
importDone:"Backup importado com sucesso. Recarregando o app…",
invalidBackup:"Arquivo de backup inválido. Nada foi alterado.",
mergeNoData:"Este arquivo não tem dados de funcionário para juntar.",
mergeNewTag:" (novo — será criado)",
mergeLine:"• {name}: {days} dia(s){tag}",
mergeConfirm:"Juntar o backup de {when} com os dados deste aparelho?\n\n{desc}\n\nOs dias entram no funcionário de mesmo nome. Se o mesmo dia existir nos dois aparelhos, vale a cópia do arquivo. Nenhum dado atual é apagado.",
mergeDone:"Backup juntado com sucesso: {days} dia(s) incorporados. Recarregando o app…",
driveTitle:"☁️ Nuvem (Google Drive)",
driveDesc:"Guarde o backup num arquivo no SEU Google Drive, usando a sua ponte (script). O app fala só com o seu script: enviar manda o backup atual pra nuvem; baixar junta o backup da nuvem com os dados deste aparelho, sem apagar nada.",
driveUrlLbl:"Link do script",
driveUrlPh:"Cole o link do script (termina em /exec)",
driveKeyLbl:"Chave secreta",
driveKeyPh:"A mesma chave colocada no script",
driveSaveBtn:"Salvar link e chave",
linkTitle:"🔗 Salro Link — Conectar minha IA",
linkDesc:"Gere o texto de conexão deste app e cole numa conversa com o SEU assistente (Muse). Ele passa a ler os seus dados, lançar registros e te avisar — seguindo as regras de segurança que vão embutidas no texto.",
linkCopyBtn:"Copiar texto de conexão",
linkWarn:"⚠️ O texto contém a chave da ponte — ela é uma senha. Cole só no seu próprio assistente, nunca em grupos ou com outras pessoas.",
linkNeed:"Configure a nuvem acima primeiro: cole o link e a chave da ponte e toque em Salvar link e chave.",
linkCopied:"Texto de conexão copiado ✔ Agora é só colar numa conversa com o seu Muse.",
linkCopyFail:"Não consegui copiar automaticamente. Tente de novo.",
driveSaved:"✔️ Link e chave salvos neste aparelho.",
driveUpBtn:"⬆️ Enviar backup pra nuvem",
driveDownBtn:"⬇️ Baixar da nuvem e juntar",
driveSyncLine:"Envio: {up} · Baixa: {down}",
syncOk:"☁️ Sincronizado{when}",syncPending:"☁️ Pendente — vai enviar sozinho",syncBusy:"☁️ Sincronizando…",
driveNever:"nunca",
driveNeedConfig:"Primeiro cole o link do script e a chave secreta, e toque em Salvar.",
driveSending:"Enviando pra nuvem…",
driveUpDone:"✔️ Backup enviado pra nuvem com {days} dia(s).",
driveOverwriteWarn:"⚠️ A nuvem tem {remote} dia(s) registrado(s) e este aparelho tem {local}. Enviar agora substituiria o backup maior pelo menor — dias podem sumir.\n\nBaixe da nuvem e junte primeiro, se for o caso. Enviar mesmo assim?",
confirmDeleteDay:"Excluir o dia {date}? Não tem volta.",
driveReading:"Consultando a nuvem…",
driveNoRemote:"Ainda não há backup na nuvem. Envie o primeiro pelo botão de enviar.",
driveUnauthorized:"❌ O script recusou a chave. Confira se a chave salva aqui é igual à chave do script.",
driveNetError:"❌ Não consegui falar com o script. Confira o link e a conexão com a internet.",
driveBadData:"❌ O que veio da nuvem não é um backup válido. Nada foi alterado.",
driveNewer:"☁️ Há um backup mais novo na nuvem (de {date}). Se quiser trazer pra este aparelho, toque em “Baixar da nuvem e juntar”.",
driveDismiss:"Fechar aviso",
homeDashTitle:"Painel do mês",homeDashSub:"Resumo interativo: toque nas barras e na composição.",kpiAccumulated:"💴 Acumulado do mês",dashCalcHint:"Toque num mês para abri-lo na calculadora",compTitle:"🧩 Composição do mês (jornada)",compBase:"Base",compOvertime:"Horas extras",compNight:"Adicional noturno",compOff:"Folga trabalhada",compTapHint:"Toque numa parte para ver o valor",compEmpty:"Sem dias lançados neste mês.",
undoBtn:"↩️ Desfazer última alteração",undoDone:"Pronto — voltei para como estava antes.",calcMonthNote:"Os valores da calculadora são de {month}: cada mês guarda os seus próprios valores.",estLineDays:"Pelos dias lançados: {v}",
bonusBtn:"🎁 Lançar bônus",bonusTitle:"🎁 Bônus do mês",bonusIntro:"Recebeu um bônus (demonstrativo separado)? Anote aqui: ele soma no total do mês sem mexer no holerite nem no resumo do salário.",bonusNetLbl:"Valor do bônus que caiu na conta (líquido ¥)",bonusGrossLbl:"Valor bruto do bônus (¥) — só se souber",bonusSaveBtn:"Salvar bônus",bonusCancelBtn:"Cancelar",bonusNeedValue:"Preencha o valor líquido do bônus.",bonusSavedMsg:"Bônus salvo! Ele já está somado no total do mês.",bonusLine:"🎁 Bônus lançado neste mês: {v}",bonusRemoveBtn:"Remover bônus",
compareBtn:"⚖️ Comparar holerite × meus dias",compareTitle:"⚖️ Holerite × meus dias lançados",cmpSlip:"Holerite",cmpManual:"Meus dias",cmpDiff:"Diferença",cmpGross:"Bruto",cmpNet:"Líquido",cmpDays:"Dias trabalhados",cmpOt:"Horas extras",cmpNight:"Horas noturnas",cmpHours:"Horas no mês",cmpEqual:"✔ igual",cmpNote:"A comparação usa a estimativa dos dias lançados à mão contra os valores oficiais do holerite.",
psEditBtn:"✏️ Editar leitura salva",
estBoxTitle:"📊 Estimativas a partir deste holerite",estShakaiMonth:"Seguros sociais (saúde + pensão + desemprego), por mês",estShakaiYear:"Seguros sociais, por ano",estJuminzeiYear:"Imposto de residência (juminzei), por ano",estTag:"ESTIMATIVA",estNote:"ESTIMATIVA: são projeções feitas a partir deste holerite. Os valores podem mudar quando a cobrança oficial chegar.",
hayadeLabel:"🚶 Hayade (saída antecipada)",hayadeNo:"Não",hayadeYes:"Sim — saí mais cedo",histHayade:" · 🚶 hayade",sumHayade:" · 🚶 hayade",
slipTapHint:"Toque numa linha para ver o detalhe",slipGrossDetail:"Bruto é o salário inteiro, antes dos descontos. É dele que saem todas as porcentagens desta folha.",slipNetDetail:"Líquido é o que cai na conta, depois dos descontos. É o número grande no topo da tela.",slipDedDetail:"Desconto é a parte do bruto que não cai na conta. A porcentagem mostra quanto do bruto ele representa.",slipEstNote:"ESTIMATIVA pelos dias lançados — pode mudar quando o holerite chegar. O papel da empresa é sempre a verdade.",slipEmpty:"Ainda sem valores neste mês. Lance os dias na aba Jornada ou leia o holerite na aba Calculadora.",calcWinGross:"💴 Bruto",calcWinOvertime:"➕ Horas extras",calcWinNight:"🌙 Adicional noturno",calcWinDeductions:"🧾 Descontos",calcWinHint:"Toque numa janelinha para editar só ela. O resultado fica fixo embaixo, perto do polegar.",calcResultHint:"Resultado — toque para ver todas as linhas",dayAbsenceLabel:"🚫 Falta neste dia",absenceNo:"Não",absenceYes:"Sim — faltei",punchAbsenceBtn:"✏️ Hoje é falta — tocar pra ver",punchAbsenceStatus:"Falta lançada hoje. Toque no botão para ver ou corrigir o dia.",editorAbsenceSummary:"🚫 Falta neste dia — sem horas trabalhadas.",histAbsence:"🚫 falta",legendWork:"Trabalho",legendOff:"Folga",legendYukiu:"Yukiu",legendAbsence:"Falta",legendOffWorked:"Folga trabalhada",coupleHousePct:"{pct} do total da casa",
copyPrevBtn:"📋 Copiar dia anterior",copyPrevNone:"Não encontrei nenhum dia anterior lançado para copiar.",
xlsxBtn:"📊 Exportar Excel (.xlsx)",xlsxSheetDays:"Dias",xlsxSheetSummary:"Resumo",xlsxColDate:"Data",xlsxColIn:"Entrada",xlsxColOut:"Saída",xlsxColBreaks:"Intervalos",xlsxColHours:"Horas",xlsxColNormal:"Normais",xlsxColOt:"Extras",xlsxColNight:"Noturnas",xlsxColOff:"Folga %",xlsxColYukiu:"Yukiu",xlsxColPay:"Valor do dia (¥)",xlsxColNote:"Observação",xlsxSumGross:"Bruto (¥)",xlsxSumNet:"Líquido (¥)",xlsxSumEstGross:"Bruto estimado pelos dias (¥)",xlsxSumEstNet:"Líquido estimado pelos dias (¥)",xlsxSumBonus:"Bônus lançado (¥)",xlsxSumDays:"Dias trabalhados",xlsxSumHours:"Horas no mês",xlsxMonth:"Mês",pctOfGross:"{pct} do bruto",xlsxPctGross:"% do bruto",xlsxSumDed:"Descontos (¥)"
},
ja:{
appSubtitle:"給与計算と勤務管理",
copyrightLine:"© 2026 Reges Massao da Costa — 無断転載・複製を禁じます",
employerNameLbl:"🏭 現在の勤務先",
employerNamePh:"今働いている会社名",
psEmployerLbl:"この明細の会社",
pairTapHint:"月をタップすると金額が表示されます",
pairCombined:"合計",
sumDayPay:" · 💴 {v}",
totalsEarned:" · 💴 月の累計：{v}",
slipCardTitle:"🧾 今月の給与明細",
slipIntro:"給与明細を受け取ったら写真を撮ってください。合計を読み取り、正式な金額で月を保存し、各項目を説明します。",
slipBtn:"📷 {month}の明細を読む",
slipHint:"撮影のコツ：明細の上部にある合計欄に近づけて、明るい場所でまっすぐ撮ってください。写真は端末の中だけに残ります。",
raioxBtn:"🔍 今月の明細チェック",
slipChecked:"✔️ {date}に明細で確認済み",
ocrEngine:"日本語リーダーをダウンロード中…（初回のみ・要インターネット）",
ocrReading:"写真を読み取り中… {pct}%",
ocrFail:"この写真では全部読めませんでした。下の金額を確認・入力してください。そのまま保存できます。",
reviewTitle:"読み取り結果を確認し、間違いを直してください",
psGrossLbl:"総支給額 (¥)",
psNetLbl:"差引支給額 (¥)",
psDaysLbl:"出勤日数",
psOtLbl:"残業時間 (h)",
psNightLbl:"深夜時間 (h)",
psEarnTitle:"💴 支給",
psDedTitle:"🧾 控除",
psAddLine:"＋ 行を追加",
psCustom:"その他（名前を入力）",
psLineName:"項目名（明細の表記どおり）",
psSaveBtn:"この月の読み取りを保存",
psCancelBtn:"キャンセル",
psCheckOk:"✔️ 合計と一致しています。",
psCheckWarn:"⚠️ 項目と合計に{diff}の差があります — 元の明細で確認してください。",
slipDisclaimer:"給与明細の原本（紙または会社のPDF）は必ず保管してください。このアプリは情報の整理と説明のためのもので、公式書類の代わりにはなりません。役所・税金・会社との手続きでは常に原本が有効です。",
raioxTitle:"🔍 {month}の明細チェック",
raioxUnknown:"不明な項目",
raioxUnknownNote:"元の明細で確認するか、会社に聞いてください。",
raioxDisclaimer:"保存した読み取りに基づく説明です。原本や専門家（税理士・弁護士・ハローワーク）の代わりにはなりません。",
raioxClose:"閉じる",
psSavedMsg:"保存しました。この月は明細の金額で表示されます。",
psNeedValues:"保存には総支給額と差引支給額が必要です。",
themeToggle:"テーマを切り替え",
prevMonth:"前の月",
nextMonth:"次の月",
closeEditor:"閉じる",
navHome:"ホーム",navCalc:"給与計算",navWork:"勤務",navCouple:"カップル",navSettings:"設定",
homeNetMonth:"今月の手取り",
punchTitle:"⏰ 今日の打刻",
punchThumbHint:"👇 打刻ボタンは下に固定されています。親指の近くです。",
punchStdBtn:"標準スケジュールで今日を入力",
metricGross:"💴 総支給",metricDays:"📅 出勤日数",metricHours:"⏱️ 時間",metricOvertime:"➕ 残業",
yukiuTitle:"🏖️ 有給",yukiuLeftWord:"残り",
dashTitle:"📈 月ごとの推移",dashSubtitle:"前月と自動で比較します。",
loadingDash:"月ごとの推移を読み込み中…",
backupNowBtn:"今すぐバックアップ",
vsPrevMonth:"・前月比",
homeYukiuUsedOf:"登録 {total} 日のうち {used} 日使用済み",
homeYukiuRegister:"勤務タブで有給の総日数を登録してください。",
punchOutBtn:"🔴 退勤を記録 · 現在 {time}",
punchInBtn:"🟢 出勤を記録 · 現在 {time}",
punchOpenToday:"🟢 {time} に出勤を記録しました — 勤務中です。標準の休憩は退勤を押したときに自動で入ります。",
punchOpenYesterday:"🟢 昨日の {time} の出勤がまだ開いています — 退勤を押してその日を閉じてください。",
decisionQuestion:"{date} は退勤が未記録です（出勤 {time}）。この日を直しますか？",decisionFix:"✏️ この日を直す",decisionLater:"あとで",decisionNote:"直すを押すとその日の編集が開きます。データは消えず、時刻が勝手に入ることもありません。",
punchYukiuBtn:"✏️ 今日は有給 — タップして表示",
punchYukiuStatus:"今日は有給 {days} 日が入力済みです。",
punchClosedBtn:"✏️ 今日は確定済み — タップして編集",
punchClosedStatus:"✔️ {in} → {out} · 勤務 {hours}{ot}。",
punchClosedOt:" · 残業 {hours}",
punchIdleStatus:"到着したらタップ：時計の時刻で出勤が記録され、標準の休憩が自動で入ります。",
calcTitle:"💴 給与計算",
modeHourly:"💴 時給",modeMonthly:"👔 月給 / 正社員",
hourlyRate:"時給 (¥)",monthlySalary:"月給 (¥)",baseHours:"月の基本時間",
normalHours:"通常時間",overtimeHours:"残業時間 (25%)",
offHours:"休日出勤の時間",offPercent:"休日出勤の割増 — 一日分 (%)",
nightPercent:"深夜割増 (%)",nightHours:"深夜時間",
nightFixed:"深夜手当 / 日 (¥)",nightDays:"深夜勤務の日数",
mealMonthly:"食事・手当 / 月 (¥)",otherAllowance:"その他の手当 (¥)",
summerBonus:"夏のボーナス (¥)",summerBonusMonth:"夏のボーナスの月",
winterBonus:"冬のボーナス (¥)",winterBonusMonth:"冬のボーナスの月",
deductionMode:"控除の方式",dedModePercent:"概算 (%)",dedModeDetailed:"詳細 (¥)",
deductionPct:"概算控除 (%)",
detailedTitle:"🧾 詳細な控除",detailedHint:"実際の給与明細を再現したいときに使います。",
employmentInsurance:"雇用保険 (¥)",incomeTax:"所得税 (¥)",advanceSalary:"前払い給与 (¥)",
utilities:"水道・光熱費 (¥)",rentDeduction:"家賃 (¥)",otherDeduction:"その他の控除 (¥)",
resOff:"休日出勤",resBonus:"今月のボーナス",resGross:"月の総支給",
resOtherDed:"その他の控除",resTotalDed:"控除の合計",resNet:"手取り（概算）",resRate:"計算上の時給",
dedMandatory:"必須の控除",dedEstimated:"概算の控除",
calcBtn:"計算する",
month1:"1月",month2:"2月",month3:"3月",month4:"4月",month5:"5月",month6:"6月",month7:"7月",month8:"8月",month9:"9月",month10:"10月",month11:"11月",month12:"12月",
workTitle:"📅 勤務管理",workSubtitle:"毎日の出勤・休憩・退勤を記録します。",
yukiuTotalLabel:"登録した有給の日数",
yukiuNote:"有給はその日の編集画面でマークします（カレンダーの日をタップ）：残高は自動で減ります。日を消すかマークを外すと、残高は戻ります。",
stdTitle:"⏰ 標準スケジュール — クイック入力",
labelIn:"出勤",labelOut:"退勤",
stdBreaksTitle:"標準の休憩",addBreakBtn:"＋ 休憩を追加",
stdNote:"自動で保存されます。この時刻と休憩は、打刻したときや、ホーム画面で標準スケジュール入力をしたときに自動で入ります。従業員ごとに別々です。",
wd0:"日",wd1:"月",wd2:"火",wd3:"水",wd4:"木",wd5:"金",wd6:"土",
dayYukiuLabel:"🏖️ この日の有給",yukiuNo:"なし",yukiuFull:"一日",yukiuHalf:"半日",
dayOffLabel:"💪 日の種類",offNormal:"通常の日",offAsNormal:"休日出勤 — 通常の日として支払い",off25:"休日出勤 — 一日中 +25%",off35:"休日出勤 — 一日中 +35%",
breaksTitle:"⏸️ 休憩（kyukei）— 無給",
noteLabel:"メモ（任意）",notePlaceholder:"例：夜勤",
saveDayBtn:"💾 保存",deleteBtn:"🗑️ 削除",
historyTitle:"📋 今月の履歴",
yukiuRegisterPrompt:"🏖️ 上にこの従業員の有給の総日数を登録すると、残高を確認できます。",
yukiuBalance:"🏖️ 有給：使用 {used} · 残り {left} / {total} 日",
ariaBreakStart:"休憩の開始",ariaBreakEnd:"休憩の終了",
ariaBreakStartStd:"休憩に入る時刻",ariaBreakEndStd:"休憩から戻る時刻",ariaRemoveBreak:"休憩を削除",
editorYukiuSummary:"🏖️ 有給の日（{label}）— 保存すると残高から引かれます。出勤と退勤の入力は不要です。",
halfDay:"半日",fullDay:"一日",
sumWorked:"⏱️ 勤務：{hours}",sumBreak:" · 休憩 {hours}",sumOvertime:" · 残業：{hours}",
sumOff:" · 💪 休日出勤（一日中 +{rate}%)",sumNight:" · 🌙 深夜：{hours}",sumNightDay:" · 深夜勤務 1日",
sumYukiu:" · 🏖️ 有給：{label}",sumFillInOut:"出勤と退勤を入力すると計算します。",
alertInOut:"少なくとも出勤と退勤を入力してください。",
histEmpty:"今月はまだ記録がありません。",
histOffNormal:" · 💪 休日出勤（通常払い）",histOffPct:" · 💪 休日出勤 +{rate}%",
histYukiu:" · 🏖️ 有給（{label}）",histYukiuOnly:"🏖️ 有給（{label}）",
totalsLine:"{days} 日 · {hours} · 通常：{normal} · 残業：{overtime}{off} · 深夜：{night} · 深夜日数：{nightDays}{yukiu}",
totalsOff:" · 💪 休日出勤：{hours}",totalsYukiu:" · 🏖️ 今月の有給：{days} 日",
viewDaysTitle:"この月の日を見る",
metricGrossMonth:"💴 月の総支給",metricNetMonth:"💰 月の手取り",metricHoursWorked:"⏱️ 勤務時間",
metricOt:"➕ 残業時間",metricNight:"🌙 深夜時間",metricDaysWorked:"📅 出勤日数",
chartGross:"💴 月ごとの総支給",chartNet:"💰 月ごとの手取り",chartHours:"⏱️ 月ごとの勤務時間",
chartOt:"➕ 月ごとの残業時間",chartNight:"🌙 月ごとの深夜時間",chartDays:"📅 月ごとの出勤日数",
dashNote:"直近6か月（<strong>{month}</strong>まで）を表示しています。時間と日数はカレンダーから来ています。総支給と手取りは各月に保存された値を使い、選択中の月に保存値がない場合は現在の計算を使います。<strong>グラフの月をタップ</strong>すると、その月の日が勤務管理で開きます。",
coupleTitle:"👥 従業員 — カップル表示",coupleSubtitle:"選択した月の各従業員の手取りと、2人の合計です。",
empActiveSuffix:"（使用中）",empActiveBadge:"使用中",
coupleCardLine:"総支給 {gross} · 今月 {days} 日",
coupleTotalTitle:"💑 カップル合計 — {month}",
coupleNoData:"{names} のデータなし",coupleSumNote:"選択した月の手取りの合計",
coupleNote:"<strong>{month}</strong>までの直近6か月。各従業員の色で表示します。過去の月は<strong>計算する</strong>を押したときに保存された値を使い、保存値がない場合は設定と勤務日から推定します。月をタップすると使用中の従業員の日が開きます。",
manageTitle:"⚙️ 従業員の管理",
btnRename:"名前を変更",btnDeleteEmp:"削除",btnAddEmp:"＋ 従業員を追加",
promptEmpName:"従業員の名前：",promptEmpRename:"新しい名前：",
alertPrincipalDelete:"メインの従業員は削除できません。",
alertActiveDelete:"先に使用中の従業員を切り替えてから削除してください。",
confirmDeleteEmp:"{name} とそのすべてのデータを削除しますか？元に戻せません — 必要なら先にバックアップを書き出してください。",
loadingEmployees:"従業員を読み込み中…",
annualTitle:"📆 年間まとめ",annualSubtitle:"従業員ごとの年間の合計 — 年末調整に便利です。",
annGross:"💴 年間の総支給",annNet:"💰 年間の手取り",annDays:"📅 出勤日数",annHours:"⏱️ 時間",annOt:"➕ 残業",annYukiu:"🏖️ 使用した有給",
annYukiuVal:"{v} 日",
annCoupleTotal:"💑 {year} 年のカップル合計（手取り）",annCoupleGross:"総支給の合計：{gross}",
annNote:"総支給と手取りは、各月に保存された値（まだ保存されていない月は設定からの推定）を合計しています。日数・時間・有給はカレンダーに記録された日から来ています。",
activeEmployeeLabel:"👤 使用中の従業員",
ownerLabel:"📱 この端末の持ち主",
ownerNone:"— 未設定 —",
ownerNote:"アプリは常にこの端末の持ち主のプロフィールで開き、Salro LinkのテキストでもAIにデータの持ち主を伝えます。持ち主はこの端末にだけ保存され、バックアップには入りません。",
employeeNote:"入力した内容 — 給与計算も勤務管理も — はこの従業員に保存されます。もう一人の分を入力するには、ここで従業員を切り替えてください。",
langTitle:"🌐 言語",langNote:"選んだ言語はこの端末にだけ適用されます。",langLabel:"アプリの言語",
backupTitle:"💾 データのバックアップ",
backupDesc:"記録した日と設定は、この端末の中だけに保存されます。バックアップファイルを書き出して、安全な場所（ファイル、メール、クラウド）に保管してください。必要なときに読み込めば、すべて元に戻ります。",
exportBtn:"⬇️ バックアップを書き出す",importBtn:"⬆️ バックアップを読み込む",mergeBtn:"🔀 別の端末のバックアップを合体",
backupNoneYet:"⚠️ まだバックアップを書き出していません。記録はこの端末の中だけにあります — ファイルを書き出して安全な場所に保管してください。",
backupOld:"⚠️ 最後のバックアップは {when} — {age} 日前です。新しいものを書き出して記録を守りましょう。",
backupOk:"✔️ 最後のバックアップは {when}（{age} 日前）。問題ありません。",
homeBackupNever:"記録した日があるのに、まだバックアップを書き出していません。端末に問題が起きると履歴が失われます。",
homeBackupOld:"バックアップの書き出しから {age} 日経っています（最後は {when}）。ボタンを押して書き出し、履歴を守りましょう。",
exportDone:"バックアップを書き出しました（{days} 日分）。ファイルを安全な場所に保管してください。",
unknownDate:"日付不明",
importConfirm:"{when} のバックアップ（{days} 日分）を読み込みますか？現在のデータはファイルの内容に置き換わります。",
importDone:"バックアップを読み込みました。アプリを再読み込みします…",
invalidBackup:"バックアップファイルが正しくありません。何も変更されていません。",
mergeNoData:"このファイルには合体できる従業員のデータがありません。",
mergeNewTag:"（新規 — 作成されます）",
mergeLine:"• {name}：{days} 日{tag}",
mergeConfirm:"{when} のバックアップをこの端末のデータに合体しますか？\n\n{desc}\n\n日は同名の従業員に入ります。同じ日が両方にある場合はファイル側が優先されます。現在のデータは削除されません。",
mergeDone:"合体が完了しました：{days} 日分を取り込みました。アプリを再読み込みします…",
driveTitle:"☁️ クラウド (Google Drive)",
driveDesc:"あなたの Google ドライブ内のファイルに、あなたのブリッジ（スクリプト）経由でバックアップを保存します。アプリが通信するのはあなたのスクリプトだけです。送信すると現在のバックアップがクラウドへ送られ、ダウンロードするとクラウドのバックアップをこの端末のデータに合体します（何も削除されません）。",
driveUrlLbl:"スクリプトのリンク",
driveUrlPh:"スクリプトのリンクを貼り付け（末尾は /exec）",
driveKeyLbl:"秘密キー",
driveKeyPh:"スクリプトに入れたのと同じキー",
driveSaveBtn:"リンクとキーを保存",
linkTitle:"🔗 Salro Link — AIとつなぐ",
linkDesc:"このアプリの接続テキストを生成して、あなたのAIアシスタント（Muse）との会話に貼り付けてください。データの読み取りや記録ができるようになります。安全ルールもテキストに含まれています。",
linkCopyBtn:"接続テキストをコピー",
linkWarn:"⚠️ テキストにはブリッジのキーが含まれます（パスワードと同じです）。自分のアシスタントにだけ貼ってください。",
linkNeed:"まず上のクラウドを設定してください：リンクとキーを貼って「リンクとキーを保存」を押してください。",
linkCopied:"接続テキストをコピーしました ✔ あとはMuseとの会話に貼るだけです。",
linkCopyFail:"自動でコピーできませんでした。もう一度お試しください。",
driveSaved:"✔️ リンクとキーをこの端末に保存しました。",
driveUpBtn:"⬆️ バックアップをクラウドへ送信",
driveDownBtn:"⬇️ クラウドからダウンロードして合体",
driveSyncLine:"送信: {up} · 取得: {down}",
driveNever:"まだ",
driveNeedConfig:"まずスクリプトのリンクと秘密キーを貼り付けて「保存」を押してください。",
driveSending:"クラウドへ送信中…",
driveUpDone:"✔️ バックアップをクラウドへ送信しました（{days} 日分）。",
driveOverwriteWarn:"⚠️ クラウドには {remote} 日分、この端末には {local} 日分の記録があります。このまま送信すると、多い方のバックアップが少ない方で上書きされ、記録が消えるおそれがあります。\n\n必要なら先にクラウドからダウンロードして結合してください。それでも送信しますか？",
confirmDeleteDay:"{date} の記録を削除しますか？元に戻せません。",
driveReading:"クラウドを確認中…",
driveNoRemote:"クラウドにはまだバックアップがありません。送信ボタンで最初のバックアップを送ってください。",
driveUnauthorized:"❌ スクリプトにキーを拒否されました。保存したキーがスクリプトのキーと同じか確認してください。",
driveNetError:"❌ スクリプトに接続できませんでした。リンクとインターネット接続を確認してください。",
driveBadData:"❌ クラウドから来たデータは有効なバックアップではありません。何も変更されていません。",
driveNewer:"☁️ クラウドにもっと新しいバックアップがあります（{date}）。この端末に取り込む場合は「クラウドからダウンロードして合体」を押してください。",
driveDismiss:"お知らせを閉じる",
homeDashTitle:"今月のパネル",homeDashSub:"インタラクティブな概要：バーと構成をタップできます。",kpiAccumulated:"💴 月の累計",dashCalcHint:"月をタップすると給料計算で開きます",compTitle:"🧩 今月の構成（勤務）",compBase:"基本給",compOvertime:"残業代",compNight:"深夜手当",compOff:"休日出勤",compTapHint:"部分をタップすると金額が表示されます",compEmpty:"この月の勤務記録はまだありません。",
undoBtn:"↩️ 元に戻す",undoDone:"元に戻しました。",calcMonthNote:"計算の値は{month}のものです。月ごとに別々に保存されます。",estLineDays:"勤務記録からの計算: {v}",
bonusBtn:"🎁 ボーナスを入力",bonusTitle:"🎁 今月のボーナス",bonusIntro:"ボーナス（別の明細）を受け取ったらここに入力してください。月の合計に加算されますが、給与明細や給料の概要には影響しません。",bonusNetLbl:"口座に入ったボーナス額（手取り ¥）",bonusGrossLbl:"ボーナスの総額（¥）— 分かる場合のみ",bonusSaveBtn:"ボーナスを保存",bonusCancelBtn:"キャンセル",bonusNeedValue:"ボーナスの手取り額を入力してください。",bonusSavedMsg:"ボーナスを保存しました。月の合計に加算されています。",bonusLine:"🎁 今月入力したボーナス: {v}",bonusRemoveBtn:"ボーナスを削除",
compareBtn:"⚖️ 明細と記録を比べる",compareTitle:"⚖️ 給与明細 × 勤務記録",cmpSlip:"給与明細",cmpManual:"勤務記録",cmpDiff:"差",cmpGross:"総支給",cmpNet:"手取り",cmpDays:"勤務日数",cmpOt:"残業時間",cmpNight:"深夜時間",cmpHours:"月の総時間",cmpEqual:"✔ 同じ",cmpNote:"手入力の勤務記録からの見積もりと、給与明細の公式な値を比べています。",
psEditBtn:"✏️ 保存した読み取りを編集",
estBoxTitle:"📊 この明細からの見積もり",estShakaiMonth:"社会保険（健康・年金・雇用）、月額",estShakaiYear:"社会保険、年額",estJuminzeiYear:"住民税、年額",estTag:"見積もり",estNote:"見積もり：この明細からの推定です。正式な請求が届くと金額が変わることがあります。",
hayadeLabel:"🚶 早帰り（ハヤデ）",hayadeNo:"いいえ",hayadeYes:"はい — 早く帰りました",histHayade:" · 🚶 早帰り",sumHayade:" · 🚶 早帰り",
slipTapHint:"行をタップすると詳細が見られます",slipGrossDetail:"総支給は控除前の給与全体です。このシートの割合はすべて総支給に対するものです。",slipNetDetail:"手取りは控除後に口座に入る金額です。画面上部の大きな数字です。",slipDedDetail:"控除は総支給のうち口座に入らない分です。割合は総支給に占める分を示します。",slipEstNote:"勤務日の記録からの推定です — 明細が届くと変わることがあります。会社の明細が常に正しい値です。",slipEmpty:"今月の金額はまだありません。勤務タブで日を記録するか、計算タブで明細を読み取ってください。",calcWinGross:"💴 総支給",calcWinOvertime:"➕ 残業",calcWinNight:"🌙 深夜手当",calcWinDeductions:"🧾 控除",calcWinHint:"窓をタップして、その部分だけ編集できます。結果は下に固定表示されます。",calcResultHint:"結果 — タップして全行を見る",dayAbsenceLabel:"🚫 この日の欠勤",absenceNo:"いいえ",absenceYes:"はい — 欠勤しました",punchAbsenceBtn:"✏️ 今日は欠勤 — タップして見る",punchAbsenceStatus:"今日は欠勤が記録されています。ボタンをタップして確認・修正できます。",editorAbsenceSummary:"🚫 この日は欠勤 — 勤務時間はありません。",histAbsence:"🚫 欠勤",legendWork:"仕事",legendOff:"休み",legendYukiu:"有給",legendAbsence:"欠勤",legendOffWorked:"休日出勤",coupleHousePct:"家の合計の{pct}",
copyPrevBtn:"📋 前の日をコピー",copyPrevNone:"コピーできる過去の勤務記録が見つかりませんでした。",
xlsxBtn:"📊 Excel (.xlsx) を書き出す",xlsxSheetDays:"日別",xlsxSheetSummary:"概要",xlsxColDate:"日付",xlsxColIn:"出勤",xlsxColOut:"退勤",xlsxColBreaks:"休憩",xlsxColHours:"時間",xlsxColNormal:"通常",xlsxColOt:"残業",xlsxColNight:"深夜",xlsxColOff:"休日出勤 %",xlsxColYukiu:"有給",xlsxColPay:"その日の金額 (¥)",xlsxColNote:"メモ",xlsxSumGross:"総支給 (¥)",xlsxSumNet:"手取り (¥)",xlsxSumEstGross:"記録からの総支給見積もり (¥)",xlsxSumEstNet:"記録からの手取り見積もり (¥)",xlsxSumBonus:"入力したボーナス (¥)",xlsxSumDays:"勤務日数",xlsxSumHours:"月の総時間",xlsxMonth:"月",pctOfGross:"総支給の{pct}",xlsxPctGross:"総支給に対する%",xlsxSumDed:"控除 (¥)"
},
en:{
appSubtitle:"Salary calculator & work log",
copyrightLine:"© 2026 Reges Massao da Costa — All rights reserved",
employerNameLbl:"🏭 Current employer",
employerNamePh:"Name of the company you work at now",
psEmployerLbl:"Employer on this payslip",
pairTapHint:"Tap a month to see the values",
pairCombined:"Together",
sumDayPay:" · 💴 {v}",
totalsEarned:" · 💴 Month so far: {v}",
slipCardTitle:"🧾 This month's payslip",
slipIntro:"When your payslip arrives, photograph it here: the app reads the totals, saves the month with the official values and explains each line.",
slipBtn:"📷 Read the {month} payslip",
slipHint:"Photo tip: get close to the totals boxes (top of the payslip), with good light and the page flat. The photo never leaves your phone.",
raioxBtn:"🔍 This month's payslip X-ray",
slipChecked:"✔️ Month checked against the payslip on {date}",
ocrEngine:"Downloading the Japanese reader… (first time only; needs internet)",
ocrReading:"Reading the photo… {pct}%",
ocrFail:"I couldn't read everything in this photo. Check and complete the values below — you can still save.",
reviewTitle:"Check the reading and fix anything wrong",
psGrossLbl:"Gross total (¥)",
psNetLbl:"Net pay (¥)",
psDaysLbl:"Days worked",
psOtLbl:"Overtime hours (h)",
psNightLbl:"Night hours (h)",
psEarnTitle:"💴 Payments",
psDedTitle:"🧾 Deductions",
psAddLine:"＋ Add line",
psCustom:"Other (type the name)",
psLineName:"Line name (as on the payslip)",
psSaveBtn:"Save this month's reading",
psCancelBtn:"Cancel",
psCheckOk:"✔️ The lines match the totals.",
psCheckWarn:"⚠️ A {diff} difference between lines and totals — check the original payslip.",
slipDisclaimer:"Keep the original payslip (paper or the company's PDF). This app only organises and explains the information — it does not replace the official document. For city hall, taxes or any matter with your employer, the original always prevails.",
raioxTitle:"🔍 {month} payslip X-ray",
raioxUnknown:"Unrecognised item",
raioxUnknownNote:"Check this item on the original payslip or ask your employer.",
raioxDisclaimer:"Educational explanation based on the saved reading. It does not replace the original payslip or professional advice (accountant, lawyer or Hello Work).",
raioxClose:"Close",
psSavedMsg:"Reading saved! This month now uses the payslip values.",
psNeedValues:"Fill in at least the gross and net to save.",
themeToggle:"Toggle theme",
prevMonth:"Previous month",
nextMonth:"Next month",
closeEditor:"Close",
navHome:"Home",navCalc:"Calculator",navWork:"Work log",navCouple:"Couple",navSettings:"Settings",
homeNetMonth:"Net pay this month",
punchTitle:"⏰ Today's time clock",
punchThumbHint:"👇 The clock button stays fixed at the bottom, near your thumb.",
punchStdBtn:"Fill today from the standard schedule",
metricGross:"💴 Gross",metricDays:"📅 Days worked",metricHours:"⏱️ Hours",metricOvertime:"➕ Overtime",
yukiuTitle:"🏖️ Yukiu (paid leave)",yukiuLeftWord:"left",
dashTitle:"📈 Monthly progress",dashSubtitle:"Automatic comparison with the previous month.",
loadingDash:"Loading monthly progress…",
backupNowBtn:"Back up now",
vsPrevMonth:"vs. last month",
homeYukiuUsedOf:"{used} used of {total} registered day(s)",
homeYukiuRegister:"Register the total yukiu days in the Work log tab.",
punchOutBtn:"🔴 Clock out · now {time}",
punchInBtn:"🟢 Clock in · now {time}",
punchOpenToday:"🟢 Clocked in at {time} — you are working. The standard breaks are added automatically when you clock out.",
punchOpenYesterday:"🟢 Yesterday's clock-in at {time} is still open — clock out to close that day.",
decisionQuestion:"The day {date} has no clock-out (clocked in at {time}). Fix that day?",decisionFix:"✏️ Fix that day",decisionLater:"Later",decisionNote:"Fix opens that day in the editor so you can enter the right clock-out. Nothing is deleted and no time is invented.",
punchYukiuBtn:"✏️ Today is yukiu — tap to view",
punchYukiuStatus:"Yukiu of {days} day(s) already recorded today.",
punchClosedBtn:"✏️ Today is closed — tap to edit",
punchClosedStatus:"✔️ {in} → {out} · {hours} worked{ot}.",
punchClosedOt:" · {hours} of overtime",
punchIdleStatus:"Tap when you arrive: your clock-in is saved with the clock time and the standard breaks are added automatically.",
calcTitle:"💴 Salary calculator",
modeHourly:"💴 Hourly",modeMonthly:"👔 Monthly / Seishain",
hourlyRate:"Hourly rate (¥)",monthlySalary:"Monthly salary (¥)",baseHours:"Base hours / month",
normalHours:"Regular hours",overtimeHours:"Overtime hours (25%)",
offHours:"Hours worked on a day off",offPercent:"Day-off premium — whole day (%)",
nightPercent:"Night premium (%)",nightHours:"Night hours",
nightFixed:"Night allowance per day (¥)",nightDays:"Night work days",
mealMonthly:"Meal / monthly benefit (¥)",otherAllowance:"Other allowances (¥)",
summerBonus:"Summer bonus (¥)",summerBonusMonth:"Summer bonus falls in",
winterBonus:"Winter bonus (¥)",winterBonusMonth:"Winter bonus falls in",
deductionMode:"Deduction mode",dedModePercent:"Estimate (%)",dedModeDetailed:"Detailed (¥)",
deductionPct:"Estimated deductions (%)",
detailedTitle:"🧾 Detailed deductions",detailedHint:"Use this option to reproduce a real payslip.",
employmentInsurance:"Employment insurance (¥)",incomeTax:"Income tax (¥)",advanceSalary:"Salary advance (¥)",
utilities:"Utilities — water / power / gas (¥)",rentDeduction:"Rent (¥)",otherDeduction:"Other deductions (¥)",
resOff:"Worked day off",resBonus:"This month's bonus",resGross:"Monthly gross",
resOtherDed:"Other deductions",resTotalDed:"Total deductions",resNet:"Estimated net",resRate:"Calculated base rate",
dedMandatory:"Mandatory deductions",dedEstimated:"Estimated deductions",
calcBtn:"Calculate",
month1:"January",month2:"February",month3:"March",month4:"April",month5:"May",month6:"June",month7:"July",month8:"August",month9:"September",month10:"October",month11:"November",month12:"December",
workTitle:"📅 Work log",workSubtitle:"Record clock-in, breaks and clock-out for each day.",
yukiuTotalLabel:"Registered yukiu days",
yukiuNote:"Mark yukiu in the day editor (tap the day on the calendar): the balance goes down by itself. If you delete or unmark the day, the balance comes back.",
stdTitle:"⏰ Standard schedule — quick entry",
labelIn:"Clock-in",labelOut:"Clock-out",
stdBreaksTitle:"Standard breaks",addBreakBtn:"+ Add break",
stdNote:"Saved automatically. These times and breaks are filled in by themselves when you clock in/out or fill the day from the standard schedule on the Home screen. Each employee has their own.",
wd0:"Sun",wd1:"Mon",wd2:"Tue",wd3:"Wed",wd4:"Thu",wd5:"Fri",wd6:"Sat",
dayYukiuLabel:"🏖️ Yukiu on this day",yukiuNo:"No",yukiuFull:"Full day",yukiuHalf:"Half day",
dayOffLabel:"💪 Type of day",offNormal:"Normal day",offAsNormal:"Worked day off — paid as a normal day",off25:"Worked day off — +25% all day",off35:"Worked day off — +35% all day",
breaksTitle:"⏸️ Breaks (kyukei) — unpaid",
noteLabel:"Note (optional)",notePlaceholder:"E.g.: night shift",
saveDayBtn:"💾 Save day",deleteBtn:"🗑️ Delete",
historyTitle:"📋 This month's history",
yukiuRegisterPrompt:"🏖️ Register above the total yukiu days for this employee to track the balance.",
yukiuBalance:"🏖️ Yukiu: used {used} · {left} left of {total} day(s)",
ariaBreakStart:"Break start",ariaBreakEnd:"Break end",
ariaBreakStartStd:"Break start",ariaBreakEndStd:"Break end",ariaRemoveBreak:"Remove break",
editorYukiuSummary:"🏖️ Yukiu day ({label}) — it will be deducted from the balance when saved. No need to fill in clock-in and clock-out.",
halfDay:"half day",fullDay:"full day",
sumWorked:"⏱️ Worked: {hours}",sumBreak:" · break {hours}",sumOvertime:" · Overtime: {hours}",
sumOff:" · 💪 Worked day off (+{rate}% all day)",sumNight:" · 🌙 Night: {hours}",sumNightDay:" · 1 night day",
sumYukiu:" · 🏖️ Yukiu: {label}",sumFillInOut:"Fill in clock-in and clock-out to calculate.",
alertInOut:"Enter at least the clock-in and clock-out times.",
histEmpty:"No days recorded this month.",
histOffNormal:" · 💪 day off (as normal day)",histOffPct:" · 💪 day off +{rate}%",
histYukiu:" · 🏖️ yukiu ({label})",histYukiuOnly:"🏖️ Yukiu ({label})",
totalsLine:"{days} day(s) · {hours} · Regular: {normal} · Overtime: {overtime}{off} · Night: {night} · Night days: {nightDays}{yukiu}",
totalsOff:" · 💪 Day off: {hours}",totalsYukiu:" · 🏖️ Yukiu this month: {days} day(s)",
viewDaysTitle:"See the days of this month",
metricGrossMonth:"💴 Monthly gross",metricNetMonth:"💰 Monthly net",metricHoursWorked:"⏱️ Hours worked",
metricOt:"➕ Overtime hours",metricNight:"🌙 Night hours",metricDaysWorked:"📅 Days worked",
chartGross:"💴 Gross per month",chartNet:"💰 Net per month",chartHours:"⏱️ Hours worked per month",
chartOt:"➕ Overtime hours per month",chartNight:"🌙 Night hours per month",chartDays:"📅 Days worked per month",
dashNote:"Showing the last 6 months up to <strong>{month}</strong>. Hours and days come from the calendar. Gross and net use the value saved for each month; for the selected month, if nothing is saved yet, the panel uses the calculator's current result. <strong>Tap a month in any chart</strong> to open its days in the work log (clock-in, clock-out and breaks).",
coupleTitle:"👥 Employees — couple view",coupleSubtitle:"Each employee's net pay in the selected month and their combined total.",
empActiveSuffix:" (active)",empActiveBadge:"active",
coupleCardLine:"gross {gross} · {days} day(s) this month",
coupleTotalTitle:"💑 Couple total — {month}",
coupleNoData:"no data for {names}",coupleSumNote:"sum of the selected month's net pay",
coupleNote:"Last 6 months up to <strong>{month}</strong>, each employee in their own color. Past months use the value saved when tapping <strong>Calculate</strong>; with no saved value, the panel estimates from each employee's settings and days. Tap a month to open the active employee's days.",
manageTitle:"⚙️ Manage employees",
btnRename:"Rename",btnDeleteEmp:"Delete",btnAddEmp:"＋ Add employee",
promptEmpName:"Employee name:",promptEmpRename:"New name:",
alertPrincipalDelete:"The main employee cannot be deleted.",
alertActiveDelete:"Switch the active employee before deleting this one.",
confirmDeleteEmp:"Delete {name} and all of their data? There is no undo — export a backup first if you need one.",
loadingEmployees:"Loading employees…",
annualTitle:"📆 Annual summary",annualSubtitle:"Year totals per employee — handy for the year-end tax adjustment.",
annGross:"💴 Gross for the year",annNet:"💰 Net for the year",annDays:"📅 Days worked",annHours:"⏱️ Hours",annOt:"➕ Overtime",annYukiu:"🏖️ Yukiu used",
annYukiuVal:"{v} day(s)",
annCoupleTotal:"💑 Couple total in {year} (net)",annCoupleGross:"Combined gross: {gross}",
annNote:"Gross and net add up each month's saved value (or the estimate from the settings, when the month was not saved in the calculator yet). Days, hours and yukiu come from the days recorded on the calendar.",
activeEmployeeLabel:"👤 Active employee",
ownerLabel:"📱 This phone belongs to",
ownerNone:"— no owner set —",
ownerNote:"The app always opens on this phone's owner profile, and the Salro Link text tells the AI whose data it is. The owner is saved only on this phone — it never travels in a backup.",
employeeNote:"Everything you fill in — calculator and work log — is saved for this employee. To enter the other person's data, switch the employee here.",
langTitle:"🌐 Language",langNote:"The chosen language applies to this device only.",langLabel:"App language",
backupTitle:"💾 Data backup",
backupDesc:"Your recorded days and settings are saved only on this device. Export a backup file and keep it somewhere safe (Files, e-mail or cloud). If you ever need it, import the file and everything comes back as it was.",
exportBtn:"⬇️ Export backup",importBtn:"⬆️ Import backup",mergeBtn:"🔀 Merge backup from another phone",
backupNoneYet:"⚠️ You have not exported any backup yet. Your records live only on this device — export a file and keep it somewhere safe.",
backupOld:"⚠️ Last backup on {when} — that is {age} day(s) ago. Export a new one to keep your records protected.",
backupOk:"✔️ Last backup on {when} ({age} day(s) ago). All good here.",
homeBackupNever:"You have recorded days and have not exported any backup yet. If the device has a problem, the history is lost.",
homeBackupOld:"It has been {age} day(s) since your last backup export (last one on {when}). Tap the button to export and keep your history protected.",
exportDone:"Backup exported with {days} recorded day(s). Keep the file somewhere safe.",
unknownDate:"unknown date",
importConfirm:"Import the backup from {when}, with {days} recorded day(s)? Your current data will be replaced by the file's data.",
importDone:"Backup imported successfully. Reloading the app…",
invalidBackup:"Invalid backup file. Nothing was changed.",
mergeNoData:"This file has no employee data to merge.",
mergeNewTag:" (new — will be created)",
mergeLine:"• {name}: {days} day(s){tag}",
mergeConfirm:"Merge the backup from {when} with this device's data?\n\n{desc}\n\nThe days go to the employee with the same name. If the same day exists on both devices, the file's copy wins. No current data is deleted.",
mergeDone:"Backup merged successfully: {days} day(s) added. Reloading the app…",
driveTitle:"☁️ Cloud (Google Drive)",
driveDesc:"Keep the backup in a file in YOUR Google Drive, through your own bridge (script). The app talks only to your script: sending uploads the current backup to the cloud; downloading merges the cloud backup with this device's data, deleting nothing.",
driveUrlLbl:"Script link",
driveUrlPh:"Paste the script link (ends in /exec)",
driveKeyLbl:"Secret key",
driveKeyPh:"The same key you put in the script",
driveSaveBtn:"Save link and key",
linkTitle:"🔗 Salro Link — Connect my AI",
linkDesc:"Generate this app's connection text and paste it into a conversation with YOUR assistant (Muse). It will be able to read your data, add records and warn you — following the safety rules embedded in the text.",
linkCopyBtn:"Copy connection text",
linkWarn:"⚠️ The text contains the bridge key — it is a password. Paste it only into your own assistant, never in groups or with other people.",
linkNeed:"Set up the cloud above first: paste the bridge link and key and tap Save link and key.",
linkCopied:"Connection text copied ✔ Now just paste it into a conversation with your Muse.",
linkCopyFail:"Could not copy automatically. Please try again.",
driveSaved:"✔️ Link and key saved on this device.",
driveUpBtn:"⬆️ Send backup to the cloud",
driveDownBtn:"⬇️ Download from cloud and merge",
driveSyncLine:"Sent: {up} · Downloaded: {down}",
syncOk:"☁️ Synced{when}",syncPending:"☁️ Pending — will send automatically",syncBusy:"☁️ Syncing…",
driveNever:"never",
driveNeedConfig:"First paste the script link and the secret key, then tap Save.",
driveSending:"Sending to the cloud…",
driveUpDone:"✔️ Backup sent to the cloud with {days} day(s).",
driveOverwriteWarn:"⚠️ The cloud has {remote} recorded day(s) and this device has {local}. Sending now would replace the bigger backup with the smaller one — days could be lost.\n\nDownload from the cloud and merge first, if that's the case. Send anyway?",
confirmDeleteDay:"Delete the day {date}? There is no undo.",
driveReading:"Checking the cloud…",
driveNoRemote:"There is no backup in the cloud yet. Send the first one with the send button.",
driveUnauthorized:"❌ The script refused the key. Check that the saved key matches the key in the script.",
driveNetError:"❌ Couldn't reach the script. Check the link and your internet connection.",
driveBadData:"❌ What came from the cloud is not a valid backup. Nothing was changed.",
driveNewer:"☁️ There is a newer backup in the cloud (from {date}). To bring it to this device, tap “Download from cloud and merge”.",
driveDismiss:"Dismiss notice",
homeDashTitle:"Month panel",homeDashSub:"Interactive summary: tap the bars and the breakdown.",kpiAccumulated:"💴 Month so far",dashCalcHint:"Tap a month to open it in the calculator",compTitle:"🧩 Month breakdown (work log)",compBase:"Base",compOvertime:"Overtime",compNight:"Night premium",compOff:"Worked day off",compTapHint:"Tap a part to see its value",compEmpty:"No work days logged this month.",
undoBtn:"↩️ Undo last change",undoDone:"Done — restored to how it was before.",calcMonthNote:"The calculator values belong to {month}: each month keeps its own values.",estLineDays:"From your logged days: {v}",
bonusBtn:"🎁 Add a bonus",bonusTitle:"🎁 Bonus for this month",bonusIntro:"Got a bonus (separate statement)? Enter it here: it adds to the month total without touching the payslip or the salary summary.",bonusNetLbl:"Bonus amount that reached your account (net ¥)",bonusGrossLbl:"Gross bonus amount (¥) — only if you know it",bonusSaveBtn:"Save bonus",bonusCancelBtn:"Cancel",bonusNeedValue:"Enter the net bonus amount.",bonusSavedMsg:"Bonus saved! It is already included in the month total.",bonusLine:"🎁 Bonus added this month: {v}",bonusRemoveBtn:"Remove bonus",
compareBtn:"⚖️ Compare payslip × my days",compareTitle:"⚖️ Payslip × my logged days",cmpSlip:"Payslip",cmpManual:"My days",cmpDiff:"Difference",cmpGross:"Gross",cmpNet:"Net",cmpDays:"Days worked",cmpOt:"Overtime hours",cmpNight:"Night hours",cmpHours:"Hours in month",cmpEqual:"✔ same",cmpNote:"This compares the estimate from your hand-logged days with the official payslip values.",
psEditBtn:"✏️ Edit saved reading",
estBoxTitle:"📊 Estimates from this payslip",estShakaiMonth:"Social insurance (health + pension + employment), per month",estShakaiYear:"Social insurance, per year",estJuminzeiYear:"Resident tax (juminzei), per year",estTag:"ESTIMATE",estNote:"ESTIMATE: projections made from this payslip. Amounts may change when the official bill arrives.",
hayadeLabel:"🚶 Hayade (leaving early)",hayadeNo:"No",hayadeYes:"Yes — I left early",histHayade:" · 🚶 hayade",sumHayade:" · 🚶 hayade",
slipTapHint:"Tap a line to see its detail",slipGrossDetail:"Gross is the whole salary, before deductions. Every percentage on this sheet comes from it.",slipNetDetail:"Net is what lands in your account, after deductions. It is the big number at the top.",slipDedDetail:"A deduction is the part of the gross that does not land in your account. The percentage shows how much of the gross it is.",slipEstNote:"ESTIMATE from the days you recorded — it can change when the payslip arrives. The company's paper is always the truth.",slipEmpty:"No amounts this month yet. Record days in the Work tab or read the payslip in the Calculator tab.",calcWinGross:"💴 Gross",calcWinOvertime:"➕ Overtime",calcWinNight:"🌙 Night allowance",calcWinDeductions:"🧾 Deductions",calcWinHint:"Tap a window to edit only that part. The result stays fixed at the bottom, near your thumb.",calcResultHint:"Result — tap to see every line",dayAbsenceLabel:"🚫 Absence on this day",absenceNo:"No",absenceYes:"Yes — I was absent",punchAbsenceBtn:"✏️ Today is an absence — tap to view",punchAbsenceStatus:"Absence recorded today. Tap the button to view or fix the day.",editorAbsenceSummary:"🚫 Absence on this day — no hours worked.",histAbsence:"🚫 absence",legendWork:"Work",legendOff:"Day off",legendYukiu:"Yukiu",legendAbsence:"Absence",legendOffWorked:"Worked day off",coupleHousePct:"{pct} of the house total",
copyPrevBtn:"📋 Copy previous day",copyPrevNone:"No earlier logged day found to copy.",
xlsxBtn:"📊 Export Excel (.xlsx)",xlsxSheetDays:"Days",xlsxSheetSummary:"Summary",xlsxColDate:"Date",xlsxColIn:"In",xlsxColOut:"Out",xlsxColBreaks:"Breaks",xlsxColHours:"Hours",xlsxColNormal:"Normal",xlsxColOt:"Overtime",xlsxColNight:"Night",xlsxColOff:"Day-off %",xlsxColYukiu:"Yukiu",xlsxColPay:"Day pay (¥)",xlsxColNote:"Note",xlsxSumGross:"Gross (¥)",xlsxSumNet:"Net (¥)",xlsxSumEstGross:"Estimated gross from days (¥)",xlsxSumEstNet:"Estimated net from days (¥)",xlsxSumBonus:"Bonus added (¥)",xlsxSumDays:"Days worked",xlsxSumHours:"Hours in month",xlsxMonth:"Month",pctOfGross:"{pct} of gross",xlsxPctGross:"% of gross",xlsxSumDed:"Deductions (¥)"
},
vi:{
appSubtitle:"Tính lương & quản lý giờ làm",
copyrightLine:"© 2026 Reges Massao da Costa — Mọi quyền được bảo lưu",
employerNameLbl:"🏭 Công ty hiện tại",
employerNamePh:"Tên công ty bạn đang làm việc",
psEmployerLbl:"Công ty trên phiếu này",
pairTapHint:"Chạm vào một tháng để xem số tiền",
pairCombined:"Tổng cộng",
sumDayPay:" · 💴 {v}",
totalsEarned:" · 💴 Lũy kế tháng: {v}",
slipCardTitle:"🧾 Phiếu lương tháng này",
slipIntro:"Khi nhận phiếu lương, hãy chụp tại đây: ứng dụng đọc tổng số, lưu tháng với giá trị chính thức và giải thích từng dòng.",
slipBtn:"📷 Đọc phiếu lương {month}",
slipHint:"Mẹo chụp: lại gần các ô tổng (phần trên của phiếu lương), đủ sáng và giấy phẳng. Ảnh chỉ ở trong máy của bạn.",
raioxBtn:"🔍 Soi phiếu lương tháng này",
slipChecked:"✔️ Đã đối chiếu phiếu lương ngày {date}",
ocrEngine:"Đang tải bộ đọc tiếng Nhật… (chỉ lần đầu; cần internet)",
ocrReading:"Đang đọc ảnh… {pct}%",
ocrFail:"Không đọc hết được ảnh này. Hãy kiểm tra và bổ sung các giá trị bên dưới — vẫn lưu được.",
reviewTitle:"Kiểm tra kết quả đọc và sửa chỗ sai",
psGrossLbl:"Tổng lương gộp (¥)",
psNetLbl:"Lương thực nhận (¥)",
psDaysLbl:"Số ngày làm",
psOtLbl:"Giờ tăng ca (h)",
psNightLbl:"Giờ ban đêm (h)",
psEarnTitle:"💴 Các khoản trả",
psDedTitle:"🧾 Các khoản trừ",
psAddLine:"＋ Thêm dòng",
psCustom:"Khác (tự nhập tên)",
psLineName:"Tên dòng (như trên phiếu lương)",
psSaveBtn:"Lưu kết quả đọc tháng này",
psCancelBtn:"Hủy",
psCheckOk:"✔️ Các dòng khớp với tổng.",
psCheckWarn:"⚠️ Chênh lệch {diff} giữa các dòng và tổng — kiểm tra phiếu lương gốc.",
slipDisclaimer:"Hãy giữ phiếu lương gốc (bản giấy hoặc PDF của công ty). Ứng dụng này chỉ sắp xếp và giải thích thông tin — không thay thế tài liệu chính thức. Với tòa thị chính, thuế hoặc việc với công ty, bản gốc luôn có giá trị.",
raioxTitle:"🔍 Soi phiếu lương {month}",
raioxUnknown:"Mục chưa nhận biết",
raioxUnknownNote:"Kiểm tra mục này trên phiếu lương gốc hoặc hỏi công ty.",
raioxDisclaimer:"Giải thích mang tính tham khảo, dựa trên kết quả đọc đã lưu. Không thay thế phiếu lương gốc hay tư vấn chuyên môn (kế toán, luật sư, Hello Work).",
raioxClose:"Đóng",
psSavedMsg:"Đã lưu! Tháng này dùng giá trị từ phiếu lương.",
psNeedValues:"Hãy nhập ít nhất lương gộp và thực nhận để lưu.",
themeToggle:"Đổi giao diện",
prevMonth:"Tháng trước",
nextMonth:"Tháng sau",
closeEditor:"Đóng",
navHome:"Trang chủ",navCalc:"Tính lương",navWork:"Giờ làm",navCouple:"Cặp đôi",navSettings:"Cài đặt",
homeNetMonth:"Lương thực nhận tháng này",
punchTitle:"⏰ Chấm công hôm nay",
punchThumbHint:"👇 Nút chấm công cố định ở dưới, gần ngón tay cái.",
punchStdBtn:"Nhập hôm nay theo giờ chuẩn",
metricGross:"💴 Tổng lương",metricDays:"📅 Ngày đã làm",metricHours:"⏱️ Giờ",metricOvertime:"➕ Tăng ca",
yukiuTitle:"🏖️ Yukiu (nghỉ có lương)",yukiuLeftWord:"còn lại",
dashTitle:"📈 Diễn biến theo tháng",dashSubtitle:"Tự động so sánh với tháng trước.",
loadingDash:"Đang tải diễn biến theo tháng…",
backupNowBtn:"Sao lưu ngay",
vsPrevMonth:"so với tháng trước",
homeYukiuUsedOf:"Đã dùng {used} / {total} ngày đã đăng ký",
homeYukiuRegister:"Hãy đăng ký tổng số ngày yukiu ở tab Giờ làm.",
punchOutBtn:"🔴 Ghi giờ ra · bây giờ {time}",
punchInBtn:"🟢 Ghi giờ vào · bây giờ {time}",
punchOpenToday:"🟢 Đã ghi giờ vào lúc {time} — bạn đang làm việc. Các giờ nghỉ chuẩn sẽ tự động được cộng khi bạn ghi giờ ra.",
punchOpenYesterday:"🟢 Giờ vào của hôm qua lúc {time} vẫn đang mở — hãy ghi giờ ra để đóng ngày đó.",
decisionQuestion:"Ngày {date} chưa có giờ ra (giờ vào {time}). Sửa ngày đó không?",decisionFix:"✏️ Sửa ngày đó",decisionLater:"Để sau",decisionNote:"Sửa sẽ mở ngày đó để chỉnh giờ ra đúng. Không có gì bị xóa và không giờ nào bị bịa ra.",
punchYukiuBtn:"✏️ Hôm nay là yukiu — chạm để xem",
punchYukiuStatus:"Hôm nay đã nhập yukiu {days} ngày.",
punchClosedBtn:"✏️ Hôm nay đã đóng — chạm để sửa",
punchClosedStatus:"✔️ {in} → {out} · đã làm {hours}{ot}.",
punchClosedOt:" · tăng ca {hours}",
punchIdleStatus:"Chạm khi đến nơi: giờ vào được lưu theo đồng hồ và các giờ nghỉ chuẩn tự động được thêm vào.",
calcTitle:"💴 Tính lương",
modeHourly:"💴 Theo giờ",modeMonthly:"👔 Theo tháng / Seishain",
hourlyRate:"Lương theo giờ (¥)",monthlySalary:"Lương tháng (¥)",baseHours:"Giờ cơ bản / tháng",
normalHours:"Giờ bình thường",overtimeHours:"Giờ tăng ca (25%)",
offHours:"Giờ làm vào ngày nghỉ",offPercent:"Phụ cấp ngày nghỉ — cả ngày (%)",
nightPercent:"Phụ cấp ca đêm (%)",nightHours:"Giờ ca đêm",
nightFixed:"Phụ cấp ca đêm mỗi ngày (¥)",nightDays:"Số ngày làm ca đêm",
mealMonthly:"Ăn uống / phúc lợi hàng tháng (¥)",otherAllowance:"Phụ cấp khác (¥)",
summerBonus:"Thưởng mùa hè (¥)",summerBonusMonth:"Thưởng mùa hè rơi vào",
winterBonus:"Thưởng mùa đông (¥)",winterBonusMonth:"Thưởng mùa đông rơi vào",
deductionMode:"Cách tính khấu trừ",dedModePercent:"Ước tính (%)",dedModeDetailed:"Chi tiết (¥)",
deductionPct:"Khấu trừ ước tính (%)",
detailedTitle:"🧾 Khấu trừ chi tiết",detailedHint:"Dùng tùy chọn này khi muốn mô phỏng đúng phiếu lương thật.",
employmentInsurance:"Bảo hiểm việc làm (¥)",incomeTax:"Thuế thu nhập (¥)",advanceSalary:"Lương ứng trước (¥)",
utilities:"Điện / nước / gas (¥)",rentDeduction:"Tiền nhà (¥)",otherDeduction:"Khấu trừ khác (¥)",
resOff:"Làm ngày nghỉ",resBonus:"Thưởng tháng này",resGross:"Tổng lương tháng",
resOtherDed:"Khấu trừ khác",resTotalDed:"Tổng khấu trừ",resNet:"Thực nhận ước tính",resRate:"Lương giờ cơ bản đã tính",
dedMandatory:"Khấu trừ bắt buộc",dedEstimated:"Khấu trừ ước tính",
calcBtn:"Tính toán",
month1:"tháng 1",month2:"tháng 2",month3:"tháng 3",month4:"tháng 4",month5:"tháng 5",month6:"tháng 6",month7:"tháng 7",month8:"tháng 8",month9:"tháng 9",month10:"tháng 10",month11:"tháng 11",month12:"tháng 12",
workTitle:"📅 Quản lý giờ làm",workSubtitle:"Ghi lại giờ vào, giờ nghỉ và giờ ra của mỗi ngày.",
yukiuTotalLabel:"Số ngày yukiu đã đăng ký",
yukiuNote:"Đánh dấu yukiu trong màn hình sửa ngày (chạm vào ngày trên lịch): số dư tự giảm. Nếu xóa hoặc bỏ đánh dấu ngày đó, số dư sẽ quay lại.",
stdTitle:"⏰ Giờ chuẩn — nhập nhanh",
labelIn:"Giờ vào",labelOut:"Giờ ra",
stdBreaksTitle:"Giờ nghỉ chuẩn",addBreakBtn:"+ Thêm giờ nghỉ",
stdNote:"Tự động lưu. Các giờ và giờ nghỉ này sẽ tự động được điền khi bạn chấm công (vào/ra theo đồng hồ) hoặc nhập ngày theo giờ chuẩn ở màn hình Trang chủ. Mỗi nhân viên có phần riêng.",
wd0:"CN",wd1:"T2",wd2:"T3",wd3:"T4",wd4:"T5",wd5:"T6",wd6:"T7",
dayYukiuLabel:"🏖️ Yukiu vào ngày này",yukiuNo:"Không",yukiuFull:"Cả ngày",yukiuHalf:"Nửa ngày",
dayOffLabel:"💪 Loại ngày",offNormal:"Ngày bình thường",offAsNormal:"Làm ngày nghỉ — trả như ngày thường",off25:"Làm ngày nghỉ — +25% cả ngày",off35:"Làm ngày nghỉ — +35% cả ngày",
breaksTitle:"⏸️ Giờ nghỉ (kyukei) — không trả lương",
noteLabel:"Ghi chú (không bắt buộc)",notePlaceholder:"VD: ca đêm",
saveDayBtn:"💾 Lưu ngày",deleteBtn:"🗑️ Xóa",
historyTitle:"📋 Lịch sử tháng này",
yukiuRegisterPrompt:"🏖️ Hãy đăng ký ở trên tổng số ngày yukiu của nhân viên này để theo dõi số dư.",
yukiuBalance:"🏖️ Yukiu: đã dùng {used} · còn lại {left} / {total} ngày",
ariaBreakStart:"Bắt đầu nghỉ",ariaBreakEnd:"Kết thúc nghỉ",
ariaBreakStartStd:"Bắt đầu nghỉ",ariaBreakEndStd:"Kết thúc nghỉ",ariaRemoveBreak:"Xóa giờ nghỉ",
editorYukiuSummary:"🏖️ Ngày yukiu ({label}) — sẽ trừ vào số dư khi lưu. Không cần điền giờ vào và giờ ra.",
halfDay:"nửa ngày",fullDay:"cả ngày",
sumWorked:"⏱️ Đã làm: {hours}",sumBreak:" · nghỉ {hours}",sumOvertime:" · Tăng ca: {hours}",
sumOff:" · 💪 Làm ngày nghỉ (+{rate}% cả ngày)",sumNight:" · 🌙 Ca đêm: {hours}",sumNightDay:" · 1 ngày ca đêm",
sumYukiu:" · 🏖️ Yukiu: {label}",sumFillInOut:"Điền giờ vào và giờ ra để tính.",
alertInOut:"Hãy nhập ít nhất giờ vào và giờ ra.",
histEmpty:"Chưa có ngày nào được ghi trong tháng này.",
histOffNormal:" · 💪 ngày nghỉ (như ngày thường)",histOffPct:" · 💪 ngày nghỉ +{rate}%",
histYukiu:" · 🏖️ yukiu ({label})",histYukiuOnly:"🏖️ Yukiu ({label})",
totalsLine:"{days} ngày · {hours} · Thường: {normal} · Tăng ca: {overtime}{off} · Ca đêm: {night} · Ngày ca đêm: {nightDays}{yukiu}",
totalsOff:" · 💪 Ngày nghỉ: {hours}",totalsYukiu:" · 🏖️ Yukiu tháng này: {days} ngày",
viewDaysTitle:"Xem các ngày của tháng này",
metricGrossMonth:"💴 Tổng lương tháng",metricNetMonth:"💰 Thực nhận tháng",metricHoursWorked:"⏱️ Giờ đã làm",
metricOt:"➕ Giờ tăng ca",metricNight:"🌙 Giờ ca đêm",metricDaysWorked:"📅 Ngày đã làm",
chartGross:"💴 Tổng lương theo tháng",chartNet:"💰 Thực nhận theo tháng",chartHours:"⏱️ Giờ đã làm theo tháng",
chartOt:"➕ Giờ tăng ca theo tháng",chartNight:"🌙 Giờ ca đêm theo tháng",chartDays:"📅 Ngày đã làm theo tháng",
dashNote:"Hiển thị 6 tháng gần nhất đến <strong>{month}</strong>. Giờ và ngày lấy từ lịch. Tổng lương và thực nhận dùng giá trị đã lưu của mỗi tháng; ở tháng đang chọn, nếu chưa có giá trị đã lưu, bảng sẽ dùng kết quả hiện tại của phần tính lương. <strong>Chạm vào một tháng ở bất kỳ biểu đồ nào</strong> để mở các ngày của tháng đó trong quản lý giờ làm (giờ vào, giờ ra và giờ nghỉ).",
coupleTitle:"👥 Nhân viên — góc nhìn cặp đôi",coupleSubtitle:"Thực nhận của mỗi nhân viên trong tháng đang chọn và tổng của hai người.",
empActiveSuffix:" (đang chọn)",empActiveBadge:"đang chọn",
coupleCardLine:"tổng {gross} · {days} ngày trong tháng",
coupleTotalTitle:"💑 Tổng cặp đôi — {month}",
coupleNoData:"chưa có dữ liệu của {names}",coupleSumNote:"tổng thực nhận của tháng đang chọn",
coupleNote:"6 tháng gần nhất đến <strong>{month}</strong>, mỗi nhân viên một màu. Các tháng trước dùng giá trị đã lưu khi chạm <strong>Tính toán</strong>; nếu chưa có giá trị đã lưu, bảng sẽ ước tính từ cài đặt và số ngày của mỗi nhân viên. Chạm vào một tháng để mở các ngày của nhân viên đang chọn.",
manageTitle:"⚙️ Quản lý nhân viên",
btnRename:"Đổi tên",btnDeleteEmp:"Xóa",btnAddEmp:"＋ Thêm nhân viên",
promptEmpName:"Tên nhân viên:",promptEmpRename:"Tên mới:",
alertPrincipalDelete:"Không thể xóa nhân viên chính.",
alertActiveDelete:"Hãy đổi nhân viên đang chọn trước khi xóa người này.",
confirmDeleteEmp:"Xóa {name} và toàn bộ dữ liệu của họ? Không thể hoàn tác — hãy xuất bản sao lưu trước nếu cần.",
loadingEmployees:"Đang tải nhân viên…",
annualTitle:"📆 Tổng kết năm",annualSubtitle:"Tổng cả năm theo nhân viên — hữu ích cho điều chỉnh thuế cuối năm.",
annGross:"💴 Tổng lương năm",annNet:"💰 Thực nhận năm",annDays:"📅 Ngày đã làm",annHours:"⏱️ Giờ",annOt:"➕ Tăng ca",annYukiu:"🏖️ Yukiu đã dùng",
annYukiuVal:"{v} ngày",
annCoupleTotal:"💑 Tổng cặp đôi năm {year} (thực nhận)",annCoupleGross:"Tổng lương gộp: {gross}",
annNote:"Tổng lương và thực nhận cộng giá trị đã lưu của mỗi tháng (hoặc ước tính từ cài đặt khi tháng chưa được lưu trong phần tính lương). Ngày, giờ và yukiu lấy từ các ngày đã ghi trên lịch.",
activeEmployeeLabel:"👤 Nhân viên đang chọn",
employeeNote:"Mọi thứ bạn điền — tính lương và quản lý giờ làm — đều được lưu cho nhân viên này. Để nhập dữ liệu của người kia, hãy đổi nhân viên tại đây.",
langTitle:"🌐 Ngôn ngữ",langNote:"Ngôn ngữ đã chọn chỉ áp dụng cho thiết bị này.",langLabel:"Ngôn ngữ của ứng dụng",
backupTitle:"💾 Sao lưu dữ liệu",
backupDesc:"Các ngày đã ghi và cài đặt chỉ được lưu trên thiết bị này. Hãy xuất tệp sao lưu và giữ ở nơi an toàn (Tệp, e-mail hoặc đám mây). Khi cần, nhập tệp vào và mọi thứ sẽ trở lại như cũ.",
exportBtn:"⬇️ Xuất sao lưu",importBtn:"⬆️ Nhập sao lưu",mergeBtn:"🔀 Gộp sao lưu từ điện thoại khác",
backupNoneYet:"⚠️ Bạn chưa xuất bản sao lưu nào. Dữ liệu chỉ nằm trên thiết bị này — hãy xuất tệp và giữ ở nơi an toàn.",
backupOld:"⚠️ Sao lưu gần nhất vào {when} — đã {age} ngày. Hãy xuất bản mới để bảo vệ dữ liệu.",
backupOk:"✔️ Sao lưu gần nhất vào {when} (cách đây {age} ngày). Mọi thứ ổn.",
homeBackupNever:"Bạn đã có ngày được ghi mà chưa xuất sao lưu nào. Nếu thiết bị gặp sự cố, lịch sử sẽ mất.",
homeBackupOld:"Đã {age} ngày kể từ lần xuất sao lưu gần nhất (lần cuối vào {when}). Chạm nút để xuất và bảo vệ lịch sử.",
exportDone:"Đã xuất sao lưu với {days} ngày đã ghi. Hãy giữ tệp ở nơi an toàn.",
unknownDate:"không rõ ngày",
importConfirm:"Nhập bản sao lưu từ {when}, với {days} ngày đã ghi? Dữ liệu hiện tại sẽ bị thay bằng dữ liệu trong tệp.",
importDone:"Đã nhập sao lưu thành công. Đang tải lại ứng dụng…",
invalidBackup:"Tệp sao lưu không hợp lệ. Không có gì thay đổi.",
mergeNoData:"Tệp này không có dữ liệu nhân viên để gộp.",
mergeNewTag:" (mới — sẽ được tạo)",
mergeLine:"• {name}: {days} ngày{tag}",
mergeConfirm:"Gộp bản sao lưu từ {when} với dữ liệu của thiết bị này?\n\n{desc}\n\nCác ngày sẽ vào nhân viên có cùng tên. Nếu cùng một ngày có ở cả hai thiết bị, bản trong tệp sẽ được dùng. Không có dữ liệu hiện tại nào bị xóa.",
mergeDone:"Đã gộp sao lưu thành công: thêm {days} ngày. Đang tải lại ứng dụng…",
driveTitle:"☁️ Đám mây (Google Drive)",
driveDesc:"Giữ bản sao lưu trong một tệp trên Google Drive CỦA BẠN, qua cầu nối (script) của bạn. Ứng dụng chỉ liên lạc với script của bạn: gửi lên sẽ tải bản sao lưu hiện tại lên đám mây; tải về sẽ gộp bản sao lưu trên đám mây với dữ liệu của thiết bị này, không xóa gì cả.",
driveUrlLbl:"Liên kết script",
driveUrlPh:"Dán liên kết script (kết thúc bằng /exec)",
driveKeyLbl:"Khóa bí mật",
driveKeyPh:"Cùng khóa đã đặt trong script",
driveSaveBtn:"Lưu liên kết và khóa",
driveSaved:"✔️ Đã lưu liên kết và khóa trên thiết bị này.",
driveUpBtn:"⬆️ Gửi sao lưu lên đám mây",
driveDownBtn:"⬇️ Tải từ đám mây về và gộp",
driveSyncLine:"Đã gửi: {up} · Đã tải: {down}",
driveNever:"chưa bao giờ",
driveNeedConfig:"Trước tiên hãy dán liên kết script và khóa bí mật, rồi nhấn Lưu.",
driveSending:"Đang gửi lên đám mây…",
driveUpDone:"✔️ Đã gửi sao lưu lên đám mây với {days} ngày.",
driveReading:"Đang kiểm tra đám mây…",
driveNoRemote:"Chưa có sao lưu trên đám mây. Hãy gửi bản đầu tiên bằng nút gửi.",
driveUnauthorized:"❌ Script đã từ chối khóa. Kiểm tra khóa đã lưu có giống khóa trong script không.",
driveNetError:"❌ Không liên lạc được với script. Kiểm tra liên kết và kết nối internet.",
driveBadData:"❌ Dữ liệu từ đám mây không phải sao lưu hợp lệ. Không có gì thay đổi.",
driveNewer:"☁️ Có bản sao lưu mới hơn trên đám mây (từ {date}). Muốn đưa về thiết bị này, nhấn “Tải từ đám mây về và gộp”.",
driveDismiss:"Đóng thông báo",
homeDashTitle:"Bảng tổng quan tháng",homeDashSub:"Tóm tắt tương tác: chạm vào cột và cơ cấu.",kpiAccumulated:"💴 Lũy kế tháng",dashCalcHint:"Chạm vào tháng để mở trong phần tính lương",compTitle:"🧩 Cơ cấu tháng (giờ làm)",compBase:"Lương cơ bản",compOvertime:"Tăng ca",compNight:"Phụ cấp đêm",compOff:"Ngày nghỉ đi làm",compTapHint:"Chạm vào một phần để xem số tiền",compEmpty:"Chưa có ngày làm nào trong tháng này.",
undoBtn:"↩️ Hoàn tác thay đổi cuối",undoDone:"Xong — đã trở lại như trước.",calcMonthNote:"Các giá trị tính lương là của {month}: mỗi tháng giữ giá trị riêng.",estLineDays:"Từ ngày đã ghi: {v}",
bonusBtn:"🎁 Nhập tiền thưởng",bonusTitle:"🎁 Thưởng của tháng này",bonusIntro:"Nhận thưởng (bảng riêng)? Nhập ở đây: cộng vào tổng tháng mà không đụng đến bảng lương hay tóm tắt lương.",bonusNetLbl:"Số thưởng đã vào tài khoản (thực nhận ¥)",bonusGrossLbl:"Tổng thưởng (¥) — nếu biết",bonusSaveBtn:"Lưu thưởng",bonusCancelBtn:"Hủy",bonusNeedValue:"Hãy nhập số thưởng thực nhận.",bonusSavedMsg:"Đã lưu thưởng! Đã cộng vào tổng tháng.",bonusLine:"🎁 Thưởng đã nhập tháng này: {v}",bonusRemoveBtn:"Xóa thưởng",
compareBtn:"⚖️ So bảng lương × ngày đã ghi",compareTitle:"⚖️ Bảng lương × ngày đã ghi",cmpSlip:"Bảng lương",cmpManual:"Ngày đã ghi",cmpDiff:"Chênh lệch",cmpGross:"Tổng lương",cmpNet:"Thực nhận",cmpDays:"Ngày làm",cmpOt:"Giờ tăng ca",cmpNight:"Giờ ban đêm",cmpHours:"Giờ trong tháng",cmpEqual:"✔ giống nhau",cmpNote:"So sánh ước tính từ ngày ghi tay với giá trị chính thức trên bảng lương.",
psEditBtn:"✏️ Sửa bản đọc đã lưu",
estBoxTitle:"📊 Ước tính từ bảng lương này",estShakaiMonth:"Bảo hiểm xã hội (y tế + hưu trí + thất nghiệp), mỗi tháng",estShakaiYear:"Bảo hiểm xã hội, mỗi năm",estJuminzeiYear:"Thuế cư trú (juminzei), mỗi năm",estTag:"ƯỚC TÍNH",estNote:"ƯỚC TÍNH: dự đoán từ bảng lương này. Số tiền có thể thay đổi khi có hóa đơn chính thức.",
hayadeLabel:"🚶 Hayade (về sớm)",hayadeNo:"Không",hayadeYes:"Có — tôi về sớm",histHayade:" · 🚶 hayade",sumHayade:" · 🚶 hayade",
slipTapHint:"Chạm vào một dòng để xem chi tiết",slipGrossDetail:"Lương gộp là toàn bộ lương, trước khấu trừ. Mọi tỷ lệ trên tờ này đều tính từ đó.",slipNetDetail:"Thực nhận là số tiền vào tài khoản, sau khấu trừ. Đó là con số lớn ở trên cùng.",slipDedDetail:"Khấu trừ là phần lương gộp không vào tài khoản. Tỷ lệ cho thấy nó chiếm bao nhiêu phần lương gộp.",slipEstNote:"ƯỚC TÍNH từ các ngày đã ghi — có thể thay đổi khi bảng lương đến. Giấy của công ty luôn là sự thật.",slipEmpty:"Tháng này chưa có số tiền. Ghi các ngày ở tab Lịch làm hoặc đọc bảng lương ở tab Máy tính.",calcWinGross:"💴 Lương gộp",calcWinOvertime:"➕ Tăng ca",calcWinNight:"🌙 Phụ cấp đêm",calcWinDeductions:"🧾 Khấu trừ",calcWinHint:"Chạm vào một ô để sửa riêng phần đó. Kết quả cố định ở dưới, gần ngón cái.",calcResultHint:"Kết quả — chạm để xem mọi dòng",dayAbsenceLabel:"🚫 Nghỉ không phép ngày này",absenceNo:"Không",absenceYes:"Có — tôi đã nghỉ",punchAbsenceBtn:"✏️ Hôm nay nghỉ — chạm để xem",punchAbsenceStatus:"Hôm nay đã ghi nghỉ. Chạm nút để xem hoặc sửa ngày.",editorAbsenceSummary:"🚫 Ngày này nghỉ — không có giờ làm.",histAbsence:"🚫 nghỉ",legendWork:"Đi làm",legendOff:"Ngày nghỉ",legendYukiu:"Yukiu",legendAbsence:"Nghỉ không phép",legendOffWorked:"Làm ngày nghỉ",coupleHousePct:"{pct} tổng của nhà",
copyPrevBtn:"📋 Sao chép ngày trước",copyPrevNone:"Không tìm thấy ngày đã ghi trước đó để sao chép.",
xlsxBtn:"📊 Xuất Excel (.xlsx)",xlsxSheetDays:"Ngày",xlsxSheetSummary:"Tóm tắt",xlsxColDate:"Ngày",xlsxColIn:"Vào",xlsxColOut:"Ra",xlsxColBreaks:"Nghỉ giải lao",xlsxColHours:"Giờ",xlsxColNormal:"Thường",xlsxColOt:"Tăng ca",xlsxColNight:"Đêm",xlsxColOff:"Ngày nghỉ %",xlsxColYukiu:"Yukiu",xlsxColPay:"Tiền ngày (¥)",xlsxColNote:"Ghi chú",xlsxSumGross:"Tổng lương (¥)",xlsxSumNet:"Thực nhận (¥)",xlsxSumEstGross:"Tổng ước tính từ ngày ghi (¥)",xlsxSumEstNet:"Thực nhận ước tính từ ngày ghi (¥)",xlsxSumBonus:"Thưởng đã nhập (¥)",xlsxSumDays:"Ngày làm",xlsxSumHours:"Giờ trong tháng",xlsxMonth:"Tháng",pctOfGross:"{pct} lương gộp",xlsxPctGross:"% lương gộp",xlsxSumDed:"Khấu trừ (¥)"
},
ne:{
appSubtitle:"तलब क्याल्कुलेटर र कामको रेकर्ड",
copyrightLine:"© 2026 Reges Massao da Costa — सर्वाधिकार सुरक्षित",
employerNameLbl:"🏭 हालको कम्पनी",
employerNamePh:"तपाईं अहिले काम गर्ने कम्पनीको नाम",
psEmployerLbl:"यो पर्चीको कम्पनी",
pairTapHint:"रकम हेर्न महिनामा ट्याप गर्नुहोस्",
pairCombined:"जम्मा",
sumDayPay:" · 💴 {v}",
totalsEarned:" · 💴 महिनाको जम्मा: {v}",
slipCardTitle:"🧾 यो महिनाको तलब पर्ची",
slipIntro:"तलब पर्ची पाएपछि यहाँ फोटो खिच्नुहोस्: एपले जम्मा रकम पढ्छ, आधिकारिक मानहरूसहित महिना सुरक्षित गर्छ र प्रत्येक लाइन व्याख्या गर्छ।",
slipBtn:"📷 {month} को पर्ची पढ्नुहोस्",
slipHint:"फोटो टिप: जम्मा बक्सहरू (पर्चीको माथिल्लो भाग) नजिकबाट, राम्रो उज्यालोमा र पाना सिधा राखेर खिच्नुहोस्। फोटो तपाईंको फोनमै रहन्छ।",
raioxBtn:"🔍 यो महिनाको पर्ची विश्लेषण",
slipChecked:"✔️ {date} मा पर्चीसँग जाँचियो",
ocrEngine:"जापानी रिडर डाउनलोड हुँदैछ… (पहिलो पटक मात्र; इन्टरनेट चाहिन्छ)",
ocrReading:"फोटो पढ्दैछ… {pct}%",
ocrFail:"यो फोटोबाट सबै पढ्न सकिएन। तलका मानहरू जाँचेर पूरा गर्नुहोस् — तैपनि सुरक्षित गर्न सकिन्छ।",
reviewTitle:"पढेको नतिजा जाँच्नुहोस् र गल्ती सच्याउनुहोस्",
psGrossLbl:"कुल तलब (¥)",
psNetLbl:"शुद्ध तलब (¥)",
psDaysLbl:"काम गरेको दिन",
psOtLbl:"ओभरटाइम घण्टा (h)",
psNightLbl:"रातको घण्टा (h)",
psEarnTitle:"💴 भुक्तानीहरू",
psDedTitle:"🧾 कटौतीहरू",
psAddLine:"＋ लाइन थप्नुहोस्",
psCustom:"अन्य (नाम लेख्नुहोस्)",
psLineName:"लाइनको नाम (पर्चीमा भएजस्तै)",
psSaveBtn:"यो महिनाको नतिजा सुरक्षित गर्नुहोस्",
psCancelBtn:"रद्द गर्नुहोस्",
psCheckOk:"✔️ लाइनहरू जम्मासँग मिल्छन्।",
psCheckWarn:"⚠️ लाइन र जम्माबीच {diff} फरक छ — मूल पर्चीमा जाँच्नुहोस्।",
slipDisclaimer:"मूल तलब पर्ची (कागज वा कम्पनीको PDF) राख्नुहोस्। यो एपले जानकारी व्यवस्थित र व्याख्या मात्र गर्छ — आधिकारिक कागजातको विकल्प होइन। नगरपालिका, कर वा कम्पनीसँगको काममा सधैं मूल नै मान्य हुन्छ।",
raioxTitle:"🔍 {month} को पर्ची विश्लेषण",
raioxUnknown:"नचिनिएको 항목",
raioxUnknownNote:"यो 항목 मूल पर्चीमा जाँच्नुहोस् वा कम्पनीलाई सोध्नुहोस्।",
raioxDisclaimer:"सुरक्षित गरिएको नतिजामा आधारित शैक्षिक व्याख्या। मूल पर्ची वा व्यावसायिक सल्लाह (लेखापाल, वकिल, Hello Work) को विकल्प होइन।",
raioxClose:"बन्द गर्नुहोस्",
psSavedMsg:"सुरक्षित भयो! यो महिनामा अब पर्चीका मानहरू प्रयोग हुन्छन्।",
psNeedValues:"सुरक्षित गर्न कम्तिमा कुल र शुद्ध तलब भर्नुहोस्।",
themeToggle:"थिम बदल्नुहोस्",
prevMonth:"अघिल्लो महिना",
nextMonth:"अर्को महिना",
closeEditor:"बन्द गर्नुहोस्",
navHome:"गृहपृष्ठ",navCalc:"क्याल्कुलेटर",navWork:"कामको रेकर्ड",navCouple:"जोडी",navSettings:"सेटिङ",
homeNetMonth:"यो महिनाको खुद तलब",
punchTitle:"⏰ आजको हाजिरी",
punchThumbHint:"👇 हाजिरी बटन तल固定 छ, बुढी औंला नजिक।",
punchStdBtn:"मानक समयबाट आजको दिन भर्नुहोस्",
metricGross:"💴 कुल तलब",metricDays:"📅 काम गरेको दिन",metricHours:"⏱️ घण्टा",metricOvertime:"➕ ओभरटाइम",
yukiuTitle:"🏖️ युक्यु (सशुल्क बिदा)",yukiuLeftWord:"बाँकी",
dashTitle:"📈 मासिक प्रगति",dashSubtitle:"अघिल्लो महिनासँग स्वतः तुलना।",
loadingDash:"मासिक प्रगति लोड हुँदैछ…",
backupNowBtn:"अहिले ब्याकअप गर्नुहोस्",
vsPrevMonth:"गत महिनाको तुलनामा",
homeYukiuUsedOf:"दर्ता गरिएको {total} दिनमध्ये {used} दिन प्रयोग भयो",
homeYukiuRegister:"कामको रेकर्ड ट्याबमा युक्युको कुल दिन दर्ता गर्नुहोस्।",
punchOutBtn:"🔴 काम सकियो · अहिले {time}",
punchInBtn:"🟢 काम सुरु · अहिले {time}",
punchOpenToday:"🟢 {time} मा काम सुरु भयो — तपाईं काम गर्दै हुनुहुन्छ। काम सकिँदा मानक विश्रामहरू स्वतः थपिन्छन्।",
punchOpenYesterday:"🟢 हिजोको {time} को काम सुरु अझै खुला छ — त्यो दिन बन्द गर्न काम सकिएको थिच्नुहोस्।",
decisionQuestion:"{date} मा काम सकिएको समय छैन (सुरु {time})। त्यो दिन सच्याउने?",decisionFix:"✏️ त्यो दिन सच्याउनुहोस्",decisionLater:"पछि",decisionNote:"सच्याउनुहोस् थिच्दा त्यो दिन खुल्छ। केही मेटिँदैन र कुनै समय बनाइँदैन।",
punchYukiuBtn:"✏️ आज युक्यु हो — हेर्न छुनुहोस्",
punchYukiuStatus:"आज युक्यु {days} दिन पहिले नै दर्ता भइसकेको छ।",
punchClosedBtn:"✏️ आज बन्द भइसक्यो — सम्पादन गर्न छुनुहोस्",
punchClosedStatus:"✔️ {in} → {out} · {hours} काम भयो{ot}।",
punchClosedOt:" · ओभरटाइम {hours}",
punchIdleStatus:"आइपुग्दा छुनुहोस्: घडीको समयसँगै काम सुरु दर्ता हुन्छ र मानक विश्रामहरू स्वतः थपिन्छन्।",
calcTitle:"💴 तलब क्याल्कुलेटर",
modeHourly:"💴 प्रति घण्टा",modeMonthly:"👔 मासिक / सेइशाइन",
hourlyRate:"प्रति घण्टा दर (¥)",monthlySalary:"मासिक तलब (¥)",baseHours:"आधार घण्टा / महिना",
normalHours:"सामान्य घण्टा",overtimeHours:"ओभरटाइम घण्टा (25%)",
offHours:"बिदाको दिन काम गरेको घण्टा",offPercent:"बिदाको दिनको भत्ता — पूरा दिन (%)",
nightPercent:"रात्रि भत्ता (%)",nightHours:"रात्रि घण्टा",
nightFixed:"प्रति दिन रात्रि भत्ता (¥)",nightDays:"रात्रि कामका दिन",
mealMonthly:"खाना / मासिक सुविधा (¥)",otherAllowance:"अन्य भत्ता (¥)",
summerBonus:"गर्मीको बोनस (¥)",summerBonusMonth:"गर्मीको बोनस आउने महिना",
winterBonus:"जाडोको बोनस (¥)",winterBonusMonth:"जाडोको बोनस आउने महिना",
deductionMode:"कटौतीको तरिका",dedModePercent:"अनुमान (%)",dedModeDetailed:"विस्तृत (¥)",
deductionPct:"अनुमानित कटौती (%)",
detailedTitle:"🧾 विस्तृत कटौती",detailedHint:"वास्तविक तलब पर्ची जस्तै बनाउन यो विकल्प प्रयोग गर्नुहोस्।",
employmentInsurance:"रोजगार बीमा (¥)",incomeTax:"आयकर (¥)",advanceSalary:"अग्रिम तलब (¥)",
utilities:"पानी / बिजुली / ग्यास (¥)",rentDeduction:"भाडा (¥)",otherDeduction:"अन्य कटौती (¥)",
resOff:"बिदामा काम",resBonus:"यो महिनाको बोनस",resGross:"मासिक कुल तलब",
resOtherDed:"अन्य कटौती",resTotalDed:"कुल कटौती",resNet:"अनुमानित खुद तलब",resRate:"गणना गरिएको आधार दर",
dedMandatory:"अनिवार्य कटौती",dedEstimated:"अनुमानित कटौती",
calcBtn:"गणना गर्नुहोस्",
month1:"जनवरी",month2:"फेब्रुअरी",month3:"मार्च",month4:"अप्रिल",month5:"मे",month6:"जुन",month7:"जुलाई",month8:"अगस्ट",month9:"सेप्टेम्बर",month10:"अक्टोबर",month11:"नोभेम्बर",month12:"डिसेम्बर",
workTitle:"📅 कामको रेकर्ड",workSubtitle:"प्रत्येक दिनको सुरु, विश्राम र अन्त्य दर्ता गर्नुहोस्।",
yukiuTotalLabel:"दर्ता गरिएको युक्यु दिन",
yukiuNote:"दिनको सम्पादनमा युक्यु चिन्ह लगाउनुहोस् (क्यालेन्डरमा दिन छुनुहोस्): बाँकी स्वतः घट्छ। दिन मेटाउँदा वा चिन्ह हटाउँदा बाँकी फिर्ता आउँछ।",
stdTitle:"⏰ मानक समय — छिटो दर्ता",
labelIn:"सुरु",labelOut:"अन्त्य",
stdBreaksTitle:"मानक विश्राम",addBreakBtn:"+ विश्राम थप्नुहोस्",
stdNote:"स्वतः सुरक्षित हुन्छ। यी समय र विश्रामहरू हाजिरी लगाउँदा वा गृहपृष्ठबाट मानक समयले दिन भर्दा स्वतः भरिन्छन्। प्रत्येक कर्मचारीको आफ्नै हुन्छ।",
wd0:"आइत",wd1:"सोम",wd2:"मङ्गल",wd3:"बुध",wd4:"बिही",wd5:"शुक्र",wd6:"शनि",
dayYukiuLabel:"🏖️ यो दिनको युक्यु",yukiuNo:"होइन",yukiuFull:"पूरा दिन",yukiuHalf:"आधा दिन",
dayOffLabel:"💪 दिनको प्रकार",offNormal:"सामान्य दिन",offAsNormal:"बिदामा काम — सामान्य दिन सरह भुक्तानी",off25:"बिदामा काम — पूरा दिन +25%",off35:"बिदामा काम — पूरा दिन +35%",
breaksTitle:"⏸️ विश्राम (kyukei) — भुक्तानी नहुने",
noteLabel:"टिप्पणी (वैकल्पिक)",notePlaceholder:"उदा.: रात्रि सिफ्ट",
saveDayBtn:"💾 दिन सुरक्षित गर्नुहोस्",deleteBtn:"🗑️ मेटाउनुहोस्",
historyTitle:"📋 यो महिनाको इतिहास",
yukiuRegisterPrompt:"🏖️ बाँकी हेर्न माथि यो कर्मचारीको युक्युको कुल दिन दर्ता गर्नुहोस्।",
yukiuBalance:"🏖️ युक्यु: प्रयोग {used} · बाँकी {left} / {total} दिन",
ariaBreakStart:"विश्राम सुरु",ariaBreakEnd:"विश्राम अन्त्य",
ariaBreakStartStd:"विश्राम सुरु",ariaBreakEndStd:"विश्राम अन्त्य",ariaRemoveBreak:"विश्राम हटाउनुहोस्",
editorYukiuSummary:"🏖️ युक्युको दिन ({label}) — सुरक्षित गर्दा बाँकीबाट कटौती हुन्छ। सुरु र अन्त्य भर्नु पर्दैन।",
halfDay:"आधा दिन",fullDay:"पूरा दिन",
sumWorked:"⏱️ काम भयो: {hours}",sumBreak:" · विश्राम {hours}",sumOvertime:" · ओभरटाइम: {hours}",
sumOff:" · 💪 बिदामा काम (पूरा दिन +{rate}%)",sumNight:" · 🌙 रात्रि: {hours}",sumNightDay:" · रात्रि काम १ दिन",
sumYukiu:" · 🏖️ युक्यु: {label}",sumFillInOut:"गणना गर्न सुरु र अन्त्य भर्नुहोस्।",
alertInOut:"कम्तिमा सुरु र अन्त्यको समय भर्नुहोस्।",
histEmpty:"यो महिना कुनै दिन दर्ता भएको छैन।",
histOffNormal:" · 💪 बिदा (सामान्य दिन सरह)",histOffPct:" · 💪 बिदा +{rate}%",
histYukiu:" · 🏖️ युक्यु ({label})",histYukiuOnly:"🏖️ युक्यु ({label})",
totalsLine:"{days} दिन · {hours} · सामान्य: {normal} · ओभरटाइम: {overtime}{off} · रात्रि: {night} · रात्रि दिन: {nightDays}{yukiu}",
totalsOff:" · 💪 बिदा: {hours}",totalsYukiu:" · 🏖️ यो महिनाको युक्यु: {days} दिन",
viewDaysTitle:"यो महिनाका दिनहरू हेर्नुहोस्",
metricGrossMonth:"💴 मासिक कुल तलब",metricNetMonth:"💰 मासिक खुद तलब",metricHoursWorked:"⏱️ काम गरेको घण्टा",
metricOt:"➕ ओभरटाइम घण्टा",metricNight:"🌙 रात्रि घण्टा",metricDaysWorked:"📅 काम गरेको दिन",
chartGross:"💴 महिना अनुसार कुल तलब",chartNet:"💰 महिना अनुसार खुद तलब",chartHours:"⏱️ महिना अनुसार कामको घण्टा",
chartOt:"➕ महिना अनुसार ओभरटाइम",chartNight:"🌙 महिना अनुसार रात्रि घण्टा",chartDays:"📅 महिना अनुसार कामका दिन",
dashNote:"<strong>{month}</strong> सम्मका पछिल्ला ६ महिना देखाइएको छ। घण्टा र दिन क्यालेन्डरबाट आउँछन्। कुल र खुद तलब प्रत्येक महिनाको सुरक्षित मान प्रयोग गर्छन्; छानिएको महिनामा सुरक्षित मान नभए, प्यानलले क्याल्कुलेटरको हालको परिणाम प्रयोग गर्छ। <strong>कुनै पनि चार्टमा महिना छुनुहोस्</strong> — त्यस महिनाका दिन कामको रेकर्डमा खुल्छन् (सुरु, अन्त्य र विश्राम)।",
coupleTitle:"👥 कर्मचारी — जोडीको दृश्य",coupleSubtitle:"छानिएको महिनामा प्रत्येक कर्मचारीको खुद तलब र दुवैको कुल।",
empActiveSuffix:" (सक्रिय)",empActiveBadge:"सक्रिय",
coupleCardLine:"कुल {gross} · यो महिना {days} दिन",
coupleTotalTitle:"💑 जोडीको कुल — {month}",
coupleNoData:"{names} को डेटा छैन",coupleSumNote:"छानिएको महिनाको खुद तलबको जोड",
coupleNote:"<strong>{month}</strong> सम्मका पछिल्ला ६ महिना, प्रत्येक कर्मचारी आफ्नै रङमा। विगतका महिनाहरूले <strong>गणना गर्नुहोस्</strong> छुँदा सुरक्षित भएको मान प्रयोग गर्छन्; सुरक्षित मान नभए, प्यानलले प्रत्येक कर्मचारीको सेटिङ र दिनबाट अनुमान गर्छ। सक्रिय कर्मचारीका दिन खोल्न महिना छुनुहोस्।",
manageTitle:"⚙️ कर्मचारी व्यवस्थापन",
btnRename:"नाम बदल्नुहोस्",btnDeleteEmp:"मेटाउनुहोस्",btnAddEmp:"＋ कर्मचारी थप्नुहोस्",
promptEmpName:"कर्मचारीको नाम:",promptEmpRename:"नयाँ नाम:",
alertPrincipalDelete:"मुख्य कर्मचारी मेटाउन सकिँदैन।",
alertActiveDelete:"यो मेटाउनुअघि सक्रिय कर्मचारी बदल्नुहोस्।",
confirmDeleteEmp:"{name} र उहाँको सबै डेटा मेटाउने? यो फिर्ता हुँदैन — आवश्यक भए पहिले ब्याकअप निर्यात गर्नुहोस्।",
loadingEmployees:"कर्मचारी लोड हुँदैछ…",
annualTitle:"📆 वार्षिक सारांश",annualSubtitle:"कर्मचारी अनुसार वर्षको कुल — वर्ष-अन्त्य कर समायोजनमा उपयोगी।",
annGross:"💴 वर्षको कुल तलब",annNet:"💰 वर्षको खुद तलब",annDays:"📅 काम गरेको दिन",annHours:"⏱️ घण्टा",annOt:"➕ ओभरटाइम",annYukiu:"🏖️ प्रयोग भएको युक्यु",
annYukiuVal:"{v} दिन",
annCoupleTotal:"💑 {year} मा जोडीको कुल (खुद)",annCoupleGross:"कुल जोड: {gross}",
annNote:"कुल र खुद तलब प्रत्येक महिनाको सुरक्षित मान (वा महिना क्याल्कुलेटरमा सुरक्षित नभएको भए सेटिङबाटको अनुमान) जोडेर आउँछ। दिन, घण्टा र युक्यु क्यालेन्डरमा दर्ता भएका दिनबाट आउँछन्।",
activeEmployeeLabel:"👤 सक्रिय कर्मचारी",
employeeNote:"तपाईंले भर्ने सबै कुरा — क्याल्कुलेटर र कामको रेकर्ड — यो कर्मचारीका लागि सुरक्षित हुन्छ। अर्को व्यक्तिको डेटा भर्न यहाँ कर्मचारी बदल्नुहोस्।",
langTitle:"🌐 भाषा",langNote:"छानिएको भाषा यो उपकरणमा मात्र लागू हुन्छ।",langLabel:"एपको भाषा",
backupTitle:"💾 डेटाको ब्याकअप",
backupDesc:"तपाईंका दर्ता गरिएका दिन र सेटिङहरू यो उपकरणमा मात्र सुरक्षित छन्। ब्याकअप फाइल निर्यात गरेर सुरक्षित ठाउँमा राख्नुहोस् (फाइल, इमेल वा क्लाउड)। आवश्यक पर्दा फाइल आयात गर्नुहोस्, सबै पहिले जस्तै फिर्ता आउँछ।",
exportBtn:"⬇️ ब्याकअप निर्यात",importBtn:"⬆️ ब्याकअप आयात",mergeBtn:"🔀 अर्को फोनको ब्याकअप मिलाउनुहोस्",
backupNoneYet:"⚠️ तपाईंले अझै कुनै ब्याकअप निर्यात गर्नुभएको छैन। रेकर्डहरू यो उपकरणमा मात्र छन् — फाइल निर्यात गरेर सुरक्षित ठाउँमा राख्नुहोस्।",
backupOld:"⚠️ पछिल्लो ब्याकअप {when} मा — {age} दिन भइसक्यो। रेकर्ड सुरक्षित राख्न नयाँ निर्यात गर्नुहोस्।",
backupOk:"✔️ पछिल्लो ब्याकअप {when} मा ({age} दिनअघि)। सबै ठीक छ।",
homeBackupNever:"तपाईंका दर्ता गरिएका दिन छन् तर ब्याकअप निर्यात भएको छैन। उपकरणमा समस्या आए इतिहास हराउँछ।",
homeBackupOld:"पछिल्लो ब्याकअप निर्यात भएको {age} दिन भइसक्यो (पछिल्लो {when} मा)। इतिहास सुरक्षित राख्न बटन थिचेर निर्यात गर्नुहोस्।",
exportDone:"{days} दिनको रेकर्डसहित ब्याकअप निर्यात भयो। फाइल सुरक्षित ठाउँमा राख्नुहोस्।",
unknownDate:"मिति अज्ञात",
importConfirm:"{when} को ब्याकअप ({days} दिनको रेकर्डसहित) आयात गर्ने? हालको डेटा फाइलको डेटाले बदलिन्छ।",
importDone:"ब्याकअप सफलतापूर्वक आयात भयो। एप पुनः लोड हुँदैछ…",
invalidBackup:"अमान्य ब्याकअप फाइल। केही परिवर्तन भएन।",
mergeNoData:"यो फाइलमा मिलाउने कर्मचारी डेटा छैन।",
mergeNewTag:" (नयाँ — सिर्जना हुनेछ)",
mergeLine:"• {name}: {days} दिन{tag}",
mergeConfirm:"{when} को ब्याकअप यो उपकरणको डेटासँग मिलाउने?\n\n{desc}\n\nदिनहरू उही नामको कर्मचारीमा जान्छन्। एउटै दिन दुवै उपकरणमा भए, फाइलको प्रति मान्य हुन्छ। हालको कुनै डेटा मेटिँदैन।",
mergeDone:"ब्याकअप सफलतापूर्वक मिल्यो: {days} दिन थपियो। एप पुनः लोड हुँदैछ…",
driveTitle:"☁️ क्लाउड (Google Drive)",
driveDesc:"तपाईंको आफ्नै ब्रिज (स्क्रिप्ट) मार्फत तपाईंको Google Drive मा रहेको फाइलमा ब्याकअप राख्नुहोस्। एपले तपाईंको स्क्रिप्टसँग मात्र कुरा गर्छ: पठाउँदा हालको ब्याकअप क्लाउडमा जान्छ; डाउनलोड गर्दा क्लाउडको ब्याकअप यो उपकरणको डेटासँग मिल्छ, केही पनि मेटिँदैन।",
driveUrlLbl:"स्क्रिप्टको लिङ्क",
driveUrlPh:"स्क्रिप्टको लिङ्क टाँस्नुहोस् (/exec मा सकिन्छ)",
driveKeyLbl:"गोप्य कुञ्जी",
driveKeyPh:"स्क्रिप्टमा राखेको उही कुञ्जी",
driveSaveBtn:"लिङ्क र कुञ्जी बचत गर्नुहोस्",
driveSaved:"✔️ लिङ्क र कुञ्जी यो उपकरणमा बचत भयो।",
driveUpBtn:"⬆️ ब्याकअप क्लाउडमा पठाउनुहोस्",
driveDownBtn:"⬇️ क्लाउडबाट डाउनलोड गरेर मिलाउनुहोस्",
driveSyncLine:"पठाएको: {up} · डाउनलोड: {down}",
driveNever:"कहिल्यै छैन",
driveNeedConfig:"पहिले स्क्रिप्टको लिङ्क र गोप्य कुञ्जी टाँसेर बचत थिच्नुहोस्।",
driveSending:"क्लाउडमा पठाउँदै…",
driveUpDone:"✔️ {days} दिनसहित ब्याकअप क्लाउडमा पठाइयो।",
driveReading:"क्लाउड जाँच गर्दै…",
driveNoRemote:"क्लाउडमा अझै ब्याकअप छैन। पठाउने बटनले पहिलो पठाउनुहोस्।",
driveUnauthorized:"❌ स्क्रिप्टले कुञ्जी अस्वीकार गर्यो। बचत गरेको कुञ्जी स्क्रिप्टको कुञ्जीसँग मिल्छ कि जाँच्नुहोस्।",
driveNetError:"❌ स्क्रिप्टसँग कुरा गर्न सकिएन। लिङ्क र इन्टरनेट जाँच्नुहोस्।",
driveBadData:"❌ क्लाउडबाट आएको डेटा मान्य ब्याकअप होइन। केही परिवर्तन भएन।",
driveNewer:"☁️ क्लाउडमा नयाँ ब्याकअप छ ({date} को)। यो उपकरणमा ल्याउन “क्लाउडबाट डाउनलोड गरेर मिलाउनुहोस्” थिच्नुहोस्।",
driveDismiss:"सूचना बन्द गर्नुहोस्",
homeDashTitle:"महिनाको प्यानल",homeDashSub:"अन्तरक्रियात्मक सारांश: बार र रचना छुनुहोस्।",kpiAccumulated:"💴 महिनाको जम्मा",dashCalcHint:"महिना छुनुहोस् — तलब गणनामा खुल्छ",compTitle:"🧩 महिनाको रचना (कामको रेकर्ड)",compBase:"आधार तलब",compOvertime:"ओभरटाइम",compNight:"राति भत्ता",compOff:"बिदामा काम",compTapHint:"भाग छुनुहोस् — रकम देखिन्छ",compEmpty:"यस महिना कुनै कामको दिन छैन।",
undoBtn:"↩️ अन्तिम परिवर्तन फिर्ता",undoDone:"भयो — पहिलेको जस्तै भयो।",calcMonthNote:"गणनाका मानहरू {month} का हुन्: प्रत्येक महिनाले आफ्नै मान राख्छ।",estLineDays:"तपाईंले लेखेका दिनहरूबाट: {v}",
bonusBtn:"🎁 बोनस हाल्नुहोस्",bonusTitle:"🎁 यस महिनाको बोनस",bonusIntro:"बोनस (अलग विवरण) पाउनुभयो? यहाँ हाल्नुहोस्: तलब विवरण वा तलब सारांश नछोई महिनाको जम्मामा थपिन्छ।",bonusNetLbl:"खातामा आएको बोनस (खुद ¥)",bonusGrossLbl:"कुल बोनस (¥) — थाहा भए मात्र",bonusSaveBtn:"बोनस बचत गर्नुहोस्",bonusCancelBtn:"रद्द",bonusNeedValue:"बोनसको खुद रकम हाल्नुहोस्।",bonusSavedMsg:"बोनस बचत भयो! महिनाको जम्मामा थपिएको छ।",bonusLine:"🎁 यस महिना हालेको बोनस: {v}",bonusRemoveBtn:"बोनस हटाउनुहोस्",
compareBtn:"⚖️ तलब विवरण × मेरा दिनहरू",compareTitle:"⚖️ तलब विवरण × लेखिएका दिनहरू",cmpSlip:"तलब विवरण",cmpManual:"मेरा दिनहरू",cmpDiff:"फरक",cmpGross:"कुल तलब",cmpNet:"खुद",cmpDays:"काम गरेका दिन",cmpOt:"ओभरटाइम घण्टा",cmpNight:"रातका घण्टा",cmpHours:"महिनाका घण्टा",cmpEqual:"✔ उस्तै",cmpNote:"हातले लेखेका दिनहरूको अनुमानलाई तलब विवरणका आधिकारिक मानहरूसँग तुलना गर्छ।",
psEditBtn:"✏️ बचत गरिएको पठन सम्पादन",
estBoxTitle:"📊 यस तलब विवरणबाट अनुमान",estShakaiMonth:"सामाजिक बीमा (स्वास्थ्य + पेन्सन + रोजगार), प्रति महिना",estShakaiYear:"सामाजिक बीमा, प्रति वर्ष",estJuminzeiYear:"निवासी कर (जुमिन्जेई), प्रति वर्ष",estTag:"अनुमान",estNote:"अनुमान: यस तलब विवरणबाट गरिएको प्रक्षेपण हो। आधिकारिक बिल आएपछि रकम बदलिन सक्छ।",
hayadeLabel:"🚶 हायादे (चाँडै निस्कने)",hayadeNo:"होइन",hayadeYes:"हो — म चाँडै निस्किएँ",histHayade:" · 🚶 हायादे",sumHayade:" · 🚶 हायादे",
slipTapHint:"विवरण हेर्न लाइन छुनुहोस्",slipGrossDetail:"कुल तलब भनेको कटौतीअघिको पूरा तलब हो। यस पानाका सबै प्रतिशत त्यसैबाट आउँछन्।",slipNetDetail:"खुद भनेको कटौतीपछि खातामा आउने रकम हो। यो माथिको ठूलो संख्या हो।",slipDedDetail:"कटौती भनेको कुल तलबको खातामा नआउने भाग हो। प्रतिशतले कुल तलबको कति भाग हो देखाउँछ।",slipEstNote:"रेकर्ड गरिएका दिनहरूबाट अनुमान — तलब पर्ची आएपछि बदलिन सक्छ। कम्पनीको कागज नै सधैं सत्य हो।",slipEmpty:"यस महिना अझै रकम छैन। कार्य तालिकामा दिनहरू रेकर्ड गर्नुहोस् वा क्यालकुलेटरमा पर्ची पढ्नुहोस्।",calcWinGross:"💴 कुल तलब",calcWinOvertime:"➕ ओभरटाइम",calcWinNight:"🌙 रात्रि भत्ता",calcWinDeductions:"🧾 कटौती",calcWinHint:"त्यो भाग मात्र सम्पादन गर्न झ्याल छुनुहोस्। नतिजा तल, बूढीऔंला नजिकै स्थिर रहन्छ।",calcResultHint:"नतिजा — सबै लाइन हेर्न छुनुहोस्",dayAbsenceLabel:"🚫 यस दिन अनुपस्थिति",absenceNo:"होइन",absenceYes:"हो — म अनुपस्थित थिएँ",punchAbsenceBtn:"✏️ आज अनुपस्थिति — हेर्न छुनुहोस्",punchAbsenceStatus:"आज अनुपस्थिति रेकर्ड भएको छ। दिन हेर्न वा सच्याउन बटन छुनुहोस्।",editorAbsenceSummary:"🚫 यस दिन अनुपस्थिति — काम गरेको घण्टा छैन।",histAbsence:"🚫 अनुपस्थिति",legendWork:"काम",legendOff:"बिदा",legendYukiu:"युकिउ",legendAbsence:"अनुपस्थिति",legendOffWorked:"बिदामा काम",coupleHousePct:"घरको कुलको {pct}",
copyPrevBtn:"📋 अघिल्लो दिन कपी",copyPrevNone:"कपी गर्न अघिल्लो लेखिएको दिन भेटिएन।",
xlsxBtn:"📊 Excel (.xlsx) निर्यात",xlsxSheetDays:"दिनहरू",xlsxSheetSummary:"सारांश",xlsxColDate:"मिति",xlsxColIn:"प्रवेश",xlsxColOut:"बाहिर",xlsxColBreaks:"विश्राम",xlsxColHours:"घण्टा",xlsxColNormal:"सामान्य",xlsxColOt:"ओभरटाइम",xlsxColNight:"राति",xlsxColOff:"बिदा %",xlsxColYukiu:"युकिउ",xlsxColPay:"दिनको रकम (¥)",xlsxColNote:"टिप्पणी",xlsxSumGross:"कुल तलब (¥)",xlsxSumNet:"खुद (¥)",xlsxSumEstGross:"दिनहरूबाट अनुमानित कुल (¥)",xlsxSumEstNet:"दिनहरूबाट अनुमानित खुद (¥)",xlsxSumBonus:"हालेको बोनस (¥)",xlsxSumDays:"काम गरेका दिन",xlsxSumHours:"महिनाका घण्टा",xlsxMonth:"महिना",pctOfGross:"कुल तलबको {pct}",xlsxPctGross:"कुल तलबको %",xlsxSumDed:"कटौती (¥)"
}
};
I18N.es={
  "appSubtitle": "Calculadora de salario y registro de trabajo",
  "cycleTitle": "🗓️ Inicio y cierre de tu ciclo",
  "cycleDesc": "Cada persona empieza y cierra el mes en un día diferente, también quienes trabajan por cuenta propia. Si tu ciclo cierra, por ejemplo, el día 15, tu mes real empieza el día 16 y cierra el día 15 del mes siguiente; no va del día 1 al último día del calendario. Elige aquí los dos días: el de inicio y el de cierre. Si cambias uno, el otro se ajusta automáticamente para que ningún día quede fuera ni se cuente dos veces. Los totales de la app (Inicio, Jornada, Calculadora, Pareja y Excel) se calculan para este período, que aparece indicado en la pantalla donde se muestra el total. Si el día no existe en un mes (como el día 31 en febrero), el ciclo cierra el último día del mes y el siguiente empieza al día siguiente. Los días que ya registraste no se borran ni se mueven: solo cambia cómo se agrupan los totales. Los importes de los recibos de sueldo que ya guardaste tampoco cambian.",
  "cycleStartLbl": "🗓️ Día de inicio de tu mes (del 1 al 31)",
  "cycleCloseLbl": "🗓️ Día de cierre de tu mes (del 1 al 31)",
  "cycleSaveBtn": "Guardar inicio y cierre",
  "cycleCalendarBtn": "Usar el mes calendario (del día 1 al último día)",
  "cycleExample": "Ejemplo: si empieza el día {start} y cierra el día {close}, el período actual va de {range}. Un día trabajado en la fecha de inicio ya cuenta para el nuevo período.",
  "cycleExampleCalendar": "Mes calendario: el período actual va de {range}.",
  "cycleSavedMsg": "Listo ✔ Tu mes ahora empieza el día {start} y cierra el día {close}. Los totales ya se calculan para este período ({range}).",
  "cycleCalendarMsg": "Listo ✔ Volviste al mes calendario: del día 1 al último día del mes ({range}).",
  "cycleInvalidMsg": "Introduce días del 1 al 31: el inicio siempre es el día siguiente al cierre (por ejemplo, empieza el 16 y cierra el 15).",
  "cycleNote": "Se aplica al empleado activo ({name}): cada persona puede tener su propio ciclo. Si no lo cambias, el período empieza el día 16 y termina el día 15.",
  "normalDayLbl": "⏱️ Horas normales por día (jornada laboral)",
  "normalDayNote": "Es la jornada normal de tu contrato: las horas que la superen cuentan como horas extra. Ej.: 7h45 en la nómina = 07:45 aquí. Si no lo cambias, la app usa tu horario habitual (entrada − salida − descansos); si no tienes un horario habitual, usa 8 h. Se aplica al empleado activo y no elimina ni mueve ningún día registrado.",
  "copyrightLine": "© 2026 Reges Massao da Costa — Todos los derechos reservados",
  "employerNameLbl": "🏭 Empleador actual",
  "employerNamePh": "Nombre de la empresa en la que trabajas ahora",
  "psEmployerLbl": "Empleador en esta nómina",
  "pairTapHint": "Toca un mes para ver los importes",
  "pairCombined": "En conjunto",
  "sumDayPay": " · 💴 {v}",
  "totalsEarned": " · 💴 Acumulado del mes: {v}",
  "slipCardTitle": "🧾 Nómina de este mes",
  "slipIntro": "Cuando recibas tu nómina, hazle una foto aquí: la app lee los totales, guarda el mes con los valores oficiales y explica cada concepto.",
  "slipBtn": "📷 Leer la nómina de {month}",
  "slipHint": "Consejo para la foto: acércate a los recuadros de los totales (en la parte superior de la nómina), con buena luz y la hoja plana. La foto nunca sale de tu teléfono.",
  "raioxBtn": "🔍 Radiografía de la nómina de este mes",
  "slipChecked": "✔️ Mes comprobado con la nómina del {date}",
  "ocrEngine": "Descargando el lector de japonés… (solo la primera vez; necesita internet)",
  "ocrReading": "Leyendo la foto… {pct}%",
  "ocrFail": "No pude leer todo en esta foto. Comprueba y completa los valores de abajo; aún puedes guardar.",
  "reviewTitle": "Comprueba la lectura y corrige lo que esté mal",
  "psGrossLbl": "Total bruto (¥)",
  "psNetLbl": "Sueldo neto (¥)",
  "psDaysLbl": "Días trabajados",
  "psOtLbl": "Horas extra (h)",
  "psNightLbl": "Horas nocturnas (h)",
  "psEarnTitle": "💴 Ingresos",
  "psDedTitle": "🧾 Deducciones",
  "psAddLine": "＋ Añadir concepto",
  "psCustom": "Otro (escribe el nombre)",
  "psLineName": "Nombre del concepto (tal como aparece en la nómina)",
  "psSaveBtn": "Guardar los datos de este mes",
  "psCancelBtn": "Cancelar",
  "psCheckOk": "✔️ Los conceptos coinciden con los totales.",
  "psCheckWarn": "⚠️ Hay una diferencia de {diff} entre los conceptos y los totales. Comprueba la nómina original.",
  "slipDisclaimer": "Conserva la nómina original (en papel o en PDF de la empresa). Esta aplicación solo organiza y explica la información; no sustituye al documento oficial. Para trámites en el ayuntamiento, impuestos o cualquier asunto con tu empleador, prevalece siempre el documento original.",
  "raioxTitle": "🔍 Análisis de la nómina de {month}",
  "raioxUnknown": "Concepto no reconocido",
  "raioxUnknownNote": "Consulta este concepto en la nómina original o pregúntale a tu empleador.",
  "raioxDisclaimer": "Explicación informativa basada en la lectura guardada. No sustituye a la nómina original ni al asesoramiento profesional (contable, legal o de Hello Work).",
  "raioxClose": "Cerrar",
  "psSavedMsg": "¡Lectura guardada! Este mes ahora usa los valores de la nómina.",
  "psNeedValues": "Completa al menos el salario bruto y el neto para guardar.",
  "themeToggle": "Cambiar tema",
  "prevMonth": "Mes anterior",
  "nextMonth": "Mes siguiente",
  "closeEditor": "Cerrar",
  "navHome": "Inicio",
  "navCalc": "Calculadora",
  "navWork": "Registro de trabajo",
  "navCouple": "Pareja",
  "navSettings": "Ajustes",
  "homeNetMonth": "Sueldo neto de este mes",
  "punchTitle": "⏰ Fichaje de hoy",
  "punchThumbHint": "👇 El botón de fichar permanece fijo abajo, al alcance del pulgar.",
  "punchStdBtn": "Completar el horario de hoy con el horario estándar",
  "metricGross": "💴 Bruto",
  "metricDays": "📅 Días trabajados",
  "metricHours": "⏱️ Horas",
  "metricOvertime": "➕ Horas extra",
  "yukiuTitle": "🏖️ Yukiu (vacaciones pagadas)",
  "yukiuLeftWord": "restantes",
  "dashTitle": "📈 Progreso mensual",
  "dashSubtitle": "Comparación automática con el mes anterior.",
  "loadingDash": "Cargando el progreso mensual…",
  "backupNowBtn": "Hacer copia de seguridad ahora",
  "vsPrevMonth": "vs. el mes pasado",
  "homeYukiuUsedOf": "{used} usados de {total} día(s) registrado(s)",
  "homeYukiuRegister": "Registra el total de días de yukiu en la pestaña Registro de trabajo.",
  "punchOutBtn": "🔴 Registrar salida · ahora {time}",
  "punchInBtn": "🟢 Registrar entrada · ahora {time}",
  "punchOpenToday": "🟢 Entrada registrada a las {time} — estás trabajando. Los descansos estándar se añaden automáticamente al registrar la salida.",
  "punchOpenYesterday": "🟢 El fichaje de entrada de ayer a las {time} sigue abierto — ficha la salida para cerrar ese día.",
  "punchYukiuBtn": "✏️ Hoy es yukiu — toca para ver",
  "punchYukiuStatus": "Yukiu de {days} día(s) ya registrado hoy.",
  "punchClosedBtn": "✏️ Hoy está cerrado — toca para editar",
  "punchClosedStatus": "✔️ {in} → {out} · {hours} trabajadas{ot}.",
  "punchClosedOt": " · {hours} de horas extra",
  "punchIdleStatus": "Toca al llegar: la hora de entrada se guarda con la hora del fichaje y los descansos estándar se añaden automáticamente.",
  "decisionQuestion": "El día {date} no tiene fichaje de salida (entrada a las {time}). ¿Quieres corregir ese día?",
  "decisionFix": "✏️ Corregir ese día",
  "decisionLater": "Más tarde",
  "decisionNote": "Al corregirlo, se abrirá ese día en el editor para que puedas introducir la hora correcta de salida. No se borra nada ni se inventan horas.",
  "calcTitle": "💴 Calculadora de salario",
  "modeHourly": "💴 Por hora",
  "modeMonthly": "👔 Mensual / Seishain",
  "hourlyRate": "Tarifa por hora (¥)",
  "monthlySalary": "Salario mensual (¥)",
  "baseHours": "Horas base / mes",
  "normalHours": "Horas ordinarias",
  "overtimeHours": "Horas extra (25%)",
  "offHours": "Horas trabajadas en día de descanso",
  "offPercent": "Recargo por día de descanso — día completo (%)",
  "nightPercent": "Recargo nocturno (%)",
  "nightHours": "Horas nocturnas",
  "nightFixed": "Plus nocturno por día (¥)",
  "nightDays": "Días de trabajo nocturno",
  "mealMonthly": "Comida / prestación mensual (¥)",
  "otherAllowance": "Otras asignaciones (¥)",
  "summerBonus": "Bono de verano (¥)",
  "summerBonusMonth": "El bono de verano se paga en",
  "winterBonus": "Bono de invierno (¥)",
  "winterBonusMonth": "El bono de invierno se paga en",
  "deductionMode": "Modo de deducción",
  "dedModePercent": "Estimado (%)",
  "dedModeDetailed": "Detallado (¥)",
  "deductionPct": "Deducciones estimadas (%)",
  "detailedTitle": "🧾 Deducciones detalladas",
  "detailedHint": "Usa esta opción para reproducir una nómina real.",
  "employmentInsurance": "Seguro de desempleo (¥)",
  "incomeTax": "Impuesto sobre la renta (¥)",
  "advanceSalary": "Anticipo de salario (¥)",
  "utilities": "Suministros — agua / electricidad / gas (¥)",
  "rentDeduction": "Alquiler (¥)",
  "otherDeduction": "Otras deducciones (¥)",
  "resOff": "Día libre trabajado",
  "resBonus": "Bonus de este mes",
  "resGross": "Salario bruto mensual",
  "resOtherDed": "Otras deducciones",
  "resTotalDed": "Deducciones totales",
  "resNet": "Neto estimado",
  "resRate": "Tarifa base calculada",
  "dedMandatory": "Deducciones obligatorias",
  "dedEstimated": "Deducciones estimadas",
  "calcBtn": "Calcular",
  "month1": "Enero",
  "month2": "Febrero",
  "month3": "Marzo",
  "month4": "Abril",
  "month5": "Mayo",
  "month6": "Junio",
  "month7": "Julio",
  "month8": "Agosto",
  "month9": "Septiembre",
  "month10": "Octubre",
  "month11": "Noviembre",
  "month12": "Diciembre",
  "workTitle": "📅 Registro de trabajo",
  "workSubtitle": "Registra la entrada, los descansos y la salida de cada día.",
  "yukiuTotalLabel": "Días de yukiu registrados",
  "yukiuNote": "Marca yukiu en el editor del día (toca el día en el calendario): el saldo disminuirá automáticamente. Si eliminas o desmarcas el día, el saldo se recuperará.",
  "stdTitle": "⏰ Horario habitual — registro rápido",
  "labelIn": "Entrada",
  "labelOut": "Salida",
  "stdBreaksTitle": "Descansos habituales",
  "addBreakBtn": "+ Añadir descanso",
  "stdNote": "Se guarda automáticamente. Estos horarios y descansos se completan automáticamente al fichar la entrada o la salida, o al rellenar el día con el horario habitual desde la pantalla de inicio. Cada empleado tiene los suyos.",
  "wd0": "Dom",
  "wd1": "Lun",
  "wd2": "Mar",
  "wd3": "Mié",
  "wd4": "Jue",
  "wd5": "Vie",
  "wd6": "Sáb",
  "dayYukiuLabel": "🏖️ Yukiu este día",
  "yukiuNo": "No",
  "yukiuFull": "Día completo",
  "yukiuHalf": "Medio día",
  "dayOffLabel": "💪 Tipo de día",
  "offNormal": "Día normal",
  "offAsNormal": "Día libre trabajado — pagado como un día normal",
  "off25": "Día libre trabajado — +25% todo el día",
  "off35": "Día libre trabajado — +35% todo el día",
  "breaksTitle": "⏸️ Descansos (kyukei) — no remunerados",
  "noteLabel": "Nota (opcional)",
  "notePlaceholder": "Ej.: turno de noche",
  "saveDayBtn": "💾 Guardar día",
  "deleteBtn": "🗑️ Eliminar",
  "historyTitle": "📋 Historial de este mes",
  "yukiuRegisterPrompt": "🏖️ Registra arriba los días totales de yukiu de este empleado para llevar el control del saldo.",
  "yukiuBalance": "🏖️ Yukiu: usados {used} · quedan {left} de {total} día(s)",
  "ariaBreakStart": "Inicio del descanso",
  "ariaBreakEnd": "Fin del descanso",
  "ariaBreakStartStd": "Inicio del descanso",
  "ariaBreakEndStd": "Fin del descanso",
  "ariaRemoveBreak": "Eliminar descanso",
  "editorYukiuSummary": "🏖️ Día de yukiu ({label}) — se descontará del saldo al guardar. No hace falta completar la hora de entrada ni la de salida.",
  "halfDay": "medio día",
  "fullDay": "día completo",
  "sumWorked": "⏱️ Horas trabajadas: {hours}",
  "sumBreak": " · descanso {hours}",
  "sumOvertime": " · Horas extra: {hours}",
  "sumOff": " · 💪 Día libre trabajado (+{rate}% todo el día)",
  "sumNight": " · 🌙 Nocturno: {hours}",
  "sumNightDay": " · 1 día nocturno",
  "sumYukiu": " · 🏖️ Yukiu: {label}",
  "sumFillInOut": "Completa la hora de entrada y salida para calcular.",
  "alertInOut": "Introduce al menos las horas de entrada y salida.",
  "histEmpty": "No hay días registrados este mes.",
  "histOffNormal": " · 💪 día libre trabajado (como día normal)",
  "histOffPct": " · 💪 día libre trabajado +{rate}%",
  "histYukiu": " · 🏖️ yukiu ({label})",
  "histYukiuOnly": "🏖️ Yukiu ({label})",
  "totalsLine": "{days} día(s) · {hours} · Regular: {normal} · Horas extra: {overtime}{off} · Nocturnas: {night} · Días nocturnos: {nightDays}{yukiu}",
  "totalsOff": " · 💪 Día libre: {hours}",
  "totalsYukiu": " · 🏖️ Yukiu este mes: {days} día(s)",
  "viewDaysTitle": "Ver los días de este mes",
  "metricGrossMonth": "💴 Salario bruto mensual",
  "metricNetMonth": "💰 Salario neto mensual",
  "metricHoursWorked": "⏱️ Horas trabajadas",
  "metricOt": "➕ Horas extra",
  "metricNight": "🌙 Horas nocturnas",
  "metricDaysWorked": "📅 Días trabajados",
  "chartGross": "💴 Salario bruto por mes",
  "chartNet": "💰 Neto por mes",
  "chartHours": "⏱️ Horas trabajadas por mes",
  "chartOt": "➕ Horas extra por mes",
  "chartNight": "🌙 Horas nocturnas por mes",
  "chartDays": "📅 Días trabajados por mes",
  "dashNote": "Se muestran los últimos 6 meses hasta <strong>{month}</strong>. Las horas y los días se obtienen del calendario. El sueldo bruto y neto usan el valor guardado de cada mes; para el mes seleccionado, si aún no hay ningún valor guardado, el panel usa el resultado actual de la calculadora. <strong>Toca un mes en cualquier gráfico</strong> para ver sus días en el registro de trabajo (entrada, salida y descansos).",
  "coupleTitle": "👥 Empleados — vista de pareja",
  "coupleSubtitle": "Sueldo neto de cada empleado en el mes seleccionado y el total combinado.",
  "empActiveSuffix": " (activo)",
  "empActiveBadge": "activo",
  "coupleCardLine": "bruto {gross} · {days} día(s) este mes",
  "coupleTotalTitle": "💑 Total de la pareja — {month}",
  "coupleNoData": "No hay datos de {names}",
  "coupleSumNote": "Suma del sueldo neto del mes seleccionado",
  "coupleNote": "Últimos 6 meses hasta <strong>{month}</strong>, cada empleado con un color distinto. Para los meses anteriores se usa el valor guardado al tocar <strong>Calcular</strong>; si no hay ningún valor guardado, el panel hace una estimación según la configuración y los días de cada empleado. Toca un mes para abrir los días del empleado activo.",
  "manageTitle": "⚙️ Gestionar empleados",
  "btnRename": "Cambiar nombre",
  "btnDeleteEmp": "Eliminar",
  "btnAddEmp": "＋ Añadir empleado",
  "promptEmpName": "Nombre del empleado:",
  "promptEmpRename": "Nuevo nombre:",
  "alertPrincipalDelete": "No se puede eliminar al empleado principal.",
  "alertActiveDelete": "Cambia el empleado activo antes de eliminar este.",
  "confirmDeleteEmp": "¿Eliminar a {name} y todos sus datos? No se puede deshacer; exporta una copia de seguridad antes si la necesitas.",
  "loadingEmployees": "Cargando empleados…",
  "annualTitle": "📆 Resumen anual",
  "annualSubtitle": "Totales del año por empleado — útil para el ajuste del impuesto de fin de año.",
  "annGross": "💴 Salario bruto del año",
  "annNet": "💰 Salario neto del año",
  "annDays": "📅 Días trabajados",
  "annHours": "⏱️ Horas",
  "annOt": "➕ Horas extra",
  "annYukiu": "🏖️ Vacaciones pagadas usadas",
  "annYukiuVal": "{v} día(s)",
  "annCoupleTotal": "💑 Total de la pareja en {year} (neto)",
  "annCoupleGross": "Salario bruto combinado: {gross}",
  "annNote": "El bruto y el neto suman el valor guardado de cada mes (o la estimación de los ajustes si aún no se ha guardado ese mes en la calculadora). Los días, las horas y el yukiu provienen de los días registrados en el calendario.",
  "activeEmployeeLabel": "👤 Empleado activo",
  "ownerLabel": "📱 Este teléfono pertenece a",
  "ownerNone": "— sin propietario asignado —",
  "ownerNote": "La app siempre se abre con el perfil del propietario de este teléfono, y el texto de Salro Link indica a la IA de quién son los datos. El propietario se guarda solo en este teléfono; nunca se incluye en una copia de seguridad.",
  "employeeNote": "Todo lo que completes —la calculadora y el registro de trabajo— se guarda para este empleado. Para introducir los datos de la otra persona, cambia aquí de empleado.",
  "langTitle": "🌐 Idioma",
  "langNote": "El idioma elegido se aplica solo a este dispositivo.",
  "langLabel": "Idioma de la app",
  "backupTitle": "💾 Copia de seguridad",
  "backupDesc": "Los días registrados y los ajustes se guardan solo en este dispositivo. Exporta un archivo de copia de seguridad y guárdalo en un lugar seguro (Archivos, correo electrónico o la nube). Si alguna vez lo necesitas, importa el archivo y todo volverá a estar como antes.",
  "exportBtn": "⬇️ Exportar copia de seguridad",
  "importBtn": "⬆️ Importar copia de seguridad",
  "mergeBtn": "🔀 Combinar copia de seguridad de otro teléfono",
  "backupNoneYet": "⚠️ Aún no has exportado ninguna copia de seguridad. Tus registros solo están en este dispositivo: exporta un archivo y guárdalo en un lugar seguro.",
  "backupOld": "⚠️ Última copia de seguridad: {when} (hace {age} día(s)). Exporta una nueva para proteger tus registros.",
  "backupOk": "✔️ Última copia de seguridad: {when} (hace {age} día(s)). Todo está en orden.",
  "homeBackupNever": "Has registrado días, pero aún no has exportado ninguna copia de seguridad. Si el dispositivo tiene algún problema, perderás el historial.",
  "homeBackupOld": "Han pasado {age} día(s) desde que exportaste tu última copia de seguridad (la última fue el {when}). Toca el botón para exportar una y proteger tu historial.",
  "exportDone": "Copia de seguridad exportada con {days} día(s) registrado(s). Guarda el archivo en un lugar seguro.",
  "unknownDate": "fecha desconocida",
  "importConfirm": "¿Importar la copia de seguridad del {when}, con {days} día(s) registrado(s)? Los datos actuales se reemplazarán por los del archivo.",
  "importDone": "Copia de seguridad importada correctamente. La aplicación se está recargando…",
  "invalidBackup": "Archivo de copia de seguridad no válido. No se ha cambiado nada.",
  "mergeNoData": "Este archivo no contiene datos de empleados para combinar.",
  "mergeNewTag": " (nuevo — se creará)",
  "mergeLine": "• {name}: {days} día(s){tag}",
  "mergeConfirm": "¿Combinar la copia de seguridad de {when} con los datos de este dispositivo?\n\n{desc}\n\nLos días se asignan al empleado con el mismo nombre. Si el mismo día existe en ambos dispositivos, prevalece la copia del archivo. No se elimina ningún dato actual.",
  "mergeDone": "Copia de seguridad combinada correctamente: se añadieron {days} día(s). Recargando la app…",
  "driveTitle": "☁️ Nube (Google Drive)",
  "driveDesc": "Guarda la copia de seguridad en un archivo de TU Google Drive mediante tu propio puente (script). La app solo se comunica con tu script: al enviar, sube la copia de seguridad actual a la nube; al descargar, combina la copia de seguridad de la nube con los datos de este dispositivo sin borrar nada.",
  "driveUrlLbl": "Enlace del script",
  "driveUrlPh": "Pega el enlace del script (termina en /exec)",
  "driveKeyLbl": "Clave secreta",
  "driveKeyPh": "La misma clave que pusiste en el script",
  "driveSaveBtn": "Guardar enlace y clave",
  "linkTitle": "🔗 Salro Link — Conecta mi IA",
  "linkDesc": "Genera el texto de conexión de esta app y pégalo en una conversación con TU asistente (Muse). Podrá leer tus datos, añadir registros y avisarte, siguiendo las reglas de seguridad incluidas en el texto.",
  "linkCopyBtn": "Copiar texto de conexión",
  "linkWarn": "⚠️ El texto contiene la clave de enlace: es una contraseña. Pégalo solo en tu propio asistente, nunca en grupos ni con otras personas.",
  "linkNeed": "Primero configura la nube arriba: pega el enlace y la clave de enlace y toca Guardar enlace y clave.",
  "linkCopied": "Texto de conexión copiado ✔ Ahora solo tienes que pegarlo en una conversación con tu Muse.",
  "linkCopyFail": "No se pudo copiar automáticamente. Inténtalo de nuevo.",
  "driveSaved": "✔️ Enlace y clave guardados en este dispositivo.",
  "driveUpBtn": "⬆️ Enviar copia de seguridad a la nube",
  "driveDownBtn": "⬇️ Descargar de la nube y combinar",
  "driveSyncLine": "Enviados: {up} · Descargados: {down}",
  "syncOk": "☁️ Sincronizado{when}",
  "syncPending": "☁️ Pendiente — se enviará automáticamente",
  "syncBusy": "☁️ Sincronizando…",
  "driveNever": "nunca",
  "driveNeedConfig": "Primero pega el enlace del script y la clave secreta; luego toca Guardar.",
  "driveSending": "Enviando a la nube…",
  "driveUpDone": "✔️ Copia de seguridad enviada a la nube con {days} día(s).",
  "driveOverwriteWarn": "⚠️ La nube tiene {remote} día(s) registrados y este dispositivo tiene {local}. Si envías ahora, la copia de seguridad más grande se reemplazará por la más pequeña; podrías perder días.\n\nSi es el caso, descarga la copia de la nube y combínala primero. ¿Enviar de todos modos?",
  "confirmDeleteDay": "¿Eliminar el día {date}? No se puede deshacer.",
  "driveReading": "Comprobando la nube…",
  "driveNoRemote": "Todavía no hay ninguna copia de seguridad en la nube. Toca el botón de envío para enviar la primera.",
  "driveUnauthorized": "❌ El script rechazó la clave. Comprueba que la clave guardada coincida con la del script.",
  "driveNetError": "❌ No se pudo conectar con el script. Comprueba el enlace y tu conexión a internet.",
  "driveBadData": "❌ Lo recibido de la nube no es una copia de seguridad válida. No se ha cambiado nada.",
  "driveNewer": "☁️ Hay una copia de seguridad más reciente en la nube (del {date}). Para traerla a este dispositivo, toca «Descargar de la nube y combinar».",
  "driveDismiss": "Cerrar aviso",
  "homeDashTitle": "Panel del mes",
  "homeDashSub": "Resumen interactivo: toca las barras y el desglose.",
  "kpiAccumulated": "💴 Acumulado del mes",
  "dashCalcHint": "Toca un mes para abrirlo en la calculadora",
  "compTitle": "🧩 Desglose del mes (registro de trabajo)",
  "compBase": "Salario base",
  "compOvertime": "Horas extra",
  "compNight": "Plus nocturno",
  "compOff": "Día libre trabajado",
  "compTapHint": "Toca una parte para ver su importe",
  "compEmpty": "No hay días trabajados registrados este mes.",
  "undoBtn": "↩️ Deshacer último cambio",
  "undoDone": "Listo: se restauró el estado anterior.",
  "calcMonthNote": "Los valores de la calculadora corresponden a {month}: cada mes conserva sus propios valores.",
  "estLineDays": "Según los días que registraste: {v}",
  "bonusBtn": "🎁 Añadir un bono",
  "bonusTitle": "🎁 Bono de este mes",
  "bonusIntro": "¿Recibiste un bono (con un comprobante aparte)? Ingrésalo aquí: se suma al total del mes sin modificar el recibo de sueldo ni el resumen salarial.",
  "bonusNetLbl": "Importe del bono que recibiste en tu cuenta (neto ¥)",
  "bonusGrossLbl": "Importe bruto del bono (¥), solo si lo sabes",
  "bonusSaveBtn": "Guardar bono",
  "bonusCancelBtn": "Cancelar",
  "bonusNeedValue": "Introduce el importe neto del bono.",
  "bonusSavedMsg": "¡Bono guardado! Ya está incluido en el total del mes.",
  "bonusLine": "🎁 Bono añadido este mes: {v}",
  "bonusRemoveBtn": "Eliminar bono",
  "compareBtn": "⚖️ Comparar nómina × mis días",
  "compareTitle": "⚖️ Nómina × mis días registrados",
  "cmpSlip": "Nómina",
  "cmpManual": "Mis días",
  "cmpDiff": "Diferencia",
  "cmpGross": "Bruto",
  "cmpNet": "Neto",
  "cmpDays": "Días trabajados",
  "cmpOt": "Horas extra",
  "cmpNight": "Horas nocturnas",
  "cmpHours": "Horas del mes",
  "cmpEqual": "✔ igual",
  "cmpNote": "Compara la estimación basada en los días que registraste manualmente con los valores oficiales de tu nómina.",
  "psEditBtn": "✏️ Editar lectura guardada",
  "estBoxTitle": "📊 Estimaciones de esta nómina",
  "estShakaiMonth": "Seguro social (salud + pensión + empleo), al mes",
  "estShakaiYear": "Seguro social, al año",
  "estJuminzeiYear": "Impuesto municipal (juminzei), al año",
  "estTag": "ESTIMACIÓN",
  "estNote": "ESTIMACIÓN: proyecciones hechas a partir de esta nómina. Los importes pueden cambiar cuando llegue la factura oficial.",
  "hayadeLabel": "🚶 Hayade (salida anticipada)",
  "hayadeNo": "No",
  "hayadeYes": "Sí — salí antes",
  "histHayade": " · 🚶 hayade",
  "sumHayade": " · 🚶 hayade",
  "slipTapHint": "Toca una línea para ver el detalle",
  "slipGrossDetail": "El salario bruto es el salario total antes de las deducciones. Todos los porcentajes de esta nómina se calculan a partir de él.",
  "slipNetDetail": "El salario neto es lo que recibes en tu cuenta después de las deducciones. Es la cifra grande de arriba.",
  "slipDedDetail": "Una deducción es la parte del salario bruto que no recibes en tu cuenta. El porcentaje indica qué parte del salario bruto representa.",
  "slipEstNote": "ESTIMACIÓN basada en los días que registraste — puede cambiar cuando llegue la nómina. El documento de la empresa es siempre el dato definitivo.",
  "slipEmpty": "Todavía no hay importes este mes. Registra los días en la pestaña Trabajo o consulta la nómina en la pestaña Calculadora.",
  "calcWinGross": "💴 Salario bruto",
  "calcWinOvertime": "➕ Horas extra",
  "calcWinNight": "🌙 Complemento nocturno",
  "calcWinDeductions": "🧾 Deducciones",
  "calcWinHint": "Toca una sección para editar solo esa parte. El resultado permanece abajo, cerca de tu pulgar.",
  "calcResultHint": "Resultado — toca para ver cada concepto",
  "dayAbsenceLabel": "🚫 Ausencia este día",
  "absenceNo": "No",
  "absenceYes": "Sí — falté al trabajo",
  "punchAbsenceBtn": "✏️ Hoy falté al trabajo — toca para ver",
  "punchAbsenceStatus": "Ausencia registrada hoy. Toca el botón para ver o corregir el día.",
  "editorAbsenceSummary": "🚫 Ausencia este día — no trabajé horas.",
  "histAbsence": "🚫 Ausencia",
  "legendWork": "Trabajo",
  "legendOff": "Día libre",
  "legendYukiu": "Yukiu",
  "legendAbsence": "Ausencia",
  "legendOffWorked": "Día libre trabajado",
  "coupleHousePct": "{pct} del total de la casa",
  "copyPrevBtn": "📋 Copiar día anterior",
  "copyPrevNone": "No se encontró ningún día anterior registrado para copiar.",
  "xlsxBtn": "📊 Exportar Excel (.xlsx)",
  "xlsxSheetDays": "Días",
  "xlsxSheetSummary": "Resumen",
  "xlsxColDate": "Fecha",
  "xlsxColIn": "Entrada",
  "xlsxColOut": "Salida",
  "xlsxColBreaks": "Descansos",
  "xlsxColHours": "Horas",
  "xlsxColNormal": "Normal",
  "xlsxColOt": "Horas extra",
  "xlsxColNight": "Nocturno",
  "xlsxColOff": "Día libre %",
  "xlsxColYukiu": "Yukiu",
  "xlsxColPay": "Pago diario (¥)",
  "xlsxColNote": "Nota",
  "xlsxSumGross": "Bruto (¥)",
  "xlsxSumNet": "Neto (¥)",
  "xlsxSumEstGross": "Bruto estimado según días (¥)",
  "xlsxSumEstNet": "Neto estimado según días (¥)",
  "xlsxSumBonus": "Bonificación añadida (¥)",
  "xlsxSumDays": "Días trabajados",
  "xlsxSumHours": "Horas del mes",
  "xlsxMonth": "Mes",
  "pctOfGross": "{pct} del bruto",
  "xlsxPctGross": "% del bruto",
  "xlsxSumDed": "Deducciones (¥)"
};
I18N.si={
  "appSubtitle": "වැටුප් ගණකය සහ වැඩ සටහන",
  "cycleTitle": "🗓️ ඔබේ වැටුප් චක්‍රයේ ආරම්භය සහ අවසානය",
  "cycleDesc": "ස්වයං රැකියාව කරන අය ඇතුළුව, හැමෝම මාසය ආරම්භ කර අවසන් කරන්නේ වෙනස් දිනවලයි. උදාහරණයක් ලෙස, ඔබේ චක්‍රය 15 වැනිදා අවසන් වෙනවා නම්, ඔබේ සැබෑ මාසය ආරම්භ වන්නේ 16 වැනිදායි; ඊළඟ මාසයේ 15 වැනිදා අවසන් වෙනවා. ඒ කියන්නේ මාසයේ 1 වැනිදා සිට අන්තිම දවස දක්වා නොවෙයි. මෙහි ආරම්භක දිනය සහ අවසන් දිනය තෝරන්න. එකක් වෙනස් කළ විට අනෙක ඉබේම වෙනස් වන නිසා, දින කිසිවක් මඟහැරෙන්නේවත් දෙවරක් ඇතුළත් වෙන්නේවත් නැහැ. යෙදුමේ එකතුව (මුල් පිටුව, වැඩ සටහන, ගණකය, යුවළ සහ Excel) මේ කාල සීමාවට අනුව ගණනය වන අතර, එකතුව පෙන්වන තිරයේ එම කාල සීමාවත් පෙන්වයි. මාසයක නැති දිනයක් (පෙබරවාරි 31 වැනිදා වැනි) තෝරා ඇත්නම්, චක්‍රය මාසයේ අන්තිම දවසේ අවසන් වන අතර ඊළඟ එක පසුදා ආරම්භ වේ. ඔබ දැනටමත් ඇතුළත් කළ දින මැකෙන්නේවත් වෙනත් තැනකට යන්නේවත් නැහැ; වෙනස් වන්නේ එකතුව ගණනය කරන කාල සීමාව පමණයි. දැනටමත් සුරැකූ වැටුප් පත්‍රිකාවල අගයන් ද වෙනස් වෙන්නේ නැහැ.",
  "cycleStartLbl": "🗓️ ඔබේ මාසයේ ආරම්භක දිනය (1 සිට 31 දක්වා)",
  "cycleCloseLbl": "🗓️ ඔබේ මාසයේ අවසන් දිනය (1 සිට 31 දක්වා)",
  "cycleSaveBtn": "ආරම්භක සහ අවසන් දින සුරකින්න",
  "cycleCalendarBtn": "දින දර්ශන මාසය භාවිත කරන්න (1 වැනිදා සිට අන්තිම දවස දක්වා)",
  "cycleExample": "උදාහරණයක්: {start} වැනිදා ආරම්භ කර {close} වැනිදා අවසන් නම්, දැන් පවතින කාල සීමාව {range} වේ. ආරම්භක දිනයේ වැඩ කළ දවසත් නව කාල සීමාවට ඇතුළත් වේ.",
  "cycleExampleCalendar": "දින දර්ශන මාසය: දැන් පවතින කාල සීමාව {range} වේ.",
  "cycleSavedMsg": "හරි ✔ දැන් ඔබේ මාසය {start} වැනිදා ආරම්භ වී {close} වැනිදා අවසන් වේ. එකතුව මේ කාල සීමාවට අනුව ගණනය වේ ({range}).",
  "cycleCalendarMsg": "හරි ✔ දින දර්ශන මාසයට ආපසු ගියා: මාසයේ 1 වැනිදා සිට අන්තිම දවස දක්වා ({range}).",
  "cycleInvalidMsg": "1 සිට 31 දක්වා දින ඇතුළත් කරන්න — ආරම්භක දිනය සැමවිටම අවසන් දිනයට පසු දිනයයි (උදා.: ආරම්භය 16, අවසානය 15).",
  "cycleNote": "සක්‍රිය සේවකයාට ({name}) අදාළයි: එක් එක් පුද්ගලයාට තමන්ගේම වැටුප් චක්‍රයක් තිබිය හැකියි. මෙය වෙනස් නොකළොත්, 16 වැනිදා ආරම්භ වී 15 වැනිදා අවසන් වේ.",
  "normalDayLbl": "⏱️ දිනකට සාමාන්‍ය වැඩ පැය (වැඩ මුරය)",
  "normalDayNote": "මෙය ඔබේ කොන්ත්‍රාත්තුවේ සඳහන් සාමාන්‍ය වැඩ මුරයයි: ඊට වැඩි කාලය අතිකාල ලෙස ගණන් ගැනේ. උදා: වැටුප් පත්‍රයේ 7h45 නම්, මෙහි 07:45 යොදන්න. වෙනස් නොකළොත්, යෙදුම ඔබේ සාමාන්‍ය වේලාව (පැමිණීම − පිටවීම − විවේක) භාවිත කරයි; සාමාන්‍ය වේලාවක් නැත්නම් පැය 8යි. මෙය සක්‍රිය සේවකයාට අදාළ වන අතර, ඇතුළත් කළ කිසිදු දිනයක් මකා හෝ වෙනත් තැනකට ගෙන යන්නේ නැහැ.",
  "copyrightLine": "© 2026 Reges Massao da Costa — සියලු හිමිකම් ඇවිරිණි",
  "employerNameLbl": "🏭 වත්මන් සේවායෝජකයා",
  "employerNamePh": "ඔබ දැන් සේවය කරන සමාගමේ නම",
  "psEmployerLbl": "මෙම වැටුප් පත්‍රයේ සේවායෝජකයා",
  "pairTapHint": "අගයන් බැලීමට මාසයක් තට්ටු කරන්න",
  "pairCombined": "එකට",
  "sumDayPay": " · 💴 {v}",
  "totalsEarned": " · 💴 මේ මාසයේ මේ දක්වා: {v}",
  "slipCardTitle": "🧾 මේ මාසයේ වැටුප් පත්‍රය",
  "slipIntro": "ඔබේ වැටුප් පත්‍රිකාව ලැබුණු විට, මෙහි ඡායාරූපයක් ගන්න: යෙදුම මුළු එකතු කිරීම් කියවා, නිල අගයන් සමඟ ඒ මාසය සුරකින අතර එක් එක් පේළිය පැහැදිලි කරයි.",
  "slipBtn": "📷 {month} වැටුප් පත්‍රිකාව කියවන්න",
  "slipHint": "ඡායාරූප උපදෙස: හොඳ ආලෝකයක් ඇතිව, පත්‍රිකාව සමතලා කර, මුළු අගයන් ඇති කොටු (වැටුප් පත්‍රිකාවේ ඉහළින්) ළඟට ගන්න. ඡායාරූපය ඔබේ දුරකථනයෙන් පිටතට යන්නේ නැහැ.",
  "raioxBtn": "🔍 මේ මාසයේ වැටුප් පත්‍රිකාවේ X-ray",
  "slipChecked": "✔️ {date} දින වැටුප් පත්‍රිකාව සමඟ මාසය පරීක්ෂා කළා",
  "ocrEngine": "ජපන් කියවනය බාගත කරමින්… (පළමු වරට පමණයි; අන්තර්ජාලය අවශ්‍යයි)",
  "ocrReading": "ඡායාරූපය කියවමින්… {pct}%",
  "ocrFail": "මේ ඡායාරූපයේ සියල්ල කියවීමට මට නොහැකි වුණා. පහත අගයන් පරීක්ෂා කර නිවැරදි කරන්න — ඔබට තවමත් සුරැකිය හැකියි.",
  "reviewTitle": "කියවූ දේ පරීක්ෂා කර වැරදි තිබේ නම් නිවැරදි කරන්න",
  "psGrossLbl": "මුළු දළ වැටුප (¥)",
  "psNetLbl": "අතට ලැබෙන වැටුප (¥)",
  "psDaysLbl": "වැඩ කළ දින",
  "psOtLbl": "අතිකාල පැය (h)",
  "psNightLbl": "රාත්‍රී පැය (h)",
  "psEarnTitle": "💴 ලැබීම්",
  "psDedTitle": "🧾 අඩු කිරීම්",
  "psAddLine": "＋ පේළියක් එක් කරන්න",
  "psCustom": "වෙනත් (නම ටයිප් කරන්න)",
  "psLineName": "පේළියේ නම (වැටුප් පත්‍රිකාවේ ඇති ආකාරයට)",
  "psSaveBtn": "මේ මාසයේ සටහන සුරකින්න",
  "psCancelBtn": "අවලංගු කරන්න",
  "psCheckOk": "✔️ පේළිවල එකතුව, මුළු එකතුවට ගැළපේ.",
  "psCheckWarn": "⚠️ පේළි සහ මුළු එකතුව අතර {diff} ක වෙනසක් — මුල් වැටුප් පත්‍රිකාව පරීක්ෂා කරන්න.",
  "slipDisclaimer": "මුල් වැටුප් පත්‍රිකාව (කඩදාසි පිටපත හෝ සමාගමේ PDF එක) සුරකින්න. මෙම යෙදුම තොරතුරු පිළිවෙළට සකස් කර පැහැදිලි කිරීම පමණක් කරයි — එය නිල ලේඛනය වෙනුවට භාවිත කළ නොහැක. නගර කාර්යාලය, බදු හෝ ඔබේ සේවායෝජකයා සමඟ ඇති ඕනෑම කටයුත්තකදී මුල් ලේඛනයට ප්‍රමුඛත්වය හිමිවේ.",
  "raioxTitle": "🔍 {month} වැටුප් පත්‍රිකාවේ විස්තර",
  "raioxUnknown": "හඳුනා නොගත් අයිතමය",
  "raioxUnknownNote": "මෙම අයිතමය මුල් වැටුප් පත්‍රිකාවේ පරීක්ෂා කරන්න, නැත්නම් ඔබේ සේවායෝජකයාගෙන් අහන්න.",
  "raioxDisclaimer": "සුරැකූ කියවීම මත පදනම් වූ අධ්‍යාපනික පැහැදිලි කිරීමකි. මෙය මුල් වැටුප් පත්‍රිකාවට හෝ වෘත්තීය උපදෙස්වලට (ගණකාධිකාරී, නීතිඥ හෝ Hello Work) ආදේශකයක් නොවේ.",
  "raioxClose": "වසන්න",
  "psSavedMsg": "කියවීම සුරැකුවා! මේ මාසයට දැන් වැටුප් පත්‍රිකාවේ අගයන් භාවිත වෙනවා.",
  "psNeedValues": "සුරැකීමට අවම වශයෙන් දළ වැටුප සහ අතට ලැබෙන වැටුප ඇතුළත් කරන්න.",
  "themeToggle": "තේමාව මාරු කරන්න",
  "prevMonth": "පෙර මාසය",
  "nextMonth": "ඊළඟ මාසය",
  "closeEditor": "වසන්න",
  "navHome": "මුල් පිටුව",
  "navCalc": "ගණකය",
  "navWork": "වැඩ වාර්තාව",
  "navCouple": "යුවළ",
  "navSettings": "සැකසුම්",
  "homeNetMonth": "මේ මාසයේ අතට ලැබෙන වැටුප",
  "punchTitle": "⏰ අද වේලාව සටහන් කිරීම",
  "punchThumbHint": "👇 වේලා සටහන් බොත්තම පහළින්, ඔබේ මහපට ඇඟිල්ලට ළඟින්ම තියෙනවා.",
  "punchStdBtn": "සම්මත වැඩ වේලාව අනුව අද පුරවන්න",
  "metricGross": "💴 දළ වැටුප",
  "metricDays": "📅 වැඩ කළ දින",
  "metricHours": "⏱️ පැය",
  "metricOvertime": "➕ අතිකාල",
  "yukiuTitle": "🏖️ Yukiu (ගෙවීම් සහිත නිවාඩු)",
  "yukiuLeftWord": "ඉතිරි",
  "dashTitle": "📈 මාසික ප්‍රගතිය",
  "dashSubtitle": "පසුගිය මාසය සමඟ ස්වයංක්‍රීයව සසඳයි.",
  "loadingDash": "මාසික ප්‍රගතිය පූරණය වෙමින්…",
  "backupNowBtn": "දැන් උපස්ථ කරන්න",
  "vsPrevMonth": "පසුගිය මාසයට සාපේක්ෂව",
  "homeYukiuUsedOf": "ලියාපදිංචි දින {total}න් {used}ක් භාවිත කර ඇත",
  "homeYukiuRegister": "Work log ටැබ් එකේ මුළු yukiu දින ගණන ලියාපදිංචි කරන්න.",
  "punchOutBtn": "🔴 වැඩ අවසන් කරන්න · දැන් {time}",
  "punchInBtn": "🟢 වැඩ ආරම්භ කරන්න · දැන් {time}",
  "punchOpenToday": "🟢 {time}ට වැඩ ආරම්භ කළා — ඔබ දැන් වැඩ කරමින් සිටී. වැඩ අවසන් කරන විට නියමිත විවේක කාල ස්වයංක්‍රීයව එකතු වේ.",
  "punchOpenYesterday": "🟢 ඊයේ {time}ට clock-in කළ එක තවමත් විවෘතයි — ඒ දවස අවසන් කිරීමට clock-out කරන්න.",
  "punchYukiuBtn": "✏️ අද yukiu — බලන්න තට්ටු කරන්න",
  "punchYukiuStatus": "අද දින {days}ක yukiu දැනටමත් සටහන් කර ඇත.",
  "punchClosedBtn": "✏️ අද දවස අවසන් — සංස්කරණය කිරීමට තට්ටු කරන්න",
  "punchClosedStatus": "✔️ {in} → {out} · පැය {hours}ක් වැඩ කළා{ot}.",
  "punchClosedOt": " · අතිකාල පැය {hours}ක්",
  "punchIdleStatus": "පැමිණි විට තට්ටු කරන්න: ඔබේ clock-in වේලාව සටහන් කර, සාමාන්‍ය විවේක වේලාවන් ස්වයංක්‍රීයව එකතු කරනු ලැබේ.",
  "decisionQuestion": "{date} දිනට clock-out එකක් නැහැ ({time}ට clock-in කර ඇත). ඒ දවස නිවැරදි කරන්නද?",
  "decisionFix": "✏️ ඒ දවස නිවැරදි කරන්න",
  "decisionLater": "පසුව",
  "decisionNote": "නිවැරදි කරන්න තෝරාගත් විට, නිවැරදි clock-out වේලාව ඇතුළත් කළ හැකි ලෙස ඒ දවස සංස්කාරකයේ විවෘත වේ. කිසිවක් මකා නොදමන අතර, වේලාවක් අනුමානයෙන් එකතු නොකරයි.",
  "calcTitle": "💴 වැටුප් ගණකය",
  "modeHourly": "💴 පැයක වැටුප",
  "modeMonthly": "👔 මාසික / Seishain",
  "hourlyRate": "පැයක වැටුප (¥)",
  "monthlySalary": "මාසික වැටුප (¥)",
  "baseHours": "මාසික මූලික පැය ගණන",
  "normalHours": "සාමාන්‍ය පැය ගණන",
  "overtimeHours": "අතිකාල පැය (25%)",
  "offHours": "නිවාඩු දිනයක වැඩ කළ පැය",
  "offPercent": "නිවාඩු දින දීමනාව — මුළු දිනයට (%)",
  "nightPercent": "රාත්‍රී දීමනාව (%)",
  "nightHours": "රාත්‍රී පැය ගණන",
  "nightFixed": "දිනකට රාත්‍රී දීමනාව (¥)",
  "nightDays": "රාත්‍රී වැඩ කළ දින",
  "mealMonthly": "ආහාර / මාසික දීමනාව (¥)",
  "otherAllowance": "වෙනත් දීමනා (¥)",
  "summerBonus": "ගිම්හාන ප්‍රසාද දීමනාව (¥)",
  "summerBonusMonth": "ගිම්හාන ප්‍රසාද දීමනාව ලැබෙන මාසය",
  "winterBonus": "ශීත ප්‍රසාද දීමනාව (¥)",
  "winterBonusMonth": "ශීත ප්‍රසාද දීමනාව ලැබෙන මාසය",
  "deductionMode": "අඩු කිරීම් ක්‍රමය",
  "dedModePercent": "ඇස්තමේන්තුව (%)",
  "dedModeDetailed": "විස්තරාත්මක (¥)",
  "deductionPct": "ඇස්තමේන්තුගත අඩු කිරීම් (%)",
  "detailedTitle": "🧾 අඩු කිරීම් විස්තර",
  "detailedHint": "සැබෑ වැටුප් පත්‍රිකාවක් නැවත සකස් කිරීමට මෙම විකල්පය භාවිතා කරන්න.",
  "employmentInsurance": "රැකියා රක්ෂණය (¥)",
  "incomeTax": "ආදායම් බද්ද (¥)",
  "advanceSalary": "වැටුප් අත්තිකාරම (¥)",
  "utilities": "ජලය / විදුලිය / ගෑස් බිල් (¥)",
  "rentDeduction": "කුලිය (¥)",
  "otherDeduction": "වෙනත් අඩු කිරීම් (¥)",
  "resOff": "නිවාඩු දිනයේ වැඩ කළා",
  "resBonus": "මේ මාසයේ ප්‍රසාද දීමනාව",
  "resGross": "මාසික දළ වැටුප",
  "resOtherDed": "වෙනත් අඩු කිරීම්",
  "resTotalDed": "මුළු අඩු කිරීම්",
  "resNet": "ඇස්තමේන්තුගත ශුද්ධ වැටුප",
  "resRate": "ගණනය කළ මූලික වැටුප් අනුපාතය",
  "dedMandatory": "අනිවාර්ය අඩුකිරීම්",
  "dedEstimated": "ඇස්තමේන්තුගත අඩුකිරීම්",
  "calcBtn": "ගණනය කරන්න",
  "month1": "ජනවාරි",
  "month2": "පෙබරවාරි",
  "month3": "මාර්තු",
  "month4": "අප්‍රේල්",
  "month5": "මැයි",
  "month6": "ජූනි",
  "month7": "ජූලි",
  "month8": "අගෝස්තු",
  "month9": "සැප්තැම්බර්",
  "month10": "ඔක්තෝබර්",
  "month11": "නොවැම්බර්",
  "month12": "දෙසැම්බර්",
  "workTitle": "📅 වැඩ සටහන",
  "workSubtitle": "එක් එක් දවසේ වැඩට පැමිණි වේලාව, විවේක සහ පිටවූ වේලාව සටහන් කරන්න.",
  "yukiuTotalLabel": "ලියාපදිංචි කළ yukiu දින",
  "yukiuNote": "දින සංස්කාරකයේ yukiu සලකුණු කරන්න (දින දර්ශනයේ දිනය තට්ටු කරන්න): ඉතිරිය ඉබේම අඩු වේ. දිනය මකා දැමුවහොත් හෝ සලකුණ ඉවත් කළහොත්, ඉතිරිය නැවත එකතු වේ.",
  "stdTitle": "⏰ සම්මත වැඩ කාලසටහන — ඉක්මන් ඇතුළත් කිරීම",
  "labelIn": "වැඩට පැමිණි වේලාව",
  "labelOut": "වැඩ අවසන් කර පිටවූ වේලාව",
  "stdBreaksTitle": "සාමාන්‍ය විවේක වේලාවන්",
  "addBreakBtn": "+ විවේකයක් එක් කරන්න",
  "stdNote": "ස්වයංක්‍රීයව සුරැකේ. ඔබ වැඩට පැමිණීම/පිටවීම සටහන් කරන විට හෝ Home තිරයේ සාමාන්‍ය කාලසටහනෙන් දවස පුරවන විට, මේ වේලාවන් සහ විවේක ස්වයංක්‍රීයව පුරවනු ලැබේ. සෑම සේවකයෙකුටම වෙන වෙනම ඇත.",
  "wd0": "ඉරිදා",
  "wd1": "සඳුදා",
  "wd2": "අඟහරුවාදා",
  "wd3": "බදාදා",
  "wd4": "බ්‍රහස්පතින්දා",
  "wd5": "සිකුරාදා",
  "wd6": "සෙනසුරාදා",
  "dayYukiuLabel": "🏖️ අද Yukiu",
  "yukiuNo": "නැහැ",
  "yukiuFull": "සම්පූර්ණ දවස",
  "yukiuHalf": "අර්ධ දවස",
  "dayOffLabel": "💪 දවසේ වර්ගය",
  "offNormal": "සාමාන්‍ය දවස",
  "offAsNormal": "නිවාඩු දවසේ වැඩ කළා — සාමාන්‍ය දවසක් ලෙස ගෙවීම්",
  "off25": "නිවාඩු දවසේ වැඩ කළා — මුළු දවසටම +25%",
  "off35": "නිවාඩු දවසේ වැඩ කළා — මුළු දවසටම +35%",
  "breaksTitle": "⏸️ විවේක (kyukei) — වැටුප් රහිතයි",
  "noteLabel": "සටහන (අත්‍යවශ්‍ය නොවේ)",
  "notePlaceholder": "උදා: රාත්‍රී වැඩ මුරය",
  "saveDayBtn": "💾 දවස සුරකින්න",
  "deleteBtn": "🗑️ මකන්න",
  "historyTitle": "📋 මේ මාසයේ ඉතිහාසය",
  "yukiuRegisterPrompt": "🏖️ ඉතිරි යුකියු දින ගණන පෙන්වීමට, මෙම සේවකයාගේ මුළු යුකියු දින ගණන ඉහළින් ඇතුළත් කරන්න.",
  "yukiuBalance": "🏖️ යුකියු: භාවිත කළ {used} · මුළු දින {total}න් ඉතිරි {left}",
  "ariaBreakStart": "විවේකය ආරම්භය",
  "ariaBreakEnd": "විවේකය අවසානය",
  "ariaBreakStartStd": "විවේකය ආරම්භය",
  "ariaBreakEndStd": "විවේකය අවසානය",
  "ariaRemoveBreak": "විවේකය ඉවත් කරන්න",
  "editorYukiuSummary": "🏖️ යුකියු දිනය ({label}) — සුරැකූ විට එය ඉතිරි දින ගණනෙන් අඩු වේ. ඇතුළු වූ සහ පිට වූ වේලාවන් පුරවන්න අවශ්‍ය නැහැ.",
  "halfDay": "අර්ධ දිනය",
  "fullDay": "පූර්ණ දිනය",
  "sumWorked": "⏱️ වැඩ කළේ: {hours}",
  "sumBreak": " · විවේකය {hours}",
  "sumOvertime": " · අතිකාල: {hours}",
  "sumOff": " · 💪 නිවාඩු දිනයේ වැඩ කළා (මුළු දවසටම +{rate}%)",
  "sumNight": " · 🌙 රාත්‍රී: {hours}",
  "sumNightDay": " · රාත්‍රී දිනයක්",
  "sumYukiu": " · 🏖️ Yukiu: {label}",
  "sumFillInOut": "ගණනය කිරීමට පැමිණි වේලාව සහ පිටවූ වේලාව ඇතුළත් කරන්න.",
  "alertInOut": "අවම වශයෙන් පැමිණි සහ පිටවූ වේලාවන් ඇතුළත් කරන්න.",
  "histEmpty": "මේ මාසයේ වාර්තා කළ දින නැත.",
  "histOffNormal": " · 💪 නිවාඩු දිනයේ වැඩ (සාමාන්‍ය දිනයක් ලෙස)",
  "histOffPct": " · 💪 නිවාඩු දිනයේ වැඩ +{rate}%",
  "histYukiu": " · 🏖️ yukiu ({label})",
  "histYukiuOnly": "🏖️ Yukiu ({label})",
  "totalsLine": "{days} දින · {hours} · සාමාන්‍ය: {normal} · අතිකාල: {overtime}{off} · රාත්‍රී: {night} · රාත්‍රී දින: {nightDays}{yukiu}",
  "totalsOff": " · 💪 නිවාඩු දිනය: {hours}",
  "totalsYukiu": " · 🏖️ මේ මාසයේ Yukiu: {days} දින",
  "viewDaysTitle": "මේ මාසයේ දින බලන්න",
  "metricGrossMonth": "💴 මාසික දළ වැටුප",
  "metricNetMonth": "💰 මාසික ශුද්ධ වැටුප",
  "metricHoursWorked": "⏱️ වැඩ කළ පැය",
  "metricOt": "➕ අතිකාල පැය",
  "metricNight": "🌙 රාත්‍රී පැය",
  "metricDaysWorked": "📅 වැඩ කළ දින",
  "chartGross": "💴 මාසික දළ වැටුප",
  "chartNet": "💰 මාසික ශුද්ධ වැටුප",
  "chartHours": "⏱️ මාසික වැඩ කළ පැය",
  "chartOt": "➕ මාසික අතිකාල පැය",
  "chartNight": "🌙 මාසික රාත්‍රී පැය",
  "chartDays": "📅 මාසික වැඩ කළ දින",
  "dashNote": "<strong>{month}</strong> දක්වා පසුගිය මාස 6 පෙන්වයි. පැය සහ දින ගන්නේ දින දර්ශනයෙන්. දළ සහ ශුද්ධ වැටුප් ගන්නේ එක් එක් මාසය සඳහා සුරකින ලද අගයෙන්. තෝරාගත් මාසය සඳහා තවමත් කිසිවක් සුරකිනු නොලැබුවහොත්, පැනලය ගණකයේ වත්මන් ප්‍රතිඵලය භාවිත කරයි. වැඩ සටහනේ (පැමිණි වේලාව, පිටවූ වේලාව සහ විවේක) එම මාසයේ දින බැලීමට <strong>ඕනෑම ප්‍රස්ථාරයක මාසයක් තට්ටු කරන්න</strong>.",
  "coupleTitle": "👥 සේවකයින් — යුවළ දසුන",
  "coupleSubtitle": "තෝරාගත් මාසයේ එක් එක් සේවකයාගේ ශුද්ධ වැටුප සහ දෙදෙනාගේ එකතුව.",
  "empActiveSuffix": " (සක්‍රීය)",
  "empActiveBadge": "සක්‍රීය",
  "coupleCardLine": "දළ {gross} · මේ මාසයේ දින {days}",
  "coupleTotalTitle": "💑 යුවළගේ මුළු එකතුව — {month}",
  "coupleNoData": "{names} සඳහා දත්ත නැහැ",
  "coupleSumNote": "තෝරාගත් මාසයේ ශුද්ධ වැටුපේ එකතුව",
  "coupleNote": "<strong>{month}</strong> දක්වා පසුගිය මාස 6, එක් එක් සේවකයාට වෙනම වර්ණයක්. පසුගිය මාස සඳහා <strong>ගණනය කරන්න</strong> තට්ටු කළ විට සුරැකි අගය භාවිත කරයි; සුරැකි අගයක් නැත්නම්, එක් එක් සේවකයාගේ සැකසුම් සහ දින අනුව පුවරුව ඇස්තමේන්තු කරයි. සක්‍රිය සේවකයාගේ දින විවෘත කිරීමට මාසයක් තට්ටු කරන්න.",
  "manageTitle": "⚙️ සේවකයන් කළමනාකරණය",
  "btnRename": "නම වෙනස් කරන්න",
  "btnDeleteEmp": "මකන්න",
  "btnAddEmp": "＋ සේවකයෙක් එක් කරන්න",
  "promptEmpName": "සේවකයාගේ නම:",
  "promptEmpRename": "අලුත් නම:",
  "alertPrincipalDelete": "ප්‍රධාන සේවකයා මැකිය නොහැක.",
  "alertActiveDelete": "මෙය මැකීමට පෙර සක්‍රිය සේවකයා මාරු කරන්න.",
  "confirmDeleteEmp": "{name} සහ ඔහුගේ/ඇයගේ සියලු දත්ත මකන්නද? මෙය ආපසු හැරවිය නොහැක — අවශ්‍ය නම්, පළමුව උපස්ථයක් අපනයනය කරන්න.",
  "loadingEmployees": "සේවකයන් පූරණය වෙමින්…",
  "annualTitle": "📆 වාර්ෂික සාරාංශය",
  "annualSubtitle": "වසරේ එක් එක් සේවකයාගේ එකතුව — වසර අවසාන බදු ගැළපීමට ප්‍රයෝජනවත්.",
  "annGross": "💴 වසරේ දළ වැටුප",
  "annNet": "💰 වසරේ ශුද්ධ වැටුප",
  "annDays": "📅 වැඩ කළ දින",
  "annHours": "⏱️ පැය",
  "annOt": "➕ අතිකාල",
  "annYukiu": "🏖️ භාවිත කළ Yukiu",
  "annYukiuVal": "දින {v}",
  "annCoupleTotal": "💑 {year} වසරේ යුවළගේ එකතුව (ශුද්ධ)",
  "annCoupleGross": "එක් කළ දළ වැටුප: {gross}",
  "annNote": "දළ සහ ශුද්ධ වැටුප් එක් එක් මාසයේ සුරැකි අගයන් එකතු කරයි (මාසය තවමත් කැල්කියුලේටරයේ සුරැකී නැත්නම්, සැකසීම්වල ඇස්තමේන්තුව භාවිත කරයි). දින, පැය සහ yukiu කැලැන්ඩරයේ සටහන් කළ දත්තවලින් ගනී.",
  "activeEmployeeLabel": "👤 සක්‍රිය සේවකයා",
  "ownerLabel": "📱 මෙම දුරකථනය අයිති",
  "ownerNone": "— හිමිකරුවෙක් සකසා නැත —",
  "ownerNote": "යෙදුම හැමවිටම මෙම දුරකථනයේ හිමිකරුගේ පැතිකඩෙන් විවෘත වන අතර, Salro Link පෙළෙන් AIට දත්ත අයිති කාටදැයි දැනුම් දෙයි. හිමිකරුගේ තොරතුරු සුරැකෙන්නේ මෙම දුරකථනයේ පමණයි — ඒවා කිසිවිටෙක උපස්ථයකට ඇතුළත් නොවේ.",
  "employeeNote": "ඔබ පුරවන සියල්ල — කැල්කියුලේටරය සහ වැඩ සටහන — මෙම සේවකයා වෙනුවෙන් සුරැකේ. අනෙක් පුද්ගලයාගේ දත්ත ඇතුළත් කිරීමට, මෙතැනින් සේවකයා මාරු කරන්න.",
  "langTitle": "🌐 භාෂාව",
  "langNote": "තෝරාගත් භාෂාව අදාළ වන්නේ මෙම උපාංගයට පමණයි.",
  "langLabel": "යෙදුමේ භාෂාව",
  "backupTitle": "💾 දත්ත උපස්ථය",
  "backupDesc": "ඔබ සටහන් කළ දින සහ සැකසීම් සුරැකෙන්නේ මෙම උපාංගයේ පමණයි. උපස්ථ ගොනුවක් පිටතට ගෙන ආරක්ෂිත තැනක තබාගන්න (Files, ඊමේල් හෝ ක්ලවුඩ්). කවදාහරි එය අවශ්‍ය වුණොත්, ගොනුව ආයාත කරන්න; සියල්ල තිබූ ආකාරයටම නැවත ලැබේ.",
  "exportBtn": "⬇️ උපස්ථය පිටතට ගන්න",
  "importBtn": "⬆️ උපස්ථය ආයාත කරන්න",
  "mergeBtn": "🔀 වෙනත් දුරකථනයකින් උපස්ථය ඒකාබද්ධ කරන්න",
  "backupNoneYet": "⚠️ ඔබ තවම කිසිම උපස්ථයක් අපනයනය කර නැහැ. ඔබේ වාර්තා තියෙන්නේ මේ උපාංගයේ විතරයි — ගොනුවක් අපනයනය කරලා ආරක්ෂිත තැනක තබාගන්න.",
  "backupOld": "⚠️ අවසන් උපස්ථය {when} දිනයි — ඒ {age} දිනකට පෙර. ඔබේ වාර්තා ආරක්ෂා කරගන්න අලුත් උපස්ථයක් අපනයනය කරන්න.",
  "backupOk": "✔️ අවසන් උපස්ථය {when} දිනයි ({age} දිනකට පෙර). හැමදේම හොඳින්.",
  "homeBackupNever": "ඔබ වැඩ කළ දින වාර්තා කරලා තියෙනවා, නමුත් තවම උපස්ථයක් අපනයනය කර නැහැ. උපාංගයට ගැටලුවක් වුණොත්, වාර්තා ඉතිහාසය නැති වෙන්න පුළුවන්.",
  "homeBackupOld": "ඔබ අවසන් වරට උපස්ථයක් අපනයනය කරලා {age} දිනක් ගතවෙලා (අවසන් එක {when} දිනයි). ඔබේ වාර්තා ඉතිහාසය ආරක්ෂා කරගන්න බොත්තම තට්ටු කර උපස්ථයක් අපනයනය කරන්න.",
  "exportDone": "වාර්තා කළ දින {days}ක් ඇතුළත් උපස්ථය අපනයනය කළා. ගොනුව ආරක්ෂිත තැනක තබාගන්න.",
  "unknownDate": "නොදන්නා දිනය",
  "importConfirm": "වාර්තා කළ දින {days}ක් ඇතුළත්, {when} දිනැති උපස්ථය ආයාත කරන්නද? ඔබේ වත්මන් දත්ත ගොනුවේ දත්තවලින් ප්‍රතිස්ථාපනය වේ.",
  "importDone": "උපස්ථය සාර්ථකව ආයාත කළා. යෙදුම නැවත පූරණය වෙමින්…",
  "invalidBackup": "වලංගු නොවන උපස්ථ ගොනුවක්. කිසිවක් වෙනස් කළේ නැහැ.",
  "mergeNoData": "මෙම ගොනුවේ ඒකාබද්ධ කිරීමට සේවක දත්ත නැහැ.",
  "mergeNewTag": " (අලුත් — නිර්මාණය කරනු ඇත)",
  "mergeLine": "• {name}: දින {days}{tag}",
  "mergeConfirm": "{when} සිට ඇති උපස්ථය මෙම උපාංගයේ දත්ත සමඟ ඒකාබද්ධ කරන්නද?\n\n{desc}\n\nදින එකම නම ඇති සේවකයාට එක් වේ. උපාංග දෙකේම එකම දිනය තිබේ නම්, ගොනුවේ පිටපත භාවිත වේ. දැනට ඇති දත්ත කිසිවක් මැකෙන්නේ නැහැ.",
  "mergeDone": "උපස්ථය සාර්ථකව ඒකාබද්ධ කළා: දින {days}ක් එක් කළා. යෙදුම නැවත පූරණය වෙමින් පවතී…",
  "driveTitle": "☁️ Cloud (Google Drive)",
  "driveDesc": "ඔබේම සම්බන්ධකය (script) හරහා උපස්ථය ඔබේම Google Drive හි ගොනුවක් ලෙස තබාගන්න. යෙදුම සන්නිවේදනය කරන්නේ ඔබේ script එක සමඟ පමණයි: යැවීමෙන් දැනට ඇති උපස්ථය cloud වෙත උඩුගත වේ; බාගැනීමෙන් cloud උපස්ථය මෙම උපාංගයේ දත්ත සමඟ ඒකාබද්ධ වන අතර කිසිවක් මැකෙන්නේ නැහැ.",
  "driveUrlLbl": "Script සබැඳිය",
  "driveUrlPh": "Script සබැඳිය මෙහි අලවන්න (/exec වලින් අවසන් වේ)",
  "driveKeyLbl": "රහස් යතුර",
  "driveKeyPh": "ඔබ script එකට ඇතුළත් කළ එම යතුර",
  "driveSaveBtn": "සබැඳිය සහ යතුර සුරකින්න",
  "linkTitle": "🔗 Salro Link — මගේ AI සම්බන්ධ කරන්න",
  "linkDesc": "මේ ඇප් එකේ සම්බන්ධතා පෙළ සාදා, එය ඔබේ සහායකයා (Muse) සමඟ කරන සංවාදයකට අලවන්න. එවිට පෙළේ ඇතුළත් ආරක්ෂක නීති අනුව, එයට ඔබේ දත්ත කියවීමට, වාර්තා එක් කිරීමට සහ අනතුරු ඇඟවීමට හැකි වේ.",
  "linkCopyBtn": "සම්බන්ධතා පෙළ පිටපත් කරන්න",
  "linkWarn": "⚠️ මේ පෙළේ bridge key එක ඇත — එය මුරපදයකි. එය ඔබේම සහායකයාට පමණක් අලවන්න; කණ්ඩායම්වලට හෝ වෙනත් අයට කිසිවිටෙක යවන්න එපා.",
  "linkNeed": "පළමුව ඉහත cloud සකසන්න: bridge link සහ key අලවා, Save link and key තට්ටු කරන්න.",
  "linkCopied": "සම්බන්ධතා පෙළ පිටපත් කළා ✔ දැන් එය ඔබේ Muse සමඟ කරන සංවාදයකට අලවන්න.",
  "linkCopyFail": "ස්වයංක්‍රීයව පිටපත් කළ නොහැකි වුණා. නැවත උත්සාහ කරන්න.",
  "driveSaved": "✔️ Link සහ key මේ උපාංගයේ සුරැකුවා.",
  "driveUpBtn": "⬆️ Cloud වෙත උපස්ථය යවන්න",
  "driveDownBtn": "⬇️ Cloud වෙතින් බාගෙන එකතු කරන්න",
  "driveSyncLine": "යැවූවා: {up} · බාගත්තා: {down}",
  "syncOk": "☁️ සමමුහුර්ත කළා{when}",
  "syncPending": "☁️ යැවීමට බලාපොරොත්තුවෙන් — ස්වයංක්‍රීයව යවනු ඇත",
  "syncBusy": "☁️ සමමුහුර්ත කරමින්…",
  "driveNever": "කිසිදා නැහැ",
  "driveNeedConfig": "මුලින්ම script link එක සහ secret key එක අලවා, පසුව Save තට්ටු කරන්න.",
  "driveSending": "Cloud එකට යවමින්…",
  "driveUpDone": "✔️ දින {days}ක backup එක Cloud එකට යැවුවා.",
  "driveOverwriteWarn": "⚠️ Cloud එකේ දින {remote}ක් සහ මේ device එකේ දින {local}ක් සටහන් වී ඇත. දැන් යැවුවොත් වැඩි දින ගණනක් ඇති backup එක වෙනුවට අඩු එක යැවෙනවා — සමහර දින නැති විය හැකියි.\n\nඑහෙම නම්, මුලින්ම Cloud එකෙන් download කරලා merge කරන්න. එහෙම වුණත් යවන්නද?",
  "confirmDeleteDay": "{date} දිනය මකා දමන්නද? මෙය ආපසු හැරවිය නොහැක.",
  "driveReading": "Cloud එක පරීක්ෂා කරමින්…",
  "driveNoRemote": "තවම Cloud එකේ backup එකක් නැහැ. යැවීමේ බොත්තමෙන් පළමු backup එක යවන්න.",
  "driveUnauthorized": "❌ Script එක key එක ප්‍රතික්ෂේප කළා. Save කර ඇති key එක script එකේ key එකට ගැළපෙනවාදැයි පරීක්ෂා කරන්න.",
  "driveNetError": "❌ Script එකට සම්බන්ධ වීමට නොහැකි වුණා. Link එක සහ ඔබේ අන්තර්ජාල සම්බන්ධතාව පරීක්ෂා කරන්න.",
  "driveBadData": "❌ Cloud එකෙන් ලැබුණු දත්ත වලංගු බැකප් එකක් නොවේ. කිසිවක් වෙනස් කළේ නැහැ.",
  "driveNewer": "☁️ Cloud එකේ අලුත් බැකප් එකක් තියෙනවා ({date} දින සිට). මේ උපාංගයට ගන්න, “Download from cloud and merge” තට්ටු කරන්න.",
  "driveDismiss": "දැනුම්දීම වසන්න",
  "homeDashTitle": "මාසික පුවරුව",
  "homeDashSub": "අන්තර්ක්‍රියාකාරී සාරාංශය: තීරු සහ විස්තරය තට්ටු කරන්න.",
  "kpiAccumulated": "💴 මේ මාසයේ මේ දක්වා",
  "dashCalcHint": "කැල්කියුලේටරයේ විවෘත කිරීමට මාසයක් තට්ටු කරන්න",
  "compTitle": "🧩 මාසික විස්තරය (වැඩ සටහන)",
  "compBase": "මූලික වැටුප",
  "compOvertime": "අතිකාල",
  "compNight": "රාත්‍රී දීමනාව",
  "compOff": "නිවාඩු දිනයේ වැඩ",
  "compTapHint": "අගය බලන්න කොටසක් තට්ටු කරන්න",
  "compEmpty": "මේ මාසයේ වැඩ කළ දින වාර්තා කරලා නැහැ.",
  "undoBtn": "↩️ අවසන් වෙනස ආපසු ගන්න",
  "undoDone": "හරි — කලින් තිබුණු තත්ත්වයට ආපසු ගත්තා.",
  "calcMonthNote": "ගණකයේ අගයන් {month} මාසයට අදාළයි: හැම මාසයකටම තමන්ගේම අගයන් තියෙනවා.",
  "estLineDays": "ඔබ වාර්තා කළ දින අනුව: {v}",
  "bonusBtn": "🎁 බෝනස් එකක් එක් කරන්න",
  "bonusTitle": "🎁 මේ මාසයේ බෝනස්",
  "bonusIntro": "වෙනම පඩි පත්‍රයක් සමඟ බෝනස් එකක් ලැබුණාද? මෙතැන ඇතුළත් කරන්න: පඩි පත්‍රයට හෝ වැටුප් සාරාංශයට අත නොතබා එය මාසික එකතුවට එකතු වෙනවා.",
  "bonusNetLbl": "ඔබේ ගිණුමට ලැබුණු බෝනස් මුදල (අතට ලැබුණු ¥)",
  "bonusGrossLbl": "බදු සහ අඩු කිරීම් පෙර බෝනස් මුදල (¥) — දන්නවා නම් පමණක්",
  "bonusSaveBtn": "බෝනස් එක සුරකින්න",
  "bonusCancelBtn": "අවලංගු කරන්න",
  "bonusNeedValue": "බෝනස් එකේ අතට ලැබෙන මුදල ඇතුළත් කරන්න.",
  "bonusSavedMsg": "බෝනස් එක සුරැකුණා! එය මේ මාසයේ මුළු එකතුවට දැනටමත් ඇතුළත් කරලා.",
  "bonusLine": "🎁 මේ මාසයට එකතු කළ බෝනස්: {v}",
  "bonusRemoveBtn": "බෝනස් එක ඉවත් කරන්න",
  "compareBtn": "⚖️ වැටුප් පත්‍රිකාව × මගේ දින සසඳන්න",
  "compareTitle": "⚖️ වැටුප් පත්‍රිකාව × මා සටහන් කළ දින",
  "cmpSlip": "වැටුප් පත්‍රිකාව",
  "cmpManual": "මගේ දින",
  "cmpDiff": "වෙනස",
  "cmpGross": "බදු අඩු කිරීමට පෙර",
  "cmpNet": "අතට ලැබෙන මුදල",
  "cmpDays": "වැඩ කළ දින",
  "cmpOt": "අතිකාල පැය",
  "cmpNight": "රාත්‍රී පැය",
  "cmpHours": "මාසයේ පැය ගණන",
  "cmpEqual": "✔ සමානයි",
  "cmpNote": "ඔබ අතින් සටහන් කළ දින අනුව ගණනය කළ අනුමානය, නිල වැටුප් පත්‍රයේ අගයන් සමඟ සසඳයි.",
  "psEditBtn": "✏️ සුරැකූ කියවීම සංස්කරණය කරන්න",
  "estBoxTitle": "📊 මෙම වැටුප් පත්‍රයෙන් ගණනය කළ අනුමාන",
  "estShakaiMonth": "සමාජ රක්ෂණය (සෞඛ්‍ය + විශ්‍රාම වැටුප් + රැකියා රක්ෂණය), මාසයකට",
  "estShakaiYear": "සමාජ රක්ෂණය, වසරකට",
  "estJuminzeiYear": "පදිංචි බද්ද (juminzei), වසරකට",
  "estTag": "අනුමානය",
  "estNote": "ඇස්තමේන්තුව: මෙම වැටුප් පත්‍රිකාව අනුව කළ ගණනයක්. නිල බිල්පත ලැබුණු විට මුදල් වෙනස් විය හැක.",
  "hayadeLabel": "🚶 Hayade (වේලාසනින් පිටවීම)",
  "hayadeNo": "නැහැ",
  "hayadeYes": "ඔව් — මම වේලාසනින් පිටවුණා",
  "histHayade": " · 🚶 hayade",
  "sumHayade": " · 🚶 hayade",
  "slipTapHint": "විස්තර බලන්න පේළියක් තට්ටු කරන්න",
  "slipGrossDetail": "දළ වැටුප කියන්නේ අඩු කිරීම්වලට පෙර සම්පූර්ණ වැටුපයි. මේ පත්‍රයේ සියලු ප්‍රතිශත ගණනය කරන්නේ එයින්.",
  "slipNetDetail": "ශුද්ධ වැටුප කියන්නේ අඩු කිරීම්වලින් පසු ඔබේ ගිණුමට ලැබෙන මුදලයි. ඉහළින් ඇති විශාල අංකය එයයි.",
  "slipDedDetail": "අඩු කිරීමක් කියන්නේ දළ වැටුපෙන් ඔබේ ගිණුමට නොලැබෙන කොටසයි. ප්‍රතිශතයෙන් දළ වැටුපෙන් කොපමණක්ද කියා පෙන්වයි.",
  "slipEstNote": "ඔබ සටහන් කළ දින අනුව කළ ඇස්තමේන්තුවක් — වැටුප් පත්‍රිකාව ලැබුණු විට වෙනස් විය හැක. සමාගමෙන් දෙන ලියවිල්ල තමයි නිවැරදිම තොරතුර.",
  "slipEmpty": "මේ මාසයට තවම මුදල් නැහැ. Work ටැබ් එකේ දින සටහන් කරන්න, නැත්නම් Calculator ටැබ් එකේ වැටුප් පත්‍රිකාව කියවන්න.",
  "calcWinGross": "💴 දළ වැටුප",
  "calcWinOvertime": "➕ අතිකාල",
  "calcWinNight": "🌙 රාත්‍රී දීමනාව",
  "calcWinDeductions": "🧾 අඩු කිරීම්",
  "calcWinHint": "කොටසක් පමණක් සංස්කරණය කිරීමට ඒ කවුළුව තට්ටු කරන්න. ප්‍රතිඵලය ඔබේ ඇඟිල්ලට ළඟින්, පහළින්ම පෙන්වයි.",
  "calcResultHint": "ප්‍රතිඵලය — සියලු විස්තර බලන්න තට්ටු කරන්න",
  "dayAbsenceLabel": "🚫 අද දින නොපැමිණීම",
  "absenceNo": "නැහැ",
  "absenceYes": "ඔව් — මම නොපැමිණියා",
  "punchAbsenceBtn": "✏️ අද නොපැමිණි දිනයක් — බලන්න තට්ටු කරන්න",
  "punchAbsenceStatus": "අද නොපැමිණීම සටහන් කර ඇත. එම දිනය බලන්න හෝ නිවැරදි කරන්න බොත්තම තට්ටු කරන්න.",
  "editorAbsenceSummary": "🚫 අද දින නොපැමිණීම — වැඩ කළ පැය ගණනක් නැහැ.",
  "histAbsence": "🚫 නොපැමිණීම",
  "legendWork": "වැඩ",
  "legendOff": "නිවාඩු දිනය",
  "legendYukiu": "Yukiu",
  "legendAbsence": "නොපැමිණීම",
  "legendOffWorked": "වැඩ කළ නිවාඩු දිනය",
  "coupleHousePct": "නිවසේ මුළු එකතුවෙන් {pct}",
  "copyPrevBtn": "📋 පෙර දිනය පිටපත් කරන්න",
  "copyPrevNone": "පිටපත් කිරීමට පෙර සටහන් කළ දිනයක් නැත.",
  "xlsxBtn": "📊 Excel (.xlsx) ලෙස අපනයනය කරන්න",
  "xlsxSheetDays": "දින",
  "xlsxSheetSummary": "සාරාංශය",
  "xlsxColDate": "දිනය",
  "xlsxColIn": "පැමිණීම",
  "xlsxColOut": "පිටවීම",
  "xlsxColBreaks": "විවේක",
  "xlsxColHours": "පැය",
  "xlsxColNormal": "සාමාන්‍ය",
  "xlsxColOt": "අතිකාල",
  "xlsxColNight": "රාත්‍රී",
  "xlsxColOff": "නිවාඩු %",
  "xlsxColYukiu": "යුකියු",
  "xlsxColPay": "දිනක වැටුප (¥)",
  "xlsxColNote": "සටහන",
  "xlsxSumGross": "දළ වැටුප (¥)",
  "xlsxSumNet": "ශුද්ධ වැටුප (¥)",
  "xlsxSumEstGross": "වැඩ කළ දින අනුව ඇස්තමේන්තුගත දළ වැටුප (¥)",
  "xlsxSumEstNet": "වැඩ කළ දින අනුව ඇස්තමේන්තුගත ශුද්ධ වැටුප (¥)",
  "xlsxSumBonus": "එකතු කළ බෝනස් (¥)",
  "xlsxSumDays": "වැඩ කළ දින ගණන",
  "xlsxSumHours": "මාසයේ වැඩ කළ පැය ගණන",
  "xlsxMonth": "මාසය",
  "pctOfGross": "දළ වැටුපෙන් {pct}",
  "xlsxPctGross": "දළ වැටුපෙන් %",
  "xlsxSumDed": "අඩු කිරීම් (¥)"
};
const FEATURE_I18N={
pt:{searchToggle:"Pesquisar no aplicativo",searchTitle:"Pesquisar no aplicativo",searchHint:"Pesquise nos seus registos de jornada, salários e holerites guardados.",searchPlaceholder:"Ex.: bruto, horas extras, seguro de saúde",searchClose:"Fechar pesquisa",searchNoResults:"Não encontrei registos para esta pesquisa.",searchStart:"Escreva para pesquisar os seus dados guardados neste aparelho.",searchDay:"Registo de jornada",searchMonth:"Holerite guardado",searchSetting:"Dado guardado",searchMore:"Veja os resultados no ecrã correspondente.",payslipArchiveBtn:"📚 Ver holerites guardados e traduções",archiveEmpty:"Ainda não há holerites guardados para este funcionário.",archiveTitle:"Holerites guardados",archiveHint:"Abra um mês para ver os valores e as explicações no idioma seleccionado."},
en:{searchToggle:"Search the app",searchTitle:"Search the app",searchHint:"Search your work logs, salary details and saved payslips.",searchPlaceholder:"E.g. gross pay, overtime, health insurance",searchClose:"Close search",searchNoResults:"No matching records found.",searchStart:"Type to search data saved on this device.",searchDay:"Work log",searchMonth:"Saved payslip",searchSetting:"Saved data",searchMore:"Open the corresponding screen to see this result.",payslipArchiveBtn:"📚 Saved payslips and translations",archiveEmpty:"There are no saved payslips for this employee yet.",archiveTitle:"Saved payslips",archiveHint:"Open a month to see its amounts and explanations in your selected language."},
ja:{searchToggle:"アプリを検索",searchTitle:"アプリを検索",searchHint:"勤務記録、給与情報、保存した給与明細を検索します。",searchPlaceholder:"例：総支給、残業、健康保険",searchClose:"検索を閉じる",searchNoResults:"一致する記録がありません。",searchStart:"入力すると、この端末に保存されたデータを検索します。",searchDay:"勤務記録",searchMonth:"保存済み給与明細",searchSetting:"保存済みデータ",searchMore:"該当する画面を開いて結果を確認してください。",payslipArchiveBtn:"📚 保存した給与明細と翻訳を見る",archiveEmpty:"この従業員の給与明細はまだ保存されていません。",archiveTitle:"保存済み給与明細",archiveHint:"月を開くと、選択した言語で金額と説明を表示します。"},
vi:{searchToggle:"Tìm kiếm ứng dụng",searchTitle:"Tìm kiếm ứng dụng",searchHint:"Tìm trong nhật ký làm việc, thông tin lương và phiếu lương đã lưu.",searchPlaceholder:"Ví dụ: lương gộp, tăng ca, bảo hiểm y tế",searchClose:"Đóng tìm kiếm",searchNoResults:"Không tìm thấy dữ liệu phù hợp.",searchStart:"Nhập để tìm dữ liệu đã lưu trên thiết bị này.",searchDay:"Nhật ký làm việc",searchMonth:"Phiếu lương đã lưu",searchSetting:"Dữ liệu đã lưu",searchMore:"Mở màn hình tương ứng để xem kết quả.",payslipArchiveBtn:"📚 Phiếu lương đã lưu và bản dịch",archiveEmpty:"Nhân viên này chưa có phiếu lương nào được lưu.",archiveTitle:"Phiếu lương đã lưu",archiveHint:"Mở một tháng để xem số tiền và giải thích bằng ngôn ngữ đã chọn."},
ne:{searchToggle:"एप खोज्नुहोस्",searchTitle:"एप खोज्नुहोस्",searchHint:"कामको रेकर्ड, तलब विवरण र सुरक्षित तलब पर्ची खोज्नुहोस्।",searchPlaceholder:"जस्तै: कुल तलब, ओभरटाइम, स्वास्थ्य बीमा",searchClose:"खोज बन्द गर्नुहोस्",searchNoResults:"मिल्दो रेकर्ड भेटिएन।",searchStart:"यो उपकरणमा सुरक्षित डेटा खोज्न लेख्नुहोस्।",searchDay:"कामको रेकर्ड",searchMonth:"सुरक्षित तलब पर्ची",searchSetting:"सुरक्षित डेटा",searchMore:"नतिजा हेर्न सम्बन्धित स्क्रिन खोल्नुहोस्।",payslipArchiveBtn:"📚 सुरक्षित तलब पर्ची र अनुवादहरू",archiveEmpty:"यो कर्मचारीका लागि अझै तलब पर्ची सुरक्षित छैन।",archiveTitle:"सुरक्षित तलब पर्ची",archiveHint:"चयन गरिएको भाषामा रकम र व्याख्या हेर्न महिना खोल्नुहोस्।"},
es:{searchToggle:"Buscar en la aplicación",searchTitle:"Buscar en la aplicación",searchHint:"Busca en tus jornadas, datos salariales y nóminas guardadas.",searchPlaceholder:"Ej.: sueldo bruto, horas extra, seguro médico",searchClose:"Cerrar búsqueda",searchNoResults:"No se encontraron registros coincidentes.",searchStart:"Escribe para buscar datos guardados en este dispositivo.",searchDay:"Registro de jornada",searchMonth:"Nómina guardada",searchSetting:"Dato guardado",searchMore:"Abre la pantalla correspondiente para ver el resultado.",payslipArchiveBtn:"📚 Nóminas guardadas y traducciones",archiveEmpty:"Aún no hay nóminas guardadas para este empleado.",archiveTitle:"Nóminas guardadas",archiveHint:"Abre un mes para ver los importes y las explicaciones en el idioma seleccionado."},
si:{searchToggle:"යෙදුම තුළ සොයන්න",searchTitle:"යෙදුම තුළ සොයන්න",searchHint:"ඔබගේ වැඩ සටහන්, වැටුප් විස්තර සහ සුරැකි වැටුප් පත්‍ර සොයන්න.",searchPlaceholder:"උදා: දළ වැටුප, අතිකාල, සෞඛ්‍ය රක්ෂණය",searchClose:"සෙවීම වසන්න",searchNoResults:"ගැළපෙන වාර්තා හමු නොවීය.",searchStart:"මෙම උපාංගයේ සුරැකි දත්ත සෙවීමට ටයිප් කරන්න.",searchDay:"වැඩ සටහන",searchMonth:"සුරැකි වැටුප් පත්‍රය",searchSetting:"සුරැකි දත්ත",searchMore:"ප්‍රතිඵලය බැලීමට අදාළ තිරය විවෘත කරන්න.",payslipArchiveBtn:"📚 සුරැකි වැටුප් පත්‍ර සහ පරිවර්තන",archiveEmpty:"මෙම සේවකයා සඳහා තවම වැටුප් පත්‍ර සුරැකී නැත.",archiveTitle:"සුරැකි වැටුප් පත්‍ර",archiveHint:"තෝරාගත් භාෂාවෙන් මුදල් අගයන් සහ පැහැදිලි කිරීම් බැලීමට මාසයක් විවෘත කරන්න."}
};
for(const [lang,strings] of Object.entries(FEATURE_I18N))Object.assign(I18N[lang]||{},strings);
let LANG=localStorage.getItem(LANG_KEY)||"pt";
if(!I18N[LANG])LANG="pt";
function t(key,vars){
  let s=(I18N[LANG]&&I18N[LANG][key])??I18N.pt[key]??key;
  if(vars)for(const k in vars)s=s.replaceAll("{"+k+"}",String(vars[k]));
  return s;
}
function decSep(){return (LANG==="pt"||LANG==="vi"||LANG==="es")?",":"."}
function applyLang(){
  document.documentElement.lang=LOCALES[LANG];
  document.querySelectorAll("[data-i18n]").forEach(el=>{el.textContent=t(el.dataset.i18n)});
  document.querySelectorAll("[data-i18n-ph]").forEach(el=>{el.placeholder=t(el.dataset.i18nPh)});
  document.querySelectorAll("[data-i18n-aria]").forEach(el=>{el.setAttribute("aria-label",t(el.dataset.i18nAria))});
  const sel=$("langSelect");
  if(sel)sel.value=LANG;
}

function money(n){return "¥"+Math.round(n).toLocaleString("ja-JP")}
// Regra da porcentagem (spec 2026-12-14): parte + % do todo nomeado,
// 1 casa decimal, metade para cima, "<0,1%" em vez de 0,0% enganoso,
// sem % quando o todo é zero/ausente. % é derivada na exibição,
// nunca gravada. Acento nunca pinta valor nem %.
function formatarPctNumero(p){
  if(p==null||!Number.isFinite(p))return null;
  if(p!==0&&Math.abs(p)<0.05)return (p<0?"−<0,1%":"<0,1%").replace(",",decSep());
  const r=Math.sign(p)*Math.round(Math.abs(p)*10)/10;
  return (r<0?"−":"")+Math.abs(r).toFixed(1).replace(".",decSep())+"%";
}
function formatarPorcento(parte,todo){
  if(parte==null||todo==null||!Number.isFinite(parte)||!Number.isFinite(todo)||todo===0)return null;
  return formatarPctNumero(parte/todo*100);
}
function pctDoBrutoHtml(parte,bruto){
  const pct=formatarPorcento(parte,bruto);
  return pct?` <span class="pctDoBruto">${esc(t("pctOfGross",{pct}))}</span>`:"";
}
function timeMinutes(t){
  if(!t)return null;
  const [h,m]=t.split(":").map(Number);
  return h*60+m;
}
function duration(a,b){
  if(a==null||b==null)return 0;
  let d=b-a;
  if(d<0)d+=1440;
  return d;
}
function dayDataFor(bases,key){
  try{
    const d=JSON.parse(localStorage.getItem(bases.days+"-"+key)||"null");
    // V6.2: o "off" pode vir da nuvem/merge como texto ("25") em vez de
    // número — normaliza aqui, que é o ponto único de leitura dos dias,
    // pra cálculo, calendário e editor enxergarem o mesmo valor.
    if(d&&d.off!=null&&typeof d.off!=="number"){
      const n=Number(d.off);
      if(Number.isFinite(n))d.off=n; else delete d.off;
    }
    return d;
  }catch(e){return null}
}
function dayData(key){return dayDataFor(ACTIVE_BASES,key)}
function saveData(key,data){localStorage.setItem(STORAGE+"-"+key,JSON.stringify(data))}
function deleteData(key){localStorage.removeItem(STORAGE+"-"+key)}
// ---------- Yukiu (férias remuneradas) ----------
// O total de dias é cadastrado por funcionário (configuração
// "yukiuTotal"). No editor do dia, o campo yukiu guarda 1 (dia
// inteiro) ou 0,5 (meio dia). O saldo é calculado a partir dos
// dias salvos: total cadastrado − soma dos yukiu marcados.
// Apagar ou desmarcar o dia devolve o saldo automaticamente.
function yukiuUsedFor(bases){
  const prefix=bases.days+"-";
  let used=0;
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k||!k.startsWith(prefix))continue;
    try{
      const d=JSON.parse(localStorage.getItem(k)||"null");
      if(d)used+=Number(d.yukiu)||0;
    }catch(e){/* dado guardado inválido: segue com o padrão seguro */}
  }
  return used;
}
function fmtDays(n){
  const r=Math.round(n*10)/10;
  return Number.isInteger(r)?String(r):String(r).replace(".",decSep());
}
function renderYukiu(){
  const el=$("yukiuStatus");
  if(!el)return;
  const total=val("yukiuTotal");
  if(total<=0){
    el.textContent=t("yukiuRegisterPrompt");
    return;
  }
  const used=yukiuUsedFor(ACTIVE_BASES);
  el.textContent=t("yukiuBalance",{used:fmtDays(used),left:fmtDays(total-used),total:fmtDays(total)});
}
// ---------- Navegação por abas (V5.0) ----------
// O app é dividido em 5 telas (inicio, calculadora, jornada, casal,
// ajustes); a barra inferior troca a tela visível e a última tela
// aberta é lembrada para a próxima visita.
const SCREEN_KEY="msj-screen";
const SCREEN_NAMES=["inicio","calculadora","jornada","casal","ajustes"];
function showScreen(name){
  if(!SCREEN_NAMES.includes(name))name="inicio";
  document.querySelectorAll(".screen").forEach(s=>s.classList.toggle("active",s.dataset.screen===name));
  document.querySelectorAll(".navTab").forEach(b=>b.classList.toggle("active",b.dataset.screen===name));
  const thumbBar=$("thumbPunchBar");
  if(thumbBar)thumbBar.classList.toggle("hidden",name!=="inicio");
  document.body.classList.toggle("punchBarOn",name==="inicio");
  document.body.classList.toggle("calcOn",name==="calculadora");
  localStorage.setItem(SCREEN_KEY,name);
  window.scrollTo(0,0);
}
// ---------- Tela Início ----------
// Resumo do mês exibido (mesmo mês do calendário): líquido em
// destaque, bruto/dias/horas/extras, saldo de yukiu e — no cartão
// preenchido por renderCouple — o total do casal.
let homeStatsCache=null;
function renderHome(){
  if(!$("homeNet"))return;
  const s=monthStats(monthlyKey());
  const prev=monthStats(monthlyKey(new Date(viewDate.getFullYear(),viewDate.getMonth()-1,1)));
  $("homeMonth").textContent=viewDate.toLocaleDateString(LOCALES[LANG],{month:"long",year:"numeric"});
  const hp=$("homePeriod"); if(hp)hp.textContent=periodLabel(monthlyKey());
  $("homeNet").textContent=s.displayNet==null?"—":money(s.displayNet);
  $("homeNet").classList.toggle("moneyNeg",s.displayNet!=null&&s.displayNet<0);
  renderHomeSlip(s);
  const heroPct=$("homeNetPct");
  if(heroPct){
    const pct=formatarPorcento(s.displayNet,s.displayGross);
    heroPct.textContent=pct?t("pctOfGross",{pct})+(s.hasPayslip?"":" · "+t("estTag").toLowerCase()):"";
    heroPct.classList.toggle("hidden",!pct);
  }
  $("homeNetChange").className="heroChange "+((s.displayNet!=null&&prev.displayNet!=null)?(s.displayNet>=prev.displayNet?"trendUp":"trendDown"):"");
  $("homeNetChange").textContent=(s.displayNet!=null&&prev.displayNet!=null)?`${changeText(s.displayNet,prev.displayNet)} ${t("vsPrevMonth")}`:"";
  const estLine=$("homeEstLine");
  if(estLine){
    const parts=[];
    if(s.hasPayslip&&s.estNet!=null)parts.push(t("estLineDays",{v:money(s.estNet)}));
    if(s.bonusEntryNet>0)parts.push(t("bonusLine",{v:money(s.bonusEntryNet)}));
    estLine.textContent=parts.join(" · ");
    estLine.classList.toggle("hidden",!parts.length);
  }
  $("homeGross").textContent=s.displayGross==null?"—":money(s.displayGross);
  $("homeDays").textContent=String(s.days);
  $("homeHours").textContent=fmtHours(s.hours);
  $("homeOvertime").textContent=fmtHours(s.overtime);
  homeStatsCache=s;
  const stripIcon=x=>String(x).replace(/^[^A-Za-zÀ-ÿ\u3040-\u30ff\u4e00-\u9fff]+/,"");
  [["lblGross","metricGross"],["lblDays","metricDays"],["lblHours","metricHours"],["lblOvertime","metricOvertime"]].forEach(([id,k])=>{const el=$(id);if(el)el.textContent=stripIcon(t(k))});
  const ev=$("evoluCardValue");
  if(ev){const has=s.displayNet!=null&&prev.displayNet!=null;
    ev.textContent=has?changeText(s.displayNet,prev.displayNet):"—";
    ev.className=has?(s.displayNet>=prev.displayNet?"trendUp":"trendDown"):"";}
  renderReadiness(s);
  renderMiniCal();
  renderPunch();
  renderDecision();
  renderBackupReminder();
  renderHomeDash();
}
// ---------- V6.7.8: prontidão do mês (formato novo, honesto) ----------
// Barras derivadas só dos lançamentos reais do mês: dias lançados,
// holerite conferido e descontos entendidos. Sem nota inventada.
function renderReadiness(s){
  const set=(bar,pct,v)=>{const b=$(bar),t=$(pct);if(!b||!t)return;const c=Math.max(0,Math.min(100,Math.round(v)));b.style.width=c+"%";t.textContent=c+"%";};
  set("readyDaysBar","readyDaysPct",s.days>0?Math.min(100,s.days/22*100):0);
  set("readySlipBar","readySlipPct",s.hasPayslip?100:0);
  set("readyDiscBar","readyDiscPct",s.hasPayslip?100:(s.displayGross!=null?50:0));
}
// ---------- V6.5 redistribuição: Início vira o holerite ----------
// Faixa marinho (hero) com o líquido grande + folha de papel embaixo:
// bruto, cada desconto com % do bruto, líquido — linhas finas, toque
// abre o detalhe só daquela linha. Com holerite lido, os descontos são
// as linhas reais do papel; sem holerite, bruto/descontos/líquido da
// estimativa, rotulada ESTIMATIVA. Conta nenhuma muda: só exibição dos
// mesmos displayGross/displayNet do resumo.
let slipOpenKind="";
function renderHomeSlip(s){
  const box=$("homeSlipLines"); if(!box)return;
  const detail=$("homeSlipDetail");
  const gross=s.displayGross, net=s.displayNet;
  if(gross==null||net==null){
    box.innerHTML=`<p class="slipEmpty">${esc(t("slipEmpty"))}</p>`;
    if(detail){detail.classList.add("hidden");detail.innerHTML=""}
    slipOpenKind="";
    return;
  }
  const snap=monthlySnapshot(monthlyKey());
  const lines=[{kind:"gross",label:t("resGross"),value:gross,cls:"slipGross"}];
  const dedLines=(s.hasPayslip&&snap&&snap.raiox&&Array.isArray(snap.raiox.deductions)?snap.raiox.deductions:[])
    .filter(l=>Number(l.amount)>0);
  if(dedLines.length){
    dedLines.forEach((l,i)=>{
      const term=l.term?PAYSLIP_TERMS.find(x=>x.id===l.term):null;
      lines.push({kind:"ded"+i,label:term?termText(term,"name"):(l.label||t("resTotalDed")),
        value:-Number(l.amount),cls:"slipDed",term:l.term||""});
    });
  }else if(gross-net!==0){
    lines.push({kind:"ded",label:t("resTotalDed"),value:-(gross-net),cls:"slipDed",term:""});
  }
  lines.push({kind:"net",label:t("resNet"),value:net,cls:"slipNet"+(net<0?" moneyNeg":"")});
  box.innerHTML=lines.map(l=>`<button type="button" class="slipLine ${l.cls}${slipOpenKind===l.kind?" open":""}" data-slip="${l.kind}" aria-expanded="${slipOpenKind===l.kind}"><span class="slipName">${esc(l.label)}</span><span class="slipPct">${esc(formatarPorcento(Math.abs(l.value),gross)||"")}</span><strong class="slipVal">${l.value<0?"−":""}${money(Math.abs(l.value))}</strong><span class="slipChevron" aria-hidden="true">›</span></button>`).join("")
    +(s.hasPayslip?"":`<p class="slipEst">${esc(t("slipEstNote"))}</p>`);
  const showDetail=l=>{
    if(!detail)return;
    let text;
    if(l.kind==="gross")text=t("slipGrossDetail");
    else if(l.kind==="net")text=t("slipNetDetail")+(s.hasPayslip?"":" "+t("slipEstNote"));
    else{
      const term=l.term?PAYSLIP_TERMS.find(x=>x.id===l.term):null;
      text=term?termText(term,"desc")+" ✔️ "+termText(term,"check"):t("slipDedDetail");
    }
    detail.innerHTML=`<strong>${esc(l.label)} · ${l.value<0?"−":""}${money(Math.abs(l.value))} (${esc(formatarPorcento(Math.abs(l.value),gross)||"")})</strong><p>${esc(text)}</p><button type="button" class="smallBtn" id="slipDetailClose">${esc(t("raioxClose"))}</button>`;
    detail.classList.remove("hidden");
    const c=$("slipDetailClose");
    if(c)c.onclick=()=>{slipOpenKind="";renderHomeSlip(s)};
  };
  box.querySelectorAll("[data-slip]").forEach(btn=>{
    btn.onclick=()=>{
      const l=lines.find(x=>x.kind===btn.dataset.slip);
      slipOpenKind=(slipOpenKind===btn.dataset.slip)?"":btn.dataset.slip;
      renderHomeSlip(s);
      if(slipOpenKind&&l)showDetail(l);
    };
  });
  const openLine=lines.find(l=>l.kind===slipOpenKind);
  if(openLine)showDetail(openLine);
  else if(detail){detail.classList.add("hidden");detail.innerHTML=""}
}
// ---------- Registro rápido de hoje (V5.1) ----------
// Horário padrão por funcionário (entrada, saída e intervalos),
// salvo nas chaves stdIn/stdOut/stdBreaks do prefixo do funcionário
// e editado na aba Jornada. Com ele definido, o botão da tela
// Início lança o dia de hoje com um toque, sem abrir o editor.
function loadStd(){
  try{
    const breaks=JSON.parse(localStorage.getItem(SETTINGS_PREFIX+"stdBreaks")||"[]");
    return {
      in:localStorage.getItem(SETTINGS_PREFIX+"stdIn")||"",
      out:localStorage.getItem(SETTINGS_PREFIX+"stdOut")||"",
      breaks:Array.isArray(breaks)?breaks:[]
    };
  }catch(e){ return {in:"",out:"",breaks:[]}; }
}
function todayKey(){
  const n=new Date();
  return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,"0")}-${String(n.getDate()).padStart(2,"0")}`;
}
// ---------- Ponto eletrônico (V5.2) ----------
// Entrada e saída registradas pelo relógio do aparelho (que fica
// sincronizado pela rede), com um toque na tela Início. Os
// intervalos são os fixos do horário padrão: entram sozinhos no
// registro e são descontados no cálculo. Depois de fechado, o dia
// pode ser editado normalmente no editor da Jornada.
function rawDay(key){
  // Registro bruto do dia, mesmo incompleto (ex.: entrada batida
  // e saída ainda em aberto) — dayData() só enxerga dias fechados.
  try{return JSON.parse(localStorage.getItem(STORAGE+"-"+key)||"null")}catch(e){return null}
}
function keyDaysAgo(n){
  const d=new Date();
  d.setDate(d.getDate()-n);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function nowTime(){
  const n=new Date();
  return `${String(n.getHours()).padStart(2,"0")}:${String(n.getMinutes()).padStart(2,"0")}`;
}
function openEntry(){
  // Dia com entrada batida e saída em aberto (hoje, ou ontem no
  // caso de virada de turno): é esse dia que a saída vai fechar.
  for(const key of [todayKey(),keyDaysAgo(1)]){
    const rec=rawDay(key);
    if(rec&&rec.in&&!rec.out&&!(Number(rec.yukiu||0)>0))return {key,rec};
  }
  return null;
}
// ---------- Caixa de decisão (V6.6) ----------
// Pendência vira pergunta curta + 2 botões grandes; resolveu ou
// adiou, ela dobra e some. A pendência daqui: dia ANTES de ontem
// com entrada batida e sem saída — hoje/ontem quem cuida é o botão
// do ponto, mas o dia mais antigo ficava invisível e fora da conta.
// "Corrigir" abre o dia no editor (nada é apagado, nenhum horário é
// inventado); "Deixar pra depois" dobra a caixa e ela só volta
// amanhã. A marca de adiado é DESTE aparelho (entra em DEVICE_KEYS):
// não viaja em backup nem dispara sync. Uma pendência por vez, a
// mais recente; corrigida ela, a próxima (se houver) aparece.
const DECISION_DISMISS_KEY="msj-decisao-adiada";
function pendingOpenDay(){
  const limit=keyDaysAgo(1); // hoje e ontem são do botão do ponto
  const prefix=STORAGE+"-";
  let best=null;
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k||!k.startsWith(prefix))continue;
    const day=k.slice(prefix.length);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>=limit)continue;
    const rec=rawDay(day);
    if(rec&&rec.in&&!rec.out&&!(Number(rec.yukiu||0)>0)&&!(Number(rec.absence||0)>0)){
      if(!best||day>best.key)best={key:day,rec};
    }
  }
  return best;
}
function decisionDismissedToday(){
  try{
    const d=JSON.parse(localStorage.getItem(DECISION_DISMISS_KEY)||"null");
    return !!(d&&d.emp===activeEmployee.id&&d.on===todayKey());
  }catch(e){return false}
}
let decisionKey="";
function renderDecision(){
  const box=$("decisionBox"); if(!box)return;
  const pend=decisionDismissedToday()?null:pendingOpenDay();
  if(!pend){box.classList.add("hidden");box.classList.remove("folding");decisionKey="";return;}
  decisionKey=pend.key;
  const {y,m,d}=parseKey(pend.key);
  const dateTxt=new Date(y,m,d).toLocaleDateString(LOCALES[LANG],{weekday:"long",day:"2-digit",month:"2-digit"});
  $("decisionQ").textContent=t("decisionQuestion",{date:dateTxt,time:pend.rec.in});
  $("decisionNote").textContent=t("decisionNote");
  $("decisionFix").textContent=t("decisionFix");
  $("decisionLater").textContent=t("decisionLater");
  box.classList.remove("hidden","folding");
}
function foldDecision(){
  const box=$("decisionBox"); if(!box)return;
  const reduced=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(reduced){box.classList.add("hidden");return;}
  box.classList.add("folding");
  setTimeout(()=>{box.classList.add("hidden");box.classList.remove("folding");},210);
}
function decisionFixDay(){
  const key=decisionKey||(pendingOpenDay()||{}).key;
  if(!key){renderDecision();return;}
  const {y,m}=parseKey(key);
  viewPeriodOf(key);
  renderCalendar();
  renderDashboard();
  showScreen("jornada");
  openDay(key);
}
function decisionLaterToday(){
  try{localStorage.setItem(DECISION_DISMISS_KEY,JSON.stringify({emp:activeEmployee.id,on:todayKey(),day:decisionKey}));}catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  foldDecision();
}
function renderPunch(){
  const btn=$("punchBtn"),std=$("punchStd"),st=$("punchStatus");
  if(!btn||!st)return;
  if(std)std.classList.add("hidden");
  const open=openEntry();
  if(open){
    btn.textContent=t("punchOutBtn",{time:nowTime()});
    st.textContent=open.key===todayKey()
      ? t("punchOpenToday",{time:open.rec.in})
      : t("punchOpenYesterday",{time:open.rec.in});
    return;
  }
  const d=dayData(todayKey());
  if(d&&Number(d.absence||0)>0){
    btn.textContent=t("punchAbsenceBtn");
    st.textContent=t("punchAbsenceStatus");
    return;
  }
  if(d&&Number(d.yukiu||0)>0){
    btn.textContent=t("punchYukiuBtn");
    st.textContent=t("punchYukiuStatus",{days:fmtDays(Number(d.yukiu))});
    return;
  }
  if(d){
    const c=calcDayFor(todayKey(),d);
    btn.textContent=t("punchClosedBtn");
    st.textContent=t("punchClosedStatus",{in:d.in,out:d.out,hours:fmtHours(c.hours),ot:c.overtime?t("punchClosedOt",{hours:fmtHours(c.overtime)}):""});
    return;
  }
  const stdCfg=loadStd();
  btn.textContent=t("punchInBtn",{time:nowTime()});
  st.textContent=t("punchIdleStatus");
  if(std&&stdCfg.in&&stdCfg.out)std.classList.remove("hidden");
}
function punchIn(){
  const key=todayKey();
  if(rawDay(key))return;
  const std=loadStd();
  localStorage.setItem(STORAGE+"-"+key,JSON.stringify({
    in:nowTime(),
    out:"",
    breaks:std.breaks,
    lunchOut:std.breaks.length?std.breaks[0].out:"",
    lunchIn:std.breaks.length?std.breaks[0].in:"",
    note:"",
    yukiu:0
  }));
  renderCalendar();
  renderDashboard();
  renderHome();
  renderPunch();
}
function punchOut(){
  const open=openEntry();
  if(!open)return;
  const rec=open.rec;
  rec.out=nowTime();
  // Intervalo do padrão que só começaria depois da saída não
  // aconteceu (ex.: saiu mais cedo) — fica fora do dia fechado.
  const start=timeMinutes(rec.in),out=timeMinutes(rec.out);
  if(start!=null&&out!=null){
    const span=duration(start,out);
    rec.breaks=dayBreaks(rec).filter(b=>{
      const bOut=timeMinutes(b.out);
      return bOut!=null&&duration(start,bOut)<span;
    });
    rec.lunchOut=rec.breaks.length?rec.breaks[0].out:"";
    rec.lunchIn=rec.breaks.length?rec.breaks[0].in:"";
  }
  pushUndo(periodKeyOf(open.key),open.key);
  localStorage.setItem(STORAGE+"-"+open.key,JSON.stringify(rec));
  refreshMonthEstimate(periodKeyOf(open.key));
  renderCalendar();
  renderDashboard();
  renderHome();
  renderPunch();
}
function punchMain(){
  if(openEntry()){punchOut();return;}
  const key=todayKey();
  if(dayData(key)){
    // Dia já fechado (ou yukiu): abre no editor pra ajustar.
    const now=new Date();
    viewPeriodOf(todayKey());
    renderCalendar();
    renderDashboard();
    showScreen("jornada");
    openDay(key);
    return;
  }
  punchIn();
}
function quickToday(){
  const key=todayKey();
  const now=new Date();
  const std=loadStd();
  // Já registrado (fechado ou com o ponto em aberto), ou ainda sem
  // horário padrão: abre o dia no editor — nunca sobrescreve.
  if(dayData(key)||rawDay(key)||!std.in||!std.out){
    viewPeriodOf(todayKey());
    renderCalendar();
    renderDashboard();
    showScreen("jornada");
    openDay(key);
    return;
  }
  pushUndo(periodKeyOf(key),key);
  localStorage.setItem(STORAGE+"-"+key,JSON.stringify({
    in:std.in,
    out:std.out,
    breaks:std.breaks,
    lunchOut:std.breaks.length?std.breaks[0].out:"",
    lunchIn:std.breaks.length?std.breaks[0].in:"",
    note:""
  }));
  refreshMonthEstimate(periodKeyOf(key));
  renderCalendar();
  renderDashboard();
  renderHome();
  renderPunch();
}
// Editor do horário padrão (aba Jornada): mesmos cartões de
// intervalo do editor do dia; salva automaticamente a cada mudança.
function addStdBreakRow(out="",inn=""){
  const row=document.createElement("div");
  row.className="breakRow";
  row.innerHTML=`<input type="time" class="stdBreakOut" value="${out}" aria-label="${t("ariaBreakStartStd")}">
    <input type="time" class="stdBreakIn" value="${inn}" aria-label="${t("ariaBreakEndStd")}">
    <button type="button" class="smallBtn" aria-label="${t("ariaRemoveBreak")}">✕</button>`;
  row.querySelector("button").onclick=()=>{row.remove();saveStdSchedule();};
  row.querySelectorAll("input").forEach(i=>i.addEventListener("change",saveStdSchedule));
  $("stdBreaksList").appendChild(row);
}
function saveStdSchedule(){
  localStorage.setItem(SETTINGS_PREFIX+"stdIn",$("stdIn").value||"");
  localStorage.setItem(SETTINGS_PREFIX+"stdOut",$("stdOut").value||"");
  const breaks=[];
  document.querySelectorAll("#stdBreaksList .breakRow").forEach(r=>{
    const o=r.querySelector(".stdBreakOut").value;
    const i=r.querySelector(".stdBreakIn").value;
    if(o&&i)breaks.push({out:o,in:i});
  });
  localStorage.setItem(SETTINGS_PREFIX+"stdBreaks",JSON.stringify(breaks));
  renderPunch();
}
function loadStdScheduleUI(){
  const std=loadStd();
  if($("stdIn"))$("stdIn").value=std.in;
  if($("stdOut"))$("stdOut").value=std.out;
  if($("stdBreaksList")){
    $("stdBreaksList").innerHTML="";
    std.breaks.forEach(b=>addStdBreakRow(b.out,b.in));
  }
}
// ---------- Lembrete de backup (V5.3) ----------
// Os dados vivem só no aparelho: se passar de 30 dias do último
// backup exportado (ou se nunca houve um, já existindo dias
// registrados), a tela Início mostra um alerta e a tela Ajustes
// mostra a data do último backup.
const BACKUP_REMINDER_DAYS=30;
function lastBackupAt(){
  const t=Number(localStorage.getItem("msj-lastBackupAt")||0);
  return t>0?t:null;
}
function backupAgeDays(){
  const t=lastBackupAt();
  if(!t)return null;
  return Math.floor((Date.now()-t)/86400000);
}
function totalDayRecords(){
  let n=0;
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.includes("-days-"))n++;
  }
  return n;
}
function renderBackupReminder(){
  const bt=lastBackupAt();
  const age=backupAgeDays();
  const when=bt?new Date(bt).toLocaleDateString(LOCALES[LANG]):"";
  const line=$("backupReminder");
  if(line){
    if(!bt)line.textContent=t("backupNoneYet");
    else if(age>=BACKUP_REMINDER_DAYS)line.textContent=t("backupOld",{when,age});
    else line.textContent=t("backupOk",{when,age});
  }
  const alertBox=$("homeBackupAlert");
  if(alertBox){
    const overdue=totalDayRecords()>0&&(!bt||age>=BACKUP_REMINDER_DAYS);
    alertBox.classList.toggle("hidden",!overdue);
    if(overdue){
      $("homeBackupText").textContent=!bt
        ? t("homeBackupNever")
        : t("homeBackupOld",{age,when});
    }
  }
}
// ---------- Resumo anual (V5.3) ----------
// Totais do ano por funcionário (bruto, líquido, dias, horas,
// extras e yukiu), somando os 12 meses com as mesmas regras do
// painel mensal. Pensado pra declaração de fim de ano.
let annualYear=new Date().getFullYear();
function yukiuInYear(bases,year){
  let total=0;
  const prefix=bases.days+"-"+year+"-";
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k||!k.startsWith(prefix))continue;
    try{
      const d=JSON.parse(localStorage.getItem(k)||"null");
      if(d)total+=Number(d.yukiu)||0;
    }catch(e){/* dado guardado inválido: segue com o padrão seguro */}
  }
  return total;
}
function renderAnnual(){
  const box=$("annualSummary");
  if(!box)return;
  $("annualYearLabel").textContent=String(annualYear);
  let totGross=0,totNet=0,anyGross=false,anyNet=false;
  const blocks=employees.map(emp=>{
    const bases=employeeBases(emp);
    let gross=0,net=0,days=0,hours=0,overtime=0,hasGross=false,hasNet=false;
    for(let m=1;m<=12;m++){
      const s=monthStatsFor(emp,`${annualYear}-${String(m).padStart(2,"0")}`);
      days+=s.days;hours+=s.hours;overtime+=s.overtime;
      if(s.gross!=null){gross+=s.gross;hasGross=true;}
      if(s.net!=null){net+=s.net;hasNet=true;}
    }
    if(hasGross){totGross+=gross;anyGross=true;}
    if(hasNet){totNet+=net;anyNet=true;}
    const yk=yukiuInYear(bases,annualYear);
    return `<div class="annualEmp">
      <div class="annualEmpHead"><span class="dot" style="background:${emp.color}"></span><strong>${esc(emp.name)}</strong></div>
      <div class="metricGrid">
        <div class="metricCard"><div class="metricTitle">${t("annGross")}</div><strong>${hasGross?money(gross):"—"}</strong></div>
        <div class="metricCard"><div class="metricTitle">${t("annNet")}</div><strong>${hasNet?money(net):"—"}</strong></div>
        <div class="metricCard"><div class="metricTitle">${t("annDays")}</div><strong>${days}</strong></div>
        <div class="metricCard"><div class="metricTitle">${t("annHours")}</div><strong>${fmtHours(hours)}</strong></div>
        <div class="metricCard"><div class="metricTitle">${t("annOt")}</div><strong>${fmtHours(overtime)}</strong></div>
        <div class="metricCard"><div class="metricTitle">${t("annYukiu")}</div><strong>${t("annYukiuVal",{v:fmtDays(yk)})}</strong></div>
      </div>
    </div>`;
  }).join("");
  const couple=employees.length>1
    ? `<div class="metricCard totalCard annualTotal"><div class="metricTitle">${t("annCoupleTotal",{year:annualYear})}</div><strong>${anyNet?money(totNet):"—"}</strong><span>${t("annCoupleGross",{gross:anyGross?money(totGross):"—"})}</span></div>`
    : "";
  box.innerHTML=blocks+couple+`<p class="dashboardNote">${t("annNote")}</p>`;
}
// ---------- Backup (exportar/importar) ----------
// Todos os dados do app vivem no localStorage com o prefixo "msj-":
// dias (msj-v4-2-days-*), meses (msj-v4-3-months-*) e configurações.
// O backup guarda as chaves e valores exatamente como estão, para a
// restauração ser fiel ao original.
const BACKUP_PREFIX="msj-";
// Chaves da nuvem (V6.0): link/chave do script-ponte e marcas de
// sincronização são DESTE aparelho — nunca entram no backup (a chave
// secreta não pode viajar dentro de um arquivo exportado) e nunca
// são tocadas pelas importações.
const DRIVE_KEYS=["msj-driveUrl","msj-driveKey","msj-driveLastUp","msj-driveLastDown","msj-driveRemoteAt","msj-driveDirty","msj-driveDirtyKeys"];
// Chaves que são DESTE aparelho e nunca viajam em backup (V6.1.3):
// além das da nuvem, o funcionário ativo, o dono do aparelho e o
// idioma — importar o backup de outro celular não pode trocar quem
// está ativo neste aparelho nem de quem ele é.
const DEVICE_KEYS=[...DRIVE_KEYS,ACTIVE_EMPLOYEE_KEY,DEVICE_OWNER_KEY,LANG_KEY,DECISION_DISMISS_KEY];
function collectBackup(){
  const data={};
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.startsWith(BACKUP_PREFIX)&&!DEVICE_KEYS.includes(k))data[k]=localStorage.getItem(k);
  }
  return {app:"meu-salario-japao",version:1,exportedAt:new Date().toISOString(),data};
}
function countBackupDays(data){
  // Conta os dias de TODOS os funcionários (cada um no seu prefixo).
  return Object.keys(data||{}).filter(k=>k.includes("-days-")).length;
}
function applyBackup(backup){
  if(!backup||typeof backup!=="object"||!backup.data||typeof backup.data!=="object"){
    throw new Error("invalid backup");
  }
  // Defesa extra (V6.0, ampliada na V6.1.3): as chaves DESTE
  // aparelho (nuvem, funcionário ativo, dono e idioma) são
  // preservadas na troca e as que vierem dentro do arquivo são
  // descartadas — elas são de cada aparelho, não dos dados.
  const savedDrive={};
  DEVICE_KEYS.forEach(k=>{const v=localStorage.getItem(k);if(v!=null)savedDrive[k]=v;});
  const keys=Object.keys(backup.data).filter(k=>k.startsWith(BACKUP_PREFIX)&&!DEVICE_KEYS.includes(k));
  const current=[];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.startsWith(BACKUP_PREFIX)&&!DEVICE_KEYS.includes(k))current.push(k);
  }
  current.forEach(k=>localStorage.removeItem(k));
  keys.forEach(k=>localStorage.setItem(k,String(backup.data[k])));
  Object.keys(savedDrive).forEach(k=>localStorage.setItem(k,savedDrive[k]));
  return keys.length;
}
function exportBackup(){
  // A data do backup fica salva ANTES de montar o arquivo: assim
  // ela viaja dentro do próprio backup e é restaurada na importação.
  localStorage.setItem("msj-lastBackupAt",String(Date.now()));
  const backup=collectBackup();
  const days=countBackupDays(backup.data);
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download="meu-salario-japao-backup-"+new Date().toISOString().slice(0,10)+".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  $("backupStatus").textContent=t("exportDone",{days});
  renderBackupReminder();
}
function importBackupFile(file){
  const reader=new FileReader();
  reader.onload=()=>{
    try{
      const backup=JSON.parse(String(reader.result||""));
      const days=countBackupDays(backup.data);
      const when=backup.exportedAt?new Date(backup.exportedAt).toLocaleDateString(LOCALES[LANG]):t("unknownDate");
      if(!confirm(t("importConfirm",{when,days})))return;
      applyBackup(backup);
      $("backupStatus").textContent=t("importDone");
      setTimeout(()=>location.reload(),600);
    }catch(e){
      alert(t("invalidBackup"));
    }
  };
  reader.readAsText(file);
}
// ---------- Juntar backup de outro celular (V5.4) ----------
// Cada celular guarda os dados de quem usa. Este recurso incorpora
// o backup de OUTRO aparelho sem apagar nada do atual: os dias de
// cada funcionário do arquivo entram no funcionário de MESMO NOME
// deste aparelho (criado se ainda não existir), remapeando os
// prefixos — no celular da outra pessoa, ela é a funcionária
// principal; aqui, os dias dela vão para o prefixo próprio dela.
const MERGE_SETTING_FIELDS=["hourlyRate","monthlySalary","baseHours","nightPercent","nightFixed","mealMonthly","otherAllowance","summerBonus","winterBonus","deduction","employmentInsurance","incomeTax","advanceSalary","utilities","rentDeduction","otherDeduction","yukiuTotal","offHours","offPercent","mode","deductionMode","bonusSummerMonth","bonusWinterMonth","stdIn","stdOut","stdBreaks","factoryCal","normalDayMinutes","cycleCloseDay","cycleStartDay"];
function mergeNormName(s){return String(s||"").trim().toLocaleLowerCase("pt-BR")}
function planMerge(backup){
  if(!backup||typeof backup!=="object"||!backup.data||typeof backup.data!=="object")throw new Error("invalid backup");
  const data=backup.data;
  let srcList=null;
  try{
    const l=JSON.parse(data[EMPLOYEES_KEY]||"null");
    if(Array.isArray(l)&&l.length&&l.every(e=>e&&e.id&&e.name))srcList=l;
  }catch(e){/* dado guardado inválido: segue com o padrão seguro */}
  if(!srcList)srcList=[{id:"principal",name:"Reges",color:EMPLOYEE_COLORS[0]}];
  const plan=[];
  for(const emp of srcList){
    const bases=employeeBases(emp);
    const days=Object.keys(data).filter(k=>k.startsWith(bases.days+"-"));
    const months=Object.keys(data).filter(k=>k.startsWith(bases.months+"-"));
    const hasSettings=MERGE_SETTING_FIELDS.some(f=>data[bases.settings+f]!=null);
    if(days.length||months.length||hasSettings)plan.push({emp,bases,days,months});
  }
  return plan;
}
function applyMerge(backup,opts){
  const data=backup.data;
  const plan=planMerge(backup);
  /* V6.3.2: na junção AUTOMÁTICA, chave alterada neste aparelho e
     ainda não enviada (pendência) nunca é sobrescrita pela cópia
     da nuvem — o dado local mais novo vence e sobe em seguida.
     Vale também pra exclusão local: a chave excluída está na
     pendência, então a nuvem não ressuscita o dia. A junção
     manual confirmada segue como sempre (a cópia do arquivo vale). */
  const protect=(opts&&opts.protectDirty)?driveDirtyKeys():new Set();
  let created=0,totalDays=0;
  for(const item of plan){
    let target=employees.find(e=>mergeNormName(e.name)===mergeNormName(item.emp.name));
    if(!target){
      target={id:"f"+Date.now().toString(36)+"m"+created,name:item.emp.name,color:EMPLOYEE_COLORS[employees.length%EMPLOYEE_COLORS.length]};
      employees.push(target);
      created++;
    }
    const tb=employeeBases(target);
    item.days.forEach(k=>{const tk=tb.days+k.slice(item.bases.days.length);if(!protect.has(tk))localStorage.setItem(tk,String(data[k]));});
    item.months.forEach(k=>{const tk=tb.months+k.slice(item.bases.months.length);if(!protect.has(tk))localStorage.setItem(tk,String(data[k]));});
    MERGE_SETTING_FIELDS.forEach(f=>{
      const v=data[item.bases.settings+f];
      if(v!=null&&!protect.has(tb.settings+f))localStorage.setItem(tb.settings+f,String(v));
    });
    totalDays+=item.days.length;
  }
  if(created)saveEmployees();
  return {totalDays,created};
}
function importMergeFile(file){
  const reader=new FileReader();
  reader.onload=()=>{
    try{
      const backup=JSON.parse(String(reader.result||""));
      const plan=planMerge(backup);
      if(!plan.length){alert(t("mergeNoData"));return;}
      const when=backup.exportedAt?new Date(backup.exportedAt).toLocaleDateString(LOCALES[LANG]):t("unknownDate");
      const desc=plan.map(p=>{
        const found=employees.some(e=>mergeNormName(e.name)===mergeNormName(p.emp.name));
        return t("mergeLine",{name:p.emp.name,days:p.days.length,tag:found?"":t("mergeNewTag")});
      }).join("\n");
      if(!confirm(t("mergeConfirm",{when,desc})))return;
      const res=applyMerge(backup);
      $("backupStatus").textContent=t("mergeDone",{days:res.totalDays});
      setTimeout(()=>location.reload(),600);
    }catch(e){
      alert(t("invalidBackup"));
    }
  };
  reader.readAsText(file);
}
// ---------- Nuvem: backup no Google Drive (V6.0) ----------
// Uma ponte em Apps Script, na conta Google do próprio usuário,
// guarda UM arquivo de backup no Drive dele. O app fala com a
// ponte por fetch: GET ?key=&action=read devolve {ok, exists,
// updatedAt, data}; POST ?key=&action=write (corpo = o JSON do
// backup, como texto puro, pra não disparar preflight de CORS)
// devolve {ok, updatedAt}. Link e chave ficam salvos só neste
// aparelho (chaves msj-drive*, fora de qualquer backup).
function driveConfig(){
  return {
    url:String(localStorage.getItem("msj-driveUrl")||"").trim(),
    key:String(localStorage.getItem("msj-driveKey")||"").trim()
  };
}
function driveApiUrl(action){
  const c=driveConfig();
  const sep=c.url.includes("?")?"&":"?";
  return c.url+sep+"key="+encodeURIComponent(c.key)+"&action="+action;
}
function driveSetStatus(msg){
  const el=$("driveStatus");
  if(el)el.textContent=msg;
}
function driveFmtWhen(ts){
  const n=Number(ts||0);
  return n>0?new Date(n).toLocaleString(LOCALES[LANG]):t("driveNever");
}
function driveRenderSync(){
  const el=$("driveSync");
  if(el)el.textContent=t("driveSyncLine",{
    up:driveFmtWhen(localStorage.getItem("msj-driveLastUp")),
    down:driveFmtWhen(localStorage.getItem("msj-driveLastDown"))
  });
  renderSyncStatus();
}
/* V6.3.2: indicador visível no topo, em todas as telas — o dono
   vê sem abrir Ajustes se está sincronizado ou pendente. Sem
   nuvem configurada, some (sem poluição visual). */
function renderSyncStatus(){
  let el=$("syncStatus");
  if(!el&&document.querySelector){
    const host=document.querySelector("header.top")||document.querySelector("main");
    if(!host)return;
    el=document.createElement("p");el.id="syncStatus";el.className="syncStatus";
    host.appendChild(el);
  }
  if(!el)return;
  if(!autoSyncConfigured()){el.textContent="";el.classList.add("hidden");return;}
  el.classList.remove("hidden");
  if(typeof autoSyncRunning!=="undefined"&&autoSyncRunning)el.textContent=t("syncBusy");
  else if(driveIsDirty())el.textContent=t("syncPending");
  else{
    const up=Number(localStorage.getItem("msj-driveLastUp")||0);
    const down=Number(localStorage.getItem("msj-driveLastDown")||0);
    const last=Math.max(up,down);
    el.textContent=t("syncOk",{when:last>0?" · "+new Date(last).toLocaleTimeString(LOCALES[LANG],{hour:"2-digit",minute:"2-digit"}):""});
  }
}
function driveSaveConfig(){
  localStorage.setItem("msj-driveUrl",String($("driveUrl").value||"").trim());
  localStorage.setItem("msj-driveKey",String($("driveKey").value||"").trim());
  driveSetStatus(t("driveSaved"));
  autoSyncOnOpen();
}
/* V6.7.15: quadradinhos copiar/colar ao lado de CADA campo da nuvem
   (link e chave separados; o botão gigante Copiar acesso saiu).
   Copiar a chave não desmascara: continua type=password, nunca é
   logada nem mostrada; o aviso deixa claro que inclui a chave
   secreta (senha). Colar aceita também o texto antigo
   "Link do script: ... / Chave secreta: ..." e pega só a parte
   daquele campo. Sem permissão de área de transferência, cai para
   seleção manual na própria janelinha. */
function driveFieldStatus(msg){const st=$("driveCopyStatus");if(st)st.textContent=msg;}
function driveFieldCopy(fieldId,label,isKey){
  const el=$(fieldId);
  const saved=localStorage.getItem(isKey?"msj-driveKey":"msj-driveUrl")||"";
  const value=String((el&&el.value)||saved).trim();
  if(!value){driveFieldStatus("A janelinha do "+label+" está vazia: cole primeiro e toque em Salvar link e chave. Nada foi copiado.");return;}
  const done=()=>driveFieldStatus(isKey
    ?"✔ Chave copiada. Aviso: a cópia inclui a chave secreta — trate como senha. Cole só na Central ou no seu próprio aparelho, nunca em grupos ou com outras pessoas."
    :"✔ Link copiado. Agora cole na janelinha do link do outro app.");
  const fallback=()=>{
    const ta=document.createElement("textarea");
    ta.value=value;ta.style.position="fixed";ta.style.opacity="0";
    document.body.appendChild(ta);ta.select();
    try{document.execCommand("copy");done();}
    catch(e){if(el){el.focus();el.select();}driveFieldStatus("Não consegui copiar automaticamente. A janelinha ficou selecionada: toque e segure nela e escolha Copiar, sem mostrar pra ninguém.");}
    ta.remove();
  };
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(value).then(done,fallback);
  else fallback();
}
function driveFieldPaste(fieldId,label,isKey){
  const el=$(fieldId);if(!el)return;
  const manual=()=>{el.focus();el.select();driveFieldStatus("O aparelho não deixou colar automaticamente. Toque e segure na janelinha do "+label+" e escolha Colar.");};
  const apply=(raw)=>{
    let value=String(raw||"").trim();
    const m=value.match(isKey?/Chave secreta:\s*(\S+)/:/Link do script:\s*(\S+)/);
    if(m)value=m[1];
    if(!value){driveFieldStatus("Não havia nada copiado para colar no "+label+". Copie primeiro no outro app.");return;}
    el.value=value;
    el.dispatchEvent(new Event("input",{bubbles:true}));
    el.dispatchEvent(new Event("change",{bubbles:true}));
    driveFieldStatus(isKey
      ?"✔ Chave colada (continua escondida com pontinhos). Toque em Salvar link e chave para guardar."
      :"✔ Link colado. Toque em Salvar link e chave para guardar.");
  };
  if(navigator.clipboard&&navigator.clipboard.readText)navigator.clipboard.readText().then(apply,manual);
  else manual();
}
// Salro Link: texto de conexão que o dono cola no assistente dele (Muse),
// pra ele ler e lançar neste app pela mesma ponte da nuvem.
function linkPromptText(url,key){
  const owner=employees.find(e=>e.id===localStorage.getItem(DEVICE_OWNER_KEY))||activeEmployee;
  const keyDesc=e=>e.id==="principal"
    ? "chaves msj- sem prefixo de funcionário (dias msj-v4-2-days-AAAA-MM-DD, meses msj-v4-3-months-AAAA-MM, configurações msj-*)"
    : "chaves com o prefixo msj-func-"+e.id+"- (dias, meses e configurações)";
  return [
    "Você agora está conectado ao meu app Salro Salário (padrão Salro Link). Meus dados ficam numa ponte na nuvem, no meu próprio Google Drive:",
    "- Link da ponte: "+url,
    "- Chave: "+key,
    "",
    "DONO DESTE APARELHO: "+owner.name+" — "+keyDesc(owner)+". Os pedidos são sobre essa pessoa, salvo menção explícita a outra.",
    "Funcionários cadastrados neste app: "+employees.map(e=>e.name+" ("+keyDesc(e)+")").join("; ")+".",
    "",
    "COMO LER: faça GET em \""+url+"?action=read&key="+key+"\". A resposta é um JSON com o envelope {app, version, exportedAt, data} — é dentro de data que ficam os registros. Os dados são um despejo das chaves internas do app (prefixo msj-); os meses fechados ficam nas chaves msj-v4-3-months-AAAA-MM e os dias nas chaves msj-v4-2-days-AAAA-MM-DD.",
    "COMO ESCREVER: primeiro leia o estado atual; aplique a alteração sobre ele; depois faça POST em \""+url+"?action=write&key="+key+"\" com o envelope COMPLETO atualizado (corpo JSON, content-type text/plain). Nunca envie um envelope parcial — a escrita substitui o arquivo inteiro. Confirme a escrita com um novo GET e compare o que voltou.",
    "",
    "REGRAS DE SEGURANÇA (obrigatórias):",
    "1. Nunca sobrescreva um backup com MENOS registros do que o que você leu, sem me avisar antes.",
    "2. Ao juntar dados, una pelos IDs dos registros — nunca apague um registro que você não criou.",
    "3. Nunca mostre a minha chave em respostas, arquivos ou registros; ela é uma senha.",
    "4. Valores e datas devem ser fiéis à fonte (foto, holerite, recibo) — o que não der para ler com segurança fica em branco, nunca inventado.",
    "5. Valores em ienes (¥) e em reais (R$) sempre separados; se converter, diga a taxa usada.",
    "6. Antes de escrever, confirme de qual funcionário são os dados. Nunca altere dias, meses ou configurações de outro funcionário sem pedido explícito.",
    "",
    "Para confirmar que entendeu: leia a ponte agora e me diga quantos registros encontrou, de que período eles são e quem é o dono deste aparelho."
  ].join("\n");
}
function linkCopyText(){
  const st=$("linkStatus");
  const c=driveConfig();
  if(!c.url||!c.key){ if(st)st.textContent=t("linkNeed"); return; }
  const text=linkPromptText(c.url,c.key);
  const done=()=>{ if(st)st.textContent=t("linkCopied"); };
  const fallback=()=>{
    const ta=document.createElement("textarea");
    ta.value=text; ta.style.position="fixed"; ta.style.opacity="0";
    document.body.appendChild(ta); ta.select();
    try{ document.execCommand("copy"); done(); }
    catch(e){ if(st)st.textContent=t("linkCopyFail"); }
    ta.remove();
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done,fallback);
  }else fallback();
}
async function driveFetchJson(url,options){
  let res;
  try{
    res=await fetch(url,options);
  }catch(e){
    throw new Error("network");
  }
  let body=null;
  try{body=await res.json();}catch(e){body=null;}
  if(!body||body.ok!==true){
    if(body&&body.error==="unauthorized")throw new Error("unauthorized");
    throw new Error("network");
  }
  return body;
}
function driveErrorStatus(e){
  driveSetStatus(e&&e.message==="unauthorized"?t("driveUnauthorized"):t("driveNetError"));
}
async function driveReadRemote(){
  return driveFetchJson(driveApiUrl("read"),{method:"GET"});
}
async function driveUpload(){
  const c=driveConfig();
  if(!c.url||!c.key){driveSetStatus(t("driveNeedConfig"));return;}
  driveSetStatus(t("driveSending"));
  // Como no exportar: a data do último backup é marcada ANTES de
  // montar o backup, pra ela viajar dentro do próprio arquivo.
  localStorage.setItem("msj-lastBackupAt",String(Date.now()));
  const backup=collectBackup();
  // Trava de segurança (V6.1.4, padrão do ecossistema Salro): antes
  // de sobrescrever, lê a nuvem e compara o nº de dias. Se a nuvem
  // tiver MAIS dias que este aparelho, pede confirmação — backup
  // maior nunca é substituído por um menor em silêncio. Se a leitura
  // falhar ou não houver backup válido lá, segue o fluxo sem travar.
  const localDays=countBackupDays(backup.data);
  try{
    const remote=await driveReadRemote();
    const remoteBackup=(remote&&remote.exists&&remote.data&&typeof remote.data==="object"&&remote.data.app==="meu-salario-japao"&&remote.data.data&&typeof remote.data.data==="object")?remote.data:null;
    if(remoteBackup){
      const remoteDays=countBackupDays(remoteBackup.data);
      if(remoteDays>localDays&&!confirm(t("driveOverwriteWarn",{remote:remoteDays,local:localDays}))){
        driveSetStatus("");
        return;
      }
    }
  }catch(e){/* leitura da nuvem falhou: não trava o envio */}
  try{
    const r=await driveFetchJson(driveApiUrl("write"),{
      method:"POST",
      headers:{"Content-Type":"text/plain;charset=utf-8"},
      body:JSON.stringify(backup)
    });
    localStorage.setItem("msj-driveLastUp",String(Date.now()));
    if(r.updatedAt)localStorage.setItem("msj-driveRemoteAt",String(r.updatedAt));
    clearDriveDirty();
    driveSetStatus(t("driveUpDone",{days:countBackupDays(backup.data)}));
    driveRenderSync();
    renderBackupReminder();
    driveHideNotice();
  }catch(e){
    driveErrorStatus(e);
  }
}
async function driveDownload(){
  const c=driveConfig();
  if(!c.url||!c.key){driveSetStatus(t("driveNeedConfig"));return;}
  driveSetStatus(t("driveReading"));
  let r;
  try{
    r=await driveReadRemote();
  }catch(e){
    driveErrorStatus(e);
    return;
  }
  if(!r.exists||!r.data){driveSetStatus(t("driveNoRemote"));return;}
  const backup=r.data;
  if(!backup||typeof backup!=="object"||backup.app!=="meu-salario-japao"||!backup.data||typeof backup.data!=="object"){
    driveSetStatus(t("driveBadData"));
    return;
  }
  // Mesmo fluxo do "juntar backup de outro celular": mostra o
  // resumo, pede confirmação e incorpora SEM apagar nada local.
  let plan;
  try{
    plan=planMerge(backup);
  }catch(e){
    driveSetStatus(t("driveBadData"));
    return;
  }
  if(!plan.length){alert(t("mergeNoData"));driveSetStatus("");return;}
  const when=backup.exportedAt?new Date(backup.exportedAt).toLocaleDateString(LOCALES[LANG]):t("unknownDate");
  const desc=plan.map(p=>{
    const found=employees.some(e=>mergeNormName(e.name)===mergeNormName(p.emp.name));
    return t("mergeLine",{name:p.emp.name,days:p.days.length,tag:found?"":t("mergeNewTag")});
  }).join("\n");
  if(!confirm(t("mergeConfirm",{when,desc}))){driveSetStatus("");return;}
  const res=applyMerge(backup);
  localStorage.setItem("msj-driveLastDown",String(Date.now()));
  if(r.updatedAt)localStorage.setItem("msj-driveRemoteAt",String(r.updatedAt));
  driveSetStatus(t("mergeDone",{days:res.totalDays}));
  setTimeout(()=>location.reload(),600);
}
function driveShowNotice(iso){
  const box=$("driveNotice"),txt=$("driveNoticeText");
  if(!box||!txt)return;
  const d=iso?new Date(iso):null;
  txt.textContent=t("driveNewer",{date:d&&!isNaN(d)?d.toLocaleString(LOCALES[LANG]):String(iso||"")});
  box.classList.remove("hidden");
}
function driveHideNotice(){
  const box=$("driveNotice");
  if(box)box.classList.add("hidden");
}
async function driveCheckOnOpen(){
  const c=driveConfig();
  if(!c.url||!c.key)return;
  let r;
  try{
    r=await driveReadRemote();
  }catch(e){
    return; // silencioso: abrir o app nunca mostra erro da nuvem
  }
  if(!r.exists||!r.updatedAt)return;
  const known=String(localStorage.getItem("msj-driveRemoteAt")||"");
  if(String(r.updatedAt)!==known)driveShowNotice(r.updatedAt);
}
// ---------- Sincronização automática (V6.1.6; V6.3.2: pendência persistente, volta ao app, merge protegido, indicador) ----------
// Mesmo desenho aprovado no Recibos v1.23, adaptado ao modelo
// deste app: aqui o "registro" é a chave msj-* do localStorage e
// a junção é a do próprio app (applyMerge — por funcionário, pelo
// nome, remapeando os prefixos entre aparelhos). Desenho:
// - ABERTURA: baixa a nuvem e junta em silêncio; se algo entrou,
//   recarrega uma vez (o mesmo desfecho do "baixar da nuvem e
//   juntar" manual). A junção é idempotente — juntar de novo o
//   mesmo backup não muda nada — então não há laço de recargas.
//   Falha de rede não mostra erro nem trava o app.
// - MUDANÇA LOCAL: toda gravação de chave de dado agenda uma
//   subida com espera de 4s (agrupa lançamentos seguidos). Ao
//   esconder o app (visibilitychange), a subida pendente é já.
// - SUBIDA SEGURA: antes de postar, relê a nuvem. Se ela está
//   EXATAMENTE como este aparelho viu por último (updatedAt igual
//   ao guardado), posta o estado local como está — é assim que
//   EXCLUSÕES se propagam. Se a nuvem mudou (outro aparelho subiu
//   algo), junta primeiro e posta o resultado juntado — nunca um
//   backup menor por cima de um maior, a regra de sempre.
// - Os botões manuais da nuvem (enviar / baixar e juntar) seguem
//   intocados, com as confirmações de sempre.
let autoSyncReady=false;        // true depois do sync de abertura
let autoSyncApplyingRemote=false; // true enquanto aplica a nuvem
let autoSyncRunning=false;
let autoSyncTimer=null;
let autoSyncLastPullAt=0;       // V6.3.2: throttle da volta ao app
let autoSyncRetryTimer=null;
let autoSyncRetryCount=0;
/* V6.3.2 — pendência persistente (mesma rede de segurança do
   Recibos v1.25, que faltava aqui): toda gravação local marca
   msj-driveDirty + as chaves alteradas. Se a subida agendada
   morrer (iOS suspende, rede cai, app fechado antes dos 4s), a
   marca fica: abertura/volta tentam de novo e a junção da nuvem
   protege essas chaves de sobrescrita. */
function driveDirtyKeys(){
  try{const a=JSON.parse(localStorage.getItem("msj-driveDirtyKeys")||"[]");return new Set(Array.isArray(a)?a:[]);}
  catch(e){return new Set();}
}
function driveIsDirty(){try{return !!localStorage.getItem("msj-driveDirty");}catch(e){return false;}}
function markDriveDirty(key){
  try{
    localStorage.setItem("msj-driveDirty","1");
    if(key){const set=driveDirtyKeys();set.add(key);localStorage.setItem("msj-driveDirtyKeys",JSON.stringify([...set]));}
  }catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  renderSyncStatus();
}
function clearDriveDirty(){
  try{localStorage.removeItem("msj-driveDirty");localStorage.removeItem("msj-driveDirtyKeys");}catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  renderSyncStatus();
}
function scheduleAutoSyncRetry(){
  if(autoSyncRetryTimer||autoSyncRetryCount>=5)return;
  autoSyncRetryTimer=setTimeout(()=>{autoSyncRetryTimer=null;
    if(driveIsDirty()&&autoSyncReady&&autoSyncConfigured())autoSyncPush();},20000);
}
// Chaves que NÃO disparam subida: as deste aparelho (nuvem, dono,
// funcionário ativo, idioma), a tela atual, o tema e a marca do
// backup manual — nenhuma delas é dado de salário.
const AUTOSYNC_IGNORE=new Set([...DEVICE_KEYS,SCREEN_KEY,"msj-theme","msj-lastBackupAt"]);
function autoSyncConfigured(){
  const c=driveConfig();
  return !!(c.url&&c.key);
}
function autoSyncValidBackup(b){
  return !!(b&&typeof b==="object"&&b.app==="meu-salario-japao"&&b.data&&typeof b.data==="object");
}
/* Retrato barato do estado local (só pras chaves que viajam no
   backup): serve pra saber se a junção mudou alguma coisa. */
function backupDigest(){
  const data=collectBackup().data;
  return Object.keys(data).sort().map(k=>k+"\u0001"+data[k]).join("\u0002");
}
/* Aplica um backup vindo da nuvem sem disparar nova subida.
   Devolve true se o estado local mudou. */
function autoSyncApply(backup){
  const before=backupDigest();
  autoSyncApplyingRemote=true;
  try{ applyMerge(backup,{protectDirty:true}); }finally{ autoSyncApplyingRemote=false; }
  return backupDigest()!==before;
}
/* Baixa e junta. Resolve true se algo entrou/atualizou. Silencioso. */
async function autoSyncPull(){
  if(!autoSyncConfigured())return false;
  autoSyncLastPullAt=Date.now();
  try{
    const r=await driveReadRemote();
    if(!r.exists||!r.data||!autoSyncValidBackup(r.data))return false;
    const changed=autoSyncApply(r.data);
    localStorage.setItem("msj-driveLastDown",String(Date.now()));
    if(r.updatedAt)localStorage.setItem("msj-driveRemoteAt",String(r.updatedAt));
    driveRenderSync();
    driveHideNotice();
    return changed;
  }catch(e){ return false; }
}
/* Sobe o estado atual, com a leitura de conferência antes. */
async function autoSyncPush(){
  if(!autoSyncConfigured()||autoSyncRunning)return false;
  autoSyncRunning=true;renderSyncStatus();
  try{
    const r=await driveReadRemote();
    const known=String(localStorage.getItem("msj-driveRemoteAt")||"");
    const cloudSame=!!(r&&r.exists&&r.updatedAt&&String(r.updatedAt)===known);
    if(r&&r.exists&&!cloudSame&&autoSyncValidBackup(r.data)){
      // A nuvem andou (outro aparelho): junta antes de subir.
      autoSyncApply(r.data);
    }
    const sentDigest=backupDigest();
    const w=await driveFetchJson(driveApiUrl("write"),{
      method:"POST",
      headers:{"Content-Type":"text/plain;charset=utf-8"},
      body:JSON.stringify(collectBackup())
    });
    localStorage.setItem("msj-driveLastUp",String(Date.now()));
    if(w&&w.updatedAt)localStorage.setItem("msj-driveRemoteAt",String(w.updatedAt));
    autoSyncRetryCount=0;
    /* Quita a pendência só se o que subiu é o estado atual; se
       algo mudou DURANTE a subida, agenda outra em seguida. */
    if(backupDigest()===sentDigest)clearDriveDirty();else scheduleAutoSync();
    driveRenderSync();
    driveHideNotice();
    return true;
  }catch(e){
    autoSyncRetryCount++;scheduleAutoSyncRetry();
    return false;
  }finally{
    autoSyncRunning=false;renderSyncStatus();
  }
}
function scheduleAutoSync(){
  if(!autoSyncReady||autoSyncApplyingRemote||!autoSyncConfigured())return;
  if(autoSyncTimer)clearTimeout(autoSyncTimer);
  autoSyncTimer=setTimeout(()=>{autoSyncTimer=null;autoSyncPush();},4000);
}
/* Sobe já, se houver subida agendada (app indo pro fundo). */
function flushAutoSync(){
  if(autoSyncTimer){clearTimeout(autoSyncTimer);autoSyncTimer=null;autoSyncPush();return;}
  /* V6.3.2: pendência sem timer (gravação antes do sync de
     abertura terminar) também sobe ao esconder o app. */
  if(autoSyncReady&&driveIsDirty()&&autoSyncConfigured())autoSyncPush();
}
/* Abertura do app (e logo após salvar link+chave): baixa e junta,
   e só então libera as subidas automáticas. Se a junção trouxe
   algo novo, recarrega uma vez pra todas as telas e campos
   nascerem já com os dados juntados. */
async function autoSyncOnOpen(){
  if(!autoSyncConfigured()){autoSyncReady=true;renderSyncStatus();return false;}
  const changed=await autoSyncPull();
  autoSyncReady=true;
  renderSyncStatus();
  if(changed){ try{ location.reload(); }catch(e){/* navegação opcional falhou: a tela atual continua válida */} return changed; }
  /* V6.3.2: abertura também EMPURRA o que só existe neste
     aparelho (pendência de subida interrompida). */
  if(driveIsDirty())scheduleAutoSync();
  return changed;
}
/* V6.3.2: voltar ao app também sincroniza (antes só a abertura
   fria puxava). Pendência tem prioridade (o push relê e junta a
   nuvem antes de postar); sem pendência, puxa no máximo 1×/min.
   Se algo novo entrou, recarrega uma vez — mesmo desfecho da
   abertura, pra todas as telas nascerem com o dado juntado. */
async function autoSyncOnReturn(){
  if(!autoSyncReady||autoSyncApplyingRemote||!autoSyncConfigured())return;
  if(driveIsDirty()){scheduleAutoSync();return;}
  if(autoSyncRunning)return;
  if(Date.now()-autoSyncLastPullAt<60000)return;
  const changed=await autoSyncPull();
  if(changed){ try{ location.reload(); }catch(e){/* navegação opcional falhou: a tela atual continua válida */} }
}
/* Gancho único de gravação: TODOS os dados do app moram no
   localStorage (dias, meses e configurações passam por setItem/
   removeItem), então embrulhar o Storage é o equivalente ao
   saveItems único do Recibos — cobre ponto eletrônico, editor de
   dia, configurações e snapshots sem caçar cada ponto de escrita.
   A agenda em si é protegida (sem ponte, antes do sync de
   abertura ou enquanto aplica a nuvem, não faz nada) e qualquer
   erro aqui dentro nunca pode quebrar a gravação de verdade. */
(function hookAutoSyncStorage(){
  const proto=typeof Storage!=="undefined"?Storage.prototype:null;
  if(!proto||!proto.setItem||!proto.removeItem)return;
  const origSet=proto.setItem,origRemove=proto.removeItem;
  const touch=k=>{
    if(typeof k!=="string"||!k.startsWith(BACKUP_PREFIX)||AUTOSYNC_IGNORE.has(k))return;
    if(autoSyncApplyingRemote)return;
    markDriveDirty(k);
    scheduleAutoSync();
  };
  proto.setItem=function(k,v){
    const old=typeof k==="string"?this.getItem(k):null;
    const r=origSet.call(this,k,v);
    try{ if(old!==String(v))touch(k); }catch(e){/* erro opcional ignorado de propósito: o fluxo principal segue */}
    return r;
  };
  proto.removeItem=function(k){
    const old=typeof k==="string"?this.getItem(k):null;
    const r=origRemove.call(this,k);
    try{ if(old!==null)touch(k); }catch(e){/* erro opcional ignorado de propósito: o fluxo principal segue */}
    return r;
  };
})();
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden")flushAutoSync();
  else autoSyncOnReturn();
});
window.addEventListener("focus",autoSyncOnReturn);
function keyFor(y,m,d){return `${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`}
function parseKey(key){const [y,m,d]=key.split("-").map(Number);return {y,m:m-1,d}}

function nightOverlap(a,b){
  if(a==null||b==null)return 0;
  const parts=b>=a?[[a,b]]:[[a,1440],[0,b]];
  let n=0;
  for(const [x,y] of parts){
    n+=Math.max(0,Math.min(y,300)-Math.max(x,0));
    n+=Math.max(0,Math.min(y,1440)-Math.max(x,1320));
  }
  return n;
}
function dayBreaks(data){
  // Formato novo: data.breaks = [{out,in}, ...]. Formato antigo (um almoço
  // só, lunchOut/lunchIn) continua valendo para os dias já salvos.
  if(Array.isArray(data.breaks)&&data.breaks.length)return data.breaks;
  if(data.lunchOut||data.lunchIn)return [{out:data.lunchOut||"",in:data.lunchIn||""}];
  return [];
}
// ---------- V6.7.4: jornada normal, folga e faixa acima de 60h ----------
// Conferência com o holerite de dezembro/2026: a jornada normal dele é
// 7h45/dia (não 8h), a folga trabalhada (sábado, folga programada) paga
// +25% (não +35% — +35% é só feriado legal) e as horas extras + folga
// acima de 60h no mês ganham mais +25% da taxa (faixa 60時間超).
// Jornada normal por funcionário: campo em Ajustes; sem campo, sai do
// horário padrão já salvo (entrada − saída − intervalos); sem horário
// padrão, 8h (lei). Nenhum dia lançado é apagado ou reescrito: a
// classificação é calculada na leitura, o registro fica como está.
function factoryCalFor(prefix){
  try{const c=JSON.parse(localStorage.getItem(prefix+"factoryCal")||"null");
    if(c&&Array.isArray(c.pattern))return {pattern:c.pattern,months:c.months||{},planned:c.planned||[]};}catch(e){/* dado guardado inválido: segue com o padrão seguro */}
  return {pattern:["off","work","work","work","work","work","off"],months:{},planned:[]};
}
function factoryTypeFor(key,prefix){
  const {y,m,d}=parseKey(key), c=factoryCalFor(prefix);
  const ex=(c.months[key.slice(0,7)]||{})[d];
  if(ex)return ex;
  if(jpHoliday(y,m,d))return "holiday";
  return c.pattern[new Date(y,m,d).getDay()]||"work";
}
function normalDayMinutesFor(prefix){
  try{
    const n=parseInt(localStorage.getItem(prefix+"normalDayMinutes"),10);
    if(n>=60&&n<=720)return n;
    const si=timeMinutes(localStorage.getItem(prefix+"stdIn")||"");
    const so=timeMinutes(localStorage.getItem(prefix+"stdOut")||"");
    if(si!=null&&so!=null){
      let worked=duration(si,so);
      const breaks=JSON.parse(localStorage.getItem(prefix+"stdBreaks")||"[]");
      if(Array.isArray(breaks))for(const b of breaks){
        const bo=timeMinutes(b.out), bi=timeMinutes(b.in);
        if(bo!=null&&bi!=null)worked-=duration(bo,bi);
      }
      if(worked>=60&&worked<=720)return worked;
    }
  }catch(e){/* armazenamento indisponível: segue com o padrão da lei */}
  return 480;
}
function ot60Hours(overtime,offHours){return Math.max(0,(overtime||0)+(offHours||0)-60)}
function ot60Pay(rate,overtime,offHours){return rate*0.25*ot60Hours(overtime,offHours)}
function calcDayFor(key,data,bases){
  const prefix=bases?bases.settings:SETTINGS_PREFIX;
  let d=data;
  if(data&&key){
    // Só classifica sozinho quem já tem calendário da fábrica salvo:
    // usuário novo, sem calendário, não ganha folga automática.
    let calSaved=false;
    try{calSaved=localStorage.getItem(prefix+"factoryCal")!=null}catch(e){calSaved=false}
    if(calSaved){
      const ft=factoryTypeFor(key,prefix);
      if(typeof data.off!=="number"&&ft!=="work")d={...data,off:25};
      else if(data.off===35&&ft==="off")d={...data,off:25};
    }
  }
  return calcDay(d,normalDayMinutesFor(prefix));
}
function calcDay(data,normalMinutes){
  const start=timeMinutes(data.in), out=timeMinutes(data.out);
  if(start==null||out==null)return {hours:0,worked:0,break:0,normal:0,overtime:0,night:0,nightDay:false,off:0,offRate:null};
  const total=duration(start,out);
  const end=start+total; // pode passar de 1440 (turno que vira a noite)
  let breakM=0;
  let nightM=nightOverlap(start,out);
  for(const b of dayBreaks(data)){
    const bOut=timeMinutes(b.out), bIn=timeMinutes(b.in);
    if(bOut==null||bIn==null)continue;
    // V5.5.1: só desconta a parte do intervalo que cai DENTRO do
    // horário do dia. Intervalo que começa depois da saída (ex.:
    // intervalos de hora extra do padrão, num dia sem hora extra)
    // não desconta nada; o que passa da saída desconta só até ela.
    const bStart=start+duration(start,bOut);
    const bEnd=bStart+duration(bOut,bIn);
    const segStart=Math.max(bStart,start), segEnd=Math.min(bEnd,end);
    if(segEnd<=segStart)continue;
    breakM+=segEnd-segStart;
    nightM-=nightOverlap(segStart%1440,segEnd%1440);
  }
  const worked=Math.max(0,total-breakM);
  nightM=Math.max(0,nightM);
  // Folga trabalhada (V5.5): se o dia tem "off" (0, 25 ou 35), TODAS
  // as horas do dia são pagas com esse adicional — não há divisão
  // entre horas normais e extras. O adicional noturno continua
  // contado à parte (na lei, ele soma: folga +35% e noturno +25%).
  const offRate=(typeof data.off==="number"&&Number.isFinite(data.off))?data.off:null;
  if(offRate!=null&&worked>0){
    return {hours:worked/60,worked,break:breakM,normal:0,overtime:0,night:nightM/60,nightDay:nightM>0,off:worked/60,offRate};
  }
  const cap=(normalMinutes>=60&&normalMinutes<=720)?normalMinutes:480;
  return {hours:worked/60,worked,break:breakM,normal:Math.min(worked,cap)/60,overtime:Math.max(0,worked-cap)/60,night:nightM/60,nightDay:nightM>0,off:0,offRate:null};
}
function fmtHours(h){
  const total=Math.round(h*60);
  return `${Math.floor(total/60)}h ${String(total%60).padStart(2,"0")}m`;
}
function fmtHoursShort(h){
  const total=Math.round(h*60);
  const hours=Math.floor(total/60), mins=total%60;
  return mins ? `${hours}h ${mins}min` : `${hours}h`;
}
function monthLabel(){
  $("monthLabel").textContent=viewDate.toLocaleDateString(LOCALES[LANG],{month:"long",year:"numeric"});
  const mp=$("monthPeriod"); if(mp)mp.textContent=periodLabel(monthlyKey());
}
// Tipo do dia pro quadradinho colorido (V6.5): falta e yukiu são
// marcação explícita do usuário — nunca inferidos de dia sem registro.
function daySquareClass(key,data){
  if(data&&Number(data.absence||0)>0)return "sq-absence";
  if(data&&Number(data.yukiu||0)>0)return "sq-yukiu";
  const c=data?calcDayFor(key,data):null;
  if(c&&c.off>0&&c.worked)return "sq-offworked";
  if(c&&c.worked)return "sq-work";
  const ft=factoryType(key);
  if(ft==="off"||ft==="holiday")return "sq-off";
  return "sq-none";
}
function renderCalendar(){
  monthLabel();
  const grid=$("calendarGrid"); grid.innerHTML="";
  const y=viewDate.getFullYear(),m=viewDate.getMonth();
  const first=new Date(y,m,1).getDay();
  const count=new Date(y,m+1,0).getDate();
  const prevCount=new Date(y,m,0).getDate();
  const total=Math.ceil((first+count)/7)*7;
  for(let i=0;i<total;i++){
    let d=i-first+1, yy=y, mm=m, other=false;
    if(d<1){d=prevCount+d;mm=m-1;other=true;if(mm<0){mm=11;yy--}}
    else if(d>count){d=d-count;mm=m+1;other=true;if(mm>11){mm=0;yy++}}
    const key=keyFor(yy,mm,d), data=dayData(key);
    const b=document.createElement("button");
    const ft=factoryType(key);
    b.innerHTML=d+'<small class="daySym">'+factorySymbol(key,data)+'</small><i class="daySquare '+daySquareClass(key,data)+'"></i>';
    b.classList.add("fc-"+ft);
    if(data&&Number(data.absence||0)>0)b.classList.add("absenceDay");
    if(factoryPlanned().includes(key))b.classList.add("yukiuPlanDay");
    if(other)b.classList.add("other");
    const today=new Date();
    if(yy===today.getFullYear()&&mm===today.getMonth()&&d===today.getDate())b.classList.add("today");
    if(data)b.classList.add("hasData");
    else{const r=rawDay(key);if(r&&r.in)b.classList.add("hasData")}
    if(data&&Number(data.yukiu)>0)b.classList.add("yukiuDay");
    if(data&&typeof data.off==="number")b.classList.add("offDay");
    b.onclick=()=>openDay(key);
    grid.appendChild(b);
  }
  renderHistory();
  renderYukiu();
}
function addBreakRow(outVal="",inVal=""){
  const row=document.createElement("div");
  row.className="breakRow";
  const out=document.createElement("input");
  out.type="time";out.value=outVal;out.setAttribute("aria-label",t("ariaBreakStart"));
  const inn=document.createElement("input");
  inn.type="time";inn.value=inVal;inn.setAttribute("aria-label",t("ariaBreakEnd"));
  const del=document.createElement("button");
  del.type="button";del.className="smallBtn";del.textContent="✕";
  del.setAttribute("aria-label",t("ariaRemoveBreak"));
  del.onclick=()=>{row.remove();updateDaySummary()};
  out.addEventListener("input",updateDaySummary);
  inn.addEventListener("input",updateDaySummary);
  row.append(out,inn,del);
  $("breaksList").appendChild(row);
}
function collectBreaks(){
  const breaks=[];
  for(const row of $("breaksList").children){
    const inputs=row.querySelectorAll("input");
    if(inputs.length<2)continue;
    const out=inputs[0].value, inn=inputs[1].value;
    if(out||inn)breaks.push({out,in:inn});
  }
  return breaks;
}
function openDay(key){
  selectedKey=key;
  const {y,m,d}=parseKey(key);
  const data=dayData(key)||rawDay(key)||{};
  $("editorDate").textContent=new Date(y,m,d).toLocaleDateString(LOCALES[LANG],{weekday:"long",day:"2-digit",month:"2-digit",year:"numeric"});
  $("timeIn").value=data.in||"";
  $("timeOut").value=data.out||"";
  $("dayYukiu").value=String(Number(data.yukiu)||0);
  // V6.2: restaura o tipo do dia salvo aceitando número ou texto
  // numérico ("25") — o seletor mostra sempre o que está salvo.
  const offNum=Number(data.off);
  $("dayOff").value=(data.off!=null&&data.off!==""&&Number.isFinite(offNum))?String(offNum):"";
  const hy=$("dayHayade");
  if(hy)hy.value=data.hayade?"1":"";
  const ab=$("dayAbsence");
  if(ab)ab.value=Number(data.absence||0)>0?"1":"";
  $("breaksList").innerHTML="";
  const breaks=dayBreaks(data);
  if(breaks.length)breaks.forEach(b=>addBreakRow(b.out||"",b.in||""));
  else addBreakRow();
  $("dayNote").value=data.note||"";
  $("dayEditor").classList.remove("hidden");
  updatePlanBtn();
  updateDaySummary();
  $("dayEditor").scrollIntoView({behavior:"smooth",block:"nearest"});
}
// Valor estimado de um dia trabalhado, pelas configurações do
// funcionário ativo: normais + extras (×1,25) + folga trabalhada
// (com o adicional daquele dia) + adicional noturno.
function dayPay(c,rate){
  if(!c||!c.worked)return 0;
  const r=(typeof rate==="number")?rate:hourlyRate();
  let v=(c.normal||0)*r+(c.overtime||0)*r*1.25+(c.off||0)*r*(1+(c.offRate||0)/100)+(c.night||0)*r*(val("nightPercent")/100);
  if(c.nightDay)v+=val("nightFixed");
  return v;
}
function updateDaySummary(){
  const offSel=$("dayOff")?.value;
  const data={in:$("timeIn").value,out:$("timeOut").value,breaks:collectBreaks(),off:(offSel===""||offSel==null)?undefined:Number(offSel)};
  const c=calcDayFor(selectedKey,data);
  const yk=Number($("dayYukiu")?.value||0);
  const ykLabel=yk===0.5?t("halfDay"):t("fullDay");
  if(!c.worked&&yk){
    $("daySummary").textContent=t("editorYukiuSummary",{label:ykLabel});
    return;
  }
  if(!c.worked&&$("dayAbsence")?.value==="1"){
    $("daySummary").textContent=t("editorAbsenceSummary");
    return;
  }
  const br=c.break?t("sumBreak",{hours:fmtHours(c.break/60)}):"";
  const extra=c.overtime?t("sumOvertime",{hours:fmtHours(c.overtime)}):"";
  const offText=c.off?t("sumOff",{rate:c.offRate}):"";
  const night=c.night?t("sumNight",{hours:fmtHours(c.night)}):"";
  const nd=c.nightDay?t("sumNightDay"):"";
  const ykText=yk?t("sumYukiu",{label:ykLabel}):"";
  const dp=c.worked?dayPay(c,dayRateForMonth(periodKeyOf(selectedKey),{key:selectedKey,normal:c.normal})):0;
  const payText=dp>0?t("sumDayPay",{v:money(dp)}):"";
  const hyText=$("dayHayade")?.value==="1"?t("sumHayade"):"";
  $("daySummary").textContent=c.worked?`${t("sumWorked",{hours:fmtHours(c.hours)})}${br}${extra}${offText}${night}${nd}${ykText}${hyText}${payText}`:t("sumFillInOut");
}
function saveCurrentDay(){
  if(!selectedKey)return;
  const breaks=collectBreaks();
  // lunchOut/lunchIn espelham o primeiro intervalo, para versões antigas
  // do app continuarem lendo o dia de forma aproximada.
  const yukiu=Number($("dayYukiu")?.value||0);
  const data={in:$("timeIn").value,out:$("timeOut").value,breaks,lunchOut:breaks[0]?.out||"",lunchIn:breaks[0]?.in||"",note:$("dayNote").value.trim(),yukiu};
  const offSel=$("dayOff")?.value;
  if(offSel!==""&&offSel!=null)data.off=Number(offSel);
  if($("dayHayade")?.value==="1")data.hayade=1;
  if($("dayAbsence")?.value==="1")data.absence=1;
  if(!yukiu&&!data.absence&&(!data.in||!data.out)){alert(t("alertInOut"));return}
  const mk=periodKeyOf(selectedKey);
  pushUndo(mk,selectedKey);
  saveData(selectedKey,data);
  // V6.2: o resumo do mês se reescreve sozinho a cada dia salvo.
  refreshMonthEstimate(mk);
  renderCalendar();
  renderDashboard();
  renderHome();
  openDay(selectedKey);
}
// V6.2: copiar o dia anterior — preenche o editor com os horários do
// último dia lançado antes deste (o usuário confere e toca em Salvar).
function copyPreviousDay(){
  if(!selectedKey)return;
  const {y,m,d}=parseKey(selectedKey);
  for(let i=1;i<=62;i++){
    const dt=new Date(y,m,d-i);
    const k=`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}-${String(dt.getDate()).padStart(2,"0")}`;
    const data=dayData(k);
    if(!data||!data.in||!data.out)continue;
    $("timeIn").value=data.in||"";
    $("timeOut").value=data.out||"";
    $("dayYukiu").value=String(Number(data.yukiu)||0);
    const offNum=Number(data.off);
    $("dayOff").value=(data.off!=null&&data.off!==""&&Number.isFinite(offNum))?String(offNum):"";
    const hy=$("dayHayade");
    if(hy)hy.value=data.hayade?"1":"";
    const ab=$("dayAbsence");
    if(ab)ab.value=Number(data.absence||0)>0?"1":"";
    $("breaksList").innerHTML="";
    const breaks=dayBreaks(data);
    if(breaks.length)breaks.forEach(b=>addBreakRow(b.out||"",b.in||""));
    else addBreakRow();
    $("dayNote").value=data.note||"";
    updateDaySummary();
    return;
  }
  alert(t("copyPrevNone"));
}
function renderHistory(){
  // V6.6.1: histórico e totais somam o PERÍODO do ciclo (ex.: 16 nov –
  // 15 dez), não o mês do calendário. O calendário acima continua
  // sendo o mês do calendário, pra tocar e lançar cada dia.
  const h=$("history");h.innerHTML="";
  let total=0,normalTotal=0,overtimeTotal=0,nightTotal=0,nightDays=0,days=0,rows=0,yukiuMonth=0,offTotal=0,offWeighted=0,earnedTotal=0;
  const drate=dayRateForMonth(monthlyKey());
  const hp=$("historyPeriod"); if(hp)hp.textContent=periodLabel(monthlyKey());
  for(const key of periodDayKeys(monthlyKey())){
    const data=dayData(key);
    if(!data)continue;
    const c=calcDayFor(key,data);
    const yk=Number(data.yukiu)||0;
    const absent=Number(data.absence||0)>0;
    if(!c.worked&&!yk&&!absent)continue;
    yukiuMonth+=yk;
    if(c.worked){days++;total+=c.hours;normalTotal+=c.normal;overtimeTotal+=c.overtime;nightTotal+=c.night;if(c.nightDay)nightDays++;offTotal+=c.off;offWeighted+=c.off*(1+(c.offRate||0)/100);earnedTotal+=dayPay(c,drate);}
    rows++;
    const row=document.createElement("div");row.className="row";
    const date=document.createElement("div");date.textContent=key.slice(8,10)+"/"+key.slice(5,7);
    const times=document.createElement("div");
    const offBadge=typeof data.off==="number"?(data.off===0?t("histOffNormal"):t("histOffPct",{rate:data.off})):"";
    if(c.worked)times.textContent=`${data.in} → ${data.out}${offBadge}${data.hayade?t("histHayade"):""}${yk?t("histYukiu",{label:yk===0.5?t("halfDay"):t("fullDay")}):""}${data.note?" · "+data.note:""}`;
    else if(absent&&!yk)times.textContent=`${t("histAbsence")}${data.note?" · "+data.note:""}`;
    else times.textContent=`${t("histYukiuOnly",{label:yk===0.5?t("halfDay"):t("fullDay")})}${data.note?" · "+data.note:""}`;
    const hours=document.createElement("div");hours.className="hours";hours.textContent=c.worked?`${fmtHours(c.hours)} · ${money(dayPay(c,drate))}`:(absent&&!yk?"🚫":"🏖️");
    row.append(date,times,hours);row.onclick=()=>openDay(key);row.style.cursor="pointer";h.appendChild(row);
  }
  if(!rows)h.innerHTML=`<div class="empty">${t("histEmpty")}</div>`;
  $("monthTotals").textContent=t("totalsLine",{days,hours:fmtHours(total),normal:fmtHours(normalTotal),overtime:fmtHours(overtimeTotal),off:offTotal?t("totalsOff",{hours:fmtHours(offTotal)}):"",night:fmtHours(nightTotal),nightDays,yukiu:yukiuMonth?t("totalsYukiu",{days:fmtDays(yukiuMonth)}):""});
  earnedTotal+=ot60Pay(drate,overtimeTotal,offTotal);
  if(earnedTotal>0)$("monthTotals").textContent+=t("totalsEarned",{v:money(earnedTotal)});
  $("normalHours").value=normalTotal.toFixed(2);
  $("overtimeHours").value=fmtHoursShort(overtimeTotal);
  $("nightHours").value=nightTotal.toFixed(2);
  $("nightDays").value=String(nightDays);
  // Folga: o campo da calculadora guarda as horas já convertidas
  // pelo adicional de cada dia, divididas pelo adicional configurado
  // — assim o valor final sai exato mesmo com taxas diferentes.
  $("offHours").value=offWeighted>0?(offWeighted/(1+val("offPercent")/100)).toFixed(2):"0";
  calculate();
}

function hourlyRate(){
  return mode==="monthly" ? val("monthlySalary")/Math.max(1,val("baseHours")) : val("hourlyRate");
}
// ---------- V6.1.5: total do dia no modo mensal sem salário preenchido ----------
// Com o salário mensal preenchido, vale a hourlyRate() de sempre e
// nada muda. Com o campo vazio, a taxa saía 0 e todo dia cadastrado
// valia ¥0. Agora o salário-base vem da leitura do holerite daquele
// mês (snapshot salvo) ou, se aquele mês não tiver, do mês mais
// recente com leitura do mesmo funcionário — e a taxa sai das horas
// normais lançadas naquele mês. Sem nenhuma fonte, continua ¥0:
// sem fonte não se inventa valor.
function snapshotBaseSalary(key){
  const snap=monthlySnapshot(key);
  if(!snap||!snap.raiox)return 0;
  const line=(snap.raiox.earnings||[]).find(l=>l.term==="basePay");
  return line?Number(line.amount)||0:0;
}
function monthBaseSalary(monthKeyStr){
  const own=snapshotBaseSalary(monthKeyStr);
  if(own>0)return own;
  const prefix=ACTIVE_BASES.months+"-";
  const keys=[];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&k.indexOf(prefix)===0)keys.push(k.slice(prefix.length));
  }
  keys.sort().reverse();
  for(const k of keys){
    if(k===monthKeyStr)continue;
    const v=snapshotBaseSalary(k);
    if(v>0)return v;
  }
  return 0;
}
function dayRateForMonth(monthKeyStr,extra){
  const r=hourlyRate();
  if(mode!=="monthly"||r>0)return r;
  const salary=monthBaseSalary(monthKeyStr);
  if(!salary)return 0;
  let normal=0,worked=0;
  for(const dk of periodDayKeys(monthKeyStr)){
    const data=dayData(dk);
    if(!data)continue;
    const c=calcDayFor(dk,data);
    if(!c.worked)continue;
    normal+=c.normal||0;worked+=c.hours||0;
  }
  // Na tela do dia, o dia em edição pode ainda não estar salvo.
  if(extra&&extra.key&&extra.normal&&!dayData(extra.key))normal+=extra.normal;
  const base=normal>0?normal:worked;
  return base>0?salary/base:0;
}
function monthlyKey(date=viewDate){
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}`;
}
function monthName(key){
  const [y,m]=key.split("-").map(Number);
  return new Date(y,m-1,1).toLocaleDateString(LOCALES[LANG],{month:"short",year:"2-digit"}).replace(".", "");
}
// ===== V5.7: leitura do holerite (OCR) + Raio-X linha a linha =====
// Dicionário de termos de holerite japonês. match: nomes como aparecem
// no documento (o parser ignora espaços). name/desc/check nos 7 idiomas.
const PAYSLIP_TERMS=[
{id:"basePay",kind:"earn",match:["基本給","基本賃金"],
name:{pt:"Salário-base",ja:"基本給",en:"Base pay",vi:"Lương cơ bản",ne:"आधार तलब",es:"Salario base",si:"මූලික වැටුප"},
desc:{pt:"O valor fixo do contrato, sem adicionais. Para quem recebe por hora, é horas normais × valor-hora.",ja:"契約で決まった固定給。時給の場合は通常時間×時給です。",en:"Your fixed contract pay, before extras. For hourly workers: normal hours × hourly rate.",vi:"Mức lương cố định theo hợp đồng, chưa gồm phụ cấp. Nếu tính theo giờ: giờ thường × lương giờ.",ne:"सम्झौताको निश्चित तलब, अतिरिक्त बिना। घण्टाको हिसाबले: सामान्य घण्टा × प्रति घण्टा दर।",es:"Tu salario fijo según el contrato, antes de extras. Para trabajadores por hora: horas normales × tarifa por hora.",si:"අමතර දීමනා එකතු කිරීමට පෙර, ගිවිසුමේ සඳහන් ස්ථිර වැටුපයි. පැයකට වැටුප් ලබන අයට: සාමාන්‍ය වැඩ පැය × පැයක වැටුප."},
check:{pt:"Confira se o valor-hora é o do contrato.",ja:"時給が契約どおりか確認しましょう。",en:"Check the hourly rate matches your contract.",vi:"Kiểm tra lương giờ có đúng hợp đồng không.",ne:"प्रति घण्टा दर सम्झौताअनुसार छ कि जाँच्नुहोस्।",es:"Comprueba que la tarifa por hora coincida con tu contrato.",si:"පැයක වැටුප ඔබේ ගිවිසුමේ සඳහන් මුදලට ගැළපෙනවාද බලන්න."}},
{id:"overtimePay",kind:"earn",match:["残業金額","残業手当","時間外手当","時間外勤務手当","残業代"],
name:{pt:"Horas extras",ja:"残業代",en:"Overtime pay",vi:"Tiền tăng ca",ne:"ओभरटाइम भुक्तानी",es:"Pago de horas extra",si:"අතිකාල වැටුප"},
desc:{pt:"Pagamento pelas horas além da jornada normal, com adicional (em geral +25%).",ja:"所定時間を超えた労働への割増賃金です（通常+25%）。",en:"Pay for hours beyond the normal schedule, with a premium (usually +25%).",vi:"Tiền cho giờ làm ngoài giờ thường, có phụ cấp (thường +25%).",ne:"सामान्य समयभन्दा बढी कामको भुक्तानी, प्रिमियमसहित (सामान्यतया +25%)।",es:"Pago por las horas que superan el horario normal, con un recargo (por lo general, +25%).",si:"සාමාන්‍ය වැඩ කාලයට වඩා වැඩ කළ පැය සඳහා ගෙවන වැටුපයි. අමතර ගෙවීමක්ද ලැබේ (සාමාන්‍යයෙන් +25%)."},
check:{pt:"Compare as horas extras com o seu controle no app.",ja:"アプリの記録と残業時間を比べましょう。",en:"Compare the overtime hours with your records in the app.",vi:"So sánh giờ tăng ca với ghi chép trong ứng dụng.",ne:"ओभरटाइम घण्टा एपको रेकर्डसँग तुलना गर्नुहोस्।",es:"Compara las horas extra con tus registros en la aplicación.",si:"අතිකාල පැය ගණන යෙදුමේ සටහන් සමඟ සසඳන්න."}},
{id:"nightPay",kind:"earn",match:["深夜金額","深夜手当","深夜勤務手当","深夜割増"],
name:{pt:"Adicional noturno",ja:"深夜手当",en:"Night premium",vi:"Phụ cấp ca đêm",ne:"राति प्रिमियम",es:"Recargo nocturno",si:"රාත්‍රී වැඩ අමතර ගෙවීම"},
desc:{pt:"Adicional pelo trabalho entre 22h e 5h (em geral +25% sobre a hora).",ja:"22時から5時までの労働への割増です（通常+25%）。",en:"Premium for work between 22:00 and 5:00 (usually +25% of the hourly rate).",vi:"Phụ cấp cho giờ làm từ 22h đến 5h (thường +25% lương giờ).",ne:"राति 22:00 देखि 5:00 सम्मको कामको प्रिमियम (सामान्यतया +25%)।",es:"Recargo por trabajar entre las 22:00 y las 5:00 (por lo general, +25% de la tarifa por hora).",si:"22:00 සිට 5:00 දක්වා වැඩ කිරීම සඳහා ලැබෙන අමතර ගෙවීමයි (සාමාන්‍යයෙන් පැයක වැටුපෙන් +25%)."},
check:{pt:"Confira se os dias após 22h batem com o app.",ja:"22時以降働いた日がアプリと合うか確認しましょう。",en:"Check days worked past 22:00 match the app.",vi:"Kiểm tra ngày làm sau 22h có khớp ứng dụng không.",ne:"22:00 पछि काम गरेका दिनहरू एपसँग मिल्छन् कि जाँच्नुहोस्।",es:"Comprueba que coincidan con la aplicación los días que trabajaste después de las 22:00.",si:"22:00 පසු වැඩ කළ දින යෙදුමේ සටහන් සමඟ ගැළපෙනවාද බලන්න."}},
{id:"holidayPay",kind:"earn",match:["休日出勤手当","法定休日","休日手当"],
name:{pt:"Folga trabalhada / feriado",ja:"休日出勤手当",en:"Day-off / holiday work",vi:"Làm ngày nghỉ / lễ",ne:"बिदाको दिन काम",es:"Pago por trabajar en día de descanso o festivo",si:"නිවාඩු දිනයක වැඩ කිරීමේ වැටුප"},
desc:{pt:"Pagamento por trabalhar na folga ou feriado, com adicional (folga legal: +35%).",ja:"休日に働いた分の割増賃金です（法定休日は+35%）。",en:"Pay for working a day off or holiday, with a premium (statutory holiday: +35%).",vi:"Tiền làm vào ngày nghỉ hoặc lễ, có phụ cấp (ngày nghỉ luật định: +35%).",ne:"बिदा वा चाडपर्वमा काम गरेको भुक्तानी, प्रिमियमसहित (कानुनी बिदा: +35%)।",es:"Pago por trabajar en un día de descanso o festivo, con un recargo (día festivo legal: +35%).",si:"නිවාඩු දිනයක වැඩ කිරීම සඳහා ලැබෙන වැටුපයි. නීතියෙන් නියම කළ නිවාඩු දිනයක නම් අමතර ගෙවීම +35%කි."},
check:{pt:"Confira o percentual combinado com a empresa.",ja:"会社と約束した割増率を確認しましょう。",en:"Check the premium rate agreed with the company.",vi:"Kiểm tra tỉ lệ phụ cấp đã thỏa thuận với công ty.",ne:"कम्पनीसँग सहमति भएको प्रिमियम दर जाँच्नुहोस्।",es:"Comprueba la tasa de recargo acordada con la empresa.",si:"සමාගම සමඟ එකඟ වූ අමතර ගෙවීමේ අනුපාතය බලන්න."}},
{id:"commute",kind:"earn",match:["通勤手当","交通費"],
name:{pt:"Ajuda de transporte",ja:"通勤手当",en:"Commuting allowance",vi:"Phụ cấp đi lại",ne:"यातायात भत्ता",es:"Ayuda de transporte",si:"ගමන් වියදම් දීමනාව"},
desc:{pt:"Reembolso do trajeto casa–trabalho (passe, gasolina etc.).",ja:"自宅から職場までの交通費の支給です。",en:"Reimbursement for commuting (train pass, fuel, etc.).",vi:"Hỗ trợ chi phí đi lại nhà–nơi làm (vé tàu, xăng...).",ne:"घरदेखि कार्यस्थलसम्मको यातायात खर्च फिर्ता।",es:"Reembolso de los gastos de desplazamiento al trabajo (abono de tren, combustible, etc.).",si:"රැකියාවට යාමට හා ඒමට වැයවන මුදල (දුම්රිය වාර ප්‍රවේශපත්‍රය, ඉන්ධන ආදිය) ආපසු ගෙවීමයි."},
check:{pt:"Se mudou de endereço, avise a empresa: o valor pode mudar.",ja:"引っ越したら会社に伝えましょう。金額が変わることがあります。",en:"Moved house? Tell the company — the amount can change.",vi:"Chuyển nhà thì báo công ty — số tiền có thể thay đổi.",ne:"घर सर्नुभयो भने कम्पनीलाई भन्नुहोस् — रकम बदलिन सक्छ।",es:"¿Te mudaste? Avísale a la empresa: el importe puede cambiar.",si:"නිවස මාරු කළාද? සමාගමට දන්වන්න — මුදල වෙනස් විය හැක."}},
{id:"housingAllow",kind:"earn",match:["住宅手当"],
name:{pt:"Ajuda de moradia",ja:"住宅手当",en:"Housing allowance",vi:"Phụ cấp nhà ở",ne:"आवास भत्ता",es:"Ayuda para vivienda",si:"නිවාස දීමනාව"},
desc:{pt:"Benefício fixo da empresa para ajudar no aluguel.",ja:"家賃補助として会社が支給する手当です。",en:"A fixed company benefit toward your rent.",vi:"Phụ cấp cố định của công ty hỗ trợ tiền thuê nhà.",ne:"भाडामा सहयोगका लागि कम्पनीको निश्चित लाभ।",es:"Beneficio fijo de la empresa para contribuir al pago del alquiler.",si:"කුලිය සඳහා සමාගමෙන් දෙන ස්ථිර ප්‍රතිලාභයකි."},
check:{pt:"Ele entra no seu planejamento mensal como renda fixa.",ja:"毎月の固定収入として計画に入れましょう。",en:"Count it as fixed income in your monthly planning.",vi:"Tính nó là thu nhập cố định trong kế hoạch tháng.",ne:"यसलाई मासिक योजनामा निश्चित आम्दानी मान्नुहोस्।",es:"Inclúyelo como ingreso fijo al planificar tu presupuesto mensual.",si:"මාසික වියදම් සැලසුම් කරන විට මෙය ස්ථිර ආදායමක් ලෙස ගණන් ගන්න."}},
{id:"familyAllow",kind:"earn",match:["家族手当","扶養手当"],
name:{pt:"Ajuda família",ja:"家族手当",en:"Family allowance",vi:"Phụ cấp gia đình",ne:"परिवार भत्ता",es:"Ayuda familiar",si:"පවුල් දීමනාව"},
desc:{pt:"Benefício por dependentes (cônjuge/filhos), conforme a regra da empresa.",ja:"配偶者や子どもなど扶養家族への手当です（会社の規定によります）。",en:"Benefit for dependents (spouse/children), per company rules.",vi:"Phụ cấp cho người phụ thuộc (vợ/chồng/con), theo quy định công ty.",ne:"आश्रितहरूका लागि लाभ (पति/पत्नी/बच्चा), कम्पनीको नियमअनुसार।",es:"Beneficio por personas a cargo (cónyuge/hijos), según las normas de la empresa.",si:"සමාගමේ නීති අනුව යැපෙන්නන් (සැමියා/බිරිඳ හෝ දරුවන්) සඳහා දෙන දීමනාවයි."},
check:{pt:"Nascimento ou mudança na família pode alterar o valor.",ja:"出産や家族の変化で金額が変わることがあります。",en:"A birth or family change can alter the amount.",vi:"Sinh con hoặc thay đổi gia đình có thể đổi số tiền.",ne:"जन्म वा परिवार परिवर्तनले रकम बदलिन सक्छ।",es:"Un nacimiento o un cambio familiar puede modificar el importe.",si:"දරුවෙකු ලැබීම හෝ පවුලේ වෙනසක් සිදුවීමෙන් මුදල වෙනස් විය හැක."}},
{id:"mealAllow",kind:"earn",match:["食事手当","食費補助","昼食手当","食事補助"],
name:{pt:"Ajuda alimentação",ja:"食事手当",en:"Meal allowance",vi:"Phụ cấp ăn uống",ne:"खाना भत्ता",es:"Ayuda para comidas",si:"ආහාර දීමනාව"},
desc:{pt:"Benefício para refeição, fixo ou por dia trabalhado.",ja:"食事への補助です。固定額か勤務日数分の場合があります。",en:"Meal benefit, fixed or per worked day.",vi:"Phụ cấp ăn, cố định hoặc theo ngày làm.",ne:"खानाको लाभ, निश्चित वा काम गरेको दिनअनुसार।",es:"Beneficio para comidas, fijo o por cada día trabajado.",si:"ස්ථිර මුදලක් ලෙස හෝ වැඩ කළ දිනකට අනුව දෙන ආහාර දීමනාවයි."},
check:{pt:"Confira se foi pago em meses com faltas ou férias.",ja:"欠勤や有給の月も支給されたか確認しましょう。",en:"Check it was paid in months with absences or leave.",vi:"Kiểm tra có được trả trong tháng nghỉ phép không.",ne:"अनुपस्थिति वा बिदा भएको महिनामा भुक्तानी भयो कि जाँच्नुहोस्।",es:"Comprueba si se pagó en los meses con ausencias o permisos.",si:"නොපැමිණීම් හෝ නිවාඩු තිබූ මාසවලත් එය ගෙවා තිබේද බලන්න."}},
{id:"positionAllow",kind:"earn",match:["役職手当","職務手当"],
name:{pt:"Adicional de função",ja:"役職手当",en:"Position allowance",vi:"Phụ cấp chức vụ",ne:"पद भत्ता",es:"Complemento por puesto",si:"තනතුරු දීමනාව"},
desc:{pt:"Valor pago pelo cargo ou função exercida.",ja:"役職や担当業務に対して支払われる手当です。",en:"Extra pay for your role or position.",vi:"Phụ cấp cho chức vụ hoặc công việc đảm nhiệm.",ne:"तपाईंको पद वा भूमिकाका लागि अतिरिक्त भुक्तानी।",es:"Pago adicional por tu función o puesto.",si:"ඔබේ රැකියා කාර්යභාරය හෝ තනතුර වෙනුවෙන් ලැබෙන අමතර වැටුපයි."},
check:{pt:"Mudança de função pode mudar este valor.",ja:"担当が変わると金額も変わることがあります。",en:"A role change can change this amount.",vi:"Đổi công việc có thể đổi số tiền này.",ne:"भूमिका परिवर्तनले यो रकम बदलिन सक्छ।",es:"Un cambio de puesto puede modificar el importe.",si:"තනතුර වෙනස් වුවහොත් මෙම මුදලත් වෙනස් විය හැක."}},
{id:"attendanceBonus",kind:"earn",match:["皆勤手当","精勤手当"],
name:{pt:"Prêmio de assiduidade",ja:"皆勤手当",en:"Attendance bonus",vi:"Thưởng chuyên cần",ne:"उपस्थिति बोनस",es:"Prima por asistencia",si:"පැමිණීමේ ප්‍රසාද දීමනාව"},
desc:{pt:"Prêmio por não faltar nem atrasar no mês.",ja:"欠勤・遅刻がなかった月への手当です。",en:"Bonus for a month with no absences or lateness.",vi:"Thưởng cho tháng không nghỉ, không đi trễ.",ne:"अनुपस्थिति वा ढिलाइ नभएको महिनाको बोनस।",es:"Prima por un mes sin ausencias ni llegadas tarde.",si:"මාසයක් පුරා නොපැමිණීමක් හෝ ප්‍රමාදයක් නොමැති නම් ලැබෙන ප්‍රසාද දීමනාවයි."},
check:{pt:"Um atraso pode zerar o prêmio do mês — confira a regra.",ja:"遅刻1回でゼロになる会社もあります。規則を確認しましょう。",en:"One late day can zero the month's bonus — check the rule.",vi:"Một lần đi trễ có thể mất thưởng cả tháng — kiểm tra quy định.",ne:"एकपटक ढिला हुँदा महिनाको बोनस शून्य हुन सक्छ — नियम जाँच्नुहोस्।",es:"Un solo día de retraso puede dejar la prima del mes en cero: comprueba la norma.",si:"එක් දිනක් ප්‍රමාද වුණත් එම මාසයේ දීමනාව අහිමි විය හැක — නීතිය බලන්න."}},
{id:"qualificationAllow",kind:"earn",match:["資格手当"],
name:{pt:"Adicional de qualificação",ja:"資格手当",en:"Qualification allowance",vi:"Phụ cấp chứng chỉ",ne:"योग्यता भत्ता",es:"Complemento por cualificación",si:"සුදුසුකම් දීමනාව"},
desc:{pt:"Valor por certificações ou licenças que a empresa reconhece.",ja:"会社が認める資格や免許への手当です。",en:"Pay for certifications or licences the company recognises.",vi:"Phụ cấp cho chứng chỉ/bằng cấp công ty công nhận.",ne:"कम्पनीले मान्यता दिएका प्रमाणपत्रहरूको भुक्तानी।",es:"Pago por certificados o licencias reconocidos por la empresa.",si:"සමාගම පිළිගන්නා සහතික හෝ බලපත්‍ර සඳහා ගෙවන මුදලයි."},
check:{pt:"Nova certificação? Avise o RH para atualizar.",ja:"新しい資格を取ったら人事に伝えましょう。",en:"New certification? Tell HR to update it.",vi:"Có chứng chỉ mới? Báo nhân sự để cập nhật.",ne:"नयाँ प्रमाणपत्र छ? HR लाई जानकारी दिनुहोस्।",es:"¿Tienes una nueva certificación? Avisa a Recursos Humanos para que actualicen el importe.",si:"අලුත් සහතිකයක් ලබාගත්තාද? යාවත්කාලීන කිරීමට මානව සම්පත් අංශයට දන්වන්න."}},
{id:"bonusPay",kind:"earn",match:["賞与"],
name:{pt:"Bônus",ja:"賞与",en:"Bonus",vi:"Thưởng (bonus)",ne:"बोनस",es:"Bono",si:"ප්‍රසාද දීමනාව"},
desc:{pt:"Pagamento extra da empresa (no Japão, costuma cair no verão e no inverno).",ja:"会社の賞与です（日本では夏と冬が多いです）。",en:"Extra company payment (in Japan, usually summer and winter).",vi:"Khoản trả thêm của công ty (ở Nhật thường vào hè và đông).",ne:"कम्पनीको अतिरिक्त भुक्तानी (जापानमा सामान्यतया गर्मी र जाडोमा)।",es:"Pago adicional de la empresa (en Japón, por lo general, en verano e invierno).",si:"සමාගමෙන් ලැබෙන අමතර ගෙවීමකි (ජපානයේ සාමාන්‍යයෙන් ගිම්හානයේ හා ශීත ඍතුවේදී)."},
check:{pt:"Varia com lucro e avaliação — não conte com valor fixo.",ja:"業績と評価で変わります。固定額と思わないように。",en:"It varies with profit and evaluation — don't count on a fixed amount.",vi:"Thay đổi theo lợi nhuận và đánh giá — đừng tính là cố định.",ne:"नाफा र मूल्याङ्कनअनुसार बदलिन्छ — निश्चित नसोच्नुहोस्।",es:"Varía según los beneficios y la evaluación: no cuentes con un importe fijo.",si:"ලාභය සහ කාර්ය ඇගයීම අනුව වෙනස් වේ — ස්ථිර මුදලක් ලැබේ යැයි නොසිතන්න."}},
{id:"otherEarn",kind:"earn",match:["その他手当","その他支給"],
name:{pt:"Outros pagamentos",ja:"その他支給",en:"Other payments",vi:"Khoản trả khác",ne:"अन्य भुक्तानी",es:"Otros pagos",si:"වෙනත් ගෙවීම්"},
desc:{pt:"Pagamentos que não se encaixam nas outras linhas.",ja:"他の項目に当てはまらない支給です。",en:"Payments that don't fit the other lines.",vi:"Khoản trả không thuộc các dòng khác.",ne:"अन्य लाइनहरूमा नपर्ने भुक्तानीहरू।",es:"Pagos que no corresponden a ninguna de las otras partidas.",si:"අනෙක් වැටුප් අයිතමවලට අයත් නොවන ගෙවීම්ය."},
check:{pt:"Se não souber o que é, pergunte ao empregador por escrito.",ja:"内容が不明なら会社に書面で確認しましょう。",en:"If unsure what it is, ask the employer in writing.",vi:"Không rõ là gì thì hỏi công ty bằng văn bản.",ne:"के हो थाहा छैन भने कम्पनीलाई लिखित रूपमा सोध्नुहोस्।",es:"Si no sabes de qué se trata, pregúntale al empleador por escrito.",si:"මේ කුමක්දැයි පැහැදිලි නැත්නම්, සේවායෝජකයාගෙන් ලිඛිතව අසන්න."}},
{id:"healthIns",kind:"ded",match:["健康保険料","健康保険"],
name:{pt:"Seguro-saúde",ja:"健康保険料",en:"Health insurance",vi:"Bảo hiểm y tế",ne:"स्वास्थ्य बीमा",es:"Seguro médico",si:"සෞඛ්‍ය රක්ෂණය"},
desc:{pt:"Sua parte do seguro-saúde (Shakai Hoken). A empresa paga outra parte.",ja:"健康保険料の本人負担分です。会社も負担しています。",en:"Your share of health insurance (Shakai Hoken). The company pays its own share.",vi:"Phần bảo hiểm y tế bạn đóng (Shakai Hoken). Công ty đóng phần riêng.",ne:"स्वास्थ्य बीमाको तपाईंको हिस्सा (Shakai Hoken)। कम्पनीले आफ्नो हिस्सा तिर्छ।",es:"Tu parte del seguro médico (Shakai Hoken). La empresa paga su propia parte.",si:"සමාජ රක්ෂණය (Shakai Hoken) යටතේ සෞඛ්‍ය රක්ෂණයට ඔබ ගෙවන කොටසයි. සමාගමද තම කොටස ගෙවයි."},
check:{pt:"É calculado sobre o salário padrão; a média de abr–jun define o valor de set–ago.",ja:"標準報酬で決まります。4–6月の平均が9月–翌8月に反映されます。",en:"Based on your standard salary; the Apr–Jun average sets the Sep–Aug amount.",vi:"Tính trên lương chuẩn; trung bình tháng 4–6 quyết định mức tháng 9–8.",ne:"मानक तलबमा आधारित; अप्रिल–जुनको औसतले सेप्टेम्बर–अगस्ट निर्धारण गर्छ।",es:"Se calcula según tu salario estándar; el promedio de abril a junio determina el importe de septiembre a agosto.",si:"සම්මත වැටුප අනුව ගණනය කරයි. අප්‍රේල්–ජූනි සාමාන්‍යය සැප්තැම්බර්–අගෝස්තු සඳහා මුදල තීරණය කරයි."}},
{id:"careIns",kind:"ded",match:["介護保険料","介護保険"],
name:{pt:"Seguro de cuidados (kaigo)",ja:"介護保険料",en:"Long-term care insurance",vi:"Bảo hiểm chăm sóc (kaigo)",ne:"हेरचाह बीमा (kaigo)",es:"Seguro de cuidados de larga duración",si:"දිගුකාලීන සත්කාර රක්ෂණය"},
desc:{pt:"Contribuição para o seguro de cuidados de idosos; cobrada de quem tem 40 anos ou mais.",ja:"介護保険料です。40歳以上が対象です。",en:"Contribution to elderly-care insurance; charged from age 40.",vi:"Đóng góp bảo hiểm chăm sóc người già; thu từ 40 tuổi.",ne:"वृद्ध हेरचाह बीमाको योगदान; 40 वर्षदेखि लाग्छ।",es:"Cotización al seguro de cuidados para personas mayores; se cobra a partir de los 40 años.",si:"වැඩිහිටි සත්කාර රක්ෂණයට ගෙවන දායක මුදලයි; වයස අවුරුදු 40 සිට අය කරයි."},
check:{pt:"Aparece a partir dos 40 anos — se veio antes, pergunte.",ja:"40歳未満で引かれていたら確認しましょう。",en:"It starts at 40 — if it appears earlier, ask.",vi:"Bắt đầu từ 40 tuổi — xuất hiện sớm hơn thì hỏi lại.",ne:"40 वर्षदेखि सुरु हुन्छ — पहिले आएमा सोध्नुहोस्।",es:"Empieza a los 40 años: si aparece antes, pregunta.",si:"වයස 40දී අය කිරීම ඇරඹේ — ඊට කලින් පෙනේ නම් විමසන්න."}},
{id:"pension",kind:"ded",match:["厚生年金保険料","厚生年金"],
name:{pt:"Previdência (pensão)",ja:"厚生年金保険料",en:"Pension (Kosei Nenkin)",vi:"Lương hưu (Kosei Nenkin)",ne:"पेन्सन (Kosei Nenkin)",es:"Pensión (Kosei Nenkin)",si:"සේවක විශ්‍රාම වැටුප (Kosei Nenkin)"},
desc:{pt:"Sua parte da aposentadoria via empresa (Kosei Nenkin).",ja:"厚生年金保険料の本人負担分です。",en:"Your share of the employees' pension (Kosei Nenkin).",vi:"Phần lương hưu qua công ty bạn đóng (Kosei Nenkin).",ne:"कर्मचारी पेन्सनको तपाईंको हिस्सा (Kosei Nenkin)।",es:"Tu parte de la pensión de los empleados (Kosei Nenkin).",si:"සේවක විශ්‍රාම වැටුප් ක්‍රමය (Kosei Nenkin) සඳහා ඔබ ගෙවන කොටසයි."},
check:{pt:"É o que garante sua aposentadoria no Japão; confira no Nenkin Teikibin anual.",ja:"日本の年金の土台です。年1回のねんきん定期便で確認しましょう。",en:"This builds your Japan pension; check the yearly Nenkin Teikibin statement.",vi:"Đây là nền lương hưu ở Nhật; kiểm tra Nenkin Teikibin hằng năm.",ne:"यसले जापान पेन्सन बनाउँछ; वार्षिक Nenkin Teikibin जाँच्नुहोस्।",es:"Esto contribuye a tu pensión en Japón; revisa cada año el aviso Nenkin Teikibin.",si:"මෙය ජපානයේ ඔබේ විශ්‍රාම වැටුපට එකතු වේ. සෑම වසරකම ලැබෙන Nenkin Teikibin ප්‍රකාශය පරීක්ෂා කරන්න."}},
{id:"employmentIns",kind:"ded",match:["雇用保険料","雇用保険"],
name:{pt:"Seguro-desemprego",ja:"雇用保険料",en:"Employment insurance",vi:"Bảo hiểm thất nghiệp",ne:"रोजगार बीमा",es:"Seguro de desempleo",si:"රැකියා රක්ෂණය"},
desc:{pt:"Contribuição para o seguro-desemprego (0,5% do bruto em 2026).",ja:"雇用保険料です（2026年は総支給の0.5%）。",en:"Contribution to unemployment insurance (0.5% of gross in 2026).",vi:"Đóng bảo hiểm thất nghiệp (0,5% lương gộp năm 2026).",ne:"बेरोजगारी बीमाको योगदान (2026 मा कुल तलबको 0.5%)।",es:"Cotización al seguro de desempleo (0.5% del salario bruto en 2026).",si:"විරැකියා රක්ෂණයට ගෙවන දායක මුදලයි (2026දී දළ වැටුපෙන් 0.5%)."},
check:{pt:"Se fugir muito de ~0,5% do bruto, confira.",ja:"総支給の0.5%から大きく外れたら確認しましょう。",en:"If it's far from ~0.5% of gross, check it.",vi:"Nếu khác xa ~0,5% lương gộp, hãy kiểm tra.",ne:"कुल तलबको ~0.5% भन्दा धेरै फरक भए जाँच्नुहोस्।",es:"Si se aleja mucho de aproximadamente el 0.5% del salario bruto, compruébalo.",si:"එය දළ වැටුපෙන් ~0.5%කට වඩා බොහෝ වෙනස් නම් පරීක්ෂා කරන්න."}},
{id:"incomeTax",kind:"ded",match:["所得税"],
name:{pt:"Imposto de renda",ja:"所得税",en:"Income tax",vi:"Thuế thu nhập",ne:"आयकर",es:"Impuesto sobre la renta",si:"ආදායම් බද්ද"},
desc:{pt:"Imposto retido todo mês do salário, ajustado no fim do ano (nenmatsu chosei).",ja:"毎月天引きされる所得税です。年末調整で精算されます。",en:"Tax withheld monthly, settled at year-end (nenmatsu chosei).",vi:"Thuế khấu trừ hằng tháng, quyết toán cuối năm (nenmatsu chosei).",ne:"मासिक कटौती हुने कर, वर्ष अन्त्यमा समायोजन हुन्छ।",es:"Impuesto retenido cada mes y regularizado al final del año (nenmatsu chosei).",si:"සෑම මාසයකම වැටුපෙන් අඩු කර, වසර අවසානයේදී (nenmatsu chosei) ගණනය කර සකස් කරන බද්දයි."},
check:{pt:"Diferenças voltam ou são cobradas no ajuste de dezembro.",ja:"過不足は12月の年末調整で戻る/引かれます。",en:"Differences are refunded or charged in the December adjustment.",vi:"Chênh lệch được hoàn hoặc thu thêm vào tháng 12.",ne:"फरक डिसेम्बर समायोजनमा फिर्ता वा कटौती हुन्छ।",es:"Las diferencias se devuelven o se cobran en la regularización de diciembre.",si:"වෙනසක් තිබේ නම් දෙසැම්බර් ගැළපීමේදී මුදල් ආපසු ලැබේ හෝ අමතරව අය කෙරේ."}},
{id:"residentTax",kind:"ded",match:["住民税"],
name:{pt:"Imposto de residência (juminzei)",ja:"住民税",en:"Resident tax (juminzei)",vi:"Thuế cư trú (juminzei)",ne:"निवासी कर (juminzei)",es:"Impuesto municipal (juminzei)",si:"පදිංචි බද්ද (juminzei)"},
desc:{pt:"Imposto municipal sobre a renda do ano anterior; aparece a partir do 2º ano no Japão, em 12 parcelas (jun–mai).",ja:"前年の所得への住民税です。日本2年目から、6月–翌5月の12回で引かれます。",en:"City tax on last year's income; starts in your 2nd year in Japan, in 12 parts (Jun–May).",vi:"Thuế thành phố trên thu nhập năm trước; từ năm 2 ở Nhật, chia 12 lần (tháng 6–5).",ne:"गत वर्षको आम्दानीमा नगर कर; जापानमा दोस्रो वर्षदेखि, 12 किस्तामा (जुन–मे)।",es:"Impuesto municipal sobre los ingresos del año anterior; empieza en tu segundo año en Japón y se cobra en 12 partes (junio–mayo).",si:"පසුගිය වසරේ ආදායම මත නගර සභාව අය කරන බද්දයි. ජපානයේ දෙවැනි වසරේ සිට ජූනි–මැයි අතර වාර 12කින් අය කෙරේ."},
check:{pt:"Quem está no 1º ano ainda não paga — separe dinheiro para o 2º ano.",ja:"1年目は引かれません。2年目に備えて貯めましょう。",en:"Not charged in year 1 — save up for year 2.",vi:"Năm đầu chưa bị thu — hãy để dành cho năm 2.",ne:"पहिलो वर्ष लाग्दैन — दोस्रो वर्षका लागि बचत गर्नुहोस्।",es:"No se cobra durante el primer año: ahorra para el segundo.",si:"පළමු වසරේදී අය නොකෙරේ — දෙවැනි වසර සඳහා මුදල් ඉතිරි කරගන්න."}},
{id:"socialInsTotal",kind:"ded",match:["社会保険料合計","社会保険料"],
name:{pt:"Total dos seguros sociais",ja:"社会保険料合計",en:"Social insurance total",vi:"Tổng bảo hiểm xã hội",ne:"सामाजिक बीमा जम्मा",es:"Total del seguro social",si:"සමාජ රක්ෂණ එකතුව"},
desc:{pt:"Soma de saúde + pensão (+ cuidados). É um subtotal, não um desconto extra.",ja:"健康保険＋厚生年金（＋介護）の合計です。小計であり追加の控除ではありません。",en:"Sum of health + pension (+ care). A subtotal, not an extra deduction.",vi:"Tổng y tế + hưu trí (+ chăm sóc). Là tổng phụ, không phải khoản trừ thêm.",ne:"स्वास्थ्य + पेन्सन (+ हेरचाह) को योग। उप-जम्मा हो, अतिरिक्त कटौती होइन।",es:"Suma del seguro médico + pensión (+ cuidados de larga duración). Es un subtotal, no una deducción adicional.",si:"සෞඛ්‍ය රක්ෂණය + විශ්‍රාම වැටුප (+ සත්කාර රක්ෂණය) එකතුවයි. මෙය උප එකතුවක් මිස අමතර අඩු කිරීමක් නොවේ."},
check:{pt:"Não some de novo: ele já está dentro do total de descontos.",ja:"二重に数えないでください。控除合計に含まれています。",en:"Don't count it twice: it's already inside the deduction total.",vi:"Đừng cộng hai lần: nó đã nằm trong tổng khấu trừ.",ne:"दोहोरो नगण्नुहोस्: यो कटौती जम्माभित्रै छ।",es:"No lo cuentes dos veces: ya está incluido en el total de deducciones.",si:"දෙවරක් ගණන් නොගන්න: මෙය දැනටමත් මුළු අඩුකිරීම්වලට ඇතුළත්ය."}},
{id:"advance",kind:"ded",match:["前払給与","前払金","前払"],
name:{pt:"Adiantamento / cobrança parcelada",ja:"前払給与",en:"Advance / instalment charge",vi:"Ứng trước / thu theo đợt",ne:"अग्रिम / किस्ता शुल्क",es:"Anticipo / cobro en cuotas",si:"අත්තිකාරම් / වාරික ගාස්තු අඩු කිරීම"},
desc:{pt:"Desconto de adiantamento ou de custos combinados (ex.: passagem e taxa da empreiteira, parcelados).",ja:"前払い分や、約束した費用（渡航費・紹介料など）の分割控除です。",en:"Deduction for an advance or agreed costs (e.g. airfare and agency fee, in instalments).",vi:"Khấu trừ tiền ứng hoặc chi phí đã thỏa thuận (vé máy bay, phí giới thiệu...) theo đợt.",ne:"अग्रिम वा सहमति भएका लागतहरू (हवाई भाडा, एजेन्सी शुल्क) को किस्ता कटौती।",es:"Deducción por un anticipo o gastos acordados (por ejemplo, billete de avión y comisión de agencia, en cuotas).",si:"ලබාගත් අත්තිකාරමක් හෝ එකඟ වූ වියදමක් (උදා: ගුවන් ගාස්තු සහ ඒජන්සි ගාස්තුව වාරික වශයෙන්) සඳහා වැටුපෙන් අඩු කරන මුදලයි."},
check:{pt:"Exija o acordo por escrito: valor total, parcelas e quando termina.",ja:"総額・回数・終了時期を書面で確認しましょう。",en:"Demand the agreement in writing: total, instalments, end date.",vi:"Yêu cầu thỏa thuận bằng văn bản: tổng tiền, số đợt, ngày kết thúc.",ne:"लिखित सम्झौता माग्नुहोस्: जम्मा, किस्ता, अन्त्य मिति।",es:"Exige el acuerdo por escrito: importe total, cuotas y fecha de finalización.",si:"මුළු මුදල, වාරික සහ අවසන් දිනය සඳහන් ලිඛිත එකඟතාව ඉල්ලන්න."}},
{id:"rentDed",kind:"ded",match:["家賃"],
name:{pt:"Aluguel descontado",ja:"家賃",en:"Rent deduction",vi:"Khấu trừ tiền nhà",ne:"भाडा कटौती",es:"Deducción del alquiler",si:"කුලී මුදල් අඩු කිරීම"},
desc:{pt:"Aluguel do imóvel da empresa/empreiteira descontado direto do salário.",ja:"会社や派遣会社の住居の家賃が給与から引かれています。",en:"Rent for company/agency housing, deducted from pay.",vi:"Tiền nhà của công ty/công ty phái cử, trừ thẳng vào lương.",ne:"कम्पनी/एजेन्सी आवासको भाडा, तलबबाट कटौती।",es:"Alquiler de una vivienda de empresa o agencia, descontado del salario.",si:"සමාගමේ හෝ ඒජන්සියේ නිවාසයේ කුලිය වැටුපෙන් අඩු කිරීමයි."},
check:{pt:"Compare com o contrato do imóvel e peça o histórico das contas.",ja:"住居の契約と比べ、明細を求めましょう。",en:"Compare with the housing contract and ask for the breakdown.",vi:"So với hợp đồng nhà và yêu cầu chi tiết.",ne:"आवास सम्झौतासँग तुलना गरी विवरण माग्नुहोस्।",es:"Compáralo con el contrato de vivienda y pide el desglose.",si:"නිවාස ගිවිසුම සමඟ සසඳා, ගණනය විස්තර ඉල්ලන්න."}},
{id:"utilitiesDed",kind:"ded",match:["水道光熱費","光熱費","電気代","水道代","ガス代"],
name:{pt:"Água, luz e gás",ja:"光熱費",en:"Utilities",vi:"Điện, nước, gas",ne:"बिजुली, पानी, ग्यास",es:"Suministros",si:"ගෘහස්ථ උපයෝගිතා වියදම්"},
desc:{pt:"Contas da casa descontadas do salário (comum em imóvel de empreiteira).",ja:"住居の光熱費が給与から引かれています（派遣会社の住居で多いです）。",en:"Household utilities deducted from pay (common in agency housing).",vi:"Tiền điện nước gas trừ vào lương (thường gặp ở nhà công ty phái cử).",ne:"तलबबाट कटौती हुने घरको उपयोगिता बिल (एजेन्सी आवासमा सामान्य)।",es:"Gastos de suministros del hogar descontados del salario (común en viviendas de agencia).",si:"ගෘහස්ථ උපයෝගිතා වියදම් වැටුපෙන් අඩු කිරීමයි (ඒජන්සි නිවාසවල මෙය සාමාන්‍ය දෙයකි)."},
check:{pt:"Peça os valores por consumo; pode haver margem embutida.",ja:"使用量の明細を求めましょう。上乗せがある場合があります。",en:"Ask for usage details; a markup may be included.",vi:"Yêu cầu chi tiết mức sử dụng; có thể có phụ phí.",ne:"प्रयोग विवरण माग्नुहोस्; थप शुल्क हुन सक्छ।",es:"Pide el detalle del consumo; puede incluir un recargo.",si:"භාවිත කළ ප්‍රමාණයේ විස්තර ඉල්ලන්න; අමතර මුදලක් එකතු කර තිබිය හැක."}},
{id:"foodDed",kind:"ded",match:["弁当代","食費"],
name:{pt:"Refeição descontada",ja:"食費",en:"Meal deduction",vi:"Khấu trừ tiền ăn",ne:"खाना कटौती",es:"Deducción por comidas",si:"ආහාර වියදම් අඩු කිරීම"},
desc:{pt:"Desconto de refeições ou marmitas fornecidas pela empresa.",ja:"会社が用意した食事・弁当の控除です。",en:"Deduction for meals or lunch boxes provided by the company.",vi:"Khấu trừ tiền ăn/cơm hộp do công ty cung cấp.",ne:"कम्पनीले दिएको खानाको कटौती।",es:"Deducción por comidas o almuerzos preparados que proporciona la empresa.",si:"සමාගමෙන් සපයන ආහාර හෝ දිවා ආහාර පෙට්ටි සඳහා වැටුපෙන් අඩු කරන මුදලයි."},
check:{pt:"Confira o valor por refeição e os dias cobrados.",ja:"1食あたりの金額と日数を確認しましょう。",en:"Check the per-meal price and the days charged.",vi:"Kiểm tra giá mỗi bữa và số ngày bị thu.",ne:"प्रति खाना मूल्य र शुल्क लागेका दिनहरू जाँच्नुहोस्।",es:"Comprueba el precio por comida y los días cobrados.",si:"එක් ආහාර වේලක මිල සහ මුදල් අය කළ දින ගණන බලන්න."}},
{id:"unionDed",kind:"ded",match:["組合費"],
name:{pt:"Sindicato",ja:"組合費",en:"Union dues",vi:"Phí công đoàn",ne:"युनियन शुल्क",es:"Cuota sindical",si:"වෘත්තීය සමිති සාමාජික ගාස්තු"},
desc:{pt:"Contribuição ao sindicato da categoria, quando há.",ja:"労働組合の組合費です。",en:"Union membership dues, when applicable.",vi:"Phí công đoàn, nếu có.",ne:"युनियन सदस्यता शुल्क, लागु भएमा।",es:"Cuota de afiliación sindical, cuando corresponda.",si:"අදාළ වන විට වෘත්තීය සමිති සාමාජිකත්වය සඳහා අය කරන ගාස්තුවයි."},
check:{pt:"A filiação costuma ser opcional — confirme se você aderiu.",ja:"加入は任意のことが多いです。加入したか確認しましょう。",en:"Membership is usually optional — confirm you joined.",vi:"Tham gia thường là tự nguyện — xác nhận bạn đã tham gia chưa.",ne:"सदस्यता सामान्यतया ऐच्छिक हुन्छ — तपाईं सामेल हुनुभयो कि पुष्टि गर्नुहोस्।",es:"La afiliación suele ser voluntaria: confirma que te inscribiste.",si:"සාමාජිකත්වය සාමාන්‍යයෙන් කැමැත්තෙන් ලබාගන්නා දෙයකි — ඔබ එක් වූවාදැයි තහවුරු කරන්න."}},
{id:"futonDed",kind:"ded",match:["布団代","布団"],
name:{pt:"Enxoval / futon",ja:"布団代",en:"Futon / bedding charge",vi:"Phí chăn đệm (futon)",ne:"फुटन / ओछ्यान शुल्क",es:"Cargo por futón / ropa de cama",si:"ෆුටොන් / ඇඳ ඇතිරිලි ගාස්තුව"},
desc:{pt:"Cobrança de futon/enxoval fornecido na chegada (comum em empreiteira).",ja:"到着時に用意された布団などの請求です（派遣会社で多いです）。",en:"Charge for futon/bedding provided on arrival (common with agencies).",vi:"Phí chăn đệm được cấp khi đến (thường gặp ở công ty phái cử).",ne:"आगमनमा दिइएको फुटन/ओछ्यानको शुल्क (एजेन्सीमा सामान्य)।",es:"Cargo por el futón o la ropa de cama que te proporcionaron al llegar (común con agencias).",si:"පැමිණි විට සපයන ෆුටොන් හෝ ඇඳ ඇතිරිලි සඳහා අය කරන ගාස්තුවයි (ඒජන්සි හරහා එන අයට මෙය සාමාන්‍ය දෙයකි)."},
check:{pt:"Deve ser cobrança única ou poucas parcelas — confira se parou.",ja:"1回か数回で終わるはずです。止まっているか確認しましょう。",en:"It should be one or a few charges — check it stopped.",vi:"Chỉ thu một hoặc vài lần — kiểm tra đã dừng chưa.",ne:"एक वा केही पटक मात्र हुनुपर्छ — रोकियो कि जाँच्नुहोस्।",es:"Debería cobrarse una vez o unas pocas veces: comprueba que hayan dejado de cobrarlo.",si:"එක් වරක් හෝ කිහිප වරක් පමණක් අය විය යුතුයි — අය කිරීම නතර වී තිබේද බලන්න."}},
{id:"otherDed",kind:"ded",match:["その他控除"],
name:{pt:"Outros descontos",ja:"その他控除",en:"Other deductions",vi:"Khấu trừ khác",ne:"अन्य कटौती",es:"Otras deducciones",si:"වෙනත් අඩු කිරීම්"},
desc:{pt:"Descontos que não se encaixam nas outras linhas.",ja:"他の項目に当てはまらない控除です。",en:"Deductions that don't fit the other lines.",vi:"Khoản trừ không thuộc các dòng khác.",ne:"अन्य लाइनहरूमा नपर्ने कटौतीहरू।",es:"Deducciones que no corresponden a ninguna de las otras partidas.",si:"අනෙක් අඩුකිරීම් අයිතමවලට අයත් නොවන මුදල්ය."},
check:{pt:"Todo desconto precisa de explicação: pergunte por escrito o que é.",ja:"控除には説明が必要です。書面で確認しましょう。",en:"Every deduction needs an explanation: ask in writing.",vi:"Mọi khoản trừ cần giải thích: hãy hỏi bằng văn bản.",ne:"प्रत्येक कटौतीको व्याख्या चाहिन्छ: लिखित रूपमा सोध्नुहोस्।",es:"Toda deducción necesita una explicación: pídela por escrito.",si:"සෑම අඩු කිරීමකටම පැහැදිලි කිරීමක් අවශ්‍යයි: ලිඛිතව විමසන්න."}}
];
function termText(term,field){return (term[field]&&(term[field][LANG]||term[field].pt))||""}
function findTerm(text,kind){
  for(const term of PAYSLIP_TERMS){
    if(kind&&term.kind!==kind)continue;
    for(const alias of term.match){if(text.includes(alias))return term}
  }
  return null;
}

// ---------- V5.7: parser do texto OCR ----------
function ocrStrip(s){
  return (s||"").replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/\s+/g,"");
}
function firstAmountAfter(text,idx,maxLen){
  const seg=text.slice(idx,idx+(maxLen||16));
  const re=/(\d{1,3}(?:[.,]\d{3})+|\d{2,})/g; let m;
  while((m=re.exec(seg))){
    if(seg[m.index+m[0].length]===":")continue; // é horário, não valor
    const v=Number(m[0].replace(/[.,]/g,""));
    if(v>0&&v<100000000)return v;
  }
  return null;
}
function amountForAliases(text,aliases){
  for(const alias of aliases){
    const idx=text.indexOf(alias);
    if(idx<0)continue;
    const v=firstAmountAfter(text,idx+alias.length,16);
    if(v!=null)return v;
  }
  return null;
}
function timeForAliases(text,aliases){
  for(const alias of aliases){
    const idx=text.indexOf(alias);
    if(idx<0)continue;
    const seg=text.slice(idx+alias.length,idx+alias.length+10);
    const m=seg.match(/(\d{1,3}):(\d{2})/);
    if(m)return Number(m[1])+Number(m[2])/60;
    const n=seg.match(/(\d+(?:[.,]\d+)?)/);
    if(n){const v=Number(n[1].replace(",","."));if(v>0&&v<1000)return v}
  }
  return null;
}
function daysForAliases(text,aliases){
  for(const alias of aliases){
    const idx=text.indexOf(alias);
    if(idx<0)continue;
    const seg=text.slice(idx+alias.length,idx+alias.length+10);
    const m=seg.match(/(\d+)(?:[.,](\d{3}))?(?![\d])/);
    if(!m)continue;
    let v=Number(m[1]);
    if(m[2]&&v<=31)v=v+Number(m[2])/1000; // "1.000" = 1,000 dia no formato JP
    else if(v>=1000)v=v/1000;
    if(v>0&&v<=40)return v;
  }
  return null;
}
const PS_NO_LINE=new Set(["socialInsTotal"]);
// Passe original (V5.7): procura o valor logo depois do rótulo no
// texto corrido sem espaços. Funciona na foto aproximada; na folha
// inteira o valor cai em outra linha e este passe sozinho erra.
function parsePayslipFlat(rawText){
  const text=ocrStrip(rawText);
  const out={gross:null,net:null,dedTotal:null,days:null,otHours:null,nightHours:null,totalHours:null,earnings:[],deductions:[]};
  if(!text)return out;
  out.days=daysForAliases(text,["出勤日数","勤務日数","就労日数"]);
  out.otHours=timeForAliases(text,["普通残業時間","残業時間","時間外労働時間","時間外時間"]);
  out.nightHours=timeForAliases(text,["深夜勤務時間","深夜時間"]);
  out.totalHours=timeForAliases(text,["総労働時間","総就労時間","勤務時間合計"]);
  for(const term of PAYSLIP_TERMS){
    if(PS_NO_LINE.has(term.id))continue;
    const v=amountForAliases(text,term.match);
    if(v==null)continue;
    const line={label:term.match[0],amount:v,term:term.id};
    if(term.kind==="earn")out.earnings.push(line);else out.deductions.push(line);
  }
  out.dedTotal=amountForAliases(text,["控除合計額","控除合計","控除総額"]);
  out.net=amountForAliases(text,["差引支給額","差引支給","手取額","手取り金額","手取","銀行振込額","振込額"]);
  out.gross=amountForAliases(text,["総支給額","支給合計額","総支給金額","支給総額","総支給"]);
  return out;
}
// ---------- V6.1.5: passe por linhas (foto da folha inteira) ----------
// Na folha inteira, o OCR devolve a linha de rótulos separada da linha
// de valores (o valor cai na linha de baixo, na mesma ordem das
// colunas). Este passe casa rótulo e valor por linha e só aceita os
// totais quando a conta bruto − descontos = líquido fecha. O que não
// for lido com segurança fica em branco, nunca inventado.
const PS_TOTAL_ALIASES=[
  {field:"gross",aliases:["総支給金額","総支給額","支給合計額","支給総額","総支給"]},
  {field:"dedTotal",aliases:["控除合計額","控除合計","控除総額"]},
  {field:"net",aliases:["差引支給額","差引支給","手取り金額","手取額","銀行振込額","振込額","手取"]}
];
function psLineNorm(l){
  // Normaliza a linha pro passe por linhas: some com os espaços dos
  // rótulos ("基 本 給" → "基本給") e os de dentro dos valores
  // ("239, 800" → "239,800"), mas MANTÉM o espaço entre dois números
  // ("21.0 1.0" são dois valores, não um).
  return (l||"").replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0))
    .replace(/([.,])\s+(?=\d)/g,"$1")
    .replace(/(\D)\s+/g,"$1").replace(/\s+(\D)/g,"$1");
}
function psLineSlots(s){
  // Slots numéricos de uma linha normalizada. Horário (162:45) não
  // é slot: nem o número antes nem o depois dos dois-pontos entra.
  const out=[];const re=/(\d{1,3}(?:[.,]+\d{3})+|\d+\.\d+|\d+)/g;let m;
  while((m=re.exec(s))){
    if(s[m.index+m[0].length]===":"||s[m.index-1]===":")continue;
    const raw=m[0],dec=raw.split(/[.,]/).pop();
    const isInt=dec.length===3||(raw.indexOf(".")<0&&raw.indexOf(",")<0);
    const v=isInt?Number(raw.replace(/[.,]/g,"")):parseFloat(raw);
    if(Number.isFinite(v))out.push({v,idx:m.index,isInt});
  }
  return out;
}
function psLineLabels(s){
  const hits=[];
  for(const term of PAYSLIP_TERMS){
    if(PS_NO_LINE.has(term.id))continue;
    for(const alias of term.match){const i=s.indexOf(alias);if(i>=0){hits.push({term:term.id,idx:i,end:i+alias.length});break}}
  }
  for(const t of PS_TOTAL_ALIASES){
    for(const alias of t.aliases){const i=s.indexOf(alias);if(i>=0){hits.push({total:t.field,idx:i,end:i+alias.length});break}}
  }
  return hits.sort((a,b)=>a.idx-b.idx);
}
function psTotalsFromSlots(hits,vals){
  // Pareamento na ordem das colunas; só vale se a conta fechar.
  const byField={};
  hits.forEach((h,k)=>{if(byField[h.total]==null&&vals[k]!=null)byField[h.total]=vals[k]});
  if(byField.gross!=null&&byField.dedTotal!=null&&byField.net!=null&&byField.gross-byField.dedTotal===byField.net)
    return{gross:byField.gross,dedTotal:byField.dedTotal,net:byField.net};
  // A linha de valores pode trazer um valor a mais à esquerda (ex.:
  // 累計課税支給額 antes do 総支給金額): procura um trio em ordem
  // que feche bruto − descontos = líquido.
  for(let a=0;a<vals.length;a++)for(let b=a+1;b<vals.length;b++)for(let c=b+1;c<vals.length;c++)
    if(vals[b]>0&&vals[a]-vals[b]===vals[c])return{gross:vals[a],dedTotal:vals[b],net:vals[c]};
  return null;
}
function psLinePass(rawText){
  const info=(rawText||"").split(/\r?\n/).map(l=>{const s=psLineNorm(l);return{s,slots:psLineSlots(s),labels:psLineLabels(s)}});
  const terms={},totals={gross:null,dedTotal:null,net:null};
  let days=null;
  // Mesma linha: rótulo com o valor logo depois dele, na própria linha.
  for(const it of info){
    it.labels.forEach((h,hi)=>{
      if(!h.term||terms[h.term]!=null)return;
      const next=it.labels[hi+1];
      const slot=it.slots.find(sl=>sl.isInt&&sl.v>0&&sl.idx>=h.end&&(!next||sl.idx<next.idx));
      if(slot)terms[h.term]=slot.v;
    });
  }
  // Linha de rótulos pura + os valores nas linhas logo abaixo, na
  // mesma ordem das colunas. Só casa quando as contagens batem.
  for(let i=0;i<info.length;i++){
    const it=info[i];
    // Linha de rótulos: tem rótulo e nenhum valor de verdade (dígitos
    // pequenos dentro do rótulo, como o "1" de 銀行1振込額, não contam).
    if(!it.labels.length||it.slots.some(sl=>sl.isInt&&sl.v>=100))continue;
    const pool=[];let scanned=0;
    for(let j=i+1;j<info.length&&scanned<3;j++){
      if(info[j].labels.length)break;
      if(info[j].s)scanned++; // linha vazia não gasta a janela
      pool.push(...info[j].slots.filter(sl=>sl.isInt));
      if(pool.length>=it.labels.length)break;
    }
    if(!pool.length)continue;
    const termHits=it.labels.filter(h=>h.term),totalHits=it.labels.filter(h=>h.total);
    if(termHits.length&&termHits.length===it.labels.length&&pool.length===termHits.length){
      termHits.forEach((h,k)=>{if(pool[k].v>0&&terms[h.term]==null)terms[h.term]=pool[k].v});
    }
    if(totalHits.length>=2){
      const t=psTotalsFromSlots(totalHits,pool.map(sl=>sl.v));
      if(t){if(totals.gross==null)totals.gross=t.gross;if(totals.dedTotal==null)totals.dedTotal=t.dedTotal;if(totals.net==null)totals.net=t.net}
    }
  }
  // Dias trabalhados: primeiro valor da linha de valores sob o rótulo.
  for(let i=0;i<info.length&&days==null;i++){
    if(!["出勤日数","勤務日数","就労日数"].some(a=>info[i].s.includes(a)))continue;
    for(let j=i+1;j<Math.min(i+3,info.length);j++){
      if(!info[j].slots.length)continue;
      const sl=info[j].slots.find(x=>!x.isInt&&x.v>0&&x.v<=40)||info[j].slots.find(x=>x.isInt&&x.v>0&&x.v<=40);
      if(sl)days=sl.v;
      break;
    }
  }
  return{terms,totals,days};
}

// ---------- V6.7.3: passe por posição (caixas do OCR) ----------
// No layout em tabela (rótulo em cima, valor embaixo na mesma coluna),
// texto corrido mistura as colunas: rótulo vizinho borrado ou coluna
// vazia quebra a contagem. Este passe usa as caixas (bbox) que o
// Tesseract devolve: cada rótulo casa com o valor logo abaixo dele,
// na mesma faixa de x. Valor usado uma vez só; o que não casa fica
// em branco, nunca inventado.
function psBoxNorm(t){
  return (t||"").replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/[\s|]/g,"");
}
function psBoxTokens(words){
  const soltas=(words||[]).filter(w=>w&&w.bbox&&psBoxNorm(w.text))
    .map(w=>({text:psBoxNorm(w.text),x0:w.bbox.x0,y0:w.bbox.y0,x1:w.bbox.x1,y1:w.bbox.y1}))
    .sort((a,b)=>a.y0-b.y0||a.x0-b.x0);
  // Agrupa por linha antes de juntar fragmentos: ordenar só por y
  // intercala "32," e "897" com os outros valores da mesma linha.
  const linhas=[];
  for(const w of soltas){
    const linha=linhas.find(l=>Math.abs(l[0].y0-w.y0)<Math.max(8,(w.y1-w.y0)*0.6));
    if(linha)linha.push(w);else linhas.push([w]);
  }
  const ws=linhas.flatMap(l=>l.sort((a,b)=>a.x0-b.x0));
  // Junta fragmentos do mesmo valor: "200," + "000" na mesma linha.
  const merged=[];
  for(const w of ws){
    const prev=merged[merged.length-1];
    if(prev&&/^-?\d{1,3}[.,]$/.test(prev.text)&&/^\d{3}$/.test(w.text)
      &&Math.abs(w.y0-prev.y0)<Math.max(8,prev.y1-prev.y0)&&w.x0-prev.x1<60){
      prev.text+=w.text;prev.x1=w.x1;prev.y1=Math.max(prev.y1,w.y1);continue;
    }
    merged.push({...w});
  }
  const out=[];
  for(const w of merged){
    const tm=w.text.match(/^(\d{1,3}):(\d{2})$/);
    if(tm){out.push({v:Number(tm[1])+Number(tm[2])/60,isInt:false,isTime:true,x0:w.x0,y0:w.y0,x1:w.x1,y1:w.y1,cx:(w.x0+w.x1)/2});continue}
    const m=w.text.match(/^(-|−|△|▲)?(\d{1,3}(?:[.,]\d{3})+|\d+\.\d+|\d+)$/);
    if(!m)continue;
    const raw=m[2],dec=raw.split(/[.,]/).pop();
    const isInt=dec.length===3||(raw.indexOf(".")<0&&raw.indexOf(",")<0);
    let v=isInt?Number(raw.replace(/[.,]/g,"")):parseFloat(raw);
    if(m[1])v=-v;
    if(Number.isFinite(v))out.push({v,isInt,x0:w.x0,y0:w.y0,x1:w.x1,y1:w.y1,cx:(w.x0+w.x1)/2});
  }
  return out;
}
function psBoxLabelHits(lines,words){
  // Reconstrói cada linha como texto corrido com a posição x de cada
  // caractere, pra achar o rótulo mesmo quebrado em palavras.
  let rows=[];
  if(lines&&lines.length){
    rows=lines.filter(l=>l&&l.words&&l.words.length).map(l=>l.words);
  }else{
    const ws=(words||[]).filter(w=>w&&w.bbox).slice().sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0);
    for(const w of ws){
      const row=rows.find(r=>Math.abs(r[0].bbox.y0-w.bbox.y0)<Math.max(8,(w.bbox.y1-w.bbox.y0)*0.6));
      if(row)row.push(w);else rows.push([w]);
    }
  }
  const targets=[];
  for(const term of PAYSLIP_TERMS){if(!PS_NO_LINE.has(term.id))targets.push({key:term.id,aliases:term.match})}
  for(const t of PS_TOTAL_ALIASES)targets.push({key:"total:"+t.field,aliases:t.aliases});
  targets.push({key:"days",aliases:["出勤日数","勤務日数","就労日数"]});
  targets.push({key:"otHours",aliases:["普通残業時間","残業時間","時間外労働時間"]});
  targets.push({key:"nightHours",aliases:["深夜勤務時間","深夜時間"]});
  const hits=[];
  for(const rowWords of rows){
    const ws=rowWords.filter(w=>w&&w.bbox&&psBoxNorm(w.text)).sort((a,b)=>a.bbox.x0-b.bbox.x0);
    if(!ws.length)continue;
    let text="";const pos=[];
    for(const w of ws){
      const t=psBoxNorm(w.text),span=Math.max(1,w.bbox.x1-w.bbox.x0);
      for(let i=0;i<t.length;i++)pos.push({x0:w.bbox.x0+span*i/t.length,x1:w.bbox.x0+span*(i+1)/t.length,y0:w.bbox.y0,y1:w.bbox.y1});
      text+=t;
    }
    for(const tg of targets){
      let best=null;
      for(const alias of tg.aliases){
        let idx=text.indexOf(alias);
        if(idx<0&&alias.length>=5){
          // OCR troca 1 kanji do rótulo (雇用保険料 → 殿用保険料):
          // aceita 1 letra diferente em rótulo longo; a posição da
          // coluna e a conta dos totais conferem o resto.
          for(let i=0;i+alias.length<=text.length&&idx<0;i++){
            let diff=0;
            for(let k=0;k<alias.length;k++)if(text[i+k]!==alias[k])diff++;
            if(diff===1)idx=i;
          }
        }
        if(idx>=0&&(!best||alias.length>best.len))best={idx,len:alias.length};
      }
      if(!best)continue;
      const a=pos[best.idx],b=pos[best.idx+best.len-1];
      if(a&&b)hits.push({key:tg.key,x0:a.x0,x1:b.x1,y0:Math.min(a.y0,b.y0),y1:Math.max(a.y1,b.y1),cx:(a.x0+b.x1)/2});
    }
  }
  return hits;
}
function psBoxPass(ocrData){
  const out={terms:{},totals:{gross:null,dedTotal:null,net:null},days:null,otHours:null,nightHours:null};
  if(!ocrData||!ocrData.words||!ocrData.words.length)return out;
  const tokens=psBoxTokens(ocrData.words);
  const hits=psBoxLabelHits(ocrData.lines,ocrData.words);
  const pairs=[];
  for(const h of hits){
    const hgt=Math.max(10,h.y1-h.y0),tol=Math.max(34,(h.x1-h.x0)*0.65);
    for(const tk of tokens){
      const isDays=h.key==="days",isTime=h.key==="otHours"||h.key==="nightHours";
      if(isTime){if(!tk.isTime)continue}
      else if(tk.isTime)continue;
      else if(isDays){if(!(tk.v>0&&tk.v<=40))continue}
      else if(!tk.isInt||tk.v===0)continue;
      const below=tk.y0>=h.y1-4&&tk.y0-h.y1<=(isTime?Math.max(120,hgt*5):Math.max(64,hgt*3.2))&&tk.cx>=h.x0-tol&&tk.cx<=h.x1+tol;
      const right=tk.y0<h.y1&&tk.y1>h.y0&&tk.x0>=h.x1&&tk.x0-h.x1<220&&(isDays||Math.abs(tk.v)>=100);
      if(!below&&!right)continue;
      const score=Math.abs(tk.cx-h.cx)+(below?Math.max(0,tk.y0-h.y1)*0.5:40);
      pairs.push({h,tk,score});
    }
  }
  pairs.sort((a,b)=>a.score-b.score);
  const usedTok=new Set(),usedKey=new Set();
  for(const p of pairs){
    if(usedTok.has(p.tk)||usedKey.has(p.h.key))continue;
    usedTok.add(p.tk);usedKey.add(p.h.key);
    if(p.h.key==="days")out.days=p.tk.v;
    else if(p.h.key==="otHours"||p.h.key==="nightHours")out[p.h.key]=p.tk.v;
    else if(p.h.key.startsWith("total:"))out.totals[p.h.key.slice(6)]=p.tk.v;
    else out.terms[p.h.key]=p.tk.v;
  }
  // Totais por posição só valem se a conta fechar.
  const t=out.totals;
  if(!(t.gross!=null&&t.dedTotal!=null&&t.net!=null&&t.gross-t.dedTotal===t.net))
    out.totals={gross:null,dedTotal:null,net:null};
  return out;
}
function parsePayslip(rawText,ocrData){
  const out=parsePayslipFlat(rawText);
  const lp=psLinePass(rawText);
  const bp=psBoxPass(ocrData);
  // Posição (coluna) é a evidência mais forte: entra por cima dos
  // passes de texto, que ficam de reserva pra foto aproximada.
  for(const id of Object.keys(bp.terms))lp.terms[id]=bp.terms[id];
  if(bp.days!=null)lp.days=bp.days;
  if(bp.otHours!=null)out.otHours=bp.otHours;
  if(bp.nightHours!=null)out.nightHours=bp.nightHours;
  if(bp.totals.gross!=null)lp.totals=bp.totals;
  // As linhas do passe por linhas têm prioridade sobre o passe corrido.
  for(const id of Object.keys(lp.terms)){
    const term=PAYSLIP_TERMS.find(x=>x.id===id);if(!term)continue;
    const arr=term.kind==="earn"?out.earnings:out.deductions;
    const ex=arr.find(l=>l.term===id);
    if(ex)ex.amount=lp.terms[id];else arr.push({label:term.match[0],amount:lp.terms[id],term:id});
  }
  if(lp.days!=null&&out.days==null)out.days=lp.days;
  if(lp.totals.gross!=null&&lp.totals.dedTotal!=null&&lp.totals.net!=null){
    out.gross=lp.totals.gross;out.dedTotal=lp.totals.dedTotal;out.net=lp.totals.net;
  }
  const sumE=out.earnings.reduce((a,l)=>a+l.amount,0);
  const sumD=out.deductions.reduce((a,l)=>a+l.amount,0);
  if(out.dedTotal==null&&sumD>0)out.dedTotal=sumD;
  if(out.gross==null&&sumE>0)out.gross=sumE;
  if(out.gross==null&&out.net!=null&&out.dedTotal!=null)out.gross=out.net+out.dedTotal;
  if(out.net==null&&out.gross!=null&&out.dedTotal!=null)out.net=out.gross-out.dedTotal;
  // Sinal perdido no OCR: desconto com sinal trocado (ex.: imposto
  // devolvido no ajuste de fim de ano) só é corrigido se a conta
  // fechar EXATA com o total de descontos do papel.
  if(out.dedTotal!=null&&out.deductions.length){
    const sd=out.deductions.reduce((a,l)=>a+l.amount,0);
    if(sd!==out.dedTotal){
      const flip=out.deductions.find(l=>sd-2*l.amount===out.dedTotal);
      if(flip)flip.amount=-flip.amount;
    }
  }
  // Trava de segurança: quando os totais vieram conferidos pelo passe
  // por linhas, linhas de desconto só do passe corrido que não fecham
  // com o total são descartadas — melhor em branco do que errado.
  if(lp.totals.gross!=null&&out.dedTotal!=null&&out.gross!=null&&out.net!=null&&out.gross-out.dedTotal===out.net){
    const sd=out.deductions.reduce((a,l)=>a+l.amount,0);
    if(sd>0&&sd!==out.dedTotal)out.deductions=out.deductions.filter(l=>lp.terms[l.term]!=null);
  }
  return out;
}

function psMergeParsed(a,b){
  const fecha=p=>p&&p.gross!=null&&p.dedTotal!=null&&p.net!=null&&p.gross-p.dedTotal===p.net;
  const base=fecha(a)?a:(fecha(b)?b:a),outro=base===a?b:a;
  const out={...base,earnings:[...base.earnings],deductions:[...base.deductions]};
  for(const f of["gross","net","dedTotal","days","otHours","nightHours","totalHours"])
    if(out[f]==null&&outro[f]!=null)out[f]=outro[f];
  for(const kind of["earnings","deductions"])
    for(const l of outro[kind])if(!out[kind].some(x=>x.term===l.term))out[kind].push(l);
  return out;
}
/* V6.7.5: print de tela do celular (barra de status preta em cima,
   moldura preta em volta, selo "1 de 1") quebrava a segmentação do
   OCR — lia pedaços e até trocava o bruto por uma linha. Antes de
   ler, corta as barras quase pretas das bordas e fica só a folha.
   Foto normal de papel não tem barra: nada é cortado. lum = cinza
   0-255 por pixel, linha a linha. */
function psScreenshotCrop(lum,w,h){
  if(!lum||w<50||h<50)return null;
  const stepX=Math.max(1,Math.floor(w/400)),stepY=Math.max(1,Math.floor(h/400));
  const linhaPreta=y=>{let n=0,t=0;for(let x=0;x<w;x+=stepX){t++;if(lum[y*w+x]<40)n++}return n/t>0.72};
  const colunaPreta=x=>{let n=0,t=0;for(let y=0;y<h;y+=stepY){t++;if(lum[y*w+x]<40)n++}return n/t>0.72};
  let top=0,bottom=h-1,left=0,right=w-1;
  while(top<h*0.45&&linhaPreta(top))top++;
  while(bottom>h*0.55&&linhaPreta(bottom))bottom--;
  while(left<w*0.3&&colunaPreta(left))left++;
  while(right>w*0.7&&colunaPreta(right))right--;
  const cw=right-left+1,ch=bottom-top+1;
  if(cw<w*0.4||ch<h*0.35)return null;
  if(top<h*0.02&&h-1-bottom<h*0.02&&left<w*0.02&&w-1-right<w*0.02)return null;
  return {x:left,y:top,width:cw,height:ch};
}
/* Leitura só está completa quando a conta fecha: bruto − descontos
   = líquido e as linhas somam os totais. Sem fechar, o app relê
   (contraste) em vez de aceitar pedaço como se fosse o todo. */
function psParsedFecha(p){
  if(!p||p.gross==null||p.net==null||p.dedTotal==null)return false;
  if(p.gross-p.dedTotal!==p.net)return false;
  const sumE=(p.earnings||[]).reduce((a,l)=>a+l.amount,0);
  const sumD=(p.deductions||[]).reduce((a,l)=>a+l.amount,0);
  if(!p.earnings.length||Math.abs(sumE-p.gross)>1)return false;
  if(p.deductions.length&&Math.abs(sumD-p.dedTotal)>1)return false;
  return true;
}
// ---------- V5.7: OCR (Tesseract.js sob demanda) ----------
let tesseractLoad=null;
function loadTesseract(){
  if(window.Tesseract)return Promise.resolve();
  if(tesseractLoad)return tesseractLoad;
  tesseractLoad=new Promise((res,rej)=>{
    const s=document.createElement("script");
    s.src="https://cdn.jsdelivr.net/npm/tesseract.js@5.0.5/dist/tesseract.min.js";
    s.onload=()=>res(); s.onerror=()=>rej(new Error("tesseract load"));
    document.head.appendChild(s);
  });
  return tesseractLoad;
}
function payslipPreprocess(file,comContraste){
  return new Promise((res,rej)=>{
    const url=URL.createObjectURL(file);
    const img=new Image();
    img.onload=()=>{
      const w=img.naturalWidth,h=img.naturalHeight;
      // V6.7.5: print de tela vem com barra/moldura preta — corta
      // as bordas pretas e lê só a folha (foto de papel não muda).
      let corte=null;
      try{
        const tmp=document.createElement("canvas");
        tmp.width=w; tmp.height=h;
        const tctx=tmp.getContext("2d",{willReadFrequently:true});
        tctx.drawImage(img,0,0);
        const px=tctx.getImageData(0,0,w,h).data;
        const lum=new Uint8Array(w*h);
        for(let i=0;i<w*h;i++)lum[i]=(px[i*4]*3+px[i*4+1]*6+px[i*4+2])/10;
        corte=psScreenshotCrop(lum,w,h);
      }catch(e){/* sem leitura de pixel: lê a imagem inteira, como antes */}
      const sx=corte?corte.x:0,sy=corte?corte.y:0;
      const sw=corte?corte.width:w,sh=corte?corte.height:h;
      const scale=sw>0&&sw<1800?Math.min(2.2,1800/sw):1;
      const c=document.createElement("canvas");
      c.width=Math.round(sw*scale); c.height=Math.round(sh*scale);
      const ctx=c.getContext("2d");
      try{ctx.filter=comContraste?"grayscale(1) contrast(1.25)":"grayscale(1)"}catch(e){/* erro opcional ignorado de propósito: o fluxo principal segue */}
      ctx.drawImage(img,sx,sy,sw,sh,0,0,c.width,c.height);
      URL.revokeObjectURL(url);
      res(c);
    };
    img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error("image"))};
    img.src=url;
  });
}
async function runPayslipOcr(file){
  const panel=$("payslipPanel");
  panel.classList.remove("hidden");
  $("payslipReview").classList.add("hidden");
  $("ocrStatus").classList.remove("hidden");
  $("ocrFailNote").classList.add("hidden");
  $("ocrStatusText").textContent=t("ocrEngine");
  $("ocrBar").style.width="5%";
  let parsed=null,failed=false;
  try{
    await loadTesseract();
    const worker=await Tesseract.createWorker("jpn",1,{logger:m=>{
      if(m.status==="recognizing text"){$("ocrStatusText").textContent=t("ocrReading",{pct:Math.round((m.progress||0)*100)});$("ocrBar").style.width=(10+Math.round((m.progress||0)*85))+"%"}
    }});
    // V6.1.5: sem isto o Tesseract.js usa o modo de bloco único e a
    // folha inteira sai fragmentada (os totais somem do texto). O modo
    // automático (3) segmenta a folha em linhas, como o parser espera.
    // V6.7.3: sem user_defined_dpi o Tesseract chuta a resolução do
    // canvas e a folha inteira sai fragmentada (só o nome da empresa
    // lia). Com 300 dpi a mesma foto lê rótulos e valores.
    await worker.setParameters({tessedit_pageseg_mode:"3",user_defined_dpi:"300",preserve_interword_spaces:"1"});
    const lerFoto=async(comContraste)=>{
      const canvas=await payslipPreprocess(file,comContraste);
      const {data}=await worker.recognize(canvas);
      return parsePayslip(data&&data.text?data.text:"",data);
    };
    parsed=await lerFoto(false);
    if(!psParsedFecha(parsed)){
      // Foto de papel com sombra pode pedir contraste: segunda
      // leitura só quando a primeira não fechou, juntando o melhor
      // das duas (totais que fecham a conta mandam).
      const alt=await lerFoto(true);
      parsed=psMergeParsed(parsed,alt);
    }
    await worker.terminate();
    if(!parsed.gross&&!parsed.net&&!parsed.earnings.length&&!parsed.deductions.length)failed=true;
  }catch(e){ failed=true; }
  $("ocrStatus").classList.add("hidden");
  openPayslipReview(parsed||{gross:null,net:null,days:null,otHours:null,nightHours:null,earnings:[],deductions:[]},failed);
}
// ---------- V5.7: tela de conferência ----------
let psKindOfSelect=null;
function termOptions(kind,selected){
  let html=`<option value="">${esc(t("psCustom"))}</option>`;
  for(const term of PAYSLIP_TERMS){
    if(term.kind!==kind)continue;
    html+=`<option value="${term.id}"${term.id===selected?" selected":""}>${esc(termText(term,"name"))}</option>`;
  }
  return html;
}
function psLineRow(line,kind){
  const row=document.createElement("div");row.className="psLine";row.dataset.kind=kind;
  const sel=document.createElement("select");sel.className="psTerm";sel.innerHTML=termOptions(kind,line.term||"");
  const label=document.createElement("input");label.className="psLabel";label.type="text";label.value=line.label||"";label.placeholder=t("psLineName");
  const amount=document.createElement("input");amount.className="psAmount";amount.type="text";amount.inputMode="numeric";amount.min="0";amount.value=line.amount!=null?line.amount:"";
  const del=document.createElement("button");del.type="button";del.className="psDel";del.textContent="✕";
  del.onclick=()=>{row.remove();updatePsCheck()};
  sel.onchange=()=>{
    if(sel.value){const term=PAYSLIP_TERMS.find(x=>x.id===sel.value);if(term)label.value=term.match[0]}
    updatePsCheck();
  };
  label.addEventListener("input",updatePsCheck);
  amount.addEventListener("input",updatePsCheck);
  row.append(sel,label,amount,del);
  return row;
}
function renderPsLines(parsed){
  const eBox=$("psEarnLines"),dBox=$("psDedLines");
  eBox.innerHTML="";dBox.innerHTML="";
  (parsed.earnings||[]).forEach(l=>eBox.appendChild(psLineRow(l,"earn")));
  (parsed.deductions||[]).forEach(l=>dBox.appendChild(psLineRow(l,"ded")));
}
function readPsLines(){
  const out={earnings:[],deductions:[]};
  document.querySelectorAll("#payslipReview .psLine").forEach(row=>{
    const term=row.querySelector(".psTerm").value;
    const label=row.querySelector(".psLabel").value.trim();
    const amount=Number(row.querySelector(".psAmount").value)||0;
    if(!label&&!amount)return;
    const line={label:label||(term?PAYSLIP_TERMS.find(x=>x.id===term)?.match[0]||"":""),amount,term:term||""};
    if(row.dataset.kind==="earn")out.earnings.push(line);else out.deductions.push(line);
  });
  return out;
}
function psNum(id){const v=Number(($(id).value||"").replace(",","."));return isNaN(v)?0:v}
function updatePsCheck(){
  const lines=readPsLines();
  const sumE=lines.earnings.reduce((a,l)=>a+l.amount,0);
  const sumD=lines.deductions.reduce((a,l)=>a+l.amount,0);
  const g=psNum("psGross"),n=psNum("psNet");
  const el=$("psCheck");
  let diff=0;
  if(g&&sumE)diff=Math.max(diff,Math.abs(g-sumE));
  if(g&&n)diff=Math.max(diff,Math.abs((g-(sumD||g-n))-n));
  if(g&&sumE&&!diff&&(!n||Math.abs(g-sumD-n)<1)){el.textContent=t("psCheckOk");el.className="psCheck ok"}
  else if(diff>0){el.textContent=t("psCheckWarn",{diff:money(diff)});el.className="psCheck warn"}
  else{el.textContent="";el.className="psCheck"}
}
function openPayslipReview(parsed,failed){
  $("payslipPanel").classList.remove("hidden");
  $("payslipReview").classList.remove("hidden");
  $("ocrFailNote").classList.toggle("hidden",!failed);
  $("psGross").value=parsed.gross!=null?parsed.gross:"";
  $("psNet").value=parsed.net!=null?parsed.net:"";
  $("psDays").value=parsed.days!=null?parsed.days:"";
  $("psOt").value=parsed.otHours!=null?Math.round(parsed.otHours*100)/100:"";
  $("psNight").value=parsed.nightHours!=null?Math.round(parsed.nightHours*100)/100:"";
  $("psEmployer").value=(monthlySnapshot(monthlyKey())?.employer)||($("employerName")?.value||"");
  renderPsLines(parsed);
  updatePsCheck();
  $("payslipPanel").scrollIntoView({behavior:"smooth",block:"start"});
}
const PS_MANDATORY=new Set(["healthIns","careIns","pension","employmentIns","incomeTax","residentTax"]);
function savePayslip(){
  const gross=psNum("psGross"),net=psNum("psNet");
  if(!gross||!net){alert(t("psNeedValues"));return}
  const lines=readPsLines();
  const sumD=lines.deductions.reduce((a,l)=>a+l.amount,0);
  const dedTotal=sumD>0?sumD:(gross-net);
  const mandatory=lines.deductions.filter(l=>PS_MANDATORY.has(l.term)).reduce((a,l)=>a+l.amount,0);
  const bonusLine=lines.earnings.find(l=>l.term==="bonusPay");
  const ot=psNum("psOt"),night=psNum("psNight");
  const key=monthlyKey();
  const psSnap={
    gross,net,
    bonus:bonusLine?bonusLine.amount:0,
    mandatoryDeductions:mandatory,
    otherDeductions:Math.max(0,dedTotal-mandatory),
    deductions:dedTotal,
    updatedAt:Date.now(),
    mode,deductionMode:$("deductionMode")?.value||"percent",
    normalHours:0,overtimeHours:ot,offHours:0,offPercent:val("offPercent"),
    nightHours:night,nightDays:0,
    source:"payslip",payslipAt:Date.now(),
    daysWorked:psNum("psDays")||null,
    raiox:{earnings:lines.earnings,deductions:lines.deductions,savedAt:Date.now()}
  };
  const psEmp=(($("psEmployer").value||"").trim())||(monthlySnapshot(key)?.employer||"");
  if(psEmp){
    psSnap.employer=psEmp;
    const empInput=$("employerName");
    if(empInput&&empInput.value.trim()!==psEmp){empInput.value=psEmp;localStorage.setItem(SETTINGS_PREFIX+"employerName",psEmp)}
  }
  // V6.2: salvar leitura nova guarda o estado anterior (Desfazer) e
  // preserva o cfg do mês e o bônus lançado à parte.
  pushUndo(key);
  const prevSnapPs=monthlySnapshot(key);
  if(prevSnapPs?.cfg)psSnap.cfg=prevSnapPs.cfg;
  if(prevSnapPs?.bonusEntry)psSnap.bonusEntry=prevSnapPs.bonusEntry;
  saveMonthlySnapshot(key,psSnap);
  refreshMonthEstimate(key);
  $("payslipPanel").classList.add("hidden");
  renderPayslipCard();renderBonusCard();renderDashboard();renderHome();
  alert(t("psSavedMsg"));
  openCompare();
}
// ---------- V6.2: comparação holerite × dias lançados ----------
// Depois de salvar a leitura, o app compara os valores oficiais do
// holerite com a estimativa dos dias lançados à mão e mostra onde
// difere (bruto, líquido, dias, extras e noturnas).
function compareRows(){
  const key=monthlyKey();
  const snap=monthlySnapshot(key);
  if(!snap||snap.source!=="payslip")return null;
  const agg=monthDayAgg(ACTIVE_BASES,key);
  const rows=[];
  const moneyRow=(label,slip,manual)=>{
    if(slip==null&&manual==null)return;
    rows.push({label,slip,manual,fmt:"money"});
  };
  const numRow=(label,slip,manual,fmt)=>{
    if(slip==null&&manual==null)return;
    rows.push({label,slip,manual,fmt});
  };
  let estG=snap.estGross??null, estN=snap.estNet??null;
  if(estN==null){
    const est=liveEstFor(ACTIVE_BASES,activeEmployee,key,snap);
    if(est){estG=est.gross;estN=est.net;}
  }
  moneyRow(t("cmpGross"),snap.gross,estG);
  moneyRow(t("cmpNet"),snap.net,estN);
  numRow(t("cmpDays"),snap.daysWorked!=null?Number(snap.daysWorked):null,agg.days||null,"num");
  numRow(t("cmpHours"),null,agg.hours||null,"hours");
  numRow(t("cmpOt"),snap.overtimeHours!=null?Number(snap.overtimeHours):null,(agg.overtime+agg.offHours)||null,"hours");
  numRow(t("cmpNight"),snap.nightHours!=null?Number(snap.nightHours):null,agg.night||null,"hours");
  return rows;
}
function openCompare(){
  const panel=$("comparePanel");
  if(!panel)return;
  const rows=compareRows();
  if(!rows){panel.classList.add("hidden");return}
  const fmtVal=(v,fmt)=>{
    if(v==null)return "—";
    if(fmt==="money")return money(v);
    if(fmt==="hours")return fmtHours(v);
    return String(Math.round(v*10)/10).replace(".",decSep());
  };
  const body=rows.map(r=>{
    let diff="—";
    if(r.slip!=null&&r.manual!=null){
      const d=r.manual-r.slip;
      const tol=r.fmt==="money"?1:0.01;
      diff=Math.abs(d)<=tol?t("cmpEqual"):(d>0?"+":"−")+fmtVal(Math.abs(d),r.fmt);
    }
    return `<tr><td>${esc(r.label)}</td><td>${fmtVal(r.slip,r.fmt)}</td><td>${fmtVal(r.manual,r.fmt)}</td><td>${diff}</td></tr>`;
  }).join("");
  $("compareBody").innerHTML=`<table class="cmpTable"><thead><tr><th></th><th>${esc(t("cmpSlip"))}</th><th>${esc(t("cmpManual"))}</th><th>${esc(t("cmpDiff"))}</th></tr></thead><tbody>${body}</tbody></table><p class="pairHint">${esc(t("cmpNote"))}</p>`;
  panel.classList.remove("hidden");
}
// ---------- V6.2: estimativas de shakai hoken e juminzei ----------
// Projeções A PARTIR do holerite salvo, sempre rotuladas ESTIMATIVA:
// shakai = soma das linhas de seguro do holerite (mês e ano);
// juminzei = linha do holerite × 12 quando ela existe; quando não
// existe (1º ano), estima pela faixa de renda anual (dedução de
// salário + dedução básica + seguros, ~10% + taxa por pessoa).
function salaryIncomeDeduction(g){
  if(g<=0)return 0;
  if(g<=1625000)return 550000;
  if(g<=1800000)return g*0.4-100000;
  if(g<=3600000)return g*0.3+80000;
  if(g<=6600000)return g*0.2+440000;
  if(g<=8500000)return g*0.1+1100000;
  return 1950000;
}
function payslipEstimates(snap){
  if(!snap||!snap.raiox)return null;
  const find=id=>{
    const l=(snap.raiox.deductions||[]).find(x=>x.term===id);
    return l?Number(l.amount)||0:0;
  };
  const shakai=find("healthIns")+find("careIns")+find("pension")+find("employmentIns");
  if(shakai<=0&&!find("residentTax"))return null;
  const shakaiYear=shakai*12;
  const jtMonth=find("residentTax");
  let jtYear,jtFromSlip=jtMonth>0;
  if(jtFromSlip)jtYear=jtMonth*12;
  else{
    const bonusThis=Number(snap.bonus)||0;
    const cfg=snap.cfg||null;
    const extraBonus=(cfg?Number(parseNum(cfg.summerBonus||""))||0:val("summerBonus"))+(cfg?Number(parseNum(cfg.winterBonus||""))||0:val("winterBonus"));
    const annualGross=Math.max(0,(Number(snap.gross)||0)-bonusThis)*12+extraBonus;
    const taxable=Math.max(0,annualGross-salaryIncomeDeduction(annualGross)-430000-shakaiYear);
    jtYear=Math.round(taxable*0.10)+5000;
  }
  return {shakai,shakaiYear,jtYear,jtFromSlip};
}
function estimatesHtml(snap){
  const est=payslipEstimates(snap);
  if(!est)return "";
  return `<div class="estBox"><h3>${esc(t("estBoxTitle"))} <span class="estTag">${esc(t("estTag"))}</span></h3>
    <div class="raioxLine"><div class="raioxHead"><span class="raioxName">${esc(t("estShakaiMonth"))}</span><strong>${money(est.shakai)}</strong></div></div>
    <div class="raioxLine"><div class="raioxHead"><span class="raioxName">${esc(t("estShakaiYear"))}</span><strong>${money(est.shakaiYear)}</strong></div></div>
    <div class="raioxLine"><div class="raioxHead"><span class="raioxName">${esc(t("estJuminzeiYear"))}</span><strong>${money(est.jtYear)}</strong></div></div>
    <p class="psDisclaimer">${esc(t("estNote"))}</p></div>`;
}
// ---------- V6.2: bônus por caminho próprio ----------
// O bônus tem demonstrativo próprio: entra por este botão, vai pro
// campo bonusEntry do mês e soma no total exibido — NUNCA sobrescreve
// o resumo do salário nem os valores do holerite (a armadilha de
// dezembro/2026 não se repete).
function renderBonusCard(){
  const st=$("bonusStatus"),rm=$("bonusRemove");
  if(!st)return;
  const snap=monthlySnapshot(monthlyKey());
  const be=snap?.bonusEntry;
  if(be&&Number(be.net)>0){
    st.textContent=t("bonusLine",{v:money(Number(be.net))});
    st.classList.remove("hidden");
    if(rm)rm.classList.remove("hidden");
  }else{
    st.classList.add("hidden");
    if(rm)rm.classList.add("hidden");
  }
}
function saveBonus(){
  const net=psNum("bonusNet");
  if(!net){alert(t("bonusNeedValue"));return}
  const gross=psNum("bonusGross")||net;
  const key=monthlyKey();
  pushUndo(key);
  const snap=monthlySnapshot(key)||{estOnly:true};
  snap.bonusEntry={net,gross,at:Date.now()};
  saveMonthlySnapshot(key,snap);
  refreshMonthEstimate(key);
  $("bonusPanel").classList.add("hidden");
  renderBonusCard();renderDashboard();renderHome();
  alert(t("bonusSavedMsg"));
}
function removeBonus(){
  const key=monthlyKey();
  const snap=monthlySnapshot(key);
  if(!snap||!snap.bonusEntry)return;
  pushUndo(key);
  delete snap.bonusEntry;
  saveMonthlySnapshot(key,snap);
  renderBonusCard();renderDashboard();renderHome();
}
// ---------- V6.2: leitura de holerite salva, reaberta e editável ----------
function openSavedPayslip(){
  const snap=monthlySnapshot(monthlyKey());
  if(!snap||!snap.raiox)return;
  openPayslipReview({
    gross:snap.gross,net:snap.net,
    days:snap.daysWorked,otHours:snap.overtimeHours,nightHours:snap.nightHours,
    earnings:snap.raiox.earnings||[],deductions:snap.raiox.deductions||[]
  },false);
}
// ---------- V6.2: Exportar Excel (.xlsx) ----------
// XLSX mínimo gerado no aparelho, sem biblioteca externa (funciona
// offline): um ZIP sem compressão com as partes de planilha. Valores
// em ienes (¥) — nunca mistura moedas na mesma coluna.
const CRC_TABLE=(()=>{const tb=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;tb[n]=c>>>0}return tb})();
function crc32(bytes){
  let c=0xFFFFFFFF;
  for(let i=0;i<bytes.length;i++)c=CRC_TABLE[(c^bytes[i])&0xFF]^(c>>>8);
  return (c^0xFFFFFFFF)>>>0;
}
function zipStore(files){
  const enc=new TextEncoder();
  const chunks=[];const central=[];
  let offset=0;
  for(const f of files){
    const name=enc.encode(f.name);
    const data=typeof f.data==="string"?enc.encode(f.data):f.data;
    const crc=crc32(data);
    const lh=new DataView(new ArrayBuffer(30));
    lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(8,0,true);
    lh.setUint32(10,crc,true);lh.setUint32(14,data.length,true);lh.setUint32(18,data.length,true);
    lh.setUint16(26,name.length,true);
    chunks.push(new Uint8Array(lh.buffer),name,data);
    const ch=new DataView(new ArrayBuffer(46));
    ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);
    ch.setUint32(16,crc,true);ch.setUint32(20,data.length,true);ch.setUint32(24,data.length,true);
    ch.setUint16(28,name.length,true);ch.setUint32(42,offset,true);
    central.push(new Uint8Array(ch.buffer),name);
    offset+=30+name.length+data.length;
  }
  const cdSize=central.reduce((a,c)=>a+c.length,0);
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,cdSize,true);end.setUint32(16,offset,true);
  return new Blob([...chunks,...central,new Uint8Array(end.buffer)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function xlsxEscape(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function sheetXml(rows){
  const body=rows.map((row,i)=>{
    const cells=row.map((v,j)=>{
      const ref=String.fromCharCode(65+j)+(i+1);
      if(v&&typeof v==="object"&&Number.isFinite(v.pct))return `<c r="${ref}" s="1"><v>${v.pct}</v></c>`;
      if(typeof v==="number"&&Number.isFinite(v))return `<c r="${ref}"><v>${Math.round(v*100)/100}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t>${xlsxEscape(v==null?"":v)}</t></is></c>`;
    }).join("");
    return `<row r="${i+1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}
function buildXlsxBlob(dayRows,sumRows){
  const files=[
    {name:"[Content_Types].xml",data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`},
    {name:"_rels/.rels",data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
    {name:"xl/workbook.xml",data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xlsxEscape(t("xlsxSheetDays"))}" sheetId="1" r:id="rId1"/><sheet name="${xlsxEscape(t("xlsxSheetSummary"))}" sheetId="2" r:id="rId2"/></sheets></workbook>`},
    {name:"xl/_rels/workbook.xml.rels",data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`},
    {name:"xl/styles.xml",data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`},
    {name:"xl/worksheets/sheet1.xml",data:sheetXml(dayRows)},
    {name:"xl/worksheets/sheet2.xml",data:sheetXml(sumRows)}
  ];
  return zipStore(files);
}
function exportExcel(){
  const key=monthlyKey();
  const rate=dayRateForMonth(key);
  const dayRows=[[t("xlsxColDate"),t("xlsxColIn"),t("xlsxColOut"),t("xlsxColBreaks"),t("xlsxColHours"),t("xlsxColNormal"),t("xlsxColOt"),t("xlsxColNight"),t("xlsxColOff"),t("xlsxColYukiu"),t("xlsxColPay"),t("xlsxColNote")]];
  for(const dk of periodDayKeys(key)){
    const data=dayData(dk);
    if(!data)continue;
    const c=calcDayFor(dk,data);
    const yk=Number(data.yukiu)||0;
    const absent=Number(data.absence||0)>0;
    if(!c.worked&&!yk&&!absent)continue;
    const brk=dayBreaks(data).map(b=>`${b.out||""}–${b.in||""}`).join(", ");
    dayRows.push([dk,data.in||"",data.out||"",brk,Math.round((c.hours||0)*100)/100,Math.round((c.normal||0)*100)/100,Math.round((c.overtime||0)*100)/100,Math.round((c.night||0)*100)/100,c.offRate!=null?c.offRate:"",yk||"",Math.round(dayPay(c,rate)),(absent?t("histAbsence")+(data.note?" · ":""):"")+(data.note||"")]);
  }
  const s=monthStats(key);
  const pctCell=(parte,todo)=>(parte!=null&&todo)?{pct:parte/todo}:"";
  const dedTotal=(s.displayGross!=null&&s.displayNet!=null)?s.displayGross-s.displayNet:null;
  const sumRows=[
    [t("xlsxMonth"),monthName(key)+" ("+periodLabel(key)+")",t("xlsxPctGross")],
    [t("xlsxSumGross"),s.displayGross!=null?Math.round(s.displayGross):"",pctCell(s.displayGross,s.displayGross)],
    [t("xlsxSumDed"),dedTotal!=null?Math.round(dedTotal):"",pctCell(dedTotal,s.displayGross)],
    [t("xlsxSumNet"),s.displayNet!=null?Math.round(s.displayNet):"",pctCell(s.displayNet,s.displayGross)],
    [t("xlsxSumEstGross"),s.estGross!=null?Math.round(s.estGross):"",pctCell(s.estGross,s.estGross)],
    [t("xlsxSumEstNet"),s.estNet!=null?Math.round(s.estNet):"",pctCell(s.estNet,s.estGross)],
    [t("xlsxSumBonus"),s.bonusEntryNet||0],
    [t("xlsxSumDays"),s.days],
    [t("xlsxSumHours"),Math.round(s.hours*100)/100]
  ];
  const blob=buildXlsxBlob(dayRows,sumRows);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download=`salario-${key}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
// ---------- V5.7: Raio-X do mês ----------
function raioxLineHtml(line,bruto){
  const term=line.term?PAYSLIP_TERMS.find(x=>x.id===line.term):null;
  const name=term?termText(term,"name"):(line.label||"—");
  const orig=term&&line.label&&line.label!==termText(term,"name")?`<span class="raioxOrig">${esc(line.label)}</span>`:"";
  const body=term
    ?`<div class="raioxDesc">${esc(termText(term,"desc"))}</div><div class="raioxCheck">✔️ ${esc(termText(term,"check"))}</div>`
    :`<div class="raioxDesc">${esc(t("raioxUnknown"))} — ${esc(t("raioxUnknownNote"))}</div>`;
  const pct=formatarPorcento(line.amount||0,bruto);
  const largura=bruto>0?Math.min(100,Math.max(0,(line.amount||0)/bruto*100)):0;
  const barra=pct?`<div class="raioxBar" aria-hidden="true"><span style="width:${largura.toFixed(1)}%"></span></div>`:"";
  return `<div class="raioxLine"><div class="raioxHead"><span class="raioxName">${esc(name)} ${orig}</span><strong>${money(line.amount||0)}${pctDoBrutoHtml(line.amount||0,bruto)}</strong></div>${barra}${body}</div>`;
}
function openRaiox(key=monthlyKey()){
  const snap=monthlySnapshot(key);
  if(!snap||!snap.raiox)return;
  $("raioxTitle").textContent=t("raioxTitle",{month:monthName(key)});
  const bruto=snap.gross||0;
  const pctLiquido=bruto>0?Math.round((snap.net||0)/bruto*1000)/10:null;
  const pctDescontos=pctLiquido==null?null:Math.round((100-pctLiquido)*10)/10;
  const rotuloPct=p=>p==null?"":` <span class="pctDoBruto">${esc(t("pctOfGross",{pct:formatarPctNumero(p)}))}</span>`;
  let html=`<div class="raioxTotals"><div><span>${esc(t("resGross"))}</span><strong>${money(bruto)}</strong></div><div><span>${esc(t("resTotalDed"))}</span><strong>${money(snap.deductions||0)}${rotuloPct(pctDescontos)}</strong></div><div><span>${esc(t("resNet"))}</span><strong>${money(snap.net||0)}${rotuloPct(pctLiquido)}</strong></div></div>`;
  if(snap.raiox.earnings.length){html+=`<h3>${esc(t("psEarnTitle"))}</h3>`+snap.raiox.earnings.map(l=>raioxLineHtml(l,bruto)).join("")}
  if(snap.raiox.deductions.length){html+=`<h3>${esc(t("psDedTitle"))}</h3>`+snap.raiox.deductions.map(l=>raioxLineHtml(l,bruto)).join("")}
  html+=estimatesHtml(snap);
  $("raioxBody").innerHTML=html;
  $("raioxPanel").classList.remove("hidden");
  $("raioxPanel").scrollIntoView({behavior:"smooth",block:"start"});
}
function renderPayslipArchive(){
  const box=$("payslipArchive");if(!box)return;
  const prefix=MONTHLY_STORAGE+"-";
  const keys=[];
  for(let i=0;i<localStorage.length;i++){
    const storageKey=localStorage.key(i);
    if(!storageKey||!storageKey.startsWith(prefix))continue;
    const key=storageKey.slice(prefix.length);
    if(!/^\d{4}-\d{2}$/.test(key))continue;
    const snap=snapshotFor(ACTIVE_BASES,key);
    if(snap&&snap.source==="payslip"&&snap.raiox)keys.push({key,snap});
  }
  keys.sort((a,b)=>b.key.localeCompare(a.key));
  let html=`<h3>${esc(t("archiveTitle"))}</h3><p>${esc(t("archiveHint"))}</p>`;
  if(!keys.length)html+=`<p class="searchEmpty">${esc(t("archiveEmpty"))}</p>`;
  else html+=keys.map(({key,snap})=>`<button class="archiveMonth" type="button" data-archive-month="${esc(key)}"><span>${esc(monthName(key))}</span><strong>${money(snap.net||0)}</strong></button>`).join("");
  box.innerHTML=html;
  box.querySelectorAll("[data-archive-month]").forEach(btn=>btn.onclick=()=>openRaiox(btn.dataset.archiveMonth));
}
function searchNormalize(value){return String(value==null?"":value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase()}
const SEARCH_FIELD_LABELS={gross:"resGross",net:"resNet",deductions:"resTotalDed",daysWorked:"psDaysLbl",days:"psDaysLbl",otHours:"psOtLbl",nightHours:"psNightLbl",employer:"psEmployerLbl",note:"noteLabel",in:"labelIn",out:"labelOut",hours:"xlsxColHours",normal:"xlsxColNormal",overtime:"xlsxColOt",night:"xlsxColNight",absence:"dayAbsenceLabel",yukiu:"dayYukiuLabel",hourlyRate:"hourlyRate",monthlySalary:"monthlySalary",baseHours:"baseHours",nightPercent:"nightPercent",deduction:"deductionPct",rentDeduction:"rentDeduction",incomeTax:"incomeTax",employmentInsurance:"employmentInsurance"};
function searchFieldLabel(path){const key=String(path||"").split(".").filter(Boolean).pop()||"";return SEARCH_FIELD_LABELS[key]?t(SEARCH_FIELD_LABELS[key]):key.replace(/([a-z])([A-Z])/g,"$1 $2")}
function globalSearchItems(){
  const entries=[];
  const prefixDays=ACTIVE_BASES.days+"-",prefixMonths=ACTIVE_BASES.months+"-",prefixSettings=ACTIVE_BASES.settings;
  const blocked=/(?:key|url|drive|password|senha|secret|token|auth|backup|sync|email|deviceowner|activeemployee|lang|screen)/i;
  function addTree(value,baseLabel,path,meta,depth=0){
    if(depth>5||entries.length>7000||value==null)return;
    if(typeof value==="string"||typeof value==="number"||typeof value==="boolean"){
      const shown=String(value).trim();if(!shown||shown.length>600||blocked.test(path))return;
      const field=searchFieldLabel(path);
      entries.push({title:field?`${baseLabel} · ${field}`:baseLabel,text:shown,meta});return;
    }
    if(Array.isArray(value)){value.forEach((item,i)=>addTree(item,baseLabel,`${path}.${i}`,meta,depth+1));return}
    if(typeof value==="object")Object.entries(value).forEach(([k,v])=>addTree(v,baseLabel,path?`${path}.${k}`:k,meta,depth+1));
  }
  for(let i=0;i<localStorage.length&&entries.length<7000;i++){
    const storageKey=localStorage.key(i);
    if(!storageKey||blocked.test(storageKey))continue;
    const otherEmployeeData=employees.some(emp=>{
      if(emp.id===activeEmployee.id)return false;
      const bases=employeeBases(emp);
      return [bases.days+"-",bases.months+"-",bases.settings].some(p=>storageKey.startsWith(p));
    });
    if(otherEmployeeData)continue;
    let raw;try{raw=localStorage.getItem(storageKey)}catch(e){continue}
    if(raw==null||raw.length>100000)continue;
    const dayMatch=storageKey.startsWith(prefixDays)?storageKey.slice(prefixDays.length).match(/^\d{4}-\d{2}-\d{2}$/):null;
    const monthKey=storageKey.startsWith(prefixMonths)?storageKey.slice(prefixMonths.length):"";
    const isMonth= /^\d{4}-\d{2}$/.test(monthKey);
    const isSetting=storageKey.startsWith(prefixSettings)&&!storageKey.startsWith(prefixDays)&&!storageKey.startsWith(prefixMonths);
    if(!dayMatch&&!isMonth&&!isSetting)continue;
    let value=raw;try{value=JSON.parse(raw)}catch(e){/* configurações de texto simples continuam pesquisáveis */}
    const date=dayMatch?dayMatch[0]:isMonth?monthKey:"";
    const dateText=date?new Date(`${date}${date.length===7?"-01":""}T12:00:00`).toLocaleDateString(LOCALES[LANG],date.length===7?{month:"long",year:"numeric"}:{day:"numeric",month:"long",year:"numeric"}):"";
    const kind=dayMatch?t("searchDay"):isMonth?t("searchMonth"):t("searchSetting");
    const meta=dayMatch?{type:"day",date}:isMonth?{type:"month",date}: {type:"setting",key:storageKey};
    addTree(value,dateText?`${kind} · ${dateText}`:`${kind} · ${storageKey.replace(prefixSettings,"")}`,storageKey,meta);
    if(isMonth&&value&&value.raiox){
      for(const line of [...(value.raiox.earnings||[]),...(value.raiox.deductions||[])]){
        const term=PAYSLIP_TERMS.find(x=>x.id===line.term);
        if(term)entries.push({title:`${kind} · ${dateText} · ${termText(term,"name")}`,text:`${line.label||""} ${termText(term,"desc")} ${termText(term,"check")} ${line.amount||""}`,meta});
      }
    }
  }
  return entries;
}
function runGlobalSearch(){
  const input=$("globalSearchInput"),results=$("globalSearchResults");if(!input||!results)return;
  const query=searchNormalize(input.value).trim();
  if(!query){results.innerHTML=`<p class="searchEmpty">${esc(t("searchStart"))}</p>`;return}
  const terms=query.split(/\s+/).filter(Boolean);
  const matches=globalSearchItems().filter(item=>{const text=searchNormalize(item.title+" "+item.text);return terms.every(term=>text.includes(term))}).slice(0,12);
  if(!matches.length){results.innerHTML=`<p class="searchEmpty">${esc(t("searchNoResults"))}</p>`;return}
  results.innerHTML=matches.map((item,i)=>`<button type="button" class="searchResult" data-search-result="${i}"><strong>${esc(item.title)}</strong><span>${esc(item.text.length>150?item.text.slice(0,147)+"…":item.text)}</span></button>`).join("");
  results.querySelectorAll("[data-search-result]").forEach((button,i)=>button.onclick=()=>{
    const meta=matches[i].meta;
    if(meta.type==="day"){
      const [y,m]=meta.date.split("-").map(Number);viewDate=new Date(y,m-1,1);showScreen("jornada");renderCalendar();openDay(meta.date);
    }else if(meta.type==="month"){
      const [y,m]=meta.date.split("-").map(Number);viewDate=new Date(y,m-1,1);showScreen("inicio");renderHome();renderDashboard();renderPayslipCard();
      const snap=monthlySnapshot(meta.date);if(snap&&snap.raiox){showScreen("calculadora");openRaiox(meta.date)}
    }else{showScreen("ajustes")}
    $("globalSearchPanel").classList.add("hidden");$("globalSearchToggle").setAttribute("aria-expanded","false");
  });
}
function initGlobalSearch(){
  const panel=$("globalSearchPanel"),toggle=$("globalSearchToggle"),input=$("globalSearchInput"),close=$("globalSearchClose");
  if(!panel||!toggle||!input||!close)return;
  toggle.setAttribute("aria-expanded","false");
  toggle.onclick=()=>{const open=panel.classList.toggle("hidden")===false;toggle.setAttribute("aria-expanded",open?"true":"false");if(open){runGlobalSearch();input.focus()}};
  close.onclick=()=>{panel.classList.add("hidden");toggle.setAttribute("aria-expanded","false");toggle.focus()};
  input.addEventListener("input",runGlobalSearch);
  const archiveBtn=$("payslipArchiveBtn"),archive=$("payslipArchive");
  if(archiveBtn&&archive)archiveBtn.onclick=()=>{const open=archive.classList.toggle("hidden")===false;archiveBtn.setAttribute("aria-expanded",open?"true":"false");if(open)renderPayslipArchive()};
}
// ---------- V5.7: cartão do holerite ----------
function renderPayslipCard(){
  const btn=$("payslipBtn");if(!btn)return;
  const key=monthlyKey();
  btn.textContent=t("slipBtn",{month:monthName(key)});
  const snap=monthlySnapshot(key);
  $("raioxBtn").classList.toggle("hidden",!(snap&&snap.raiox));
  const cb=$("compareBtn");
  if(cb)cb.classList.toggle("hidden",!(snap&&snap.raiox&&snap.source==="payslip"));
  const eb=$("psEditBtn");
  if(eb)eb.classList.toggle("hidden",!(snap&&snap.raiox));
  if(!(snap&&snap.raiox))$("comparePanel")?.classList.add("hidden");
  const chk=$("slipChecked");
  if(snap&&snap.source==="payslip"&&snap.payslipAt){
    chk.textContent=t("slipChecked",{date:new Date(snap.payslipAt).toLocaleDateString(LOCALES[LANG])})+(snap.employer?" · 🏭 "+snap.employer:"");
    chk.classList.remove("hidden");
  }else chk.classList.add("hidden");
}

function snapshotFor(bases,key){
  try{return JSON.parse(localStorage.getItem(bases.months+"-"+key)||"null")}catch(e){return null}
}
function monthlySnapshot(key){return snapshotFor(ACTIVE_BASES,key)}
function saveMonthlySnapshot(key,data){
  localStorage.setItem(MONTHLY_STORAGE+"-"+key,JSON.stringify(data));
}
// ================= V6.2 =================
// Agregados dos dias lançados de um mês (base de todas as estimativas
// e da comparação holerite × manual).
function monthDayAgg(bases,key){
  let normal=0,overtime=0,night=0,nightDays=0,days=0,offWeighted=0,offHours=0,hours=0;
  for(const dk of periodDayKeys(key,cycleCloseDayFor(bases.settings))){
    const data=dayDataFor(bases,dk);
    if(!data)continue;
    const c=calcDayFor(dk,data,bases);
    if(!c.worked)continue;
    days++;hours+=c.hours;normal+=c.normal;overtime+=c.overtime;night+=c.night;
    offWeighted+=c.off*(1+(c.offRate||0)/100);offHours+=c.off;
    if(c.nightDay)nightDays++;
  }
  return {normal,overtime,night,nightDays,days,offWeighted,offHours,hours};
}
// Valores exibidos de um mês a partir do snapshot salvo: o holerite
// (quando existe) é a verdade; a estimativa dos dias (estGross/estNet)
// preenche quando não há holerite e aparece AO LADO quando há. O bônus
// lançado à parte (demonstrativo próprio) soma no exibido sem tocar
// nos valores do holerite.
// Estimativa calculada na hora (sem gravar) — usada para exibir a
// estimativa ao lado do holerite mesmo antes da primeira edição de
// dia depois da leitura.
function liveEstFor(bases,emp,key,snap){
  const [y,m]=key.split("-").map(Number);
  const agg=monthDayAgg(bases,key);
  return estimateFor(emp,agg,new Date(y,m-1,1),(snap&&snap.cfg)||null);
}
function displayValues(snap){
  const gross=snap?.gross??null, net=snap?.net??null;
  const estGross=snap?.estGross??null, estNet=snap?.estNet??null;
  let displayGross=gross, displayNet=net;
  if(displayNet==null&&estNet!=null){displayGross=estGross;displayNet=estNet;}
  const be=snap?.bonusEntry;
  const bonusEntryNet=(be&&Number(be.net)>0)?Number(be.net):0;
  const slipHasBonus=(snap?.raiox?.earnings||[]).some(l=>l.term==="bonusPay"&&Number(l.amount)>0);
  if(bonusEntryNet>0&&!slipHasBonus&&displayNet!=null){
    displayNet+=bonusEntryNet;
    if(displayGross!=null)displayGross+=Number(be.gross||be.net)||0;
  }
  return {gross,net,estGross,estNet,displayGross,displayNet,hasPayslip:snap?.source==="payslip",bonusEntryNet};
}
// Recalcula a estimativa do mês a partir dos dias lançados e grava em
// campos SEPARADOS (estGross/estNet) do snapshot — nunca toca em
// gross/net de um holerite salvo. É o que faz o resumo do mês se
// reescrever sozinho a cada dia salvo/apagado (regra dele, 2026-12-09).
function refreshEstimateFor(emp,key){
  const bases=employeeBases(emp);
  const snap=snapshotFor(bases,key);
  const agg=monthDayAgg(bases,key);
  const [y,m]=key.split("-").map(Number);
  const est=estimateFor(emp,agg,new Date(y,m-1,1),snap?.cfg||null);
  if(!snap&&!est)return null;
  const next=snap?{...snap}:{estOnly:true};
  if(est&&(agg.days>0||est.fromMonthly)){next.estGross=est.gross;next.estNet=est.net;}
  else{delete next.estGross;delete next.estNet;}
  next.estUpdatedAt=Date.now();
  localStorage.setItem(bases.months+"-"+key,JSON.stringify(next));
  return next;
}
function refreshMonthEstimate(key){
  return refreshEstimateFor(activeEmployee,key||monthlyKey());
}
// V6.6.1: quando o ciclo muda (ou na primeira abertura com o padrão
// fecha-dia-15), as estimativas gravadas foram somadas pelo
// agrupamento antigo — recalcula TODAS a partir dos dias lançados,
// período a período. Só os campos de estimativa (estGross/estNet)
// são reescritos: holerite salvo, bônus, cfg e dias ficam intactos.
function refreshAllEstimatesFor(emp){
  const bases=employeeBases(emp);
  const D=cycleCloseDayFor(bases.settings);
  const keys=new Set();
  const mPrefix=bases.months+"-", dPrefix=bases.days+"-";
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i); if(!k)continue;
    if(k.startsWith(mPrefix)&&/^\d{4}-\d{2}$/.test(k.slice(mPrefix.length)))keys.add(k.slice(mPrefix.length));
    else if(k.startsWith(dPrefix)&&/^\d{4}-\d{2}-\d{2}$/.test(k.slice(dPrefix.length)))keys.add(periodKeyOf(k.slice(dPrefix.length),D));
  }
  keys.forEach(key=>refreshEstimateFor(emp,key));
}
// V6.7.4, correção uma vez só (holerite fecha dia 15, paga dia 25 —
// o ciclo estava gravado 26→25, que é o dia do PAGAMENTO, não o do
// fechamento): quem estava em 25 passa a começar 16 e fechar 15, e o
// adicional de folga gravado em 35 volta a 25 (+35% é só feriado
// legal). A marca cycleFixV674 garante que roda uma vez: quem fecha
// dia 25 de verdade pode voltar nos Ajustes e fica. Dias lançados e
// holerites salvos não são tocados; só as estimativas são refeitas.
function applyCycleFixV674(emp){
  const p=employeeBases(emp).settings;
  if(localStorage.getItem(p+"cycleFixV674"))return false;
  try{localStorage.setItem(p+"cycleFixV674","1")}catch(e){/* sem armazenamento: não força nada */}
  let changed=false;
  if(localStorage.getItem(p+"cycleCloseDay")==="25"){
    localStorage.setItem(p+"cycleCloseDay","15");
    localStorage.setItem(p+"cycleStartDay","16");
    changed=true;
  }
  if(localStorage.getItem(p+"offPercent")==="35"){
    localStorage.setItem(p+"offPercent","25");
    changed=true;
  }
  if(changed)refreshAllEstimatesFor(emp);
  return changed;
}
employees.forEach(emp=>applyCycleFixV674(emp));
// ---------- V6.2: Desfazer estilo Excel ----------
// Antes de cada salvamento que mexe no mês (dia, holerite, bônus,
// Calcular, configurações do mês), o estado anterior do mês (e do
// dia, quando é ele que muda) fica guardado. Um toque em Desfazer
// restaura EXATAMENTE esse estado, sem perguntas. Desfazer de novo
// refaz (troca), como no Excel.
function undoKey(){return SETTINGS_PREFIX+"undo"}
function pushUndo(monthKey,dayKey){
  try{
    const rec={monthKey,snap:monthlySnapshot(monthKey),at:Date.now()};
    if(dayKey){rec.dayKey=dayKey;rec.day=rawDay(dayKey);}
    localStorage.setItem(undoKey(),JSON.stringify(rec));
  }catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  renderUndoBtns();
}
function undoRecord(){
  try{return JSON.parse(localStorage.getItem(undoKey())||"null")}catch(e){return null}
}
function undoLast(){
  const rec=undoRecord();
  if(!rec)return;
  const cur={monthKey:rec.monthKey,snap:monthlySnapshot(rec.monthKey),at:Date.now()};
  if(rec.dayKey){cur.dayKey=rec.dayKey;cur.day=rawDay(rec.dayKey);}
  if(rec.snap)localStorage.setItem(MONTHLY_STORAGE+"-"+rec.monthKey,JSON.stringify(rec.snap));
  else localStorage.removeItem(MONTHLY_STORAGE+"-"+rec.monthKey);
  if(rec.dayKey){
    if(rec.day)localStorage.setItem(STORAGE+"-"+rec.dayKey,JSON.stringify(rec.day));
    else localStorage.removeItem(STORAGE+"-"+rec.dayKey);
  }
  try{localStorage.setItem(undoKey(),JSON.stringify(cur))}catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  renderCalendar();renderDashboard();renderHome();renderPayslipCard();renderBonusCard();renderUndoBtns();
  if(selectedKey)openDay(selectedKey);
  alert(t("undoDone"));
}
function renderUndoBtns(){
  const has=!!undoRecord();
  document.querySelectorAll(".undoBtn").forEach(b=>{b.disabled=!has;b.classList.toggle("disabled",!has)});
}
// ---------- V6.2: calculadora individual por mês ----------
// Cada mês guarda a sua própria configuração da calculadora (salário,
// valor-hora, adicionais, descontos e bônus) dentro do snapshot do
// mês (campo cfg). Ao navegar para um mês com cfg salvo, os campos
// mostram os valores DAQUELE mês; editar um campo atualiza o cfg do
// mês exibido (e mantém o valor como padrão geral, como antes).
const CFG_FIELDS=["hourlyRate","monthlySalary","baseHours","nightPercent","nightFixed","mealMonthly","otherAllowance","summerBonus","winterBonus","deduction","employmentInsurance","incomeTax","advanceSalary","utilities","rentDeduction","otherDeduction","offPercent"];
function captureCfg(){
  const cfg={mode,deductionMode:$("deductionMode")?.value||"percent",
    bonusSummerMonth:$("bonusSummerMonth")?.value||"7",bonusWinterMonth:$("bonusWinterMonth")?.value||"12"};
  CFG_FIELDS.forEach(id=>{const el=$(id);if(el)cfg[id]=el.value;});
  return cfg;
}
function applyCfg(cfg){
  if(!cfg)return;
  CFG_FIELDS.forEach(id=>{const el=$(id);if(el&&cfg[id]!=null)el.value=cfg[id];});
  if(cfg.bonusSummerMonth&&$("bonusSummerMonth"))$("bonusSummerMonth").value=cfg.bonusSummerMonth;
  if(cfg.bonusWinterMonth&&$("bonusWinterMonth"))$("bonusWinterMonth").value=cfg.bonusWinterMonth;
  if(cfg.deductionMode&&$("deductionMode")){
    $("deductionMode").value=cfg.deductionMode;
    $("detailedDeductions")?.classList.toggle("hidden",cfg.deductionMode!=="detailed");
  }
  if(cfg.mode==="monthly"||cfg.mode==="hourly"){
    mode=cfg.mode;
    document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x.dataset.mode===mode));
    $("hourlyBox")?.classList.toggle("hidden",mode!=="hourly");
    $("monthlyBox")?.classList.toggle("hidden",mode!=="monthly");
  }
}
function saveMonthCfg(key,cfg){
  const snap=monthlySnapshot(key);
  const next=snap?{...snap}:{estOnly:true};
  next.cfg=cfg;
  saveMonthlySnapshot(key,next);
}
// Os valores "gerais" (padrão) ficam guardados à parte na primeira
// abertura da V6.2: digitar num mês salva o cfg DAQUELE mês e nunca
// altera o padrão — é o que torna os meses independentes de verdade.
function defaultCfg(){
  const raw=localStorage.getItem(SETTINGS_PREFIX+"cfgDefaults");
  if(raw){try{return JSON.parse(raw)}catch(e){/* dado guardado inválido: segue com o padrão seguro */}}
  const cfg=captureCfg();
  try{localStorage.setItem(SETTINGS_PREFIX+"cfgDefaults",JSON.stringify(cfg))}catch(e){/* dado guardado inválido: segue com o padrão seguro */}
  return cfg;
}
function applyMonthCfg(){
  const key=monthlyKey();
  const snap=monthlySnapshot(key);
  // Mês com cfg salvo usa o dele; mês sem cfg usa o padrão guardado —
  // navegar entre meses nunca mistura configurações.
  applyCfg(snap&&snap.cfg?snap.cfg:defaultCfg());
  const note=$("calcMonthNote");
  if(note)note.textContent=t("calcMonthNote",{month:monthName(key)})+" · "+periodLabel(key);
}
let cfgSyncTimer=null;
function scheduleMonthCfgSync(){
  if(cfgSyncTimer)clearTimeout(cfgSyncTimer);
  cfgSyncTimer=setTimeout(()=>{
    cfgSyncTimer=null;
    const key=monthlyKey();
    const cfg=captureCfg();
    const snap=monthlySnapshot(key);
    if(JSON.stringify(snap?.cfg||null)!==JSON.stringify(cfg)){
      pushUndo(key);
      saveMonthCfg(key,cfg);
    }
    refreshMonthEstimate(key);
    renderDashboard();renderHome();
  },500);
}
function deductionValues(gross){
  const detailed=$("deductionMode")?.value==="detailed";
  if(!detailed){
    const total=gross*(val("deduction")/100);
    return {mandatory:total,other:0,total};
  }
  const mandatory=val("employmentInsurance")+val("incomeTax");
  const other=val("advanceSalary")+val("utilities")+val("rentDeduction")+val("otherDeduction");
  return {mandatory,other,total:mandatory+other};
}
function bonusMonths(){
  const s=Number($("bonusSummerMonth")?.value||7);
  const w=Number($("bonusWinterMonth")?.value||12);
  return [s,w];
}
function bonusForMonth(date=viewDate){
  // O bônus é variável: 2 parcelas ao ano (verão e inverno), cada uma com
  // valor próprio preenchido à mão. Só entra no bruto do mês em que cai.
  const m=date.getMonth()+1;
  const [s,w]=bonusMonths();
  let total=0;
  if(m===s)total+=val("summerBonus");
  if(m===w)total+=val("winterBonus");
  return total;
}
function currentCalculatedValues(){
  const rate=hourlyRate();
  const normal=mode==="monthly"?val("monthlySalary"):rate*val("normalHours");
  const overtime=rate*1.25*val("overtimeHours")+ot60Pay(rate,val("overtimeHours"),val("offHours"));
  const off=rate*(1+val("offPercent")/100)*val("offHours");
  const night=rate*(val("nightPercent")/100)*val("nightHours")+val("nightFixed")*val("nightDays");
  const meal=val("mealMonthly");
  const bonus=bonusForMonth();
  const gross=normal+overtime+off+night+meal+val("otherAllowance")+bonus;
  const d=deductionValues(gross);
  return {gross,net:gross-d.total,mandatory:d.mandatory,otherDeductions:d.other,deductions:d.total,bonus,off};
}
function monthStats(key){
  let hours=0,overtime=0,night=0,nightDays=0,days=0;
  for(const dk of periodDayKeys(key)){
    const data=dayData(dk);
    if(!data)continue;
    const c=calcDayFor(dk,data);
    if(!c.worked)continue;
    days++; hours+=c.hours; overtime+=c.overtime; night+=c.night;
    if(c.nightDay)nightDays++;
  }
  const snap=monthlySnapshot(key);
  const dv=displayValues(snap);
  if(dv.hasPayslip&&dv.estNet==null){
    const est=liveEstFor(ACTIVE_BASES,activeEmployee,key,snap);
    if(est){dv.estGross=est.gross;dv.estNet=est.net;}
  }
  let {gross,net,displayGross,displayNet}=dv;
  // Se o mês selecionado ainda não tem snapshot, usa o cálculo atualmente
  // exibido na calculadora. Isso evita que o painel fique vazio depois de
  // atualizar o aplicativo, sem alterar os dados históricos já salvos.
  // V6.2: o cálculo exibido na calculadora só preenche o painel quando
  // o mês não tem NADA salvo (nem holerite nem estimativa) — com
  // estimativa gravada, ela (e o bônus) mandam no total exibido.
  if(gross==null && displayNet==null && key===monthlyKey() && days>0){
    const current=currentCalculatedValues();
    if(current.gross>0){gross=current.gross;net=current.net;displayGross=gross;displayNet=net;}
  }
  return {key,days,hours,overtime,night,nightDays,gross,net,estGross:dv.estGross,estNet:dv.estNet,displayGross,displayNet,hasPayslip:dv.hasPayslip,bonusEntryNet:dv.bonusEntryNet,employer:snap?.employer||""};
}
// Estatísticas de um mês para um funcionário qualquer (usado no painel
// do casal). As horas vêm dos dias dele; bruto/líquido vêm do snapshot
// salvo ou de uma estimativa com as configurações salvas dele.
function storedNum(prefix,id){
  const raw=String(localStorage.getItem(prefix+id)??"").trim();
  if(id==="overtimeHours"&&/h/i.test(raw)){
    const m=raw.match(/^(\d+)h(?:\s*(\d+)min)?$/i);
    if(m)return Number(m[1])+(Number(m[2]||0)/60);
  }
  const n=Number(parseNum(raw));
  return Number.isFinite(n)?n:0;
}
function estimateFor(emp,agg,date,cfg){
  const p=employeeBases(emp).settings;
  // V6.2: cfg (configuração salva daquele mês) tem prioridade sobre as
  // configurações gerais do funcionário.
  const sv=id=>{
    if(cfg&&cfg[id]!=null&&cfg[id]!==""){
      if(id==="overtimeHours"&&/h/i.test(String(cfg[id]))){
        const m=String(cfg[id]).match(/^(\d+)h(?:\s*(\d+)min)?$/i);
        if(m)return Number(m[1])+(Number(m[2]||0)/60);
      }
      const n=Number(parseNum(cfg[id]));
      return Number.isFinite(n)?n:0;
    }
    return storedNum(p,id);
  };
  const modeE=cfg?.mode?(cfg.mode==="monthly"?"monthly":"hourly"):(localStorage.getItem(p+"mode")==="monthly"?"monthly":"hourly");
  const rate=modeE==="monthly"
    ? sv("monthlySalary")/Math.max(1,sv("baseHours"))
    : sv("hourlyRate");
  const normal=modeE==="monthly"?sv("monthlySalary"):rate*agg.normal;
  const overtime=rate*1.25*agg.overtime+(rate*(agg.offWeighted||0))+ot60Pay(rate,agg.overtime,agg.offHours);
  const night=rate*(sv("nightPercent")/100)*agg.night+sv("nightFixed")*agg.nightDays;
  const sm=Number(cfg?.bonusSummerMonth||localStorage.getItem(p+"bonusSummerMonth")||7);
  const wm=Number(cfg?.bonusWinterMonth||localStorage.getItem(p+"bonusWinterMonth")||12);
  let bonus=0;
  const mm=date.getMonth()+1;
  if(mm===sm)bonus+=sv("summerBonus");
  if(mm===wm)bonus+=sv("winterBonus");
  const gross=normal+overtime+night+sv("mealMonthly")+sv("otherAllowance")+bonus;
  if(gross<=0)return null;
  let deductions;
  const dedMode=cfg?.deductionMode||localStorage.getItem(p+"deductionMode");
  if(dedMode==="detailed"){
    deductions=sv("employmentInsurance")+sv("incomeTax")+sv("advanceSalary")+sv("utilities")+sv("rentDeduction")+sv("otherDeduction");
  }else{
    deductions=gross*(sv("deduction")/100);
  }
  return {gross,net:gross-deductions,fromMonthly:modeE==="monthly"};
}
function monthStatsFor(emp,key){
  const bases=employeeBases(emp);
  const [y,m]=key.split("-").map(Number);
  let hours=0,normal=0,overtime=0,night=0,nightDays=0,days=0,offWeighted=0,offHours=0;
  for(const dk of periodDayKeys(key,cycleCloseDayFor(bases.settings))){
    const data=dayDataFor(bases,dk);
    if(!data)continue;
    const c=calcDayFor(dk,data,bases);
    if(!c.worked)continue;
    days++; hours+=c.hours; normal+=c.normal; overtime+=c.overtime; night+=c.night;
    offWeighted+=c.off*(1+(c.offRate||0)/100);offHours+=c.off;
    if(c.nightDay)nightDays++;
  }
  const snap=snapshotFor(bases,key);
  const dv=displayValues(snap);
  if(dv.hasPayslip&&dv.estNet==null){
    const est=liveEstFor(bases,emp,key,snap);
    if(est){dv.estGross=est.gross;dv.estNet=est.net;}
  }
  let gross=dv.gross,net=dv.net,displayGross=dv.displayGross,displayNet=dv.displayNet;
  if(!snap){
    const est=estimateFor(emp,{normal,overtime,night,nightDays,offWeighted,offHours},new Date(y,m-1,1));
    if(est&&(days>0||est.fromMonthly)){gross=est.gross;net=est.net;displayGross=gross;displayNet=net;}
  }
  return {key,days,hours,overtime,night,nightDays,gross,net,estGross:dv.estGross,estNet:dv.estNet,displayGross,displayNet,hasPayslip:dv.hasPayslip,bonusEntryNet:dv.bonusEntryNet,offWeighted,employer:snap?.employer||""};
}
function changeText(current,previous){
  if(current==null||previous==null||previous===0)return "—";
  const pct=((current-previous)/previous)*100;
  if(Math.abs(pct)<0.005)return "0.00%";
  return `${pct>0?"▲ +":"▼ −"}${Math.abs(pct).toFixed(2)}%`;
}
function metricValue(v,format){
  if(v==null)return "—";
  if(format==="money")return money(v);
  if(format==="hours")return fmtHours(v);
  return Math.round(v).toLocaleString(LOCALES[LANG]);
}
function renderMetricCard(label,values,format){
  const current=values[values.length-1]?.value??null;
  const previous=values.length>1?values[values.length-2]?.value??null:null;
  return `<div class="metricCard">
    <div class="metricTitle">${label}</div>
    <strong>${metricValue(current,format)}</strong>
    <span>${changeText(current,previous)}</span>
  </div>`;
}
function renderChart(title,items,format){
  const numeric=items.map(x=>x.value).filter(v=>typeof v==="number");
  const max=Math.max(...numeric,1);
  const bars=items.map(x=>{
    const h=x.value==null?0:Math.max(5,(x.value/max)*100);
    const display=metricValue(x.value,format);
    const change=x.change;
    return `<div class="barItem" data-month="${x.key}" title="${t("viewDaysTitle")}">
      <div class="barValue">${display}</div>
      <div class="barTrack"><div class="barFill" style="height:${h}%"></div></div>
      <div class="barLabel">${x.label}</div>
      ${x.employer?`<div class="barEmployer" title="${esc(x.employer)}">🏭 ${esc(x.employer)}</div>`:""}
      <div class="barChange">${change}</div>
    </div>`;
  }).join("");
  return `<div class="chartBox"><h4>${title}</h4><div class="bars">${bars}</div></div>`;
}
function openMonth(key){
  // Toque num mês dos gráficos: o calendário e o histórico de jornada
  // passam a mostrar esse mês (dias, entrada/saída e intervalos).
  const [y,m]=key.split("-").map(Number);
  viewDate=new Date(y,m-1,1);
  applyMonthCfg();
if(new URLSearchParams(location.search).get("focus")==="ponto")setTimeout(()=>document.querySelector(".punchCard")?.scrollIntoView({behavior:"smooth"}),300);
  renderCalendar();
  renderDashboard();
  showScreen("jornada");
  $("calendarGrid").scrollIntoView({behavior:"smooth",block:"start"});
}
function renderDashboard(){
  const dash=$("monthlyDashboard");
  if(!dash)return;
  const months=[];
  // V6.1.5: 12 meses no gráfico — a faixa desliza na horizontal (com
  // snap) e abre posicionada no fim, com o mês atual por último,
  // como antes. O toque numa barra continua abrindo aquele mês.
  for(let i=11;i>=0;i--){
    const d=new Date(viewDate.getFullYear(),viewDate.getMonth()-i,1);
    months.push(monthStats(monthlyKey(d)));
  }
  const labels=months.map(x=>monthName(x.key));
  const make=(field,format)=>months.map((x,i)=>({
    label:labels[i],value:x[field],key:x.key,employer:x.employer||"",
    change:i===0?"—":changeText(x[field],months[i-1][field])
  }));
  const latest=months[months.length-1];
  dash.innerHTML=`
    <div class="sectionHead dashboardHead">
      <div><h2>${t("dashTitle")}</h2><p>${t("dashSubtitle")}</p></div>
    </div>
    <div class="metricGrid">
      ${renderMetricCard(t("metricGrossMonth"),make("displayGross","money"),"money")}
      ${renderMetricCard(t("metricNetMonth"),make("displayNet","money"),"money")}
      ${renderMetricCard(t("metricHoursWorked"),make("hours","hours"),"hours")}
      ${renderMetricCard(t("metricOt"),make("overtime","hours"),"hours")}
      ${renderMetricCard(t("metricNight"),make("night","hours"),"hours")}
      ${renderMetricCard(t("metricDaysWorked"),make("days","number"),"number")}
    </div>
    ${renderChart(t("chartGross"),make("displayGross","money"),"money")}
    ${renderChart(t("chartNet"),make("displayNet","money"),"money")}
    ${renderChart(t("chartHours"),make("hours","hours"),"hours")}
    ${renderChart(t("chartOt"),make("overtime","hours"),"hours")}
    ${renderChart(t("chartNight"),make("night","hours"),"hours")}
    ${renderChart(t("chartDays"),make("days","number"),"number")}
    <div class="dashboardNote">${t("dashNote",{month:monthName(monthlyKey())})} · ${periodLabel(monthlyKey())}</div>`;
  dash.querySelectorAll("[data-month]").forEach(el=>{
    el.onclick=()=>openMonth(el.dataset.month);
  });
  // V6.1.5: a faixa de 12 meses abre no fim (mês atual visível).
  dash.querySelectorAll(".bars").forEach(b=>{b.scrollLeft=b.scrollWidth});
  renderCouple();
  renderAnnual();
  renderPayslipCard();
  renderHomeDash();
}
// ---------- Painel Salro da Início (V6.1) ----------
// KPIs do mês exibido, líquido dos últimos 6 meses (o toque abre o
// mês na Calculadora) e a composição do mês, somando dia a dia os
// mesmos componentes que o dayPay usa (base, extras, folga e
// noturno) — o total é a soma dos dayPay, igual ao "Acumulado do
// mês" da Jornada. Nada de lógica nova de cálculo: só agregação.
function monthComposition(key){
  const rate=dayRateForMonth(key);
  let base=0,overtime=0,off=0,night=0,total=0,otHours=0,offHours=0;
  for(const dk of periodDayKeys(key)){
    const data=dayData(dk);
    if(!data)continue;
    const c=calcDayFor(dk,data);
    if(!c.worked)continue;
    base+=(c.normal||0)*rate;
    overtime+=(c.overtime||0)*rate*1.25;
    off+=(c.off||0)*rate*(1+(c.offRate||0)/100);
    night+=(c.night||0)*rate*(val("nightPercent")/100)+(c.nightDay?val("nightFixed"):0);
    total+=dayPay(c,rate);
    otHours+=c.overtime||0;offHours+=c.off||0;
  }
  const faixa60=ot60Pay(rate,otHours,offHours);
  overtime+=faixa60;total+=faixa60;
  return {base,overtime,off,night,total};
}
function openMonthCalc(key){
  // Toque num mês do painel da Início: o mês vira o exibido e a
  // Calculadora abre nele (holerite e contexto do mês escolhido).
  const [y,m]=key.split("-").map(Number);
  viewDate=new Date(y,m-1,1);
  applyMonthCfg();
  renderCalendar();
  renderDashboard();
  showScreen("calculadora");
  window.scrollTo(0,0);
}
function renderHomeDash(){
  const body=$("homeDashBody");
  if(!body)return;
  const key=monthlyKey();
  const s=monthStats(key);
  const prev=monthStats(monthlyKey(new Date(viewDate.getFullYear(),viewDate.getMonth()-1,1)));
  const comp=monthComposition(key);
  const months=[];
  for(let i=11;i>=0;i--){
    const d=new Date(viewDate.getFullYear(),viewDate.getMonth()-i,1);
    months.push(monthStats(monthlyKey(d)));
  }
  const max=Math.max(...months.map(x=>x.displayNet||0),1);
  const bars=months.map(x=>{
    const h=x.displayNet==null?0:Math.max(5,(x.displayNet/max)*100);
    return `<div class="barItem dashBar" data-dmonth="${x.key}" title="${t("chartNet")}">
      <div class="barValue">${x.displayNet==null?"—":money(x.displayNet)}</div>
      <div class="barTrack"><div class="barFill${x.key===key?" now":""}" style="height:${h}%"></div></div>
      <div class="barLabel">${monthName(x.key)}</div>
    </div>`;
  }).join("");
  const parts=[
    {id:"base",label:t("compBase"),value:comp.base,color:"#FBE5BF"},
    {id:"overtime",label:t("compOvertime"),value:comp.overtime,color:"#CD9264"},
    {id:"night",label:t("compNight"),value:comp.night,color:"#5f7ba6"},
    {id:"off",label:t("compOff"),value:comp.off,color:"#8a6a4a"}
  ];
  const compTotal=parts.reduce((a,p)=>a+p.value,0);
  const stack=compTotal>0?`<div class="compStack">${parts.filter(p=>p.value>0).map(p=>`<span style="width:${(p.value/compTotal)*100}%;background:${p.color}"></span>`).join("")}</div>`:"";
  const rows=parts.map(p=>{
    const pct=compTotal>0?Math.round((p.value/compTotal)*100):0;
    return `<div class="compRow" data-comp="${p.id}"><span class="dot" style="background:${p.color}"></span><span>${p.label}</span><span class="compPct">${pct}%</span><span class="compVal">${money(p.value)}</span></div>`;
  }).join("");
  body.innerHTML=`
    <div class="metricGrid dashKpis">
      <div class="metricCard kpiAccent"><div class="dashKpiLabel">${t("metricNetMonth")}</div><strong>${s.displayNet==null?"—":money(s.displayNet)}</strong><span>${(s.hasPayslip&&s.estNet!=null)?t("estLineDays",{v:money(s.estNet)}):(s.displayNet!=null&&prev.displayNet!=null)?`${changeText(s.displayNet,prev.displayNet)} ${t("vsPrevMonth")}`:monthName(key)}</span></div>
      <div class="metricCard"><div class="dashKpiLabel">${t("metricDaysWorked")}</div><strong>${s.days}</strong><span>${monthName(key)}</span></div>
      <div class="metricCard"><div class="dashKpiLabel">${t("metricOt")}</div><strong>${fmtHours(s.overtime)}</strong><span>${monthName(key)}</span></div>
      <div class="metricCard"><div class="dashKpiLabel">${t("kpiAccumulated")}</div><strong>${comp.total>0?money(comp.total):"—"}</strong><span>${monthName(key)}</span></div>
    </div>
    <div class="chartBox"><h4>${t("chartNet")}</h4><div class="bars dashBars">${bars}</div><div class="pairHint">${t("dashCalcHint")}</div></div>
    <div class="chartBox"><h4>${t("compTitle")}</h4>${compTotal>0?stack+rows:`<div class="empty">${t("compEmpty")}</div>`}<div class="pairHint">${t("compTapHint")}</div></div>`;
  body.querySelectorAll("[data-dmonth]").forEach(el=>{
    el.onclick=()=>openMonthCalc(el.dataset.dmonth);
  });
  body.querySelectorAll(".bars").forEach(b=>{b.scrollLeft=b.scrollWidth});
  body.querySelectorAll("[data-comp]").forEach(el=>{
    el.onclick=()=>el.classList.toggle("sel");
  });
}
function renderPairChart(title,labels,series,format,chartId){
  const all=series.flatMap(s=>s.values).filter(v=>typeof v==="number");
  const max=Math.max(...all,1);
  const groups=labels.map((lab,i)=>{
    const cols=series.map(s=>{
      const v=s.values[i];
      const h=v==null?0:Math.max(5,(v/max)*100);
      return `<div class="pairCol"><div class="pairTrack"><div class="pairFill" style="height:${h}%;background:${s.color}"></div></div></div>`;
    }).join("");
    return `<div class="barItem" data-month="${series[0].keys[i]}" data-chart="${chartId}"><div class="pairWrap">${cols}</div><div class="barLabel">${lab}</div></div>`;
  }).join("");
  const legend=series.map(s=>`<span class="legendItem"><span class="dot" style="background:${s.color}"></span>${esc(s.name)}</span>`).join("");
  return `<div class="chartBox"><h4>${title}</h4><div class="legend">${legend}</div><div class="bars">${groups}</div><div class="pairHint">${t("pairTapHint")}</div><div class="pairDetail" id="pd-${chartId}" hidden></div></div>`;
}
let coupleCharts=null;
// Toque num mês dos gráficos do casal: mostra os valores daquele mês
// (dele, dela e juntos) só naquele gráfico, sem poluir a tela pequena.
// O botão dentro do detalhe mantém o atalho para os dias do mês.
function pairTap(chartId,key,el){
  const data=coupleCharts; if(!data)return;
  const i=data.months.indexOf(key); if(i<0)return;
  const field=chartId==="pairGross"?"displayGross":"displayNet";
  const box=$("pd-"+chartId); if(!box)return;
  const parts=data.perEmp.map(({emp,stats})=>{
    const v=stats[i][field];
    return `<span class="legendItem"><span class="dot" style="background:${emp.color}"></span>${esc(emp.name)} <strong>${v==null?"—":money(v)}</strong></span>`;
  });
  const any=data.perEmp.some(({stats})=>stats[i][field]!=null);
  const total=data.perEmp.reduce((acc,{stats})=>acc+(stats[i][field]||0),0);
  box.innerHTML=`<div class="pairDetailHead">${data.labels[i]}</div><div class="pairDetailVals">${parts.join("")}${any?`<span>${t("pairCombined")}: <strong>${money(total)}</strong></span>`:""}</div><button type="button" class="smallBtn pairOpenBtn">${t("viewDaysTitle")} →</button>`;
  box.hidden=false;
  const ob=box.querySelector(".pairOpenBtn");
  if(ob)ob.onclick=()=>openMonth(key);
  if(el&&el.closest){
    const cb=el.closest(".chartBox");
    if(cb)cb.querySelectorAll(".barItem").forEach(b=>b.classList.remove("sel"));
    el.classList.add("sel");
  }
}
function renderCouple(){
  const box=$("coupleDashboard");
  if(!box)return;
  const months=[];
  for(let i=11;i>=0;i--){
    const d=new Date(viewDate.getFullYear(),viewDate.getMonth()-i,1);
    months.push(monthlyKey(d));
  }
  const labels=months.map(monthName);
  const perEmp=employees.map(emp=>({
    emp,
    stats:months.map(k=>emp.id===activeEmployee.id?monthStats(k):monthStatsFor(emp,k))
  }));
  coupleCharts={months,labels,perEmp};
  const sel=perEmp.map(({emp,stats})=>({emp,s:stats[stats.length-1]}));
  const totalNet=sel.reduce((a,{s})=>a+(s.displayNet||0),0);
  const missing=sel.filter(({s})=>s.displayNet==null).map(({emp})=>emp.name);
  const cards=sel.map(({emp,s})=>`<div class="metricCard coupleCard">
      <div class="metricTitle"><span class="dot" style="background:${emp.color}"></span> ${esc(emp.name)}${emp.id===activeEmployee.id?t("empActiveSuffix"):""}</div>
      <strong>${s.displayNet==null?"—":money(s.displayNet)}</strong>
      ${(!missing.length&&totalNet>0&&s.displayNet!=null)?`<span class="couplePct">${esc(t("coupleHousePct",{pct:formatarPorcento(s.displayNet,totalNet)||""}))}</span>`:""}
      <span>${t("coupleCardLine",{gross:s.displayGross==null?"—":money(s.displayGross),days:s.days})}</span>
      ${(s.hasPayslip&&s.estNet!=null)?`<span>${t("estLineDays",{v:money(s.estNet)})}</span>`:""}
    </div>`).join("");
  const series=field=>perEmp.map(({emp,stats})=>({
    name:emp.name,color:emp.color,values:stats.map(s=>s[field]),keys:months
  }));
  const manage=employeeManageHTML();
  const hc=$("homeCouple");
  if(hc){
    hc.innerHTML=`
      <div class="metricTitle">${t("coupleTotalTitle",{month:monthName(monthlyKey())})}</div>
      <strong class="homeCoupleValue">${money(totalNet)}</strong>
      <span>${sel.map(({emp,s})=>`${esc(emp.name)} ${s.displayNet==null?"—":money(s.displayNet)}`).join(" + ")}</span>`;
  }
  box.innerHTML=`
    <div class="sectionHead dashboardHead">
      <div><h2>${t("coupleTitle")}</h2><p>${t("coupleSubtitle")}</p></div>
    </div>
    <div class="metricGrid coupleGrid">
      ${cards}
      <div class="metricCard totalCard coupleTotalCard">
        <div class="metricTitle">${t("coupleTotalTitle",{month:monthName(monthlyKey())})}</div>
        <strong class="${totalNet<0?"moneyNeg":"moneyPos"}">${money(totalNet)}</strong>
        <span>${missing.length?t("coupleNoData",{names:missing.map(esc).join(", ")}):t("coupleSumNote")}</span>
      </div>
    </div>
    ${renderPairChart(t("chartGross"),labels,series("displayGross"),"money","pairGross")}
    ${renderPairChart(t("chartNet"),labels,series("displayNet"),"money","pairNet")}
    <div class="dashboardNote">${t("coupleNote",{month:monthName(monthlyKey())})} · ${periodLabel(monthlyKey())}</div>
    <h4 class="empManageTitle">${t("manageTitle")}</h4>
    ${manage}`;
  box.querySelectorAll("[data-chart]").forEach(el=>{
    el.onclick=()=>pairTap(el.dataset.chart,el.dataset.month,el);
  });
  box.querySelectorAll(".bars").forEach(b=>{b.scrollLeft=b.scrollWidth});
  wireEmployeeManage(box);
}
function employeeManageHTML(){
  // Lista de funcionários com Renomear/Excluir + botão Adicionar.
  // Usada na aba Casal e nos Ajustes (V5.4.1). O botão de adicionar
  // NÃO tem id fixo (usa data-act) pra não duplicar id entre telas.
  const rows=employees.map(e=>`<div class="empRow">
      <span class="dot" style="background:${e.color}"></span>
      <strong>${esc(e.name)}</strong>${e.id===activeEmployee.id?`<span class="empBadge">${t("empActiveBadge")}</span>`:""}
      <span class="empBtns"><button type="button" class="smallBtn" data-act="rename" data-id="${e.id}">${t("btnRename")}</button>${e.id!=="principal"?`<button type="button" class="smallBtn" data-act="delete" data-id="${e.id}">${t("btnDeleteEmp")}</button>`:""}</span>
    </div>`).join("");
  return rows+`<button type="button" class="smallBtn" data-act="add">${t("btnAddEmp")}</button>`;
}
function wireEmployeeManage(root){
  if(!root||!root.querySelectorAll)return;
  root.querySelectorAll("[data-act]").forEach(btn=>{
    btn.onclick=()=>{
      if(btn.dataset.act==="rename")renameEmployee(btn.dataset.id);
      else if(btn.dataset.act==="delete")deleteEmployee(btn.dataset.id);
      else if(btn.dataset.act==="add")addEmployee();
    };
  });
}
function renderEmployeeManage(){
  const box=$("employeeManage");
  if(!box)return;
  box.innerHTML=employeeManageHTML();
  wireEmployeeManage(box);
}
function renderEmployeeSelect(){
  const sel=$("employeeSelect");
  if(!sel)return;
  sel.innerHTML=employees.map(e=>`<option value="${e.id}"${e.id===activeEmployee.id?" selected":""}>${esc(e.name)}</option>`).join("");
  const chip=$("empChipName");
  if(chip)chip.textContent=activeEmployee.name;
  renderOwnerSelect();
  renderEmployeeManage();
}
function renderOwnerSelect(){
  const sel=$("ownerSelect");
  if(!sel)return;
  const owner=localStorage.getItem(DEVICE_OWNER_KEY)||"";
  sel.innerHTML=`<option value="">${esc(t("ownerNone"))}</option>`+employees.map(e=>`<option value="${e.id}"${e.id===owner?" selected":""}>${esc(e.name)}</option>`).join("");
}
function setDeviceOwner(id){
  if(id&&employees.some(e=>e.id===id)){
    localStorage.setItem(DEVICE_OWNER_KEY,id);
    setActiveEmployee(id);
  }else{
    localStorage.removeItem(DEVICE_OWNER_KEY);
    renderOwnerSelect();
  }
}
function setActiveEmployee(id){
  if(!employees.some(e=>e.id===id))return;
  localStorage.setItem(ACTIVE_EMPLOYEE_KEY,id);
  location.reload();
}
function addEmployee(){
  const name=(prompt(t("promptEmpName"))||"").trim();
  if(!name)return;
  const id="f"+Date.now().toString(36);
  employees.push({id,name,color:EMPLOYEE_COLORS[employees.length%EMPLOYEE_COLORS.length]});
  saveEmployees();
  renderEmployeeSelect();
  renderDashboard();
}
function renameEmployee(id){
  const emp=employees.find(e=>e.id===id);
  if(!emp)return;
  const name=(prompt(t("promptEmpRename"),emp.name)||"").trim();
  if(!name)return;
  emp.name=name;
  saveEmployees();
  renderEmployeeSelect();
  renderDashboard();
}
function deleteEmployee(id){
  const emp=employees.find(e=>e.id===id);
  if(!emp)return;
  if(emp.id==="principal"){alert(t("alertPrincipalDelete"));return;}
  if(emp.id===activeEmployee.id){alert(t("alertActiveDelete"));return;}
  if(!confirm(t("confirmDeleteEmp",{name:emp.name})))return;
  const bases=employeeBases(emp);
  const prefixes=[bases.settings,bases.days+"-",bases.months+"-"];
  const doomed=[];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k&&prefixes.some(p=>k.startsWith(p)))doomed.push(k);
  }
  doomed.forEach(k=>localStorage.removeItem(k));
  employees.splice(employees.findIndex(e=>e.id===id),1);
  saveEmployees();
  renderEmployeeSelect();
  renderDashboard();
}
function calculate(saveSnapshot=false){
  const rate=hourlyRate();
  const normal=mode==="monthly"?val("monthlySalary"):rate*val("normalHours");
  const overtime=rate*1.25*val("overtimeHours")+ot60Pay(rate,val("overtimeHours"),val("offHours"));
  const off=rate*(1+val("offPercent")/100)*val("offHours");
  const night=rate*(val("nightPercent")/100)*val("nightHours")+val("nightFixed")*val("nightDays");
  const meal=val("mealMonthly");
  const bonus=bonusForMonth();
  const gross=normal+overtime+off+night+meal+val("otherAllowance")+bonus;
  const d=deductionValues(gross);
  const net=gross-d.total;
  $("offOut").innerHTML=money(off)+pctDoBrutoHtml(off,gross);
  $("bonusOut").innerHTML=money(bonus)+pctDoBrutoHtml(bonus,gross);
  $("gross").innerHTML=money(gross)+pctDoBrutoHtml(gross,gross);
  const detailed=$("deductionMode")?.value==="detailed";
  $("mandatoryLabel").textContent=detailed?t("dedMandatory"):t("dedEstimated");
  $("mandatoryDeductions").innerHTML=money(d.mandatory)+pctDoBrutoHtml(d.mandatory,gross);
  $("otherDeductions").innerHTML=money(d.other)+pctDoBrutoHtml(d.other,gross);
  $("deductions").innerHTML=money(d.total)+pctDoBrutoHtml(d.total,gross);
  $("net").innerHTML=money(net)+pctDoBrutoHtml(net,gross);
  $("net").classList.toggle("moneyNeg",net<0);
  $("rateOut").textContent=money(rate);
  // Resumos das janelinhas (V6.5): valor + % do bruto, sempre à vista.
  const setWin=(id,txt)=>{const el=$(id);if(el)el.textContent=txt};
  const winTxt=v=>money(v)+(formatarPorcento(v,gross)?" · "+formatarPorcento(v,gross):"");
  setWin("winSum-gross",winTxt(gross));
  setWin("winSum-overtime",winTxt(overtime+off));
  setWin("winSum-night",winTxt(night));
  setWin("winSum-deductions","−"+winTxt(d.total));
  if(saveSnapshot){
    pushUndo(monthlyKey());
    const snapObj={
      gross,net,bonus,mandatoryDeductions:d.mandatory,otherDeductions:d.other,deductions:d.total,updatedAt:Date.now(),
      mode,deductionMode:$("deductionMode")?.value||"percent",
      normalHours:val("normalHours"),
      overtimeHours:val("overtimeHours"),
      offHours:val("offHours"),
      offPercent:val("offPercent"),
      nightHours:val("nightHours"),
      nightDays:val("nightDays"),
      // V6.2: a configuração usada neste cálculo fica salva como o cfg
      // do mês (calculadora individual por mês) e a estimativa dos dias
      // acompanha o valor calculado.
      cfg:captureCfg(),estGross:gross,estNet:net,estUpdatedAt:Date.now()
    };
    const prevSnap=monthlySnapshot(monthlyKey());
    if(prevSnap&&prevSnap.raiox){snapObj.raiox=prevSnap.raiox;snapObj.payslipAt=prevSnap.payslipAt;if(prevSnap.daysWorked!=null)snapObj.daysWorked=prevSnap.daysWorked;if(prevSnap.source)snapObj.source=prevSnap.source}
    if(prevSnap&&prevSnap.bonusEntry)snapObj.bonusEntry=prevSnap.bonusEntry;
    const empName=(prevSnap&&prevSnap.employer)||($("employerName")?.value||"").trim();
    if(empName)snapObj.employer=empName;
    saveMonthlySnapshot(monthlyKey(),snapObj);
    renderDashboard();
  }
  renderHome();
}
document.querySelectorAll(".tab").forEach(btn=>btn.onclick=()=>{
  mode=btn.dataset.mode;
  localStorage.setItem(SETTINGS_PREFIX+"mode",mode);
  document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===btn));
  $("hourlyBox").classList.toggle("hidden",mode!=="hourly");
  $("monthlyBox").classList.toggle("hidden",mode!=="monthly");
  calculate();
  scheduleMonthCfgSync();
});
$("deductionMode").onchange=()=>{
  $("detailedDeductions").classList.toggle("hidden",$("deductionMode").value!=="detailed");
  calculate();
  scheduleMonthCfgSync();
};
// Configurações da calculadora salvas por funcionário. Para o
// funcionário principal o prefixo é o histórico "msj-", então os
// valores já salvos (bônus etc.) continuam valendo sem migração.
const SETTINGS_FIELDS=["hourlyRate","monthlySalary","baseHours","nightPercent","nightFixed","mealMonthly","otherAllowance","summerBonus","winterBonus","deduction","employmentInsurance","incomeTax","advanceSalary","utilities","rentDeduction","otherDeduction","yukiuTotal","offHours","offPercent","employerName"];
SETTINGS_FIELDS.forEach(id=>{
  const el=$(id); if(!el)return;
  const saved=localStorage.getItem(SETTINGS_PREFIX+id);
  if(saved!=null)el.value=saved;
  el.addEventListener("input",()=>{localStorage.setItem(SETTINGS_PREFIX+id,el.value);scheduleMonthCfgSync();});
});
["bonusSummerMonth","bonusWinterMonth"].forEach(id=>{
  const el=$(id); if(!el)return;
  const saved=localStorage.getItem(SETTINGS_PREFIX+id);
  if(saved)el.value=saved;
  el.onchange=()=>{localStorage.setItem(SETTINGS_PREFIX+id,el.value);calculate();scheduleMonthCfgSync()};
});
(()=>{
  const el=$("deductionMode");
  if(el){
    const saved=localStorage.getItem(SETTINGS_PREFIX+"deductionMode");
    if(saved)el.value=saved;
    $("detailedDeductions").classList.toggle("hidden",el.value!=="detailed");
    el.addEventListener("change",()=>localStorage.setItem(SETTINGS_PREFIX+"deductionMode",el.value));
  }
  const savedMode=localStorage.getItem(SETTINGS_PREFIX+"mode");
  if(savedMode==="monthly"||savedMode==="hourly"){
    mode=savedMode;
    document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x.dataset.mode===mode));
    $("hourlyBox").classList.toggle("hidden",mode!=="hourly");
    $("monthlyBox").classList.toggle("hidden",mode!=="monthly");
  }
})();
$("calcBtn").onclick=()=>calculate(true);
$("payslipBtn").onclick=()=>$("payslipFile").click();
$("payslipFile").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(f)runPayslipOcr(f);e.target.value=""});
$("psCancel").onclick=()=>$("payslipPanel").classList.add("hidden");
$("psSave").onclick=savePayslip;
$("psAddEarn").onclick=()=>{$("psEarnLines").appendChild(psLineRow({label:"",amount:"",term:""},"earn"));updatePsCheck()};
$("psAddDed").onclick=()=>{$("psDedLines").appendChild(psLineRow({label:"",amount:"",term:""},"ded"));updatePsCheck()};
$("raioxBtn").onclick=()=>openRaiox();
$("raioxClose").onclick=()=>$("raioxPanel").classList.add("hidden");

// ---------- V6.6.1: cartão do ciclo em ⚙️ Ajustes ----------
function renderCycleCard(source){
  const startEl=$("cycleStartDay"), closeEl=$("cycleCloseDay"), ex=$("cycleExample");
  if(!startEl||!closeEl)return;
  // Campo que a pessoa mexeu manda; o outro acompanha na hora.
  if(source==="start"){
    const sv=parseInt(startEl.value,10);
    if(sv>=1&&sv<=31)closeEl.value=cycleCloseDayForStart(sv);
    else if(!String(startEl.value).trim())closeEl.value="";
  }else if(source==="close"){
    const cv=parseInt(closeEl.value,10);
    if(cv>=1&&cv<=31)startEl.value=cycleStartDayForClose(cv);
    else if(!String(closeEl.value).trim())startEl.value="";
  }
  if(!ex)return;
  const v=parseInt(closeEl.value,10);
  if(!(v>=1&&v<=31)){
    ex.textContent=t("cycleExampleCalendar",{range:periodLabel(periodKeyOf(todayKey(),null),null)});
    return;
  }
  ex.textContent=t("cycleExample",{start:cycleStartDayForClose(v),close:v,range:periodLabel(periodKeyOf(todayKey(),v),v)});
}
function fillCycleCard(){
  const startEl=$("cycleStartDay"), closeEl=$("cycleCloseDay");
  if(!startEl||!closeEl)return;
  const D=cycleCloseDay();
  closeEl.value=D||"";
  startEl.value=D?cycleStartDayForClose(D):"";
  const note=$("cycleNote");
  if(note)note.textContent=t("cycleNote",{name:activeEmployee.name});
  renderCycleCard();
}
function applyCycleChoice(D){
  // D = dia de fechamento (1–31) ou null = mês do calendário.
  try{
    localStorage.setItem(SETTINGS_PREFIX+"cycleCloseDay",D?String(D):"0");
    localStorage.setItem(SETTINGS_PREFIX+"cycleStartDay",D?String(cycleStartDayForClose(D)):"1");
  }catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  refreshAllEstimatesFor(activeEmployee);
  viewPeriodOf(todayKey());
  fillCycleCard();
  applyMonthCfg();renderCalendar();renderDashboard();renderHome();
  alert(D?t("cycleSavedMsg",{start:cycleStartDayForClose(D),close:D,range:periodLabel(monthlyKey())})
         :t("cycleCalendarMsg",{range:periodLabel(monthlyKey())}));
}
function fillNormalDay(){
  const el=$("normalDayTime"); if(!el)return;
  const m=normalDayMinutesFor(SETTINGS_PREFIX);
  el.value=String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
}
function saveNormalDay(){
  const el=$("normalDayTime"); if(!el)return;
  const m=timeMinutes(el.value);
  try{
    if(m>=60&&m<=720)localStorage.setItem(SETTINGS_PREFIX+"normalDayMinutes",String(m));
    else localStorage.removeItem(SETTINGS_PREFIX+"normalDayMinutes");
  }catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  refreshAllEstimatesFor(activeEmployee);
  fillNormalDay();
  renderCalendar();renderDashboard();renderHome();calculate();
}
function saveCycleFromCard(){
  const rawClose=String($("cycleCloseDay")?.value||"").trim();
  const rawStart=String($("cycleStartDay")?.value||"").trim();
  if(!rawClose&&!rawStart){applyCycleChoice(null);return}
  const v=parseInt(rawClose,10), sv=parseInt(rawStart,10);
  const closeOk=v>=1&&v<=31&&String(v)===rawClose.replace(/^0+/,"");
  const startOk=sv>=1&&sv<=31&&String(sv)===rawStart.replace(/^0+/,"");
  if((rawClose&&!closeOk)||(rawStart&&!startOk)||(closeOk&&startOk&&cycleCloseDayForStart(sv)!==v)){
    alert(t("cycleInvalidMsg"));return;
  }
  applyCycleChoice(closeOk?v:cycleCloseDayForStart(sv));
}
// ---------- V6.2: ligações dos recursos novos ----------
document.querySelectorAll(".undoBtn").forEach(b=>b.onclick=undoLast);
$("copyPrevDay")?.addEventListener("click",copyPreviousDay);
$("dayHayade")?.addEventListener("change",updateDaySummary);
$("dayAbsence")?.addEventListener("change",updateDaySummary);
$("xlsxBtn")?.addEventListener("click",exportExcel);
$("cycleStartDay")?.addEventListener("input",()=>renderCycleCard("start"));
$("cycleCloseDay")?.addEventListener("input",()=>renderCycleCard("close"));
$("cycleSaveBtn")?.addEventListener("click",saveCycleFromCard);
$("cycleCalendarBtn")?.addEventListener("click",()=>applyCycleChoice(null));
fillCycleCard();
fillNormalDay();
$("normalDayTime")?.addEventListener("change",saveNormalDay);
$("bonusBtn")?.addEventListener("click",()=>{$("bonusPanel").classList.remove("hidden");$("bonusPanel").scrollIntoView({behavior:"smooth",block:"nearest"})});
$("bonusCancel")?.addEventListener("click",()=>$("bonusPanel").classList.add("hidden"));
$("bonusSave")?.addEventListener("click",saveBonus);
$("bonusRemove")?.addEventListener("click",removeBonus);
$("compareBtn")?.addEventListener("click",()=>{openCompare();$("comparePanel")?.scrollIntoView({behavior:"smooth",block:"nearest"})});
$("compareClose")?.addEventListener("click",()=>$("comparePanel").classList.add("hidden"));
$("psEditBtn")?.addEventListener("click",openSavedPayslip);
renderBonusCard();
["psGross","psNet"].forEach(id=>$(id).addEventListener("input",updatePsCheck));
renderPayslipCard();
document.querySelectorAll("input").forEach(i=>i.addEventListener("input",()=>{if(i.closest(".card")&&i.id!=="dayNote")calculate();if(i.id.startsWith("time"))updateDaySummary()}));
$("addBreak").onclick=()=>addBreakRow();
$("dayYukiu").onchange=updateDaySummary;
$("dayOff").onchange=updateDaySummary;
$("yukiuTotal").addEventListener("input",renderYukiu);
$("prevMonth").onclick=()=>{viewDate.setMonth(viewDate.getMonth()-1);applyMonthCfg();renderCalendar();renderDashboard()};
$("nextMonth").onclick=()=>{viewDate.setMonth(viewDate.getMonth()+1);applyMonthCfg();renderCalendar();renderDashboard()};
$("saveDay").onclick=saveCurrentDay;
$("deleteDay").onclick=()=>{
  if(selectedKey&&dayData(selectedKey)){
    // Trava (V6.1.4): excluir dia é destrutivo e não tem desfazer —
    // pede confirmação antes, como já acontece ao excluir funcionário.
    const pd=parseKey(selectedKey);
    const dateLabel=new Date(pd.y,pd.m,pd.d).toLocaleDateString(LOCALES[LANG],{day:"2-digit",month:"2-digit",year:"numeric"});
    if(!confirm(t("confirmDeleteDay",{date:dateLabel})))return;
    pushUndo(periodKeyOf(selectedKey),selectedKey);
    deleteData(selectedKey);
    refreshMonthEstimate(periodKeyOf(selectedKey));
    renderCalendar();renderDashboard();renderHome();openDay(selectedKey);
  }
};
$("closeEditor").onclick=()=>{$("dayEditor").classList.add("hidden");selectedKey=null};
applyLang();
$("langSelect").onchange=e=>{localStorage.setItem(LANG_KEY,e.target.value);location.reload();};
renderEmployeeSelect();
$("employeeSelect").onchange=e=>setActiveEmployee(e.target.value);
$("ownerSelect").onchange=e=>setDeviceOwner(e.target.value);
$("exportBackup").onclick=exportBackup;
$("importBackup").onclick=()=>$("importFile").click();
$("importFile").addEventListener("change",e=>{
  const f=e.target.files&&e.target.files[0];
  if(f)importBackupFile(f);
  e.target.value="";
});
$("mergeBackup").onclick=()=>$("mergeFile").click();
$("mergeFile").addEventListener("change",e=>{
  const f=e.target.files&&e.target.files[0];
  if(f)importMergeFile(f);
  e.target.value="";
});
$("driveUrl").value=localStorage.getItem("msj-driveUrl")||"";
$("driveKey").value=localStorage.getItem("msj-driveKey")||"";
$("driveSave").onclick=driveSaveConfig;
$("driveKeyToggle").onclick=()=>{const k=$("driveKey"),b=$("driveKeyToggle"),show=k.type==="password";k.type=show?"text":"password";b.textContent=show?"🙈 Ocultar chave":"👁 Mostrar chave";b.setAttribute("aria-pressed",show?"true":"false");b.setAttribute("aria-label",show?"Ocultar chave secreta":"Mostrar chave secreta");};
if($("driveUrlCopy"))$("driveUrlCopy").onclick=()=>driveFieldCopy("driveUrl","link",false);
if($("driveUrlPaste"))$("driveUrlPaste").onclick=()=>driveFieldPaste("driveUrl","link",false);
if($("driveKeyCopy"))$("driveKeyCopy").onclick=()=>driveFieldCopy("driveKey","chave",true);
if($("driveKeyPaste"))$("driveKeyPaste").onclick=()=>driveFieldPaste("driveKey","chave",true);
$("linkCopy").onclick=linkCopyText;
$("driveUp").onclick=()=>{driveUpload()};
$("driveDown").onclick=()=>{driveDownload()};
$("driveNoticeClose").onclick=driveHideNotice;
driveRenderSync();
autoSyncOnOpen();
$("themeBtn").onclick=()=>{document.body.classList.toggle("dark");localStorage.setItem("msj-theme",document.body.classList.contains("dark")?"dark":"light")};
if(localStorage.getItem("msj-theme")==="dark")document.body.classList.add("dark");
document.querySelectorAll(".navTab").forEach(b=>b.onclick=()=>showScreen(b.dataset.screen));
$("empChip").onclick=()=>showScreen("ajustes");
$("punchBtn").onclick=punchMain;
if($("decisionFix"))$("decisionFix").onclick=decisionFixDay;
if($("decisionLater"))$("decisionLater").onclick=decisionLaterToday;
$("punchStd").onclick=quickToday;
$("homeBackupBtn").onclick=()=>showScreen("ajustes");
$("prevYear").onclick=()=>{annualYear--;renderAnnual();};
$("nextYear").onclick=()=>{annualYear++;renderAnnual();};
let lastPunchMinute=-1;
setInterval(()=>{
  const clock=$("punchClock");
  const n=new Date();
  if(clock)clock.textContent=`${String(n.getHours()).padStart(2,"0")}:${String(n.getMinutes()).padStart(2,"0")}:${String(n.getSeconds()).padStart(2,"0")}`;
  if(n.getMinutes()!==lastPunchMinute){lastPunchMinute=n.getMinutes();renderPunch();renderDecision();}
},1000);
$("addStdBreak").onclick=()=>addStdBreakRow();
$("stdIn").addEventListener("change",saveStdSchedule);
$("stdOut").addEventListener("change",saveStdSchedule);
loadStdScheduleUI();

// ---------- V6.3/V6.3.1: calendário da fábrica + app enxuto + cards em grade ----------
// Dado novo, por funcionário, sem tocar nos registros existentes:
// settings "factoryCal" = {pattern:[7 tipos Dom..Sáb], months:{"AAAA-MM":{dia:tipo}}, planned:[chaves yukiu pretendido]}
// Tipos: work | off | holiday. Yukiu de verdade continua no registro do dia.
function factoryCal(){return factoryCalFor(SETTINGS_PREFIX)}
function saveFactoryCal(c){localStorage.setItem(SETTINGS_PREFIX+"factoryCal",JSON.stringify(c))}
function jpHoliday(y,m,d){ // m 0-11; feriados nacionais fixos + segundas-feiras + equinócios 2026/2027
  const fixed={"1-1":1,"2-11":1,"2-23":1,"4-29":1,"5-3":1,"5-4":1,"5-5":1,"8-11":1,"11-3":1,"11-23":1};
  if(fixed[(m+1)+"-"+d])return true;
  const dow=new Date(y,m,d).getDay(), nth=Math.ceil(d/7);
  if(dow===1&&((m===0&&nth===2)||(m===6&&nth===3)||(m===8&&nth===3)||(m===9&&nth===2)))return true;
  if(m===8&&d===22&&y===2026)return true; //国民の休日 2026
  const eq={2026:["3-20","9-23"],2027:["3-21","9-23"]}[y]||[];
  return eq.includes((m+1)+"-"+d);
}
function factoryType(key){return factoryTypeFor(key,SETTINGS_PREFIX)}
function factoryPlanned(){return factoryCal().planned||[]}
function factorySymbol(key,data){
  if(data&&Number(data.yukiu)>0)return "🏖️";
  if(factoryPlanned().includes(key))return "☆";
  const ft=factoryType(key);
  return ft==="holiday"?"祝":ft==="off"?"F":"T";
}
function renderMiniCal(){
  const grid=$("miniCalGrid"); if(!grid)return;
  const y=viewDate.getFullYear(),m=viewDate.getMonth();
  const first=new Date(y,m,1).getDay(), count=new Date(y,m+1,0).getDate();
  grid.innerHTML="";
  for(let i=0;i<first;i++){const s=document.createElement("span");grid.appendChild(s)}
  const today=todayKey();
  for(let d=1;d<=count;d++){
    const key=keyFor(y,m,d), data=dayData(key);
    const b=document.createElement("button"); b.type="button";
    b.innerHTML=d+'<small class="daySym">'+factorySymbol(key,data)+'</small><i class="daySquare '+daySquareClass(key,data)+'"></i>';
    b.className="fc-"+factoryType(key)+(key===today?" today":"")+(data&&Number(data.yukiu)>0?" yukiuDay":"")+(factoryPlanned().includes(key)?" yukiuPlanDay":"");
    b.setAttribute("aria-label",key+" "+factoryType(key));
    b.onclick=()=>{showScreen("jornada");openDay(key)};
    grid.appendChild(b);
  }
  const total=val("yukiuTotal"), used=yukiuUsedFor(ACTIVE_BASES), planned=factoryPlanned().length;
  const line=$("miniYukiuLine");
  if(line)line.textContent=total>0?`🏖️ Yukiu: restam ${fmtDays(total-used-planned)} dia(s) (${fmtDays(used)} usado(s)${planned?`, ${planned} pretendido(s)`:""} de ${fmtDays(total)})`:"🏖️ Cadastre o total de yukiu na aba Jornada para ver o saldo aqui.";
  renderFactoryPattern();
}
function renderFactoryPattern(){
  const box=$("factoryPattern"); if(!box||box.children.length)return;
  const names=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"], c=factoryCal();
  names.forEach((n,i)=>{
    const lab=document.createElement("label"); lab.textContent=n+" ";
    const sel=document.createElement("select");
    [["work","Trabalho"],["off","Folga"],["holiday","Feriado"]].forEach(([v,txt])=>{const o=document.createElement("option");o.value=v;o.textContent=txt;sel.appendChild(o)});
    sel.value=c.pattern[i]||"work";
    sel.onchange=()=>{const cc=factoryCal();cc.pattern[i]=sel.value;saveFactoryCal(cc);renderMiniCal();renderCalendar();renderHome()};
    lab.appendChild(sel); box.appendChild(lab);
  });
}
function factorySetDay(type){
  if(!selectedKey)return;
  const c=factoryCal(), mk=selectedKey.slice(0,7), d=parseKey(selectedKey).d;
  c.months[mk]=c.months[mk]||{};
  if(type)c.months[mk][d]=type; else delete c.months[mk][d];
  saveFactoryCal(c); renderCalendar(); renderMiniCal();
}
function toggleYukiuPlan(){
  if(!selectedKey)return;
  const c=factoryCal();
  c.planned=c.planned.includes(selectedKey)?c.planned.filter(k=>k!==selectedKey):[...c.planned,selectedKey];
  saveFactoryCal(c); renderCalendar(); renderMiniCal(); updatePlanBtn();
}
function updatePlanBtn(){
  const b=$("yukiuPlanBtn"); if(!b)return;
  b.textContent=factoryPlanned().includes(selectedKey)?"★ Yukiu pretendido — tocar para desmarcar":"☆ Pretendo yukiu neste dia";
}
// ---------- V6.4: importação do calendário da fábrica 2027 ----------
// Folgas transcritas da foto do papel e conferidas contra os totais
// impressos (123 folgas, 21/12/2026–20/12/2027). A revisão mês a mês
// é obrigatória: nada é salvo sem o toque em "Salvar calendário 2027".
const FACTORY_CAL_2027_OFF={"2026-12":[26,27,30,31],"2027-01":[1,2,3,4,9,10,11,16,17,23,24,30,31],"2027-02":[6,7,11,13,14,20,21,23,27,28],"2027-03":[6,7,13,14,20,21,22,27,28],"2027-04":[3,4,10,11,17,18,24,25,29],"2027-05":[1,2,3,4,5,8,9,15,16,22,23,29,30],"2027-06":[5,6,12,13,19,20,26,27],"2027-07":[3,4,10,11,17,18,19,24,25,31],"2027-08":[1,7,8,11,14,15,21,22,28,29],"2027-09":[4,5,11,12,18,19,20,23,25,26],"2027-10":[2,3,9,10,11,16,17,23,24,30,31],"2027-11":[3,6,7,13,14,20,21,23,27,28],"2027-12":[4,5,11,12,18,19]};
const FACTORY_CAL_2027_PROV_OFF=[25,26,30,31]; // 21–31/12/2027, provisório no papel
const FACTORY_CAL_2027_PLANNED=["2027-08-12","2027-08-13"]; // yukiu planejado da empresa
let factoryImportState=null; // {"AAAA-MM":{dia:"off"|"work"}} só na revisão
function factoryImportRange(mk){
  if(mk==="2026-12")return[21,31];
  if(mk==="2027-12")return[1,20];
  const[y,m]=mk.split("-").map(Number);
  return[1,new Date(y,m,0).getDate()];
}
function factoryImportOpen(){
  factoryImportState={};
  Object.entries(FACTORY_CAL_2027_OFF).forEach(([mk,offs])=>{
    const[a,b]=factoryImportRange(mk); factoryImportState[mk]={};
    for(let d=a;d<=b;d++)factoryImportState[mk][d]=offs.includes(d)?"off":"work";
  });
  $("factoryImport2027").classList.remove("hidden");
  renderFactoryImport();
  $("factoryImport2027").scrollIntoView({behavior:"smooth",block:"start"});
}
function factoryImportCounts(){
  let off=0,work=0;
  Object.values(factoryImportState||{}).forEach(mo=>Object.values(mo).forEach(t=>t==="off"?off++:work++));
  return{off,work};
}
function renderFactoryImport(){
  const box=$("factoryImportMonths"); if(!box||!factoryImportState)return;
  const names=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  box.innerHTML="";
  Object.keys(factoryImportState).sort().forEach(mk=>{
    const[y,m]=mk.split("-").map(Number);
    const mo=factoryImportState[mk];
    const offs=Object.values(mo).filter(t=>t==="off").length;
    const sec=document.createElement("div"); sec.className="calImportMonth";
    const h=document.createElement("h4");
    h.textContent=`${names[m-1]} de ${y} — ${offs} folga(s)`;
    sec.appendChild(h);
    const grid=document.createElement("div"); grid.className="calImportGrid";
    const first=new Date(y,m-1,1).getDay();
    for(let i=0;i<first;i++)grid.appendChild(document.createElement("span"));
    const dim=new Date(y,m,0).getDate();
    for(let d=1;d<=dim;d++){
      const b=document.createElement("button"); b.type="button";
      if(!(d in mo)){b.textContent=d;b.disabled=true;b.style.opacity=".25";grid.appendChild(b);continue}
      const off=mo[d]==="off";
      b.innerHTML=d+'<small class="daySym">'+(off?"F":"T")+"</small>";
      b.className=off?"impOff":"";
      b.setAttribute("aria-label",`${d}/${m}/${y} ${off?"folga":"trabalho"} — toque para trocar`);
      b.onclick=()=>{factoryImportState[mk][d]=off?"work":"off";renderFactoryImport()};
      grid.appendChild(b);
    }
    sec.appendChild(grid); box.appendChild(sec);
  });
  const c=factoryImportCounts();
  $("factoryImportSummary").textContent=`Na revisão agora: ${c.off} folga(s) e ${c.work} dia(s) de trabalho. No papel são 123 folgas e 242 dias de trabalho — se você não trocou nenhum dia, os números têm que bater.`;
}
function factoryImportSave(){
  if(!factoryImportState)return;
  const c=factoryImportCounts();
  const prov=$("factoryImportProv")&&$("factoryImportProv").checked;
  if(!confirm(`Salvar o calendário 2027 com ${c.off} folgas e ${c.work} dias de trabalho${prov?", incluindo o trecho provisório de 21 a 31/12/2027":""}?\n\nSeus dias já lançados não são apagados. Dá para desfazer depois pelo botão "Desfazer importação".`))return;
  // guarda o calendário anterior inteiro para o desfazer
  const prev=localStorage.getItem(SETTINGS_PREFIX+"factoryCal");
  if(prev)localStorage.setItem(SETTINGS_PREFIX+"factoryCalAntesImport2027",prev);
  else localStorage.removeItem(SETTINGS_PREFIX+"factoryCalAntesImport2027");
  const cal=factoryCal();
  Object.entries(factoryImportState).forEach(([mk,mo])=>{
    cal.months[mk]=cal.months[mk]||{};
    Object.entries(mo).forEach(([d,t])=>{cal.months[mk][d]=t});
  });
  if(prov){
    cal.months["2027-12"]=cal.months["2027-12"]||{};
    for(let d=21;d<=31;d++)cal.months["2027-12"][d]=FACTORY_CAL_2027_PROV_OFF.includes(d)?"off":"work";
  }
  FACTORY_CAL_2027_PLANNED.forEach(k=>{if(!cal.planned.includes(k))cal.planned.push(k)});
  saveFactoryCal(cal);
  factoryImportState=null;
  $("factoryImport2027").classList.add("hidden");
  updateFactoryImportUndoBtn();
  renderMiniCal(); renderCalendar(); renderHome();
  alert("Calendário 2027 salvo ✅ Confira um mês no calendário aqui em cima — por exemplo maio/2027, com a Golden Week de folga de 1 a 5.");
}
function updateFactoryImportUndoBtn(){
  const b=$("factoryImportUndoBtn"); if(!b)return;
  b.classList.toggle("hidden",!localStorage.getItem(SETTINGS_PREFIX+"factoryCalAntesImport2027"));
}
function factoryImportUndo(){
  const prev=localStorage.getItem(SETTINGS_PREFIX+"factoryCalAntesImport2027");
  if(!prev)return;
  if(!confirm("Desfazer a importação e voltar o calendário da fábrica para como estava antes?"))return;
  localStorage.setItem(SETTINGS_PREFIX+"factoryCal",prev);
  localStorage.removeItem(SETTINGS_PREFIX+"factoryCalAntesImport2027");
  updateFactoryImportUndoBtn();
  renderMiniCal(); renderCalendar(); renderHome();
  alert("Importação desfeita. O calendário voltou para como estava antes.");
}
function wrapDetails(el,title){
  if(!el||el.dataset.wrapped)return null;
  const det=document.createElement("details"); det.className="accGroup";
  const sum=document.createElement("summary"); sum.textContent=title; det.appendChild(sum);
  el.parentNode.insertBefore(det,el); det.appendChild(el); el.dataset.wrapped="1";
  return det;
}
function moveInto(details,el){if(details&&el)details.appendChild(el)}
function initV63(){
  // Início: toggles
  const tog=(btnId,boxId)=>{const b=$(btnId),x=$(boxId);if(b&&x)b.onclick=()=>{x.classList.toggle("hidden");b.classList.toggle("open",!x.classList.contains("hidden"))}};
  tog("homeDashToggle","homeDash");
  tog("monthlyDashToggle","monthlyDashboard"); tog("historyToggle","history");
  // V6.3.1: toque num card de métrica abre o detalhe dele (toque de novo fecha)
  const detail=(kind,title,text)=>{
    const box=$("homeCardDetail"); if(!box)return;
    const was=box.dataset.kind===kind&&!box.classList.contains("hidden");
    document.querySelectorAll(".homeCard").forEach(c=>c.classList.remove("open"));
    if(was){box.classList.add("hidden");box.dataset.kind="";return}
    box.dataset.kind=kind;
    $("homeCardDetailTitle").textContent=title;
    $("homeCardDetailText").textContent=text;
    box.classList.remove("hidden");
    const card=$({gross:"cardGross",days:"cardDays",hours:"cardHours",overtime:"cardOvertime"}[kind]);
    if(card)card.classList.add("open");
  };
  const wire=(id,kind,fn)=>{const b=$(id);if(b)b.onclick=()=>{const s=homeStatsCache||monthStats(monthlyKey());const[title,text]=fn(s);detail(kind,title,text)}};
  wire("cardGross","gross",s=>["💴 Bruto do mês: "+(s.displayGross==null?"—":money(s.displayGross)),
    s.hasPayslip?"Este é o valor do holerite, do jeito que veio no papel. O líquido (o que cai na conta) é o número grande no topo da tela."
      :"ESTIMATIVA calculada pelos dias que você lançou. Quando o holerite chegar, o valor do papel é o que vale — leia o holerite na aba Calculadora."]);
  wire("cardDays","days",s=>["📅 Dias trabalhados: "+s.days,
    "Dias lançados neste mês na aba Jornada. Toque num dia do calendário da fábrica, aqui em cima, para ver ou corrigir o lançamento daquele dia."]);
  wire("cardHours","hours",s=>["⏱️ Horas do mês: "+fmtHours(s.hours),
    "Soma das horas trabalhadas nos dias lançados, já descontando os intervalos."]);
  wire("cardOvertime","overtime",s=>["➕ Horas extras: "+fmtHours(s.overtime),
    "Horas além da jornada normal nos dias lançados. As extras entram no cálculo do bruto e do líquido do mês."]);
  const fs=$("factorySetupBtn"); if(fs)fs.onclick=()=>$("factorySetup").classList.toggle("hidden");
  const cp=$("factoryCopyPrev");
  if(cp)cp.onclick=()=>{
    const c=factoryCal(), cur=monthlyKey();
    const prev=monthlyKey(new Date(viewDate.getFullYear(),viewDate.getMonth()-1,1));
    c.months[cur]={...(c.months[prev]||{})}; saveFactoryCal(c);
    renderCalendar(); renderMiniCal();
    alert("Exceções copiadas do mês anterior. Confira os dias e ajuste tocando neles.");
  };
  const fd=(id,type)=>{const b=$(id);if(b)b.onclick=()=>factorySetDay(type)};
  fd("factoryDayWork","work"); fd("factoryDayOff","off"); fd("factoryDayHoliday","holiday"); fd("factoryDayClear",null);
  const yp=$("yukiuPlanBtn"); if(yp)yp.onclick=toggleYukiuPlan;
  const fib=$("factoryImport2027Btn"); if(fib)fib.onclick=factoryImportOpen;
  const fis=$("factoryImportSaveBtn"); if(fis)fis.onclick=factoryImportSave;
  const fic=$("factoryImportCancelBtn"); if(fic)fic.onclick=()=>{factoryImportState=null;$("factoryImport2027").classList.add("hidden")};
  const fiu=$("factoryImportUndoBtn"); if(fiu)fiu.onclick=factoryImportUndo;
  updateFactoryImportUndoBtn();
  // Calculadora em janelinhas (V6.5 redistribuição): Bruto, Horas
  // extras, Adicional noturno, Descontos. Toca numa, edita só ela
  // (uma aberta por vez); resultado fixo embaixo, acima das abas.
  // Move os campos existentes — ids e conta intactos.
  const calcCard=document.querySelector("#screen-calculadora .card");
  if(calcCard&&!calcCard.dataset.v65){
    calcCard.dataset.v65="1";
    const result=calcCard.querySelector(".result");
    const hint=document.createElement("p");
    hint.className="calcWinHint"; hint.textContent=t("calcWinHint");
    const wins=document.createElement("div"); wins.className="calcWins";
    calcCard.insertBefore(hint,result);
    calcCard.insertBefore(wins,result);
    const defs=[
      ["gross",t("calcWinGross"),["normalHours","mealMonthly","otherAllowance","summerBonus","bonusSummerMonth","winterBonus","bonusWinterMonth"]],
      ["overtime",t("calcWinOvertime"),["overtimeHours","offHours","offPercent"]],
      ["night",t("calcWinNight"),["nightPercent","nightHours","nightFixed","nightDays"]],
      ["deductions",t("calcWinDeductions"),["deductionMode","deduction"]]
    ];
    const panels={};
    defs.forEach(([id,title,ids])=>{
      const btn=document.createElement("button");
      btn.type="button"; btn.className="calcWin"; btn.id="calcWin-"+id;
      btn.setAttribute("aria-expanded",id==="gross"?"true":"false");
      btn.innerHTML=`<span class="calcWinTitle">${esc(title)}</span><strong class="calcWinSum" id="winSum-${id}">—</strong><span class="calcWinChevron" aria-hidden="true">›</span>`;
      wins.appendChild(btn);
      const panel=document.createElement("div");
      panel.className="calcWinPanel"+(id==="gross"?" open":"");
      panel.id="calcPanel-"+id;
      const grid=document.createElement("div"); grid.className="grid"; panel.appendChild(grid);
      ids.forEach(fid=>{const el=$(fid);const lab=el?el.closest("label"):null;if(lab)grid.appendChild(lab)});
      calcCard.insertBefore(panel,result);
      panels[id]=panel;
      btn.classList.toggle("open",id==="gross");
      btn.onclick=()=>{
        const wasOpen=panel.classList.contains("open");
        Object.entries(panels).forEach(([pid,pn])=>{
          pn.classList.toggle("open",pid===id&&!wasOpen);
          const b=$("calcWin-"+pid);
          if(b){b.classList.toggle("open",pid===id&&!wasOpen);b.setAttribute("aria-expanded",pid===id&&!wasOpen?"true":"false")}
        });
      };
    });
    // modo por hora/mensal mora na janelinha do Bruto, no topo dela
    const grossPanel=panels.gross;
    const tabs=calcCard.querySelector(":scope > .tabs");
    if(tabs)grossPanel.insertBefore(tabs,grossPanel.firstChild);
    ["hourlyBox","monthlyBox"].forEach(id=>{const el=$(id);if(el)grossPanel.insertBefore(el,grossPanel.children[1]||null)});
    const dd=$("detailedDeductions"); if(dd)panels.deductions.appendChild(dd);
    calcCard.querySelectorAll(":scope > .grid").forEach(g=>{if(!g.children.length)g.remove()});
    const rt=$("calcResultToggle");
    if(rt)rt.onclick=()=>{
      const r=$("calcResult");
      const open=r.classList.toggle("expanded");
      rt.setAttribute("aria-expanded",open?"true":"false");
    };
  }
  // Jornada: yukiu + horário padrão em grupo fechado
  const yukiuBox=document.querySelector("#screen-jornada .yukiuBox:not(.stdBox)");
  const stdBox=document.querySelector("#screen-jornada .stdBox");
  const jd=wrapDetails(yukiuBox,"🏖️ Yukiu e horário padrão");
  moveInto(jd,stdBox);
  // Casal: resumo anual recolhível
  wrapDetails($("annualCard"),"📆 Resumo anual");
  // Ajustes: grupos fechados; chave fora da vista
  document.querySelectorAll("#screen-ajustes .card").forEach(card=>{
    const h=card.querySelector("h2"); if(!h)return;
    if(/Backup|Nuvem|Salro Link/.test(h.textContent))wrapDetails(card,h.textContent.trim());
  });
  // Chave secreta já nasce type=password no HTML (V6.7.10); olho rotulado alterna.
  renderMiniCal();
}

// V6.6.1, primeira abertura: funcionário sem ciclo gravado ganha o
// padrão (começa 16, fecha 15) gravado e as estimativas recalculadas
// pelo novo agrupamento — uma vez só. Nada é apagado nem movido.
employees.forEach(emp=>{
  const p=employeeBases(emp).settings;
  if(localStorage.getItem(p+"cycleCloseDay")==null){
    try{
      localStorage.setItem(p+"cycleCloseDay",String(CYCLE_DEFAULT_CLOSE));
      localStorage.setItem(p+"cycleStartDay",String(cycleStartDayForClose(CYCLE_DEFAULT_CLOSE)));
    }catch(e){/* armazenamento do aparelho indisponível: segue sem travar a tela */}
    refreshAllEstimatesFor(emp);
  }
});
initGlobalSearch();
initV63();
// V6.2: atalho do ícone (manifest) pode pedir uma tela na URL
// (?screen=jornada) — ele vence a última tela lembrada.
showScreen(new URLSearchParams(location.search).get("screen")||localStorage.getItem(SCREEN_KEY)||"inicio");
applyMonthCfg();
calculate();renderCalendar();renderDashboard();
renderUndoBtns();

if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").then(r=>r.update()).catch(()=>{/* sem service worker: o app segue online do mesmo jeito */}));
