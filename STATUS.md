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
- PNG binário: o push do conector só aceita texto UTF-8. Os 4 PNGs viajam
  em base64 em `tools/icone-escuro-v679/` com SHA256SUMS; o workflow
  temporário de uso único decodifica, confere o SHA-256, commita os
  binários na branch da versão e se apaga. Se o GitHub App não tiver
  permissão de workflows (403, como no Recibos), subir os 4 PNGs pelo
  site do GitHub na branch e conferir os bytes antes de mergear. NÃO
  publicar as referências sem os PNGs no lugar (o `cache.addAll` do SW
  falharia e quebraria a atualização offline).

## Falta
- PNGs conferidos por SHA-256 na branch → merge na main → conferir o
  ícone e a V6.7.9 no site ao vivo → Reges confere no iPhone (apagar e
  readicionar o atalho se o ícone antigo persistir; dados intactos).
- Rollback: reverter o PR da V6.7.9 (volta à V6.7.8, commit `e1ebc79`);
  nenhum dado local é tocado na ida nem na volta.
