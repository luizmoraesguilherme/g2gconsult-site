// API do site G2G Consult. Node 22, sem dependências externas.
// Banco: SQLite embutido (node:sqlite), arquivo em DATA_DIR.
// Rotas:
//   GET  /api/health          saúde do serviço
//   GET  /api/config          dados públicos do site (WhatsApp)
//   POST /api/leads           pedido de diagnóstico vindo do formulário
//   GET  /api/admin/leads     lista de leads (Authorization: Bearer ADMIN_TOKEN); ?format=csv
'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const WHATSAPP_NUMBER = (process.env.WHATSAPP_NUMBER || '').replace(/\D/g, '');
const LEAD_WEBHOOK_URL = process.env.LEAD_WEBHOOK_URL || '';
const IP_SALT = process.env.IP_SALT || 'g2g';

if (!ADMIN_TOKEN) console.warn('[aviso] ADMIN_TOKEN vazio: a lista de leads fica bloqueada.');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'g2g.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    nome TEXT NOT NULL,
    empresa TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    email TEXT,
    canal TEXT,
    faturamento TEXT,
    interesse TEXT,
    mensagem TEXT,
    origem TEXT,
    consentimento_em TEXT NOT NULL,
    ip_hash TEXT
  );
`);
const insertLead = db.prepare(`INSERT INTO leads
  (created_at, nome, empresa, whatsapp, email, canal, faturamento, interesse, mensagem, origem, consentimento_em, ip_hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const listLeads = db.prepare('SELECT * FROM leads ORDER BY id DESC LIMIT 1000');

// Limite simples por IP: 5 envios a cada 10 minutos.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 5;
}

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

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const OPC = {
  canal: ['Só loja física ou representante', 'Já vendo em marketplace', 'Tenho loja própria', 'Vendo em vários canais'],
  faturamento: ['Até R$ 50 mil/mês', 'R$ 50 a 200 mil/mês', 'R$ 200 mil a 1 milhão/mês', 'Acima de R$ 1 milhão/mês', 'Prefiro não dizer'],
  interesse: ['Diagnóstico Express', 'Diagnóstico Estratégico', 'Implantação', 'Gestão mensal', 'Ainda não sei'],
};

function validate(d) {
  const lead = {
    nome: clean(d.nome, 120),
    empresa: clean(d.empresa, 160),
    whatsapp: clean(d.whatsapp, 30).replace(/[^\d+()\s-]/g, ''),
    email: clean(d.email, 160),
    canal: clean(d.canal, 60),
    faturamento: clean(d.faturamento, 60),
    interesse: clean(d.interesse, 60),
    mensagem: clean(d.mensagem, 1000),
    origem: clean(d.origem, 200),
  };
  const errors = [];
  if (lead.nome.length < 2) errors.push('nome');
  if (lead.empresa.length < 2) errors.push('empresa');
  const digits = lead.whatsapp.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) errors.push('whatsapp');
  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) errors.push('email');
  for (const k of Object.keys(OPC)) if (lead[k] && !OPC[k].includes(lead[k])) errors.push(k);
  if (d.consentimento !== true) errors.push('consentimento');
  return { lead, errors };
}

async function notify(lead, id) {
  if (!LEAD_WEBHOOK_URL) return;
  try {
    await fetch(LEAD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...lead }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.error('[webhook] falhou:', e.message);
  }
}

function authorized(req) {
  if (!ADMIN_TOKEN) return false;
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const a = Buffer.from(token);
  const b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s; // evita fórmula ao abrir no Excel
  return '"' + s.replace(/"/g, '""') + '"';
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/config') {
      return send(res, 200, { whatsapp: WHATSAPP_NUMBER || null }, { 'Cache-Control': 'public, max-age=300' });
    }
    if (req.method === 'POST' && url.pathname === '/api/leads') {
      if (!String(req.headers['content-type'] || '').includes('application/json')) return send(res, 415, { error: 'json' });
      if (limited(ip)) return send(res, 429, { error: 'muitas_tentativas' });
      let data;
      try { data = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'json_invalido' }); }
      if (data && data.site) return send(res, 200, { ok: true }); // honeypot: robô preencheu o campo escondido
      const { lead, errors } = validate(data || {});
      if (errors.length) return send(res, 422, { error: 'campos', campos: errors });
      const now = new Date().toISOString();
      const ipHash = crypto.createHash('sha256').update(IP_SALT + ip).digest('hex').slice(0, 16);
      const r = insertLead.run(now, lead.nome, lead.empresa, lead.whatsapp, lead.email || null, lead.canal || null,
        lead.faturamento || null, lead.interesse || null, lead.mensagem || null, lead.origem || null, now, ipHash);
      const id = Number(r.lastInsertRowid);
      console.log(`[lead] #${id} recebido`);
      notify(lead, id);
      return send(res, 201, { ok: true, id });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/leads') {
      if (!authorized(req)) return send(res, 401, { error: 'nao_autorizado' });
      const rows = listLeads.all();
      if (url.searchParams.get('format') === 'csv') {
        const cols = ['id', 'created_at', 'nome', 'empresa', 'whatsapp', 'email', 'canal', 'faturamento', 'interesse', 'mensagem', 'origem'];
        const csv = [cols.join(';'), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(';'))].join('\n');
        return send(res, 200, '﻿' + csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="leads.csv"' });
      }
      return send(res, 200, { leads: rows });
    }
    return send(res, 404, { error: 'nao_encontrado' });
  } catch (e) {
    console.error(e);
    if (e.message === 'too_large') return send(res, 413, { error: 'grande_demais' });
    return send(res, 500, { error: 'erro_interno' });
  }
});

server.listen(PORT, () => console.log(`[api] G2G Consult ouvindo na porta ${PORT}`));
process.on('SIGTERM', () => server.close(() => { db.close(); process.exit(0); }));
