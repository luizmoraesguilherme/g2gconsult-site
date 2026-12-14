// Cliente mínimo da API do Mercado Pago (sem SDK).
// Pagamento único: Checkout Pro pela API de Orders (POST /v1/orders -> checkout_url).
// Recorrente: assinatura sem plano (POST /preapproval com status pending -> init_point).
'use strict';

const crypto = require('node:crypto');

const API = process.env.MP_API_BASE || 'https://api.mercadopago.com';
const token = () => process.env.MP_ACCESS_TOKEN || '';

async function call(method, path, body, idem) {
  const headers = { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' };
  if (idem) headers['X-Idempotency-Key'] = idem;
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 500) }; }
  if (!res.ok) {
    const err = new Error(`mp_${res.status}`);
    err.status = res.status; err.body = json;
    throw err;
  }
  return json;
}

const money = (n) => Number(n).toFixed(2);

function splitName(nome) {
  const parts = String(nome).trim().split(/\s+/);
  return { first_name: parts[0] || '', last_name: parts.slice(1).join(' ') || parts[0] || '' };
}

// Pagamento único
async function criarOrder({ ref, titulo, sku, valor, user, siteUrl, maxParcelas }) {
  const doc = String(user.documento || '').replace(/\D/g, '');
  const back = `${siteUrl}/obrigado.html?ref=${encodeURIComponent(ref)}`;
  const body = {
    type: 'online',
    processing_mode: process.env.MP_PROCESSING_MODE || 'manual',
    total_amount: money(valor),
    external_reference: ref,
    description: titulo.slice(0, 150),
    expiration_time: 'P3D',
    payer: {
      email: user.email,
      ...splitName(user.nome),
      ...(doc ? { identification: { type: doc.length === 14 ? 'CNPJ' : 'CPF', number: doc } } : {}),
    },
    config: {
      statement_descriptor: 'G2GCONSULT',
      online: { success_url: back, failure_url: back, pending_url: back, auto_return: 'approved' },
      payment_method: { max_installments: maxParcelas || 12 },
    },
    items: [{ external_code: sku.slice(0, 64), title: titulo.slice(0, 150), quantity: 1, unit_price: money(valor) }],
  };
  const r = await call('POST', '/v1/orders', body, ref);
  return { id: r.id, url: r.checkout_url, status: r.status };
}

// Assinatura mensal (proposta de gestão)
async function criarAssinatura({ ref, titulo, valor, user, siteUrl }) {
  const body = {
    reason: titulo.slice(0, 200),
    external_reference: ref,
    payer_email: user.email,
    back_url: `${siteUrl}/obrigado.html?ref=${encodeURIComponent(ref)}`,
    status: 'pending',
    auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: Number(money(valor)), currency_id: 'BRL' },
  };
  const r = await call('POST', '/preapproval', body, ref);
  return { id: r.id, url: r.init_point, status: r.status };
}

const getOrder = (id) => call('GET', `/v1/orders/${encodeURIComponent(id)}`);
const getPayment = (id) => call('GET', `/v1/payments/${encodeURIComponent(id)}`);
const getAssinatura = (id) => call('GET', `/preapproval/${encodeURIComponent(id)}`);
const getCobranca = (id) => call('GET', `/authorized_payments/${encodeURIComponent(id)}`);

// Traduz o status do Mercado Pago para o status do pedido na G2G.
function statusDaOrder(o) {
  const st = String(o.status || '').toLowerCase();
  const pays = (o.transactions && o.transactions.payments) || [];
  const pagos = pays.some((p) => ['processed', 'approved', 'accredited'].includes(String(p.status).toLowerCase()));
  if (['refunded', 'charged_back'].includes(st)) return 'reembolsado';
  if (st === 'processed' || pagos) return 'pago';
  if (['canceled', 'cancelled', 'expired'].includes(st)) return 'cancelado';
  if (st === 'failed') return 'falhou';
  if (st === 'action_required' || st === 'processing' || st === 'in_process') return 'pendente';
  return 'pendente';
}
function statusDoPayment(p) {
  const st = String(p.status || '').toLowerCase();
  if (st === 'approved') return 'pago';
  if (['refunded', 'charged_back'].includes(st)) return 'reembolsado';
  if (['cancelled', 'rejected'].includes(st)) return st === 'rejected' ? 'falhou' : 'cancelado';
  return 'pendente';
}
function statusDaAssinatura(a) {
  const st = String(a.status || '').toLowerCase();
  if (st === 'authorized') return 'ativa';
  if (st === 'paused') return 'pausada';
  if (st === 'cancelled') return 'cancelado';
  return 'pendente';
}

// Validação do header x-signature (mesma regra do SDK oficial: id:<data.id>;request-id:<x-request-id>;ts:<ts>;)
function assinaturaValida({ xSignature, xRequestId, dataId, secret, toleranciaSeg = 600 }) {
  if (!xSignature || !secret) return false;
  let ts = null, v1 = null;
  for (const part of String(xSignature).split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase(), v = part.slice(i + 1).trim();
    if (k === 'ts') ts = v; else if (k === 'v1') v1 = v;
  }
  if (!ts || !v1 || !/^\d+$/.test(ts)) return false;
  let manifest = '';
  if (dataId) manifest += `id:${dataId};`;
  if (xRequestId) manifest += `request-id:${xRequestId};`;
  manifest += `ts:${ts};`;
  const calc = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  if (calc.length !== v1.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(v1))) return false;
  const tsMs = ts.length > 11 ? Number(ts) : Number(ts) * 1000;
  return Math.abs(Date.now() - tsMs) / 1000 <= toleranciaSeg;
}

module.exports = { ativo: () => !!token(), criarOrder, criarAssinatura, getOrder, getPayment, getAssinatura, getCobranca, statusDaOrder, statusDoPayment, statusDaAssinatura, assinaturaValida };
