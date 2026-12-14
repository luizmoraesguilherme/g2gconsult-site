'use strict';
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.dataLayer = window.dataLayer || [];
  function track(evt, data) { window.dataLayer.push(Object.assign({ event: evt }, data || {})); }

  // Menu e topo
  var bar = document.getElementById('topbar');
  var menuBtn = document.getElementById('menu-btn');
  menuBtn.addEventListener('click', function () {
    var open = bar.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  document.querySelectorAll('#nav-links a, .nav .btn').forEach(function (a) {
    a.addEventListener('click', function () { bar.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); });
  });
  window.addEventListener('scroll', function () { bar.classList.toggle('scrolled', window.scrollY > 8); }, { passive: true });

  // Números que contam até o valor
  function fmt(n, dec) { return n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function countUp(el) {
    var target = parseFloat(el.dataset.count), dec = parseInt(el.dataset.dec || '0', 10);
    var pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    if (reduce) return;
    var start = performance.now(), dur = 1400;
    (function step(t) {
      var p = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = pre + fmt(target * e, dec) + suf;
      if (p < 1) requestAnimationFrame(step);
    })(start);
  }

  // Revelar ao rolar (sem suporte: mostra tudo)
  var targets = document.querySelectorAll('.reveal, #panel');
  if (!('IntersectionObserver' in window)) { targets.forEach(function (el) { el.classList.add('on'); }); }
  else {
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target;
      el.classList.add('on');
      if (el.dataset.count) countUp(el);
      el.querySelectorAll && el.querySelectorAll('[data-count]').forEach(countUp);
      io.unobserve(el);
    });
  }, { threshold: 0.15 });
  targets.forEach(function (el) { io.observe(el); });
  }

  // Conta: troca "Entrar" por "Minha área" quando há sessão
  fetch('/api/me', { credentials: 'same-origin' }).then(function (r) {
    if (!r.ok) return;
    var a = document.getElementById('nav-account');
    if (a) { a.textContent = 'Minha área'; a.href = '/conta.html'; }
  }).catch(function () {});

  // Links de WhatsApp: número vem da API (variável WHATSAPP_NUMBER no servidor)
  fetch('/api/config').then(function (r) { return r.ok ? r.json() : {}; }).then(function (cfg) {
    if (!cfg || !cfg.whatsapp) return;
    document.querySelectorAll('.wa-link').forEach(function (a) {
      a.href = 'https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(a.dataset.wa || 'Olá! Vim pelo site da G2G Consult.');
      a.target = '_blank';
      a.rel = 'noopener';
    });
  }).catch(function () {});

  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-track]');
    if (a) track('cta_click', { cta: a.dataset.track });
  });

  // Formulário de diagnóstico
  var form = document.getElementById('lead-form');
  if (!form) return;
  var msg = document.getElementById('form-msg');
  var btn = document.getElementById('lead-submit');
  var params = new URLSearchParams(location.search);
  var origem = ['utm_source', 'utm_medium', 'utm_campaign', 'gclid'].filter(function (k) { return params.get(k); })
    .map(function (k) { return k + '=' + params.get(k); }).join('&') || document.referrer || 'direto';

  function setErr(name, on) {
    var input = form.elements[name];
    if (!input) return;
    var wrap = name === 'consentimento' ? document.getElementById('consent-label') : input.closest('.field');
    if (wrap) wrap.classList.toggle('err', on);
    input.setAttribute('aria-invalid', on ? 'true' : 'false');
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    msg.textContent = ''; msg.className = 'form-msg';
    var d = {
      nome: form.elements.nome.value.trim(),
      empresa: form.elements.empresa.value.trim(),
      whatsapp: form.elements.whatsapp.value.trim(),
      email: form.elements.email.value.trim(),
      canal: form.elements.canal.value,
      faturamento: form.elements.faturamento.value,
      interesse: form.elements.interesse.value,
      site: form.elements.site.value,
      consentimento: form.elements.consentimento.checked,
      origem: origem.slice(0, 200)
    };
    var bad = [];
    if (d.nome.length < 2) bad.push('nome');
    if (d.empresa.length < 2) bad.push('empresa');
    var dig = d.whatsapp.replace(/\D/g, '');
    if (dig.length < 10 || dig.length > 13) bad.push('whatsapp');
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) bad.push('email');
    if (!d.consentimento) bad.push('consentimento');
    ['nome', 'empresa', 'whatsapp', 'email', 'consentimento'].forEach(function (n) { setErr(n, bad.indexOf(n) >= 0); });
    if (bad.length) {
      msg.textContent = bad.indexOf('consentimento') >= 0 && bad.length === 1
        ? 'Marque o aceite para podermos falar com você.'
        : 'Confira os campos destacados.';
      msg.classList.add('error');
      var first = form.elements[bad[0]]; if (first) first.focus();
      return;
    }
    btn.disabled = true; btn.textContent = 'Enviando...';
    fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); })
      .then(function (res) {
        if (res.ok) {
          form.classList.add('done');
          track('lead_submit', { interesse: d.interesse, faturamento: d.faturamento });
          document.getElementById('success').focus && document.getElementById('success').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
          return;
        }
        if (res.status === 422 && res.j.campos) res.j.campos.forEach(function (n) { setErr(n, true); });
        msg.textContent = res.status === 429 ? 'Muitas tentativas. Tente de novo em alguns minutos ou chame no WhatsApp.' : 'Não conseguimos enviar. Confira os campos ou chame no WhatsApp.';
        msg.classList.add('error');
      })
      .catch(function () { msg.textContent = 'Sem conexão. Tente de novo ou chame no WhatsApp.'; msg.classList.add('error'); })
      .finally(function () { btn.disabled = false; btn.textContent = 'Quero meu diagnóstico'; });
  });
})();
