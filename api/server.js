// API do site e portal G2G Consult. Node 22, sem dependências externas.
// Banco: SQLite embutido (node:sqlite), arquivo em DATA_DIR.
//
// Público:   GET /api/health · GET /api/config · GET /api/catalogo · POST /api/leads
// Conta:     POST /api/auth/cadastro · /login · /logout · /redefinir · GET /api/me · PATCH /api/me
// Compra:    POST /api/checkout · GET /api/pedidos/:ref · POST /api/orcamento · POST /api/propostas/:id/pagar
// MP:        POST /api/mp/webhook
// Admin:     /api/admin/* (Authorization: Bearer ADMIN_TOKEN)
'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const catalogo = require('./catalog');
const mp = require('./mp');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const WHATSAPP_NUMBER = (process.env.WHATSAPP_NUMBER || '').replace(/\D/g, '');
const LEAD_WEBHOOK_URL = process.env.LEAD_WEBHOOK_URL || '';
const ORDER_WEBHOOK_URL = process.env.ORDER_WEBHOOK_URL || '';
const IP_SALT = process.env.IP_SALT || 'g2g';
const SITE_URL = (process.env.SITE_URL || 'https://g2gconsult.com.br').replace(/\/$/, '');
const MP_WEBHOOK_SECRET = process.env.MP_WEBHOOK_SECRET || '';
const EMPRESA = {
  razao: process.env.EMPRESA_RAZAO || 'Guilherme e Gabriela Moraes Ltda',
  cnpj: process.env.EMPRESA_CNPJ || '',
  endereco: process.env.EMPRESA_ENDERECO || '',
  email: process.env.EMPRESA_EMAIL || '',
};
const TERMOS_VERSAO = '2026-12-14';
const SERVICOS_CAPACIDADE = Number(process.env.SERVICOS_CAPACIDADE || 4);
const SECURE_COOKIE = process.env.COOKIE_INSECURE ? '' : '; Secure';

if (!ADMIN_TOKEN) console.warn('[aviso] ADMIN_TOKEN vazio: área admin bloqueada.');
if (!mp.ativo()) console.warn('[aviso] MP_ACCESS_TOKEN vazio: pagamento online desligado.');

// Pagamento só liga com credencial do Mercado Pago e com os dados que a lei exige no site (Decreto 7.962/2013).
const checkoutLigado = () => mp.ativo() && !!EMPRESA.cnpj && !!EMPRESA.endereco;

// Agenda de serviços pontuais: no máximo SERVICOS_CAPACIDADE pagos por mês (horário de Brasília).
function inicioDoMes() {
  const br = new Date(Date.now() - 3 * 36e5);
  return new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), 1, 3)).toISOString();
}
const skusServico = () => catalogo.CATALOGO.filter((p) => p.grupo === 'servico').map((p) => p.sku);
function agendaEsgotada() {
  const skus = skusServico();
  const n = q(`SELECT COUNT(*) n FROM orders WHERE status = 'pago' AND pago_em >= ? AND sku IN (${skus.map(() => '?').join(',')})`).get(inicioDoMes(), ...skus).n;
  return n >= SERVICOS_CAPACIDADE;
}

// ---------- Banco ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'g2g.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, nome TEXT NOT NULL, empresa TEXT NOT NULL,
    whatsapp TEXT NOT NULL, email TEXT, canal TEXT, faturamento TEXT, interesse TEXT, mensagem TEXT, origem TEXT,
    consentimento_em TEXT NOT NULL, ip_hash TEXT
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, nome TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    senha TEXT NOT NULL, documento TEXT, whatsapp TEXT, empresa TEXT, consentimento_em TEXT NOT NULL,
    reset_hash TEXT, reset_exp TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL, expires_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS propostas (
    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
    titulo TEXT NOT NULL, descricao TEXT, valor REAL NOT NULL, tipo TEXT NOT NULL, validade TEXT,
    status TEXT NOT NULL DEFAULT 'aberta'
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id), sku TEXT NOT NULL, titulo TEXT NOT NULL, tipo TEXT NOT NULL,
    valor_bruto REAL NOT NULL, desconto REAL NOT NULL DEFAULT 0, valor REAL NOT NULL, cupom TEXT,
    proposta_id INTEGER, status TEXT NOT NULL, mp_id TEXT, mp_status TEXT, pago_em TEXT, ultimo_pagamento_em TEXT,
    checkout_url TEXT, termos_versao TEXT, sync_em TEXT
  );
  CREATE TABLE IF NOT EXISTS cupons (
    code TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), valor REAL NOT NULL, aplica TEXT NOT NULL,
    origem_ref TEXT, created_at TEXT NOT NULL, expira_em TEXT NOT NULL, usado_ref TEXT, usado_em TEXT
  );
  CREATE TABLE IF NOT EXISTS acessos (sku TEXT PRIMARY KEY, url TEXT, nota TEXT, updated_at TEXT);
  CREATE TABLE IF NOT EXISTS briefings (order_ref TEXT PRIMARY KEY, texto TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS projetos (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
    titulo TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'em andamento', progresso INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS projeto_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT, projeto_id INTEGER NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL, texto TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS mp_eventos (
    id INTEGER PRIMARY KEY AUTOINCREMENT, recebido_em TEXT NOT NULL, tipo TEXT, data_id TEXT, assinatura_ok INTEGER, resultado TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
  CREATE INDEX IF NOT EXISTS idx_orders_mp ON orders(mp_id);
`);

const now = () => new Date().toISOString();
const addDays = (d) => new Date(Date.now() + d * 864e5).toISOString();
const q = (sql) => db.prepare(sql);

// ---------- Utilidades HTTP ----------
function send(res, status, body, headers = {}) {
  const isText = typeof body === 'string';
  res.writeHead(status, {
    'Content-Type': isText ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(isText ? body : JSON.stringify(body));
}

function readBody(req, max = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(new Error('too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req) {
  if (!String(req.headers['content-type'] || '').includes('application/json')) { const e = new Error('json'); e.http = 415; throw e; }
  try { return JSON.parse((await readBody(req)) || '{}') || {}; } catch { const e = new Error('json_invalido'); e.http = 400; throw e; }
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const cleanML = (v, max) => String(v ?? '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
const digits = (v) => String(v ?? '').replace(/\D/g, '');
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function cpfOk(c) {
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const t of [9, 10]) {
    let s = 0;
    for (let i = 0; i < t; i++) s += Number(c[i]) * (t + 1 - i);
    if (((s * 10) % 11) % 10 !== Number(c[t])) return false;
  }
  return true;
}
function cnpjOk(c) {
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const calc = (n) => {
    const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = w.reduce((a, x, i) => a + Number(c[i]) * x, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}
const docOk = (d) => cpfOk(d) || cnpjOk(d);

// Limite simples por chave: n tentativas por janela.
const hits = new Map();
function limited(key, n, janelaMs) {
  const t = Date.now();
  const arr = (hits.get(key) || []).filter((x) => t - x < janelaMs);
  arr.push(t);
  hits.set(key, arr);
  if (hits.size > 20000) hits.clear();
  return arr.length > n;
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// Pedido que muda estado com cookie precisa do header X-G2G (impede formulário de outro site; não há CORS liberado).
const csrfOk = (req) => req.headers['x-g2g'] === '1';

async function postJson(url, payload) {
  if (!url) return;
  try {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(5000) });
  } catch (e) { console.error('[webhook] falhou:', e.message); }
}

// ---------- Senha e sessão ----------
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function hashSenha(senha) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(senha, salt, 64, SCRYPT, (err, key) => err ? reject(err) : resolve(`s1$${salt.toString('hex')}$${key.toString('hex')}`));
  });
}
function confereSenha(senha, stored) {
  return new Promise((resolve) => {
    const [v, saltHex, keyHex] = String(stored || '').split('$');
    if (v !== 's1' || !saltHex || !keyHex) return resolve(false);
    crypto.scrypt(senha, Buffer.from(saltHex, 'hex'), 64, SCRYPT, (err, key) => {
      if (err) return resolve(false);
      const ref = Buffer.from(keyHex, 'hex');
      resolve(ref.length === key.length && crypto.timingSafeEqual(ref, key));
    });
  });
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SESSAO_DIAS = 30;

function criaSessao(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  q('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha(token), userId, now(), addDays(SESSAO_DIAS));
  res.setHeader('Set-Cookie', `g2g_s=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSAO_DIAS * 86400}${SECURE_COOKIE}`);
}
function usuario(req) {
  const t = cookies(req).g2g_s;
  if (!t) return null;
  const row = q(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(t), now());
  return row || null;
}
function encerraSessao(req, res) {
  const t = cookies(req).g2g_s;
  if (t) q('DELETE FROM sessions WHERE token_hash = ?').run(sha(t));
  res.setHeader('Set-Cookie', `g2g_s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE_COOKIE}`);
}

const userPublico = (u) => ({ nome: u.nome, email: u.email, documento: u.documento, whatsapp: u.whatsapp, empresa: u.empresa });

function adminOk(req) {
  if (!ADMIN_TOKEN) return false;
  const h = req.headers.authorization || '';
  const a = Buffer.from(h.startsWith('Bearer ') ? h.slice(7) : '');
  const b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const admin = (fn) => async (ctx) => (adminOk(ctx.req) ? fn(ctx) : send(ctx.res, 401, { error: 'nao_autorizado' }));

// ---------- Pedidos, cupons e acesso ----------
const novoRef = (prefixo) => `${prefixo}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
const novoCupom = () => 'G2G-' + crypto.randomBytes(4).toString('hex').toUpperCase();

function gruposDoPedido(o) {
  if (o.proposta_id) return ['proposta'];
  const p = catalogo.get(o.sku);
  return p ? (p.aceita || []) : [];
}

// Cupons válidos do cliente que servem para este pedido
function cupomUsavel(userId, code, grupos) {
  const c = q('SELECT * FROM cupons WHERE code = ? AND user_id = ?').get(String(code || '').toUpperCase(), userId);
  if (!c) return { erro: 'cupom_invalido' };
  if (c.usado_ref) return { erro: 'cupom_usado' };
  if (c.expira_em < now()) return { erro: 'cupom_expirado' };
  const aplica = JSON.parse(c.aplica);
  if (!aplica.some((g) => grupos.includes(g))) return { erro: 'cupom_nao_aplica' };
  return { cupom: c };
}

const ordem = { criado: 0, pendente: 1, falhou: 2, cancelado: 2, pago: 3, ativa: 3, pausada: 3, reembolsado: 4 };

// Aplica um novo status vindo do Mercado Pago. Efeitos de "pago" rodam uma vez só.
function atualizaPedido(o, novo, mpStatus) {
  if (!o) return;
  const t = now();
  const jaPago = o.status === 'pago' || o.status === 'ativa' || !!o.pago_em;
  q('UPDATE orders SET status = ?, mp_status = ?, updated_at = ?, sync_em = ? WHERE id = ?').run(novo, mpStatus || null, t, t, o.id);
  if ((novo === 'pago' || novo === 'ativa') && !jaPago) {
    q('UPDATE orders SET pago_em = ? WHERE id = ?').run(t, o.id);
    efeitosDoPagamento(q('SELECT * FROM orders WHERE id = ?').get(o.id));
  }
  if (novo === 'reembolsado' && o.cupom) {
    // Reembolso não devolve o cupom usado; o cupom gerado por este pedido é anulado.
  }
  if (novo === 'reembolsado') q("UPDATE cupons SET expira_em = ? WHERE origem_ref = ? AND usado_ref IS NULL").run(t, o.ref);
}

function efeitosDoPagamento(o) {
  const user = q('SELECT * FROM users WHERE id = ?').get(o.user_id);
  if (o.cupom) q('UPDATE cupons SET usado_ref = ?, usado_em = ? WHERE code = ? AND usado_ref IS NULL').run(o.ref, now(), o.cupom);
  if (o.proposta_id) q("UPDATE propostas SET status = ? WHERE id = ?").run(o.tipo === 'assinatura' ? 'ativa' : 'paga', o.proposta_id);
  let cupomGerado = null;
  const p = catalogo.get(o.sku);
  if (p && p.cupom && o.valor > 0) {
    const valor = Math.round(o.valor_bruto * p.cupom.pct) / 100;
    cupomGerado = { code: novoCupom(), valor, aplica: p.cupom.aplica, expira_em: addDays(p.cupom.dias) };
    q('INSERT INTO cupons (code, user_id, valor, aplica, origem_ref, created_at, expira_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(cupomGerado.code, o.user_id, valor, JSON.stringify(p.cupom.aplica), o.ref, now(), cupomGerado.expira_em);
  }
  console.log(`[pedido] ${o.ref} pago (${o.sku}, R$ ${o.valor})`);
  postJson(ORDER_WEBHOOK_URL, {
    evento: 'pedido_pago', ref: o.ref, sku: o.sku, titulo: o.titulo, tipo: o.tipo, valor: o.valor,
    cliente: { nome: user.nome, email: user.email, whatsapp: user.whatsapp, empresa: user.empresa },
    entrega: p ? p.entrega || null : null, cupom: cupomGerado, area_do_cliente: `${SITE_URL}/conta.html`,
  });
}

// Consulta o Mercado Pago e atualiza o pedido (usado pelo webhook e pela página de obrigado).
async function sincroniza(o) {
  if (!o || !o.mp_id || !mp.ativo()) return o;
  if (o.tipo === 'assinatura') {
    const a = await mp.getAssinatura(o.mp_id);
    atualizaPedido(o, mp.statusDaAssinatura(a), a.status);
  } else {
    const r = await mp.getOrder(o.mp_id);
    atualizaPedido(o, mp.statusDaOrder(r), r.status);
  }
  return q('SELECT * FROM orders WHERE id = ?').get(o.id);
}

function acessosDoCliente(userId) {
  const pagos = q("SELECT sku FROM orders WHERE user_id = ? AND status = 'pago' AND proposta_id IS NULL").all(userId).map((r) => r.sku);
  const skus = new Set();
  for (const s of pagos) {
    const p = catalogo.get(s);
    if (!p || p.grupo !== 'entrada') continue;
    skus.add(s);
    (p.inclui || []).forEach((x) => skus.add(x));
  }
  return [...skus].map((s) => {
    const p = catalogo.get(s);
    const a = q('SELECT url, nota FROM acessos WHERE sku = ?').get(s) || {};
    return { sku: s, titulo: p ? p.titulo : s, url: a.url || null, nota: a.nota || (p && p.entrega) || null };
  });
}

function pedidoPublico(o) {
  const p = catalogo.get(o.sku);
  const precisaBriefing = !!(p && p.briefing && o.status === 'pago');
  const b = precisaBriefing ? q('SELECT texto, updated_at FROM briefings WHERE order_ref = ?').get(o.ref) : null;
  return { ...pedidoBase(o), briefing: precisaBriefing ? { enviado: !!b, texto: b ? b.texto : '', em: b ? b.updated_at : null } : null };
}
const pedidoBase = (o) => ({
  ref: o.ref, sku: o.sku, titulo: o.titulo, tipo: o.tipo, valor_bruto: o.valor_bruto, desconto: o.desconto, valor: o.valor,
  status: o.status, criado_em: o.created_at, pago_em: o.pago_em, checkout_url: ['criado', 'pendente'].includes(o.status) ? o.checkout_url : null,
});

// Cria pedido + pagamento no Mercado Pago
async function abrePagamento({ user, sku, titulo, tipo, valorBruto, desconto, cupom, propostaId }) {
  const ref = novoRef(tipo === 'assinatura' ? 'G2GA' : 'G2G');
  const valor = Math.max(0, Math.round((valorBruto - desconto) * 100) / 100);
  const t = now();
  q(`INSERT INTO orders (ref, created_at, updated_at, user_id, sku, titulo, tipo, valor_bruto, desconto, valor, cupom, proposta_id, status, termos_versao)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'criado', ?)`).run(ref, t, t, user.id, sku, titulo, tipo, valorBruto, desconto, valor, cupom || null, propostaId || null, TERMOS_VERSAO);
  const o = q('SELECT * FROM orders WHERE ref = ?').get(ref);
  if (valor === 0) { atualizaPedido(o, 'pago', 'cupom_total'); return { ref, url: `${SITE_URL}/obrigado.html?ref=${ref}` }; }
  const p = catalogo.get(sku);
  const r = tipo === 'assinatura'
    ? await mp.criarAssinatura({ ref, titulo, valor, user, siteUrl: SITE_URL })
    : await mp.criarOrder({ ref, titulo, sku, valor, user, siteUrl: SITE_URL, maxParcelas: (p && p.maxParcelas) || 12 });
  q("UPDATE orders SET mp_id = ?, mp_status = ?, checkout_url = ?, status = 'pendente', updated_at = ? WHERE id = ?").run(String(r.id), r.status || null, r.url, now(), o.id);
  return { ref, url: r.url };
}

// ---------- Leads ----------
const OPC = {
  canal: ['Só loja física ou representante', 'Já vendo em marketplace', 'Tenho loja própria', 'Vendo em vários canais'],
  faturamento: ['Até R$ 50 mil/mês', 'R$ 50 a 200 mil/mês', 'R$ 200 mil a 1 milhão/mês', 'Acima de R$ 1 milhão/mês', 'Prefiro não dizer'],
  interesse: ['Diagnóstico Express', 'Diagnóstico Estratégico', 'Implantação', 'Gestão mensal', 'Mentoria', 'Ainda não sei'],
};
const insertLead = q(`INSERT INTO leads (created_at, nome, empresa, whatsapp, email, canal, faturamento, interesse, mensagem, origem, consentimento_em, ip_hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

function validaLead(d) {
  const lead = {
    nome: clean(d.nome, 120), empresa: clean(d.empresa, 160), whatsapp: clean(d.whatsapp, 30).replace(/[^\d+()\s-]/g, ''),
    email: clean(d.email, 160), canal: clean(d.canal, 60), faturamento: clean(d.faturamento, 60), interesse: clean(d.interesse, 60),
    mensagem: clean(d.mensagem, 1000), origem: clean(d.origem, 200),
  };
  const errors = [];
  if (lead.nome.length < 2) errors.push('nome');
  if (lead.empresa.length < 2) errors.push('empresa');
  const dg = digits(lead.whatsapp);
  if (dg.length < 10 || dg.length > 13) errors.push('whatsapp');
  if (lead.email && !emailOk(lead.email)) errors.push('email');
  for (const k of Object.keys(OPC)) if (lead[k] && !OPC[k].includes(lead[k])) errors.push(k);
  if (d.consentimento !== true) errors.push('consentimento');
  return { lead, errors };
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};
function csv(rows, cols) {
  return '﻿' + [cols.join(';'), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(';'))].join('\n');
}

// ---------- Rotas ----------
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

route('GET', '/api/health', (ctx) => send(ctx.res, 200, { ok: true }));

route('GET', '/api/config', (ctx) => send(ctx.res, 200, {
  whatsapp: WHATSAPP_NUMBER || null, checkout: checkoutLigado(),
  empresa: { razao: EMPRESA.razao, cnpj: EMPRESA.cnpj || null, endereco: EMPRESA.endereco || null, email: EMPRESA.email || null },
  termos_versao: TERMOS_VERSAO,
}, { 'Cache-Control': 'public, max-age=60' }));

route('GET', '/api/catalogo', (ctx) => {
  const esgotada = agendaEsgotada();
  const produtos = catalogo.vitrine().map((p) => (p.grupo === 'servico' && esgotada ? { ...p, esgotado: true } : p));
  return send(ctx.res, 200, { grupos: catalogo.GRUPOS, produtos, checkout: checkoutLigado(), agenda_esgotada: esgotada }, { 'Cache-Control': 'public, max-age=30' });
});

route('POST', '/api/leads', async (ctx) => {
  if (limited('lead:' + ctx.ip, 5, 6e5)) return send(ctx.res, 429, { error: 'muitas_tentativas' });
  const data = await readJson(ctx.req);
  if (data.site) return send(ctx.res, 200, { ok: true });
  const { lead, errors } = validaLead(data);
  if (errors.length) return send(ctx.res, 422, { error: 'campos', campos: errors });
  const t = now();
  const r = insertLead.run(t, lead.nome, lead.empresa, lead.whatsapp, lead.email || null, lead.canal || null, lead.faturamento || null,
    lead.interesse || null, lead.mensagem || null, lead.origem || null, t, ctx.ipHash);
  const id = Number(r.lastInsertRowid);
  console.log(`[lead] #${id} recebido`);
  postJson(LEAD_WEBHOOK_URL, { id, ...lead });
  return send(ctx.res, 201, { ok: true, id });
});

// Conta
route('POST', '/api/auth/cadastro', async (ctx) => {
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  if (limited('cad:' + ctx.ip, 10, 36e5)) return send(ctx.res, 429, { error: 'muitas_tentativas' });
  const d = await readJson(ctx.req);
  const u = {
    nome: clean(d.nome, 120), email: clean(d.email, 160).toLowerCase(), senha: String(d.senha || ''),
    documento: digits(d.documento), whatsapp: digits(d.whatsapp), empresa: clean(d.empresa, 160),
  };
  const errors = [];
  if (u.nome.length < 3 || !u.nome.includes(' ')) errors.push('nome');
  if (!emailOk(u.email)) errors.push('email');
  if (u.senha.length < 8 || u.senha.length > 200) errors.push('senha');
  if (!docOk(u.documento)) errors.push('documento');
  if (u.whatsapp.length < 10 || u.whatsapp.length > 13) errors.push('whatsapp');
  if (d.consentimento !== true) errors.push('consentimento');
  if (errors.length) return send(ctx.res, 422, { error: 'campos', campos: errors });
  if (q('SELECT 1 FROM users WHERE email = ?').get(u.email)) return send(ctx.res, 409, { error: 'email_existe' });
  const senha = await hashSenha(u.senha);
  const r = q('INSERT INTO users (created_at, nome, email, senha, documento, whatsapp, empresa, consentimento_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(now(), u.nome, u.email, senha, u.documento, u.whatsapp, u.empresa || null, now());
  criaSessao(ctx.res, Number(r.lastInsertRowid));
  console.log(`[conta] nova #${r.lastInsertRowid}`);
  return send(ctx.res, 201, { ok: true });
});

route('POST', '/api/auth/login', async (ctx) => {
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  const d = await readJson(ctx.req);
  const email = clean(d.email, 160).toLowerCase();
  if (limited('login:' + ctx.ip, 20, 9e5) || limited('login:' + email, 8, 9e5)) return send(ctx.res, 429, { error: 'muitas_tentativas' });
  const u = q('SELECT * FROM users WHERE email = ?').get(email);
  const ok = await confereSenha(String(d.senha || ''), u ? u.senha : 's1$00$00');
  if (!u || !ok) return send(ctx.res, 401, { error: 'login_invalido' });
  criaSessao(ctx.res, u.id);
  return send(ctx.res, 200, { ok: true });
});

route('POST', '/api/auth/logout', (ctx) => { encerraSessao(ctx.req, ctx.res); return send(ctx.res, 200, { ok: true }); });

route('POST', '/api/auth/redefinir', async (ctx) => {
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  if (limited('reset:' + ctx.ip, 10, 36e5)) return send(ctx.res, 429, { error: 'muitas_tentativas' });
  const d = await readJson(ctx.req);
  const senha = String(d.senha || '');
  if (senha.length < 8 || senha.length > 200) return send(ctx.res, 422, { error: 'campos', campos: ['senha'] });
  const u = q('SELECT * FROM users WHERE reset_hash = ? AND reset_exp > ?').get(sha(String(d.token || '')), now());
  if (!u) return send(ctx.res, 400, { error: 'link_invalido' });
  q('UPDATE users SET senha = ?, reset_hash = NULL, reset_exp = NULL WHERE id = ?').run(await hashSenha(senha), u.id);
  q('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  criaSessao(ctx.res, u.id);
  return send(ctx.res, 200, { ok: true });
});

route('GET', '/api/me', (ctx) => {
  const u = ctx.user;
  if (!u) return send(ctx.res, 401, { error: 'login' });
  const pedidos = q('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(u.id).map(pedidoPublico);
  const cupons = q('SELECT code, valor, aplica, expira_em, usado_ref FROM cupons WHERE user_id = ? ORDER BY created_at DESC').all(u.id)
    .map((c) => ({ code: c.code, valor: c.valor, aplica: JSON.parse(c.aplica), expira_em: c.expira_em, usado: !!c.usado_ref, valido: !c.usado_ref && c.expira_em > now() }));
  const propostas = q("SELECT id, created_at, titulo, descricao, valor, tipo, validade, status FROM propostas WHERE user_id = ? AND status != 'cancelada' ORDER BY id DESC").all(u.id);
  const projetos = q('SELECT * FROM projetos WHERE user_id = ? ORDER BY id DESC').all(u.id).map((p) => ({
    ...p, updates: q('SELECT created_at, texto FROM projeto_updates WHERE projeto_id = ? ORDER BY id DESC LIMIT 50').all(p.id),
  }));
  return send(ctx.res, 200, { user: userPublico(u), pedidos, cupons, propostas, projetos, acessos: acessosDoCliente(u.id), checkout: checkoutLigado() });
});

route('PATCH', '/api/me', async (ctx) => {
  if (!ctx.user) return send(ctx.res, 401, { error: 'login' });
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  const d = await readJson(ctx.req);
  const whatsapp = d.whatsapp !== undefined ? digits(d.whatsapp) : ctx.user.whatsapp;
  const empresa = d.empresa !== undefined ? clean(d.empresa, 160) : ctx.user.empresa;
  if (whatsapp.length < 10 || whatsapp.length > 13) return send(ctx.res, 422, { error: 'campos', campos: ['whatsapp'] });
  q('UPDATE users SET whatsapp = ?, empresa = ? WHERE id = ?').run(whatsapp, empresa || null, ctx.user.id);
  return send(ctx.res, 200, { ok: true });
});

// Compra direta (catálogo)
route('POST', '/api/checkout', async (ctx) => {
  if (!ctx.user) return send(ctx.res, 401, { error: 'login' });
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  if (limited('chk:' + ctx.user.id, 10, 6e5)) return send(ctx.res, 429, { error: 'muitas_tentativas' });
  const d = await readJson(ctx.req);
  const p = catalogo.get(String(d.sku || ''));
  if (!catalogo.compravel(p)) return send(ctx.res, 404, { error: 'produto_indisponivel' });
  if (d.aceite !== true) return send(ctx.res, 422, { error: 'campos', campos: ['aceite'] });
  if (!checkoutLigado()) return send(ctx.res, 503, { error: 'checkout_desligado' });
  if (p.grupo === 'servico' && agendaEsgotada()) return send(ctx.res, 409, { error: 'agenda_esgotada' });
  let desconto = 0, cupom = null;
  if (d.cupom) {
    const r = cupomUsavel(ctx.user.id, d.cupom, p.aceita || []);
    if (r.erro) return send(ctx.res, 422, { error: r.erro });
    cupom = r.cupom.code; desconto = Math.min(r.cupom.valor, p.preco);
  }
  const r = await abrePagamento({ user: ctx.user, sku: p.sku, titulo: p.titulo, tipo: 'unico', valorBruto: p.preco, desconto, cupom });
  return send(ctx.res, 201, r);
});

// Pagamento de proposta (implantação, gestão, mentoria)
route('POST', '/api/propostas/:id/pagar', async (ctx) => {
  if (!ctx.user) return send(ctx.res, 401, { error: 'login' });
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  const d = await readJson(ctx.req);
  const pr = q('SELECT * FROM propostas WHERE id = ? AND user_id = ?').get(Number(ctx.params.id), ctx.user.id);
  if (!pr || pr.status !== 'aberta') return send(ctx.res, 404, { error: 'proposta_indisponivel' });
  if (pr.validade && pr.validade < now().slice(0, 10)) return send(ctx.res, 410, { error: 'proposta_expirada' });
  if (d.aceite !== true) return send(ctx.res, 422, { error: 'campos', campos: ['aceite'] });
  if (!checkoutLigado()) return send(ctx.res, 503, { error: 'checkout_desligado' });
  let desconto = 0, cupom = null;
  if (d.cupom && pr.tipo === 'unico') {
    const r = cupomUsavel(ctx.user.id, d.cupom, ['proposta']);
    if (r.erro) return send(ctx.res, 422, { error: r.erro });
    cupom = r.cupom.code; desconto = Math.min(r.cupom.valor, pr.valor);
  }
  const r = await abrePagamento({ user: ctx.user, sku: `proposta-${pr.id}`, titulo: pr.titulo, tipo: pr.tipo, valorBruto: pr.valor, desconto, cupom, propostaId: pr.id });
  return send(ctx.res, 201, r);
});

route('POST', '/api/propostas/:id/recusar', (ctx) => {
  if (!ctx.user) return send(ctx.res, 401, { error: 'login' });
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  q("UPDATE propostas SET status = 'recusada' WHERE id = ? AND user_id = ? AND status = 'aberta'").run(Number(ctx.params.id), ctx.user.id);
  return send(ctx.res, 200, { ok: true });
});

// Pedido de orçamento pelo portal (vira lead com os dados da conta)
route('POST', '/api/orcamento', async (ctx) => {
  if (!ctx.user) return send(ctx.res, 401, { error: 'login' });
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  if (limited('orc:' + ctx.user.id, 5, 36e5)) return send(ctx.res, 429, { error: 'muitas_tentativas' });
  const d = await readJson(ctx.req);
  const p = catalogo.get(String(d.sku || ''));
  const interesse = p ? ({ implantacao: 'Implantação', gestao: 'Gestão mensal', mentoria: 'Mentoria' }[p.grupo] || 'Ainda não sei') : 'Ainda não sei';
  const u = ctx.user, t = now();
  const mensagem = cleanML(`${p ? p.titulo + ': ' : ''}${cleanML(d.mensagem, 900)}`, 1000);
  const r = insertLead.run(t, u.nome, u.empresa || '-', u.whatsapp || '-', u.email, clean(d.canal, 60) || null, clean(d.faturamento, 60) || null, interesse, mensagem, 'portal', t, ctx.ipHash);
  postJson(LEAD_WEBHOOK_URL, { id: Number(r.lastInsertRowid), nome: u.nome, empresa: u.empresa, whatsapp: u.whatsapp, email: u.email, interesse, mensagem, origem: 'portal' });
  return send(ctx.res, 201, { ok: true });
});

route('GET', '/api/pedidos/:ref', async (ctx) => {
  if (!ctx.user) return send(ctx.res, 401, { error: 'login' });
  let o = q('SELECT * FROM orders WHERE ref = ? AND user_id = ?').get(ctx.params.ref, ctx.user.id);
  if (!o) return send(ctx.res, 404, { error: 'nao_encontrado' });
  const parado = !o.sync_em || Date.now() - Date.parse(o.sync_em) > 15000;
  if (['criado', 'pendente'].includes(o.status) && parado) {
    try { o = await sincroniza(o); } catch (e) { console.error('[sync]', o.ref, e.message); }
  }
  return send(ctx.res, 200, { pedido: pedidoPublico(o), entrega: (catalogo.get(o.sku) || {}).entrega || null });
});

// Acessos e pré-requisitos de serviço pontual pago
route('POST', '/api/pedidos/:ref/briefing', async (ctx) => {
  if (!ctx.user) return send(ctx.res, 401, { error: 'login' });
  if (!csrfOk(ctx.req)) return send(ctx.res, 403, { error: 'origem' });
  const o = q("SELECT * FROM orders WHERE ref = ? AND user_id = ? AND status = 'pago'").get(ctx.params.ref, ctx.user.id);
  const p = o && catalogo.get(o.sku);
  if (!p || !p.briefing) return send(ctx.res, 404, { error: 'nao_encontrado' });
  const d = await readJson(ctx.req);
  const texto = cleanML(d.texto, 4000);
  if (texto.length < 10) return send(ctx.res, 422, { error: 'campos', campos: ['texto'] });
  const t = now();
  q('INSERT INTO briefings (order_ref, texto, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(order_ref) DO UPDATE SET texto = excluded.texto, updated_at = excluded.updated_at').run(o.ref, texto, t, t);
  postJson(ORDER_WEBHOOK_URL, { evento: 'acessos_recebidos', ref: o.ref, sku: o.sku, titulo: o.titulo, cliente: { nome: ctx.user.nome, email: ctx.user.email, whatsapp: ctx.user.whatsapp } });
  return send(ctx.res, 200, { ok: true });
});

route('GET', '/api/admin/briefings', admin((ctx) => send(ctx.res, 200, {
  briefings: q('SELECT b.*, o.titulo, u.nome, u.whatsapp FROM briefings b JOIN orders o ON o.ref = b.order_ref JOIN users u ON u.id = o.user_id ORDER BY b.updated_at DESC LIMIT 200').all(),
})));

// Notificações do Mercado Pago
route('POST', '/api/mp/webhook', async (ctx) => {
  let body = {};
  try { body = JSON.parse((await readBody(ctx.req, 64 * 1024)) || '{}') || {}; } catch {}
  const dataId = ctx.url.searchParams.get('data.id') || ctx.url.searchParams.get('id') || (body.data && body.data.id) || '';
  const tipo = ctx.url.searchParams.get('type') || ctx.url.searchParams.get('topic') || body.type || body.topic || '';
  const assinaturaOk = mp.assinaturaValida({ xSignature: ctx.req.headers['x-signature'], xRequestId: ctx.req.headers['x-request-id'], dataId, secret: MP_WEBHOOK_SECRET });
  const ev = q('INSERT INTO mp_eventos (recebido_em, tipo, data_id, assinatura_ok) VALUES (?, ?, ?, ?)').run(now(), clean(tipo, 60), clean(dataId, 80), assinaturaOk ? 1 : 0);
  // Com segredo configurado, só aceita notificação assinada. O status sempre é confirmado na API do MP com o nosso token.
  if (MP_WEBHOOK_SECRET && !assinaturaOk) return send(ctx.res, 401, { error: 'assinatura' });
  let resultado = 'ignorado';
  try {
    if (!mp.ativo() || !dataId) resultado = 'sem_dados';
    else if (tipo === 'order') {
      const r = await mp.getOrder(dataId);
      const o = q('SELECT * FROM orders WHERE ref = ?').get(r.external_reference || '') || q('SELECT * FROM orders WHERE mp_id = ?').get(String(r.id));
      if (o) { atualizaPedido(o, mp.statusDaOrder(r), r.status); resultado = `order ${o.ref} ${r.status}`; }
    } else if (tipo === 'payment') {
      const r = await mp.getPayment(dataId);
      const o = q('SELECT * FROM orders WHERE ref = ?').get(r.external_reference || '');
      if (o && o.tipo === 'unico') { atualizaPedido(o, mp.statusDoPayment(r), r.status); resultado = `payment ${o.ref} ${r.status}`; }
    } else if (tipo === 'subscription_preapproval') {
      const r = await mp.getAssinatura(dataId);
      const o = q('SELECT * FROM orders WHERE ref = ?').get(r.external_reference || '') || q('SELECT * FROM orders WHERE mp_id = ?').get(String(r.id));
      if (o) {
        const st = mp.statusDaAssinatura(r);
        atualizaPedido(o, st, r.status);
        if (st === 'cancelado' && o.proposta_id) q("UPDATE propostas SET status = 'encerrada' WHERE id = ?").run(o.proposta_id);
        resultado = `assinatura ${o.ref} ${r.status}`;
      }
    } else if (tipo === 'subscription_authorized_payment') {
      const r = await mp.getCobranca(dataId);
      const o = q('SELECT * FROM orders WHERE mp_id = ?').get(String(r.preapproval_id || ''));
      if (o && ['approved', 'processed', 'accredited'].includes(String(r.payment && r.payment.status || r.status).toLowerCase())) {
        q('UPDATE orders SET ultimo_pagamento_em = ?, updated_at = ? WHERE id = ?').run(now(), now(), o.id);
        resultado = `cobranca ${o.ref}`;
      }
    }
  } catch (e) {
    resultado = 'erro ' + e.message;
    console.error('[mp webhook]', e.message);
    q('UPDATE mp_eventos SET resultado = ? WHERE id = ?').run(resultado, Number(ev.lastInsertRowid));
    return send(ctx.res, 500, { error: 'tente_de_novo' });
  }
  q('UPDATE mp_eventos SET resultado = ? WHERE id = ?').run(resultado, Number(ev.lastInsertRowid));
  return send(ctx.res, 200, { ok: true });
});

// ---------- Admin ----------

route('GET', '/api/admin/leads', admin((ctx) => {
  const rows = q('SELECT * FROM leads ORDER BY id DESC LIMIT 1000').all();
  if (ctx.url.searchParams.get('format') === 'csv') {
    return send(ctx.res, 200, csv(rows, ['id', 'created_at', 'nome', 'empresa', 'whatsapp', 'email', 'canal', 'faturamento', 'interesse', 'mensagem', 'origem']),
      { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="leads.csv"' });
  }
  return send(ctx.res, 200, { leads: rows });
}));

route('GET', '/api/admin/resumo', admin((ctx) => send(ctx.res, 200, {
  checkout: checkoutLigado(), mp: mp.ativo(), webhook_secret: !!MP_WEBHOOK_SECRET, cnpj: !!EMPRESA.cnpj, endereco: !!EMPRESA.endereco,
  clientes: q('SELECT COUNT(*) n FROM users').get().n,
  pedidos_pagos: q("SELECT COUNT(*) n, COALESCE(SUM(valor),0) total FROM orders WHERE status = 'pago'").get(),
  assinaturas_ativas: q("SELECT COUNT(*) n, COALESCE(SUM(valor),0) mrr FROM orders WHERE status = 'ativa'").get(),
  leads: q('SELECT COUNT(*) n FROM leads').get().n,
  ultimos_eventos_mp: q('SELECT recebido_em, tipo, data_id, assinatura_ok, resultado FROM mp_eventos ORDER BY id DESC LIMIT 10').all(),
})));

route('GET', '/api/admin/pedidos', admin((ctx) => {
  const rows = q('SELECT o.*, u.nome, u.email, u.whatsapp FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.id DESC LIMIT 1000').all();
  if (ctx.url.searchParams.get('format') === 'csv') {
    return send(ctx.res, 200, csv(rows, ['ref', 'created_at', 'nome', 'email', 'whatsapp', 'sku', 'titulo', 'tipo', 'valor_bruto', 'desconto', 'valor', 'cupom', 'status', 'pago_em', 'mp_id']),
      { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="pedidos.csv"' });
  }
  return send(ctx.res, 200, { pedidos: rows });
}));

route('POST', '/api/admin/pedidos/:ref/sync', admin(async (ctx) => {
  const o = q('SELECT * FROM orders WHERE ref = ?').get(ctx.params.ref);
  if (!o) return send(ctx.res, 404, { error: 'nao_encontrado' });
  return send(ctx.res, 200, { pedido: await sincroniza(o) });
}));

route('GET', '/api/admin/clientes', admin((ctx) => send(ctx.res, 200, {
  clientes: q(`SELECT u.id, u.created_at, u.nome, u.email, u.documento, u.whatsapp, u.empresa,
    (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status IN ('pago','ativa')) compras FROM users u ORDER BY u.id DESC LIMIT 2000`).all(),
})));

route('POST', '/api/admin/link-senha', admin(async (ctx) => {
  const d = await readJson(ctx.req);
  const u = q('SELECT * FROM users WHERE email = ?').get(clean(d.email, 160).toLowerCase());
  if (!u) return send(ctx.res, 404, { error: 'cliente_nao_encontrado' });
  const token = crypto.randomBytes(24).toString('base64url');
  q('UPDATE users SET reset_hash = ?, reset_exp = ? WHERE id = ?').run(sha(token), addDays(1), u.id);
  return send(ctx.res, 200, { link: `${SITE_URL}/redefinir.html?token=${token}`, validade: '24 horas', whatsapp: u.whatsapp });
}));

route('GET', '/api/admin/acessos', admin((ctx) => {
  const salvos = Object.fromEntries(q('SELECT * FROM acessos').all().map((a) => [a.sku, a]));
  return send(ctx.res, 200, { acessos: catalogo.CATALOGO.filter((p) => p.grupo === 'entrada').map((p) => ({ sku: p.sku, titulo: p.titulo, status: p.status, url: (salvos[p.sku] || {}).url || '', nota: (salvos[p.sku] || {}).nota || '' })) });
}));

route('PUT', '/api/admin/acessos/:sku', admin(async (ctx) => {
  const p = catalogo.get(ctx.params.sku);
  if (!p) return send(ctx.res, 404, { error: 'produto' });
  const d = await readJson(ctx.req);
  const url = clean(d.url, 500);
  if (url && !/^https:\/\//.test(url)) return send(ctx.res, 422, { error: 'campos', campos: ['url'] });
  q('INSERT INTO acessos (sku, url, nota, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(sku) DO UPDATE SET url = excluded.url, nota = excluded.nota, updated_at = excluded.updated_at')
    .run(p.sku, url || null, clean(d.nota, 300) || null, now());
  return send(ctx.res, 200, { ok: true });
}));

route('POST', '/api/admin/propostas', admin(async (ctx) => {
  const d = await readJson(ctx.req);
  const u = q('SELECT * FROM users WHERE email = ?').get(clean(d.email, 160).toLowerCase());
  if (!u) return send(ctx.res, 404, { error: 'cliente_nao_encontrado' });
  const valor = Math.round(Number(d.valor) * 100) / 100;
  const tipo = d.tipo === 'assinatura' ? 'assinatura' : 'unico';
  const titulo = clean(d.titulo, 150);
  if (!titulo || !(valor >= 1 && valor <= 500000)) return send(ctx.res, 422, { error: 'campos', campos: ['titulo', 'valor'] });
  const validade = /^\d{4}-\d{2}-\d{2}$/.test(d.validade || '') ? d.validade : addDays(15).slice(0, 10);
  const r = q('INSERT INTO propostas (created_at, user_id, titulo, descricao, valor, tipo, validade) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(now(), u.id, titulo, cleanML(d.descricao, 4000) || null, valor, tipo, validade);
  return send(ctx.res, 201, { id: Number(r.lastInsertRowid), link: `${SITE_URL}/conta.html#propostas` });
}));

route('GET', '/api/admin/propostas', admin((ctx) => send(ctx.res, 200, {
  propostas: q('SELECT p.*, u.nome, u.email FROM propostas p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 500').all(),
})));

route('POST', '/api/admin/propostas/:id/cancelar', admin((ctx) => {
  q("UPDATE propostas SET status = 'cancelada' WHERE id = ? AND status = 'aberta'").run(Number(ctx.params.id));
  return send(ctx.res, 200, { ok: true });
}));

route('POST', '/api/admin/projetos', admin(async (ctx) => {
  const d = await readJson(ctx.req);
  const u = q('SELECT * FROM users WHERE email = ?').get(clean(d.email, 160).toLowerCase());
  if (!u) return send(ctx.res, 404, { error: 'cliente_nao_encontrado' });
  const titulo = clean(d.titulo, 150);
  if (!titulo) return send(ctx.res, 422, { error: 'campos', campos: ['titulo'] });
  const r = q('INSERT INTO projetos (user_id, created_at, titulo) VALUES (?, ?, ?)').run(u.id, now(), titulo);
  return send(ctx.res, 201, { id: Number(r.lastInsertRowid) });
}));

route('GET', '/api/admin/projetos', admin((ctx) => send(ctx.res, 200, {
  projetos: q('SELECT p.*, u.nome, u.email FROM projetos p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 500').all(),
})));

route('POST', '/api/admin/projetos/:id/update', admin(async (ctx) => {
  const d = await readJson(ctx.req);
  const p = q('SELECT * FROM projetos WHERE id = ?').get(Number(ctx.params.id));
  if (!p) return send(ctx.res, 404, { error: 'projeto' });
  const texto = cleanML(d.texto, 2000);
  if (texto) q('INSERT INTO projeto_updates (projeto_id, created_at, texto) VALUES (?, ?, ?)').run(p.id, now(), texto);
  const progresso = d.progresso !== undefined ? Math.max(0, Math.min(100, Math.round(Number(d.progresso) || 0))) : p.progresso;
  const status = clean(d.status, 40) || p.status;
  q('UPDATE projetos SET progresso = ?, status = ? WHERE id = ?').run(progresso, status, p.id);
  return send(ctx.res, 200, { ok: true });
}));

// ---------- Servidor ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const ctx = { req, res, url, ip, ipHash: sha(IP_SALT + ip).slice(0, 16), params: {} };
  try {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      ctx.params = m.groups || {};
      ctx.user = usuario(req);
      return await r.fn(ctx);
    }
    return send(res, 404, { error: 'nao_encontrado' });
  } catch (e) {
    if (e.http) return send(res, e.http, { error: e.message });
    if (e.message === 'too_large') return send(res, 413, { error: 'grande_demais' });
    if (String(e.message).startsWith('mp_')) {
      console.error('[mp]', e.message, JSON.stringify(e.body || {}).slice(0, 600));
      return send(res, 502, { error: 'pagamento_indisponivel' });
    }
    console.error(e);
    return send(res, 500, { error: 'erro_interno' });
  }
});

// Limpeza diária de sessões vencidas
setInterval(() => { try { q('DELETE FROM sessions WHERE expires_at < ?').run(now()); } catch {} }, 864e5).unref();

server.listen(PORT, () => console.log(`[api] G2G Consult ouvindo na porta ${PORT}`));
process.on('SIGTERM', () => server.close(() => { db.close(); process.exit(0); }));
