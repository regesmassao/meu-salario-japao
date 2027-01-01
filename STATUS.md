# STATUS — Salro Salário (ler primeiro; evita reler tudo; nunca bloqueia publicar)

Atualizado: 2027-01-01, V6.7.19 aviso opcional de atualização; antes V6.7.18 rodapé centrado no meio (padrão Manual).

## Já lido
- Repo main `e1ebc79581125fc18eddf4a8582f3d05c0e340cd` = V6.7.8 home clean
  (PR #45). AGENTS.md: tarefa vira issue, mudança em PR citando a issue,
  deploy só depois de teste; dados do casal sagrados; ¥/R$ separados;
  estimativa rotulada; rodar `node --test test/untangle-minimo.test.js`.
- Site ao vivo serve da branch `main` (V6.7.8 no ar em 2026-12-31);
  a branch `gh-pages` está parada desde a V6.7.6 e não é a fonte do site.
- Não havia STATUS.md neste repo; este arquivo nasce na V6.7.9.

## Decidido (Reges)
- Ícone escuro papel claro aprovado em 2026-12-31 (exemplo dos 6 ícones):
  fundo `#090E1C`, isotipo `#FFF8EC`, faísca cobre Salário `#CD9264`.
- Publicar só com todos os testes passando; falha bloqueia e reporta.
- Autorização expressa de 2026-12-31 para processar os repos e subir os
  PNGs pela rota base64 + workflow temporário, apesar do alerta de risco.

## Feito V6.7.9
- icon-180 (Apple), icon-192 + icon-512 (any), icon-512-maskable (respiro
  maior para o recorte do Android), favicon icon.svg/icon-192, manifest e
  theme-color escuros, cache `msj-v6-7-9` com os ícones no shell, rodapé
  e `?v=6.7.9`, README e manual v6.7.9. Sem mudança de dados nem de
  lógica: dias, ponto, calendário, calculadora e aba Casal intactos.
- PNG binário: o push do conector só aceita texto UTF-8 e o GitHub App
  não tem permissão de workflows (403). Os 4 PNGs subiram pelo site do
  GitHub na branch (commit `b00fefe`) e foram conferidos byte a byte em
  2026-12-31 contra o SHA256SUMS do relatório: icon-180 11543 B
  `522aad73…d61a`, icon-192 12416 B `42e65d36…45e2`, icon-512 36533 B
  `1d346b3c…1d63f`, icon-512-maskable 30644 B `c3018d2b…e25b` — todos
  idênticos. Cores conferidas nos pixels: fundo `#090E1C`, isotipo
  `#FFF8EC`, faísca `#CD9264`. Os temporários `tools/icone-escuro-v679/`
  (4 `.b64` + SHA256SUMS) foram apagados da branch depois da conferência;
  nenhum workflow temporário entrou. Testes completos 35/35 locais
  (5 arquivos) + sintaxe + CI do PR verde; `app.js`/`gate.js`/`style.css`
  intocados, dados do casal intactos.

## Feito V6.7.10 (2026-12-31)
- Auditoria chave secreta: `driveKey` nascia `type=text` no HTML e só virava
  password tarde no JS (initV63), sem autocomplete=off e sem olho. Agora nasce
  `type=password` + `autocomplete=off` no HTML, com botão rotulado
  "👁 Mostrar chave"/"🙈 Ocultar chave" (aria-pressed/aria-controls).
- Senhas da trava (salroSenha/salroSenhaNova): já password; ganharam
  autocomplete=off e olho rotulado mostrar/ocultar. Sem console.* em produção.
- Cache msj-v6-7-10, rodapé/?v=6.7.10, manual v6.7.10, teste
  test/chave-secreta.test.js. Dados/sync intactos: mesma chave localStorage
  msj-driveKey, nenhuma migração.
- V6.7.9 publicada: merge PR #47 na main a76a483 (2026-12-31).

## Falta
- Reges conferir no iPhone: chave com pontinhos em Ajustes → Nuvem, olho
  mostra/oculta, sync continua (dados intactos).
- Rollback: reverter o PR da V6.7.9 (volta à V6.7.8, commit `e1ebc79`);
  nenhum dado local é tocado na ida nem na volta.

## Feito V6.7.11 (2026-12-31)
- Direção OJO aprovada por Reges para testar como primeiro usuário: líquido maior elemento ("Você vai receber", clamp 44–56px), papel claro #FFF8EC, marinho sólido sem gradiente, cobre discreto, fonte/toque maiores (botões 58px, abas 56px, campos 52px), cartões sem sombra. Só CSS + rótulo do hero; app.js/gate.js intocados.
- Zero função removida conferido contra auditoria: ponto polegar, calendário, calculadora, holerite busca/traduzido, casal, backup, sync chave mascarada V6.7.10.
- Cache msj-v6-7-11, manual v6.7.11, teste test/ojo-v6711.test.js.
- Falta: Reges testar no iPhone como primeiro usuário; Figma Biblioteca Visual recebe estado final. Rollback: reverter PR V6.7.11 volta V6.7.10 (7987453), dados intactos.

## Feito V6.7.12 (2026-12-31)
- Início curto (issue #52): líquido gigante, prontidão, ponto fixo no
  polegar e atalhos Calendário/Calculadora/Holerite/Casal na frente.
  Holerite (linhas + ler foto/bônus/arquivo), ponto de hoje, calendário
  da fábrica (yukiu/setup/importar) e painel/números viraram toque-abre
  (<details>); nota/marcos da prontidão também dobrados.
- Zero função removida: mesmos IDs, app.js/gate.js intocados, dados e
  sync intactos. Cache msj-v6-7-12, manual v6.7.12, teste
  test/inicio-curto-v6712.test.js.
- Falta: Reges conferir no iPhone o Início curto; foto antes/depois
  valores fictícios; Figma Biblioteca Visual recebe estado final.
  Rollback: reverter PR V6.7.12 volta V6.7.11, dados intactos.

## Feito V6.7.13 (2026-12-31)
- Login só na primeira vez: depois da 1ª liberação confirmada
  (salro-liberado-salario), abre direto e confere em segundo plano;
  só pede login de novo em 401 (sessão revogada/vencida) ou perda do
  produto. Rede fora nunca apaga login nem trava quem já usa.
  navigator.storage.persist() contra limpeza do navegador; e-mail
  lembrado (sm-ultimo-email), senha nunca guardada/logada.
- Entrar sem senha: botão link mágico na trava
  (/conta/link-magico/pedir) + gate aceita #acesso= e troca por
  sessão. Obs.: e-mail do Worker hoje aponta p/ Manual; destino por
  app depende do Worker (fora deste repo).
- Manifest absoluto: start_url/scope/ícones/atalhos
  /meu-salario-japao/... e head absoluto — atalho Tela de Início sem
  404. Atalho antigo quebrado: remover e readicionar, entrar 1 vez.
- Aviso "ligar conta" dispensado fica 30 dias (não repete toda vez).
- Chave secreta/senhas: type=password + olho (V6.7.10, conferido).
- Cache msj-v6-7-13, manual v6.7.13, teste
  test/login-memorizado-v6713.test.js; pins de versão dos testes
  antigos atualizados (estavam vermelhos desde V6.7.12).
- Dados do casal/sync intactos: nenhuma chave de dados tocada.
  Rollback: reverter PR V6.7.13 volta V6.7.12, dados intactos.

## Feito V6.7.14 (2026-12-31, issue #56)
- Reges: chave mascarada (V6.7.10) não dava pra copiar pra colar na
  Central. Novo botão rotulado "📋 Copiar acesso" ao lado do olho em
  Ajustes → Nuvem: copia "Link do script: …" + "Chave secreta: …"
  (campo ou salvo neste aparelho) sem desmascarar — campo continua
  type=password autocomplete=off, olho Mostrar/Ocultar intacto.
- Aviso antes (na tela, driveCopyWarn) e depois (driveCopyStatus,
  role=status): a cópia inclui a chave secreta, tratar como senha,
  colar só na Central/próprio aparelho. Sem link/chave: avisa e não
  copia nada. Clipboard moderno + fallback Safari; valor nunca
  logado/mostrado (sem console.*).
- Cache msj-v6-7-14, rodapé/?v=6.7.14, README 6.7.14, manual
  v6.7.14, teste novo em test/chave-secreta.test.js + pins de versão
  atualizados. Manifest absoluto, dados/sync/login intactos,
  nenhuma migração.
- Ressalva de teste: cópia local falhou na verificação de risco de
  execução; trabalho via API/texto, sem executar código clonado
  localmente (precedente 2026-12-31). Conferência: CI do PR
  (sintaxe + testes do workflow) + texto ao vivo pós-merge.
- Falta: Reges conferir no iPhone (Copiar acesso → colar na
  Central); Figma Biblioteca Visual recebe estado final (parent).
- Rollback: reverter o PR da V6.7.14 volta à V6.7.13 (2207f47);
  nenhum dado local é tocado na ida nem na volta.

## Feito V6.7.15 (2026-12-31)
- Pedido do Reges: botão azul gigantão "Copiar acesso" removido.
  Cada campo da nuvem (link do script, chave secreta) ganhou dois
  quadradinhos pequenos (40px) ao lado da janelinha: copiar (dois
  quadrados) e colar (prancheta), aria-label/title "Copiar link",
  "Colar link", "Copiar chave", "Colar chave". Toque copia/cola SÓ
  aquele campo (clipboard read/write; sem permissão, seleção manual
  na janelinha com instrução). Colar aceita o texto antigo
  "Link do script:/Chave secreta:" e pega só a parte do campo.
- Chave nasce mascarada, olho Mostrar/Ocultar mantido; copiar a
  chave avisa "inclui a chave secreta — trate como senha"; valores
  nunca mostrados/logados. Zero função removida; dados/sync/login
  intactos, nenhuma migração.
- Cache msj-v6-7-15, rodapé/?v=6.7.15, README 6.7.15, manual
  v6.7.15, teste quadradinhos em test/chave-secreta.test.js + pins.
- Falta: Reges conferir no iPhone os quadradinhos; foto antes/depois
  valores fictícios; Figma Biblioteca Visual recebe estado final.
  Rollback: reverter o PR da V6.7.15 volta à V6.7.14 (8115e98),
  dados intactos.

## Feito V6.7.16 (2026-12-31)
- Padrão papel #FFFCF5: fundo quase branco quente, cartão branco, marinho
  médio, pouco dourado, cobre só detalhe. Removidos #FFF8EC/#FBE5BF e
  superfícies/bordas bege do tema claro; escuro marinho texto #FFFCF5.
  Sem grade de fundo. Só CSS + cor de segmento do gráfico; dado/login/
  chave/cálculo intactos. Cache msj-v6-7-16, manual v6.7.16.

## Feito V6.7.17 (2026-12-31)
- Auditoria rodapé: usava o ícone quadrado do app (icon-192.png), não o
  asset isotipo oficial; faltava suporte no rodapé. Agora assina com o
  isotipo oficial sozinho (asset salro-mark-light.png do Manual/Central,
  sha256 c615c3af…864a0, embutido em data URI porque o push do conector
  só aceita texto — bytes conferidos por teste), barrinha cobre #CD9264
  só detalhe gráfico, frase "Valorizando cada momento." só no rodapé e
  versão V6.7.17 legível embaixo.
- Suporte no rodapé pelo canal já existente do Manual: botão "Falar com
  o suporte" abre e-mail da compra + mensagem e envia POST /suporte no
  Worker salro-auth com produto "salario" (honeypot + tempoMs, token da
  conta se houver). Nenhum contato novo inventado; nenhum dado do casal
  é enviado, só e-mail + mensagem escritos pela pessoa.
- Cache msj-v6-7-17, rodapé/?v=6.7.17, README 6.7.17, manual v6.7.17,
  teste test/rodape-v6717.test.js + pins de versão atualizados.
  app.js/gate.js/dados/login/chave intactos, nenhuma migração.
- Falta: Reges conferir no iPhone o rodapé e o botão de suporte;
  Figma Biblioteca Visual recebe estado final (parent).
- Rollback: reverter o PR da V6.7.17 volta à V6.7.16 (74ba2a6);
  nenhum dado local é tocado na ida nem na volta.

## Feito V6.7.18 (2026-12-31)
- Rodapé todo NO MEIO: flex column align-items:center + text-align:center;
  isotipo oficial sozinho 64px de altura (era 42x82), frase 16px só no
  rodapé, suporte centrado 48px (canal existente /suporte, produto
  salario), versão 14px centrada. Papel #FFFCF5/marinho, zero bege
  proibido, dinheiro/login/chave/quadradinhos/dados intactos.
- Cache msj-v6-7-18, rodapé/?v=6.7.18, README 6.7.18, manual v6.7.18,
  teste de centragem em test/rodape-v6717.test.js + pins.
- Falta: Reges conferir no iPhone; Figma Biblioteca Visual (parent).
- Rollback: reverter o PR da V6.7.18 volta à V6.7.17 (147ce1a);
  nenhum dado local é tocado na ida nem na volta.

## Feito v6.7.19 (2027-01-01) — aviso opcional de atualização
- Pedido do Reges: avisar quem usa versão anterior que há atualização,
  se quiser, sem forçar. Novos `aviso-atualizacao.js` (autossuficiente,
  versão atual + produto) e `versao.json` (versão + novidade) na raiz.
- Ao abrir, ao voltar para o app (visibilitychange) e a cada 30 min,
  busca `./versao.json` sem cache (no-store + query de tempo); remota
  maior mostra banner fixo no topo (papel #FFFCF5, marinho #091835,
  acento #CD9264 só detalhe, botões ≥52px): "Tem uma versão nova
  do Salário", dados continuam salvos neste aparelho, você
  decide. "Atualizar agora" recarrega com `?atualizado=<versão>`;
  "Agora não" esconde por 3 dias para aquela versão (localStorage
  `salro-aviso-atualizacao-salario`); versão mais nova avisa de novo.
  Nunca apaga/migra dados, nunca força, sem console.log, rede falhou =
  silêncio, role=status/aria.
- index.html carrega o aviso com defer; sw.js inclui o aviso no SHELL
  (cache `msj-v6-7-19`) e nunca cacheia `versao.json` (guarda
  explícita no fetch). Bump completo: versão/package onde existe,
  manual v6.7.19, pins de teste, este STATUS — mesma entrega.
- Limite honesto: versões antigas sem este código não mostram o banner
  desta vez (rede-primeiro traz a nova ao abrir com internet); daqui
  em diante toda versão futura avisa.
- Via API/texto sobre a main, sem executar nem copiar clone local;
  teste próprio `test/aviso-atualizacao.test.js` em sandbox sobre os
  arquivos buscados da API. Dados/login/chave intactos.
- Falta: Reges conferir no iPhone; Figma Biblioteca Visual (parent);
  site Atualizações é de outro agente.
- Rollback: reverter o merge da v6.7.19 na main (volta v6.7.18)
  e republicar o gh-pages anterior; nenhum dado local é tocado.
