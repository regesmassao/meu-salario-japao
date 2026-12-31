# STATUS — Salro Salário (ler primeiro; evita reler tudo; nunca bloqueia publicar)

Atualizado: 2026-12-31, V6.7.9 ícone escuro papel claro.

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

## Falta
- Merge do PR #47 na main (só com testes verdes) → conferir o ícone e a
  V6.7.9 no site ao vivo (SHA/versão) → Reges confere no iPhone (apagar e
  readicionar o atalho se o ícone antigo persistir; dados intactos).
- Rollback: reverter o PR da V6.7.9 (volta à V6.7.8, commit `e1ebc79`);
  nenhum dado local é tocado na ida nem na volta.
