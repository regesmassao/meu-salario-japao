/* Trava Salro — Salário é app pago (decisão 2026-12-23).
   Quem comprou entra pela conta Salro (mesma conta do Manual, mesma origem).
   Quem JÁ usa neste celular (dias/meses salvos) continua entrando sem
   interrupção — a trava não pode quebrar o uso do casal nem apagar dado;
   só recebe um aviso discreto para ligar a conta. Visitante novo, sem dado
   e sem compra, vê Entrar / Comprar. */
(function () {
  'use strict';
  var API = 'https://salro-auth.salro.workers.dev';
  var PRODUTO = 'salario';
  var abertoEm = Date.now();

  function tokenSalvo() {
    try {
      var c = JSON.parse(localStorage.getItem('sm-conta') || 'null');
      return c && c.token ? c : null;
    } catch (e) { return null; }
  }
  function jaUsaNesteCelular() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i) || '';
        if (/^msj-(v4-[23]-(days|months)|func-.+-(days|months))/.test(k)) {
          var v = localStorage.getItem(k) || '';
          if (v.length > 2 && v !== '{}' && v !== '[]') return true;
        }
        if (k === 'msj-driveUrl' && (localStorage.getItem(k) || '').trim()) return true;
        if (k === 'msj-deviceOwner' && (localStorage.getItem(k) || '').trim()) return true;
      }
    } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
    return false;
  }

  var conta = tokenSalvo();
  var existente = jaUsaNesteCelular();
  if (existente && !conta) {
    document.addEventListener('DOMContentLoaded', function () { avisoExistente(); });
    return;
  }
  if (!conta && !existente) {
    document.documentElement.classList.add('salro-travado');
    document.addEventListener('DOMContentLoaded', function () { mostrarTrava(''); });
    return;
  }
  /* Tem conta salva: confirma a liberação; enquanto confirma, não mostra o app
     para quem não comprou. Se a rede falhar e já usa neste celular, entra. */
  document.documentElement.classList.add('salro-travado');
  confirmar(conta.token).then(function (r) {
    if (r.ok) { liberar(r); return; }
    if (existente) { document.documentElement.classList.remove('salro-travado'); avisoExistente(); return; }
    document.addEventListener('DOMContentLoaded', function () {
      mostrarTrava(r.motivo || 'Entre na conta Salro para usar o Salário.');
    });
    if (document.readyState !== 'loading') mostrarTrava(r.motivo || '');
  }).catch(function () {
    if (existente) { document.documentElement.classList.remove('salro-travado'); return; }
    document.addEventListener('DOMContentLoaded', function () {
      mostrarTrava('Sem internet para conferir sua conta. Conecte e tente de novo.');
    });
  });

  function confirmar(token) {
    return fetch(API + '/conta/eu', { headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (x) {
        if (x.status === 401) return { ok: false, motivo: 'Sua sessão venceu. Entre de novo.' };
        if (x.status !== 200) return { ok: false, motivo: 'Não deu para conferir agora. Tente de novo.' };
        if (x.d.tokenNovo) salvarConta(x.d.email, x.d.tokenNovo);
        if ((x.d.liberados || []).indexOf(PRODUTO) >= 0) return { ok: true, email: x.d.email };
        return { ok: false, motivo: 'Esta conta ainda não tem o Salário liberado. Compre com o mesmo e-mail da conta, ou entre com o e-mail da compra.' };
      });
  }
  function salvarConta(email, token) {
    try { localStorage.setItem('sm-conta', JSON.stringify({ email: email, token: token })); } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  }
  function liberar() {
    document.documentElement.classList.remove('salro-travado');
    var t = document.getElementById('salroTrava');
    if (t) t.remove();
  }

  function avisoExistente() {
    if (sessionStorage.getItem('salro-aviso-conta')) return;
    var b = document.createElement('div');
    b.className = 'salroAvisoConta';
    b.innerHTML = '<span>Você já usa o Salário neste celular. Entre na conta Salro para manter seu acesso.</span>' +
      '<button type="button" id="salroAvisoEntrar">Entrar</button>' +
      '<button type="button" id="salroAvisoFechar" aria-label="Fechar aviso">✕</button>';
    document.body.appendChild(b);
    document.getElementById('salroAvisoFechar').onclick = function () {
      sessionStorage.setItem('salro-aviso-conta', '1'); b.remove();
    };
    document.getElementById('salroAvisoEntrar').onclick = function () { b.remove(); mostrarTrava(''); };
  }

  function mostrarTrava(motivo) {
    if (document.getElementById('salroTrava')) return;
    var t = document.createElement('div');
    t.id = 'salroTrava';
    t.innerHTML =
      '<div class="salroTravaCard" role="dialog" aria-modal="true" aria-labelledby="salroTravaTitulo">' +
      '<p class="salroTravaOlho">App pago · conta Salro</p>' +
      '<h2 id="salroTravaTitulo">Salário</h2>' +
      '<p class="salroTravaPreco">R$ 49,60 <span>lançamento · liberado no e-mail da compra</span></p>' +
      '<p class="salroTravaTexto">Entre com o e-mail da compra. Seus dados deste celular continuam aqui, do mesmo jeito.</p>' +
      (motivo ? '<p class="salroTravaMotivo">' + motivo + '</p>' : '') +
      '<label>E-mail<input id="salroEmail" type="email" autocomplete="email" inputmode="email"></label>' +
      '<label>Senha<input id="salroSenha" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>' +
      '<button type="button" class="salroTravaOlhoBtn" id="salroSenhaToggle" aria-controls="salroSenha" aria-pressed="false" aria-label="Mostrar senha">👁 Mostrar senha</button>' +
      '<input id="salroSite" name="site" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">' +
      '<p class="salroTravaMsg" id="salroMsg" role="status" aria-live="polite"></p>' +
      '<button type="button" class="salroTravaPrincipal" id="salroEntrar">Entrar</button>' +
      '<button type="button" class="salroTravaSecundario" id="salroCriar">Criar conta</button>' +
      '<button type="button" class="salroTravaLink" id="salroEsqueci">Esqueci minha senha</button>' +
      '<div id="salroReset" hidden><label>Código do e-mail (6 números)<input id="salroCodigo" inputmode="numeric" autocomplete="one-time-code"></label>' +
      '<label>Senha nova<input id="salroSenhaNova" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>' +
      '<button type="button" class="salroTravaOlhoBtn" id="salroSenhaNovaToggle" aria-controls="salroSenhaNova" aria-pressed="false" aria-label="Mostrar senha nova">👁 Mostrar senha nova</button>' +
      '<button type="button" class="salroTravaPrincipal" id="salroRedefinir">Salvar senha nova e entrar</button></div>' +
      '<a class="salroTravaComprar" href="https://salro.com.br/#manual">Comprar o Salário</a>' +
      '<p class="salroTravaRodape">Grátis só a Etapa 1 e o capítulo 1 do Manual. Salro — Valorizando cada momento.</p>' +
      '</div>';
    document.body.appendChild(t);
    var $ = function (id) { return document.getElementById(id); };
    function olho(campo, botao, nome) {
      $(botao).onclick = function () {
        var k = $(campo), b = $(botao), show = k.type === 'password';
        k.type = show ? 'text' : 'password';
        b.textContent = (show ? '🙈 Ocultar ' : '👁 Mostrar ') + nome;
        b.setAttribute('aria-pressed', show ? 'true' : 'false');
        b.setAttribute('aria-label', (show ? 'Ocultar ' : 'Mostrar ') + nome);
      };
    }
    olho('salroSenha', 'salroSenhaToggle', 'senha');
    olho('salroSenhaNova', 'salroSenhaNovaToggle', 'senha nova');
    function msg(m) { $('salroMsg').textContent = m; }
    function corpo(extra) {
      var b = { email: $('salroEmail').value.trim().toLowerCase(), senha: $('salroSenha').value,
        armadilha: $('salroSite').value, tempoMs: Date.now() - abertoEm };
      for (var k in extra) b[k] = extra[k];
      return b;
    }
    function post(rota, b) {
      return fetch(API + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
        .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); });
    }
    function entrarCom(token, email) {
      salvarConta(email, token);
      return confirmar(token).then(function (r) {
        if (r.ok) { msg('Entrou ✓'); liberar(); }
        else msg(r.motivo);
      });
    }
    $('salroEntrar').onclick = function () {
      msg('Um momento…');
      post('/conta/entrar', corpo()).then(function (x) {
        if (x.status !== 200) { msg(x.d.erro || 'Não deu. Confira e tente de novo.'); return; }
        entrarCom(x.d.token, x.d.email);
      }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    $('salroCriar').onclick = function () {
      msg('Um momento…');
      post('/conta/criar', corpo()).then(function (x) {
        if (x.status !== 201) { msg(x.d.erro || 'Não deu. Confira e tente de novo.'); return; }
        entrarCom(x.d.token, x.d.email);
      }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    $('salroEsqueci').onclick = function () {
      if (!$('salroEmail').value.trim()) { msg('Escreva seu e-mail primeiro, depois toque aqui.'); return; }
      post('/senha/esqueci', corpo()).then(function (x) {
        $('salroReset').hidden = false;
        msg(x.d.aviso || 'Se este e-mail tiver conta, o código chegou nele.');
      }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    $('salroRedefinir').onclick = function () {
      post('/senha/redefinir', corpo({ codigo: $('salroCodigo').value.trim(), senha: $('salroSenhaNova').value }))
        .then(function (x) {
          if (x.status !== 200) { msg(x.d.erro || 'Código não confere.'); return; }
          entrarCom(x.d.token, x.d.email);
        }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
  }
})();
