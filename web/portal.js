'use strict';
// Portal G2G Consult: cabeçalho, conta, planos, compra, área do cliente e admin.
(function () {
  var page = document.body.dataset.page;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var brl = function (n) { return Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: Number(n) % 1 ? 2 : 0 }); };
  var data = function (iso) { return iso ? new Date(iso).toLocaleDateString('pt-BR') : ''; };
  var params = new URLSearchParams(location.search);

  function api(path, opts) {
    opts = opts || {};
    var h = { 'X-G2G': '1' };
    if (opts.body !== undefined) h['Content-Type'] = 'application/json';
    if (opts.admin) h.Authorization = 'Bearer ' + opts.admin;
    return fetch(path, { method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'), headers: h, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; j._ok = r.ok; return j; }); });
  }
  var cfgP = fetch('/api/config').then(function (r) { return r.json(); }).catch(function () { return {}; });
  function wa(msg) { return cfgP.then(function (c) { return c.whatsapp ? 'https://wa.me/' + c.whatsapp + '?text=' + encodeURIComponent(msg) : '/contato.html'; }); }
  function waLinks(root) {
    (root || document).querySelectorAll('[data-wa]').forEach(function (a) {
      wa(a.dataset.wa).then(function (u) { a.href = u; if (u.indexOf('wa.me') > 0) { a.target = '_blank'; a.rel = 'noopener'; } });
    });
  }

  var ERROS = {
    login_invalido: 'E-mail ou senha não conferem.', email_existe: 'Já existe conta com este e-mail. Entre com sua senha.',
    muitas_tentativas: 'Muitas tentativas. Espere alguns minutos e tente de novo.', checkout_desligado: 'O pagamento online está em ativação. Fale com a gente no WhatsApp para garantir sua compra.',
    pagamento_indisponivel: 'O Mercado Pago não respondeu agora. Tente de novo em instantes.', cupom_invalido: 'Cupom não encontrado na sua conta.',
    cupom_usado: 'Este cupom já foi usado.', cupom_expirado: 'Este cupom venceu.', cupom_nao_aplica: 'Este cupom não vale para esta compra.',
    produto_indisponivel: 'Este produto não está disponível para compra agora.', agenda_esgotada: 'A agenda de serviços deste mês está cheia. Chame no WhatsApp para reservar o próximo mês.', proposta_indisponivel: 'Esta proposta não está mais aberta.',
    proposta_expirada: 'Esta proposta venceu. Peça uma nova no WhatsApp.', link_invalido: 'Este link venceu ou já foi usado. Peça um novo.', login: 'Entre na sua conta para continuar.',
  };
  var CAMPOS = { nome: 'nome e sobrenome', email: 'e-mail', senha: 'senha (mínimo 8 caracteres)', documento: 'CPF ou CNPJ válido', whatsapp: 'WhatsApp com DDD', consentimento: 'aceite da política', aceite: 'aceite dos termos', texto: 'descrição (mínimo 10 caracteres)', url: 'link https', titulo: 'título', valor: 'valor' };
  function erroMsg(j) {
    if (j.error === 'campos' && j.campos) return 'Confira: ' + j.campos.map(function (c) { return CAMPOS[c] || c; }).join(', ') + '.';
    return ERROS[j.error] || 'Algo deu errado. Tente de novo ou chame no WhatsApp.';
  }
  function msg(el, texto, tipo) { el.textContent = texto; el.className = 'form-msg' + (tipo ? ' ' + tipo : ''); }
  function busy(btn, on, txt) { if (on) { btn.dataset.txt = btn.textContent; btn.textContent = txt || 'Aguarde...'; btn.disabled = true; } else { btn.textContent = btn.dataset.txt || btn.textContent; btn.disabled = false; } }

  // ---------- Cabeçalho e rodapé ----------
  var me = page === 'admin' ? Promise.resolve(null) : fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  var header = $('#site-header');
  if (header) {
    header.className = 'topbar';
    header.innerHTML = '<nav class="nav" aria-label="Principal"><a class="logo" href="/">G2G <span>Consult</span><i>.</i></a>' +
      '<div class="nav-links" id="nav-links"><a href="/">Início</a><a href="/solucoes.html">Soluções</a><a href="/raio-x.html">Raio-x</a><a href="/ia.html">IA e automação</a><a href="/cases.html">Cases</a><a href="/loja.html"' + (page === 'loja' ? ' class="on" aria-current="page"' : '') + '>Planos</a></div>' +
      '<a class="btn btn-ghost nav-account" id="nav-account" href="/entrar.html">Entrar</a>' +
      '<a class="btn btn-primary" href="/contato.html">Agendar diagnóstico</a>' +
      '<button class="menu-btn" id="menu-btn" aria-label="Abrir menu" aria-expanded="false" aria-controls="nav-links"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></nav>';
    $('#menu-btn').addEventListener('click', function () { var o = header.classList.toggle('open'); this.setAttribute('aria-expanded', String(o)); });
    me.then(function (m) { if (m) { var a = $('#nav-account'); a.textContent = 'Minha área'; a.href = '/conta.html'; } });
  }
  var footer = $('#site-footer');
  if (footer) {
    footer.innerHTML = '<div class="wrap"><div class="col"><p class="logo" style="font-size:22px">G2G <span>Consult</span><i>.</i></p><p style="color:#C9CED6">Estratégia, dados e IA para vender online.</p><p id="ft-empresa">Guilherme e Gabriela Moraes Ltda</p></div>' +
      '<div class="links"><a href="/solucoes.html">Soluções</a><a href="/loja.html">Planos e produtos</a><a href="/contato.html">Contato</a><a href="/termos.html">Termos de contratação</a><a href="/privacidade.html">Política de Privacidade</a><a data-wa="Olá! Vim pelo site da G2G Consult." href="/contato.html">WhatsApp (12) 99747-1994</a></div></div>';
    cfgP.then(function (c) { if (c.empresa && c.empresa.cnpj) $('#ft-empresa').textContent = c.empresa.razao + ' · CNPJ ' + c.empresa.cnpj; });
  }
  waLinks();

  function precoTxt(p) { return (p.apartir ? 'a partir de ' : '') + brl(p.preco) + (p.mensal ? '/mês' : ''); }
  function selo(p) {
    if (p.status === 'pre_venda') return '<span class="pill pill-signal">Pré-venda</span>';
    if (p.status === 'em_breve') return '<span class="pill pill-dark">Em breve</span>';
    if (p.esgotado) return '<span class="pill pill-dark">Agenda do mês esgotada</span>';
    if (p.compra === 'orcamento') return '<span class="pill pill-dark">Sob orçamento</span>';
    return '<span class="pill pill-green">Compra online</span>';
  }

  // ---------- Planos e produtos ----------
  if (page === 'loja') {
    api('/api/catalogo').then(function (c) {
      var root = $('#catalogo');
      if (!c.checkout) $('#aviso-checkout').hidden = false;
      var html = '';
      Object.keys(c.grupos).forEach(function (g) {
        var ps = c.produtos.filter(function (p) { return p.grupo === g; });
        if (!ps.length) return;
        var intro = { servico: 'Preço fixo, pagamento antecipado. Prazo de 5 a 10 dias úteis depois que você envia os acessos. Atendemos poucos por mês.', entrada: 'Para quem quer dar o primeiro passo sozinho. O valor pago vira cupom no diagnóstico.', diagnostico: 'A porta de entrada da consultoria. Compra direta, valor abatido se seguir com a gente.', implantacao: 'Escopo fechado depois do diagnóstico. Você recebe a proposta e paga aqui pelo portal.', gestao: 'Assinatura mensal, mínimo de 6 meses. Proposta no portal, cobrança recorrente no cartão.', mentoria: 'Vagas limitadas. Peça a sua e confirmamos a turma.' }[g] || '';
        html += '<section class="cat-group" id="' + g + '"><div class="cat-head"><p class="eyebrow">' + esc(c.grupos[g]) + '</p><p class="lead-text">' + esc(intro) + '</p></div><div class="grid cat-grid">';
        ps.forEach(function (p) {
          var btn;
          if (p.status === 'em_breve') btn = '<a class="btn btn-ghost" data-wa="Olá! Quero ser avisado quando ' + esc(p.titulo) + ' abrir." href="#">Me avise quando abrir</a>';
          else if (p.esgotado) btn = '<a class="btn btn-ghost" data-wa="Olá! Quero reservar para o próximo mês: ' + esc(p.titulo) + '." href="#">Reservar o próximo mês</a>';
          else if (p.compra === 'orcamento') btn = '<a class="btn btn-ghost" href="/conta.html?orcamento=' + p.sku + '#orcamento">Pedir orçamento</a>';
          else if (!c.checkout) btn = '<a class="btn btn-primary" data-wa="Olá! Quero comprar: ' + esc(p.titulo) + '." href="#">Comprar pelo WhatsApp</a>';
          else btn = '<a class="btn btn-primary" href="/checkout.html?sku=' + p.sku + '">' + (p.status === 'pre_venda' ? 'Garantir na pré-venda' : 'Comprar agora') + '</a>';
          html += '<article class="product reveal on" id="p-' + p.sku + '">' + selo(p) + '<h3>' + esc(p.titulo) + '</h3><p class="product-sum">' + esc(p.resumo) + '</p>' +
            '<p class="product-price num">' + precoTxt(p) + '</p><ul class="product-list">' + p.itens.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' +
            (p.entrega ? '<p class="product-note">' + esc(p.entrega) + '</p>' : '') + btn + '</article>';
        });
        html += '</div></section>';
      });
      root.innerHTML = html;
      waLinks(root);
      if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
    });
  }

  // ---------- Formulários de conta (entrar e checkout) ----------
  function authBox(el, onOk) {
    el.innerHTML = '<div class="tabs" role="tablist"><button type="button" class="tab on" data-t="cad" role="tab">Criar conta</button><button type="button" class="tab" data-t="log" role="tab">Já tenho conta</button></div>' +
      '<form class="auth" id="f-cad" novalidate><div class="row2"><label class="field">Nome e sobrenome<input name="nome" autocomplete="name" required maxlength="120"></label><label class="field">Empresa (opcional)<input name="empresa" autocomplete="organization" maxlength="160"></label></div>' +
      '<div class="row2"><label class="field">E-mail<input name="email" type="email" autocomplete="email" required maxlength="160"></label><label class="field">WhatsApp<input name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" placeholder="(12) 99999-9999" required maxlength="20"></label></div>' +
      '<div class="row2"><label class="field">CPF ou CNPJ (para a nota fiscal)<input name="documento" inputmode="numeric" required maxlength="18"></label><label class="field">Senha (mínimo 8)<input name="senha" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label></div>' +
      '<label class="consent"><input type="checkbox" name="consentimento"><span>Li a <a href="/privacidade.html" target="_blank">Política de Privacidade</a> e aceito que a G2G Consult guarde meus dados para atender minhas compras.</span></label>' +
      '<button class="btn btn-primary btn-lg" type="submit">Criar conta e continuar</button><p class="form-msg" role="status" aria-live="polite"></p></form>' +
      '<form class="auth" id="f-log" hidden novalidate><label class="field">E-mail<input name="email" type="email" autocomplete="email" required></label><label class="field">Senha<input name="senha" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn btn-primary btn-lg" type="submit">Entrar</button><p class="form-msg" role="status" aria-live="polite"></p>' +
      '<a class="small-link" data-wa="Olá! Esqueci a senha da minha conta no site da G2G Consult. Meu e-mail é: " href="#">Esqueci a senha</a></form>';
    el.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () {
        el.querySelectorAll('.tab').forEach(function (x) { x.classList.toggle('on', x === b); });
        $('#f-cad', el).hidden = b.dataset.t !== 'cad'; $('#f-log', el).hidden = b.dataset.t !== 'log';
      });
    });
    if (params.get('modo') === 'entrar') el.querySelector('[data-t="log"]').click();
    function bind(id, path, build) {
      var f = $(id, el);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = $('.form-msg', f), b = $('button[type="submit"]', f);
        busy(b, true);
        api(path, { body: build(f) }).then(function (j) {
          busy(b, false);
          if (j._ok) return onOk();
          msg(m, erroMsg(j), 'error');
        }).catch(function () { busy(b, false); msg(m, 'Sem conexão. Tente de novo.', 'error'); });
      });
    }
    bind('#f-cad', '/api/auth/cadastro', function (f) { var e = f.elements; return { nome: e.nome.value, empresa: e.empresa.value, email: e.email.value, whatsapp: e.whatsapp.value, documento: e.documento.value, senha: e.senha.value, consentimento: e.consentimento.checked }; });
    bind('#f-log', '/api/auth/login', function (f) { return { email: f.elements.email.value, senha: f.elements.senha.value }; });
    waLinks(el);
  }

  var safeNext = function (n) { return n && /^\/[a-z0-9\-]+\.html([?#].*)?$/i.test(n) ? n : '/conta.html'; };

  if (page === 'entrar') {
    me.then(function (m) { if (m) location.replace(safeNext(params.get('next'))); });
    authBox($('#auth'), function () { location.href = safeNext(params.get('next')); });
  }

  // ---------- Compra ----------
  function blocoPagamento(opts) {
    // opts: {titulo, total, cupons:[...], onPagar(cupom, aceite)}
    var box = document.createElement('form');
    box.className = 'pay';
    box.noValidate = true;
    box.innerHTML = (opts.cupons.length ? '<label class="field">Cupom<select name="cupom"><option value="">Não usar cupom</option>' + opts.cupons.map(function (c) { return '<option value="' + c.code + '">' + c.code + ' · ' + brl(c.valor) + ' (vence ' + data(c.expira_em) + ')</option>'; }).join('') + '</select></label>' : '') +
      '<div class="pay-total"><span>Total</span><b class="num" id="pay-total">' + brl(opts.total) + (opts.mensal ? '/mês' : '') + '</b></div>' +
      '<label class="consent"><input type="checkbox" name="aceite"><span>Li e aceito os <a href="/termos.html" target="_blank">Termos de contratação</a>, incluindo o direito de arrependimento de 7 dias.</span></label>' +
      '<button class="btn btn-primary btn-lg" type="submit">' + (opts.mensal ? 'Assinar com Mercado Pago' : 'Pagar com Mercado Pago') + '</button>' +
      '<p class="pay-note">' + (opts.mensal ? 'Cobrança mensal no cartão de crédito. Você é levado ao ambiente seguro do Mercado Pago.' : 'Pix, cartão em até 12x ou boleto, no ambiente seguro do Mercado Pago.') + '</p><p class="form-msg" role="status" aria-live="polite"></p>';
    var sel = box.elements.cupom;
    if (sel) sel.addEventListener('change', function () {
      var c = opts.cupons.filter(function (x) { return x.code === sel.value; })[0];
      $('#pay-total', box).textContent = brl(Math.max(0, opts.total - (c ? Math.min(c.valor, opts.total) : 0)));
    });
    box.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = $('.form-msg', box), b = $('button', box);
      if (!box.elements.aceite.checked) return msg(m, 'Marque o aceite dos termos para continuar.', 'error');
      busy(b, true, 'Abrindo o Mercado Pago...');
      opts.onPagar(sel ? sel.value : '', true).then(function (j) {
        if (j._ok && j.url) { location.href = j.url; return; }
        busy(b, false); msg(m, erroMsg(j), 'error');
      }).catch(function () { busy(b, false); msg(m, 'Sem conexão. Tente de novo.', 'error'); });
    });
    return box;
  }

  if (page === 'checkout') {
    var sku = params.get('sku');
    Promise.all([api('/api/catalogo'), me]).then(function (r) {
      var c = r[0], m = r[1];
      var p = c.produtos.filter(function (x) { return x.sku === sku; })[0];
      var resumo = $('#resumo'), passo = $('#passo');
      if (!p || p.compra !== 'direta' || p.status === 'em_breve' || p.esgotado) { resumo.innerHTML = '<h1 class="h2">Produto indisponível</h1><p class="lead-text">Veja os <a href="/loja.html">planos e produtos</a>.</p>'; passo.hidden = true; return; }
      document.title = p.titulo + ' · G2G Consult';
      resumo.innerHTML = selo(p) + '<h1 class="h2">' + esc(p.titulo) + '</h1><p class="lead-text">' + esc(p.resumo) + '</p><p class="product-price num">' + precoTxt(p) + '</p><ul class="product-list">' +
        p.itens.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' + (p.entrega ? '<p class="product-note">' + esc(p.entrega) + '</p>' : '');
      if (!c.checkout) {
        passo.innerHTML = '<h2 class="step-title">Pagamento online em ativação</h2><p class="lead-text">Enquanto isso, garanta sua compra pelo WhatsApp. A gente envia o link de pagamento.</p><a class="btn btn-primary btn-lg" data-wa="Olá! Quero comprar: ' + esc(p.titulo) + '." href="#">Comprar pelo WhatsApp</a>';
        waLinks(passo); return;
      }
      if (!m) {
        passo.innerHTML = '<h2 class="step-title">1. Sua conta</h2><p class="lead-text small">Sua compra e seus acessos ficam guardados na sua área.</p><div id="auth"></div>';
        authBox($('#auth'), function () { location.reload(); });
        return;
      }
      var grupoCupom = p.grupo === 'diagnostico' ? 'diagnostico' : null;
      var cupons = (m.cupons || []).filter(function (x) { return x.valido && grupoCupom && x.aplica.indexOf(grupoCupom) >= 0; });
      passo.innerHTML = '<h2 class="step-title">Pagamento</h2><p class="lead-text small">Comprando como <b>' + esc(m.user.nome) + '</b> (' + esc(m.user.email) + '). <a href="#" id="sair">Não é você?</a></p>';
      passo.appendChild(blocoPagamento({ total: p.preco, cupons: cupons, onPagar: function (cupom) { return api('/api/checkout', { body: { sku: p.sku, cupom: cupom || undefined, aceite: true } }); } }));
      $('#sair').addEventListener('click', function (e) { e.preventDefault(); api('/api/auth/logout', { body: {} }).then(function () { location.reload(); }); });
    });
  }

  // ---------- Obrigado ----------
  if (page === 'obrigado') {
    var ref = params.get('ref') || '';
    var box = $('#status'), tentativas = 0;
    var render = function (j) {
      if (j._status === 401) { box.innerHTML = '<h1 class="h2">Entre para ver sua compra</h1><a class="btn btn-primary btn-lg" href="/entrar.html?modo=entrar&next=' + encodeURIComponent('/obrigado.html?ref=' + ref) + '">Entrar</a>'; return true; }
      if (!j._ok) { box.innerHTML = '<h1 class="h2">Pedido não encontrado</h1><p class="lead-text">Confira na <a href="/conta.html">sua área</a> ou chame no WhatsApp.</p>'; return true; }
      var p = j.pedido;
      if (p.status === 'pago' || p.status === 'ativa') {
        box.innerHTML = '<span class="pill pill-green">' + (p.status === 'ativa' ? 'Assinatura ativa' : 'Pagamento confirmado') + '</span><h1 class="h2">Tudo certo. Obrigado!</h1><p class="lead-text">' + esc(p.titulo) + ' · ' + brl(p.valor) + '</p>' +
          (j.entrega ? '<p class="product-note">' + esc(j.entrega) + '</p>' : '') + '<div class="hero-ctas"><a class="btn btn-primary btn-lg" href="/conta.html">Ir para minha área</a><a class="btn btn-ghost btn-lg" data-wa="Olá! Acabei de comprar ' + esc(p.titulo) + ' (pedido ' + esc(p.ref) + ')." href="#">Falar no WhatsApp</a></div>';
        waLinks(box); return true;
      }
      if (p.status === 'falhou' || p.status === 'cancelado') {
        box.innerHTML = '<span class="pill pill-dark">Pagamento não concluído</span><h1 class="h2">O pagamento não foi aprovado.</h1><p class="lead-text">Nada foi cobrado. Você pode tentar de novo com outro meio.</p><a class="btn btn-primary btn-lg" href="/loja.html">Tentar de novo</a>';
        return true;
      }
      box.innerHTML = '<span class="pill pill-signal">Aguardando pagamento</span><h1 class="h2">Estamos esperando a confirmação.</h1><p class="lead-text">Pix confirma em instantes. Boleto pode levar até 2 dias úteis. Esta página atualiza sozinha.</p>' +
        (p.checkout_url ? '<a class="btn btn-ghost btn-lg" href="' + esc(p.checkout_url) + '">Voltar ao pagamento</a>' : '');
      return false;
    };
    (function poll() {
      api('/api/pedidos/' + encodeURIComponent(ref)).then(function (j) {
        var fim = render(j);
        if (!fim && ++tentativas < 40) setTimeout(poll, 5000);
      });
    })();
  }

  // ---------- Redefinir senha ----------
  if (page === 'redefinir') {
    var f = $('#f-reset');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = $('.form-msg', f), b = $('button', f);
      if (f.elements.senha.value !== f.elements.senha2.value) return msg(m, 'As senhas não são iguais.', 'error');
      busy(b, true);
      api('/api/auth/redefinir', { body: { token: params.get('token'), senha: f.elements.senha.value } }).then(function (j) {
        busy(b, false);
        if (j._ok) { location.href = '/conta.html'; return; }
        msg(m, erroMsg(j), 'error');
      });
    });
  }

  // ---------- Termos ----------
  if (page === 'termos') {
    cfgP.then(function (c) {
      var e = c.empresa || {};
      $('#t-empresa').textContent = (e.razao || 'Guilherme e Gabriela Moraes Ltda') + (e.cnpj ? ', CNPJ ' + e.cnpj : ', CNPJ em atualização') + (e.endereco ? ', ' + e.endereco : '') + '.';
      if (c.termos_versao) $('#t-versao').textContent = 'Versão ' + c.termos_versao.split('-').reverse().join('/');
    });
  }

  // ---------- Área do cliente ----------
  var STATUS = { criado: ['Aguardando pagamento', 'pill-signal'], pendente: ['Aguardando pagamento', 'pill-signal'], pago: ['Pago', 'pill-green'], ativa: ['Assinatura ativa', 'pill-green'], pausada: ['Assinatura pausada', 'pill-dark'], falhou: ['Não aprovado', 'pill-dark'], cancelado: ['Cancelado', 'pill-dark'], reembolsado: ['Reembolsado', 'pill-dark'] };
  if (page === 'conta') {
    me.then(function (m) {
      if (!m) { location.replace('/entrar.html?next=' + encodeURIComponent(location.pathname + location.search + location.hash)); return; }
      $('#ola').textContent = 'Olá, ' + m.user.nome.split(' ')[0] + '.';
      // Produtos
      $('#acessos').innerHTML = m.acessos.length ? m.acessos.map(function (a) {
        return '<div class="row-card"><div><b>' + esc(a.titulo) + '</b><p>' + esc(a.url ? (a.nota || 'Acesso liberado.') : (a.nota || 'Acesso em preparação.')) + '</p></div>' +
          (a.url ? '<a class="btn btn-primary" href="' + esc(a.url) + '" target="_blank" rel="noopener">Acessar</a>' : '<span class="pill pill-signal">Em preparação</span>') + '</div>';
      }).join('') : '<p class="empty">Você ainda não tem produtos. <a href="/loja.html#entrada">Ver produtos</a></p>';
      // Propostas
      var abertas = m.propostas.filter(function (p) { return p.status === 'aberta'; });
      $('#n-propostas').textContent = abertas.length ? '(' + abertas.length + ' aberta' + (abertas.length > 1 ? 's' : '') + ')' : '';
      var pr = $('#propostas');
      pr.innerHTML = m.propostas.length ? '' : '<p class="empty">Nenhuma proposta ainda. Peça um orçamento abaixo.</p>';
      m.propostas.forEach(function (p) {
        var card = document.createElement('div');
        card.className = 'row-card col';
        var st = { aberta: ['Aberta', 'pill-signal'], paga: ['Paga', 'pill-green'], ativa: ['Ativa', 'pill-green'], recusada: ['Recusada', 'pill-dark'], encerrada: ['Encerrada', 'pill-dark'] }[p.status] || [p.status, 'pill-dark'];
        card.innerHTML = '<div class="row-top"><div><b>' + esc(p.titulo) + '</b><p>' + brl(p.valor) + (p.tipo === 'assinatura' ? ' por mês' : '') + (p.status === 'aberta' && p.validade ? ' · válida até ' + p.validade.split('-').reverse().join('/') : '') + '</p></div><span class="pill ' + st[1] + '">' + st[0] + '</span></div>' +
          (p.descricao ? '<div class="prop-desc">' + esc(p.descricao).replace(/\n/g, '<br>') + '</div>' : '');
        if (p.status === 'aberta') {
          if (!m.checkout) {
            card.insertAdjacentHTML('beforeend', '<p class="product-note">O pagamento online está em ativação. Para aprovar agora, chame no WhatsApp.</p><a class="btn btn-primary" data-wa="Olá! Quero aprovar a proposta: ' + esc(p.titulo) + '." href="#">Aprovar pelo WhatsApp</a>');
          } else {
            var cup = p.tipo === 'unico' ? m.cupons.filter(function (c) { return c.valido && c.aplica.indexOf('proposta') >= 0; }) : [];
            card.appendChild(blocoPagamento({ total: p.valor, mensal: p.tipo === 'assinatura', cupons: cup, onPagar: function (cupom) { return api('/api/propostas/' + p.id + '/pagar', { body: { aceite: true, cupom: cupom || undefined } }); } }));
            var rec = document.createElement('button');
            rec.className = 'small-link'; rec.type = 'button'; rec.textContent = 'Recusar proposta';
            rec.addEventListener('click', function () { if (confirm('Recusar esta proposta?')) api('/api/propostas/' + p.id + '/recusar', { body: {} }).then(function () { location.reload(); }); });
            card.appendChild(rec);
          }
        }
        pr.appendChild(card);
      });
      // Serviços pontuais: acessos e pré-requisitos
      var serv = m.pedidos.filter(function (o) { return o.briefing; });
      $('#bloco-servicos').hidden = !serv.length;
      $('#servicos').innerHTML = '';
      serv.forEach(function (o) {
        var f = document.createElement('form');
        f.className = 'row-card col'; f.noValidate = true;
        f.innerHTML = '<div class="row-top"><div><b>' + esc(o.titulo) + '</b><p>Pedido ' + esc(o.ref) + (o.briefing.enviado ? ' · acessos enviados em ' + data(o.briefing.em) : '') + '</p></div><span class="pill ' + (o.briefing.enviado ? 'pill-green">Recebido' : 'pill-signal">Falta enviar') + '</span></div>' +
          '<label class="field">Acessos e pré-requisitos<textarea name="texto" rows="5" maxlength="4000" placeholder="Quais canais e contas, links das lojas, o que precisa ser feito, quem é o contato. Não escreva senhas: convide nosso usuário no Bling e nos marketplaces e diga aqui que convidou.">' + esc(o.briefing.texto) + '</textarea></label>' +
          '<button class="btn btn-primary" type="submit">' + (o.briefing.enviado ? 'Atualizar' : 'Enviar acessos') + '</button><p class="form-msg" role="status" aria-live="polite"></p>';
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var b = $('button', f), mm = $('.form-msg', f);
          busy(b, true);
          api('/api/pedidos/' + encodeURIComponent(o.ref) + '/briefing', { body: { texto: f.elements.texto.value } }).then(function (j) { busy(b, false); msg(mm, j._ok ? 'Recebido. O prazo começa a contar agora e avisamos no WhatsApp.' : erroMsg(j), j._ok ? '' : 'error'); });
        });
        $('#servicos').appendChild(f);
      });
      // Projetos
      $('#projetos').innerHTML = m.projetos.length ? m.projetos.map(function (p) {
        return '<div class="row-card col"><div class="row-top"><div><b>' + esc(p.titulo) + '</b><p>' + esc(p.status) + '</p></div><span class="num pct">' + p.progresso + '%</span></div><div class="bar-p"><span style="width:' + p.progresso + '%"></span></div>' +
          (p.updates.length ? '<ul class="updates">' + p.updates.map(function (u) { return '<li><time>' + data(u.created_at) + '</time>' + esc(u.texto) + '</li>'; }).join('') + '</ul>' : '<p class="empty">As atualizações do projeto aparecem aqui.</p>') + '</div>';
      }).join('') : '<p class="empty">Quando você contratar implantação ou gestão, o andamento do projeto aparece aqui.</p>';
      // Compras
      $('#pedidos').innerHTML = m.pedidos.length ? '<div class="table"><table><thead><tr><th>Data</th><th>Item</th><th>Valor</th><th>Status</th><th></th></tr></thead><tbody>' + m.pedidos.map(function (o) {
        var s = STATUS[o.status] || [o.status, 'pill-dark'];
        return '<tr><td>' + data(o.criado_em) + '</td><td>' + esc(o.titulo) + (o.desconto ? '<small>cupom −' + brl(o.desconto) + '</small>' : '') + '</td><td>' + brl(o.valor) + (o.tipo === 'assinatura' ? '/mês' : '') + '</td><td><span class="pill ' + s[1] + '">' + s[0] + '</span></td><td>' +
          (o.checkout_url ? '<a href="' + esc(o.checkout_url) + '">Pagar</a>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="empty">Nenhuma compra ainda.</p>';
      // Cupons
      var cv = m.cupons.filter(function (c) { return c.valido; });
      $('#cupons').innerHTML = cv.length ? cv.map(function (c) {
        return '<div class="row-card"><div><b class="mono">' + c.code + '</b><p>' + brl(c.valor) + ' de desconto em ' + (c.aplica.indexOf('diagnostico') >= 0 ? 'Diagnóstico Express ou Estratégico' : 'implantação ou mentoria') + ' · vence ' + data(c.expira_em) + '</p></div></div>';
      }).join('') : '<p class="empty">Sem cupons ativos.</p>';
      // Dados
      var fd = $('#f-dados');
      fd.elements.nome.value = m.user.nome; fd.elements.email.value = m.user.email; fd.elements.documento.value = m.user.documento || '';
      fd.elements.whatsapp.value = m.user.whatsapp || ''; fd.elements.empresa.value = m.user.empresa || '';
      fd.addEventListener('submit', function (e) {
        e.preventDefault();
        var b = $('button', fd), mm = $('.form-msg', fd);
        busy(b, true);
        api('/api/me', { method: 'PATCH', body: { whatsapp: fd.elements.whatsapp.value, empresa: fd.elements.empresa.value } }).then(function (j) { busy(b, false); msg(mm, j._ok ? 'Dados salvos.' : erroMsg(j), j._ok ? '' : 'error'); });
      });
      $('#sair').addEventListener('click', function () { api('/api/auth/logout', { body: {} }).then(function () { location.href = '/'; }); });
      // Orçamento
      api('/api/catalogo').then(function (c) {
        var fo = $('#f-orc'), sel = fo.elements.sku;
        c.produtos.filter(function (p) { return p.compra === 'orcamento'; }).forEach(function (p) {
          var o = document.createElement('option'); o.value = p.sku; o.textContent = p.titulo + ' (' + precoTxt(p) + ')'; sel.appendChild(o);
        });
        if (params.get('orcamento')) { sel.value = params.get('orcamento'); setTimeout(function () { $('#orcamento').scrollIntoView(); }, 50); }
        fo.addEventListener('submit', function (e) {
          e.preventDefault();
          var b = $('button', fo), mm = $('.form-msg', fo);
          busy(b, true);
          api('/api/orcamento', { body: { sku: sel.value, canal: fo.elements.canal.value, faturamento: fo.elements.faturamento.value, mensagem: fo.elements.mensagem.value } }).then(function (j) {
            busy(b, false);
            if (j._ok) { fo.reset(); msg(mm, 'Pedido recebido. Vamos falar com você no WhatsApp e a proposta aparece aqui na sua área.'); } else msg(mm, erroMsg(j), 'error');
          });
        });
      });
      waLinks();
      if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) setTimeout(function () { t.scrollIntoView(); }, 50); }
    });
  }

  // ---------- Admin ----------
  if (page === 'admin') {
    var tok = sessionStorage.getItem('g2g_admin') || '';
    var A = function (path, opts) { opts = opts || {}; opts.admin = tok; return api(path, opts); };
    var login = $('#adm-login'), painel = $('#adm');
    var tabela = function (rows, cols) {
      if (!rows.length) return '<p class="empty">Nada por aqui ainda.</p>';
      return '<div class="table"><table><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c[1]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        rows.map(function (r) { return '<tr>' + cols.map(function (c) { var v = r[c[0]]; if (c[2]) v = c[2](v, r); else v = esc(v); return '<td>' + (v == null ? '' : v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    };
    var carregar = function () {
      A('/api/admin/resumo').then(function (r) {
        if (r._status === 401) { sessionStorage.removeItem('g2g_admin'); login.hidden = false; painel.hidden = true; msg($('.form-msg', login), tok ? 'Token inválido.' : '', 'error'); return; }
        login.hidden = true; painel.hidden = false;
        var ok = function (b) { return b ? ' <b class="ck-ok">ok</b>' : ' <b class="ck-no">falta</b>'; };
        $('#adm-resumo').innerHTML = '<div class="kpis">' +
          '<div class="kpi"><p>Checkout</p><p class="num">' + (r.checkout ? 'Ligado' : 'Desligado') + '</p><p class="neutral checks"><span>MP' + ok(r.mp) + '</span><span>Webhook' + ok(r.webhook_secret) + '</span><span>CNPJ' + ok(r.cnpj) + '</span><span>Endereço' + ok(r.endereco) + '</span></p></div>' +
          '<div class="kpi"><p>Vendas pagas</p><p class="num">' + brl(r.pedidos_pagos.total) + '</p><p class="neutral">' + r.pedidos_pagos.n + ' pedidos</p></div>' +
          '<div class="kpi"><p>Recorrente (assinaturas)</p><p class="num">' + brl(r.assinaturas_ativas.mrr) + '</p><p class="neutral">' + r.assinaturas_ativas.n + ' ativas</p></div>' +
          '<div class="kpi"><p>Clientes / leads</p><p class="num">' + r.clientes + ' / ' + r.leads + '</p></div></div>' +
          '<details><summary>Últimas notificações do Mercado Pago</summary>' + tabela(r.ultimos_eventos_mp, [['recebido_em', 'Quando', data], ['tipo', 'Tipo'], ['data_id', 'ID'], ['assinatura_ok', 'Assinada', function (v) { return v ? 'sim' : 'não'; }], ['resultado', 'Resultado']]) + '</details>';
      });
      A('/api/admin/pedidos').then(function (r) {
        $('#adm-pedidos').innerHTML = tabela(r.pedidos || [], [['created_at', 'Data', data], ['ref', 'Pedido'], ['nome', 'Cliente'], ['titulo', 'Item'], ['valor', 'Valor', brl], ['status', 'Status'], ['ref', '', function (v, o) { return ['criado', 'pendente'].indexOf(o.status) >= 0 ? '<button class="small-link" data-sync="' + esc(v) + '">Consultar MP</button>' : ''; }]]);
        $('#adm-pedidos').querySelectorAll('[data-sync]').forEach(function (b) { b.addEventListener('click', function () { A('/api/admin/pedidos/' + b.dataset.sync + '/sync', { body: {} }).then(carregar); }); });
      });
      A('/api/admin/briefings').then(function (r) { $('#adm-briefings').innerHTML = tabela(r.briefings || [], [['updated_at', 'Atualizado', data], ['nome', 'Cliente'], ['whatsapp', 'WhatsApp'], ['titulo', 'Serviço'], ['texto', 'Acessos e pré-requisitos', function (v) { return esc(v).replace(/\n/g, '<br>'); }]]); });
      A('/api/admin/clientes').then(function (r) { $('#adm-clientes').innerHTML = tabela(r.clientes || [], [['created_at', 'Desde', data], ['nome', 'Nome'], ['email', 'E-mail'], ['whatsapp', 'WhatsApp'], ['empresa', 'Empresa'], ['compras', 'Compras']]); });
      A('/api/admin/leads').then(function (r) { $('#adm-leads').innerHTML = tabela(r.leads || [], [['created_at', 'Data', data], ['nome', 'Nome'], ['empresa', 'Empresa'], ['whatsapp', 'WhatsApp'], ['interesse', 'Interesse'], ['faturamento', 'Faturamento'], ['mensagem', 'Mensagem'], ['origem', 'Origem']]); });
      A('/api/admin/propostas').then(function (r) {
        $('#adm-propostas').innerHTML = tabela(r.propostas || [], [['created_at', 'Data', data], ['nome', 'Cliente'], ['titulo', 'Proposta'], ['valor', 'Valor', function (v, p) { return brl(v) + (p.tipo === 'assinatura' ? '/mês' : ''); }], ['status', 'Status'], ['id', '', function (v, p) { return p.status === 'aberta' ? '<button class="small-link" data-cancel="' + v + '">Cancelar</button>' : ''; }]]);
        $('#adm-propostas').querySelectorAll('[data-cancel]').forEach(function (b) { b.addEventListener('click', function () { A('/api/admin/propostas/' + b.dataset.cancel + '/cancelar', { body: {} }).then(carregar); }); });
      });
      A('/api/admin/projetos').then(function (r) {
        var ps = r.projetos || [];
        $('#adm-projetos').innerHTML = tabela(ps, [['nome', 'Cliente'], ['titulo', 'Projeto'], ['status', 'Status'], ['progresso', '%']]);
        var s = $('#f-upd').elements.projeto; s.innerHTML = ps.map(function (p) { return '<option value="' + p.id + '">' + esc(p.titulo) + ' · ' + esc(p.nome) + '</option>'; }).join('');
      });
      A('/api/admin/acessos').then(function (r) {
        $('#adm-acessos').innerHTML = (r.acessos || []).map(function (a) {
          return '<form class="acesso" data-sku="' + a.sku + '"><b>' + esc(a.titulo) + ' <small>(' + a.status + ')</small></b><div class="row2"><label class="field">Link de acesso<input name="url" value="' + esc(a.url) + '" placeholder="https://..."></label><label class="field">Recado para o cliente<input name="nota" value="' + esc(a.nota) + '"></label></div><button class="btn btn-ghost" type="submit">Salvar</button><span class="form-msg"></span></form>';
        }).join('');
        $('#adm-acessos').querySelectorAll('form').forEach(function (f) {
          f.addEventListener('submit', function (e) { e.preventDefault(); A('/api/admin/acessos/' + f.dataset.sku, { method: 'PUT', body: { url: f.elements.url.value, nota: f.elements.nota.value } }).then(function (j) { msg($('.form-msg', f), j._ok ? 'Salvo.' : erroMsg(j), j._ok ? '' : 'error'); }); });
        });
      });
    };
    login.addEventListener('submit', function (e) { e.preventDefault(); tok = login.elements.token.value.trim(); sessionStorage.setItem('g2g_admin', tok); carregar(); });
    var formAdm = function (id, path, build, depois) {
      var f = $(id);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var mm = $('.form-msg', f);
        A(path(f), { body: build(f) }).then(function (j) {
          if (!j._ok) return msg(mm, erroMsg(j) + (j.error === 'cliente_nao_encontrado' ? ' O cliente precisa criar conta no site antes.' : ''), 'error');
          msg(mm, depois ? depois(j) : 'Feito.'); f.reset(); carregar();
        });
      });
    };
    formAdm('#f-prop', function () { return '/api/admin/propostas'; }, function (f) { var e = f.elements; return { email: e.email.value, titulo: e.titulo.value, descricao: e.descricao.value, valor: Number(String(e.valor.value).replace(/\./g, '').replace(',', '.')), tipo: e.tipo.value, validade: e.validade.value }; }, function () { return 'Proposta criada. O cliente vê em Minha área.'; });
    formAdm('#f-proj', function () { return '/api/admin/projetos'; }, function (f) { return { email: f.elements.email.value, titulo: f.elements.titulo.value }; });
    formAdm('#f-upd', function (f) { return '/api/admin/projetos/' + f.elements.projeto.value + '/update'; }, function (f) { return { texto: f.elements.texto.value, progresso: f.elements.progresso.value === '' ? undefined : Number(f.elements.progresso.value), status: f.elements.status.value }; });
    formAdm('#f-senha', function () { return '/api/admin/link-senha'; }, function (f) { return { email: f.elements.email.value }; }, function (j) { return 'Link (vale 24h): ' + j.link + ' · mande para o WhatsApp ' + (j.whatsapp || ''); });
    $('#adm-csv-leads').addEventListener('click', function () { baixar('/api/admin/leads?format=csv', 'leads.csv'); });
    $('#adm-csv-pedidos').addEventListener('click', function () { baixar('/api/admin/pedidos?format=csv', 'pedidos.csv'); });
    function baixar(path, nome) {
      fetch(path, { headers: { Authorization: 'Bearer ' + tok } }).then(function (r) { return r.blob(); }).then(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nome; a.click(); });
    }
    $('#adm-sair').addEventListener('click', function () { sessionStorage.removeItem('g2g_admin'); location.reload(); });
    if (tok) carregar(); else { login.hidden = false; }
  }
})();
