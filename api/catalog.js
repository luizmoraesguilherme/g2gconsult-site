// Catálogo da G2G Consult. Preços em reais (número). Mudou preço ou status? Edite aqui e publique.
//
// status:   ativo (compra direta) | pre_venda (compra direta, entrega depois) | em_breve (aparece, sem compra) | oculto
// compra:   direta (checkout Mercado Pago) | orcamento (pede proposta; o pagamento vem pela proposta no portal)
// cupom:    o que a compra gera para o cliente: { pct: % do valor pago, aplica: [grupos], dias: validade }
// aceita:   grupos de cupom que esta compra aceita
'use strict';

const CATALOGO = [
  // Produtos de entrada (público que ainda não contrata consultoria)
  {
    sku: 'calculadora-margem', grupo: 'entrada', compra: 'direta', status: 'pre_venda', preco: 47,
    titulo: 'Calculadora de Margem Multicanal',
    resumo: 'Planilha que mostra a margem real por produto em cada canal: Mercado Livre, Shopee e Magalu lado a lado.',
    itens: ['Planilha Google Sheets com tarifas por canal, frete, imposto, Ads e custo', 'Margem por SKU e por canal, com alerta quando fica negativa', 'Vídeo de 10 minutos ensinando a usar', 'Cupom de R$ 47 para abater no diagnóstico em até 30 dias'],
    entrega: 'Pré-venda: o acesso aparece na sua área em até 7 dias após a compra.',
    cupom: { pct: 100, aplica: ['diagnostico'], dias: 30 },
  },
  {
    sku: 'trilha-primeiro-pedido', grupo: 'entrada', compra: 'direta', status: 'em_breve', preco: 97,
    titulo: 'Trilha: do zero ao 1º pedido no marketplace',
    resumo: 'Aulas curtas e checklists para quem tem loja física e ainda não vende online.',
    itens: ['5 a 7 aulas curtas', 'Checklists de cadastro, anúncio e expedição', 'Bônus: Calculadora de Margem Multicanal'],
    entrega: 'Acesso na sua área após a confirmação do pagamento.',
    inclui: ['calculadora-margem'],
    cupom: { pct: 100, aplica: ['diagnostico'], dias: 30 },
  },
  {
    sku: 'kit-automacao-n8n', grupo: 'entrada', compra: 'direta', status: 'em_breve', preco: 97,
    titulo: 'Kit de automação n8n',
    resumo: 'Fluxo pronto que avisa no WhatsApp estoque baixo e pedido novo do Bling.',
    itens: ['Template de fluxo n8n', 'Vídeo de instalação passo a passo', 'Sem suporte incluído (instalação feita por nós é vendida à parte)'],
    entrega: 'Acesso na sua área após a confirmação do pagamento.',
    cupom: { pct: 100, aplica: ['diagnostico'], dias: 30 },
  },
  {
    sku: 'instalacao-n8n', grupo: 'entrada', compra: 'direta', status: 'oculto', preco: 490,
    titulo: 'Instalação do Kit n8n', resumo: 'A gente instala e configura o kit no seu n8n.',
    itens: ['Instalação e teste do fluxo', 'Uma sessão online de entrega'], entrega: 'Agendamos pelo WhatsApp em até 2 dias úteis.',
  },
  {
    sku: 'combo-entrada', grupo: 'entrada', compra: 'direta', status: 'oculto', preco: 147,
    titulo: 'Combo: Calculadora + Trilha + Kit n8n', resumo: 'Os três produtos de entrada juntos.',
    itens: ['Calculadora de Margem Multicanal', 'Trilha do zero ao 1º pedido', 'Kit de automação n8n'],
    entrega: 'Acesso na sua área após a confirmação do pagamento.',
    inclui: ['calculadora-margem', 'trilha-primeiro-pedido', 'kit-automacao-n8n'],
    cupom: { pct: 100, aplica: ['diagnostico'], dias: 30 },
  },

  // Diagnósticos (compra direta)
  {
    sku: 'diagnostico-express', grupo: 'diagnostico', compra: 'direta', status: 'ativo', preco: 1500,
    titulo: 'Diagnóstico Express',
    resumo: 'Para quem está começando ou vende pouco online e quer saber por onde ir.',
    itens: ['Reunião de 90 minutos', 'Leitura de ERP, marketplaces e loja', 'Relatório com gargalos e oportunidades priorizadas', 'Devolutiva de 60 minutos com proposta', 'Até 3 canais e 500 SKUs'],
    entrega: 'Agendamos a reunião pelo WhatsApp em até 2 dias úteis. Relatório em 7 a 10 dias.',
    aceita: ['diagnostico'],
    cupom: { pct: 100, aplica: ['proposta'], dias: 30 },
  },
  {
    sku: 'diagnostico-express-plus', grupo: 'diagnostico', compra: 'direta', status: 'ativo', preco: 2500,
    titulo: 'Diagnóstico Express · indústria',
    resumo: 'O Express para operações com mais de 3 canais ou mais de 500 SKUs.',
    itens: ['Tudo do Express', 'Mais de 3 canais ou mais de 500 SKUs'],
    entrega: 'Agendamos a reunião pelo WhatsApp em até 2 dias úteis. Relatório em 7 a 10 dias.',
    aceita: ['diagnostico'],
    cupom: { pct: 100, aplica: ['proposta'], dias: 30 },
  },
  {
    sku: 'diagnostico-estrategico', grupo: 'diagnostico', compra: 'direta', status: 'ativo', preco: 4900,
    titulo: 'Diagnóstico Estratégico',
    resumo: 'Para quem já vende online e travou. Mapa de gaps em reais e plano de 90 dias.',
    itens: ['Margem real por SKU e canal, preço e tarifas', 'Estoque, cadastro, fiscal, reputação e conversão', 'Mapa de gaps com impacto estimado em R$', 'Plano de correção de 90 dias priorizado', '2 reuniões de acompanhamento (30 e 60 dias)', 'Até 2 canais'],
    entrega: 'Agendamos o início pelo WhatsApp em até 2 dias úteis. Entrega em 3 a 4 semanas.',
    aceita: ['diagnostico'],
    cupom: { pct: 50, aplica: ['proposta'], dias: 30 },
  },
  {
    sku: 'diagnostico-estrategico-plus', grupo: 'diagnostico', compra: 'direta', status: 'ativo', preco: 7500,
    titulo: 'Diagnóstico Estratégico · indústria',
    resumo: 'O Estratégico para indústria ou operação com 3 canais ou mais.',
    itens: ['Tudo do Estratégico', 'Indústria ou 3 canais ou mais'],
    entrega: 'Agendamos o início pelo WhatsApp em até 2 dias úteis. Entrega em 3 a 4 semanas.',
    aceita: ['diagnostico'],
    cupom: { pct: 50, aplica: ['proposta'], dias: 30 },
  },

  // Serviços pontuais (preço fixo, pagamento antecipado). Prazo conta a partir do recebimento dos acessos.
  ...[
    ['saneamento-catalogo', 1490, 'Saneamento de catálogo no Bling', 'Cadastro limpo: preço, custo, peso, NCM e categorias revisados.', ['Até 300 SKUs', 'Preço e custo zerados corrigidos', 'Peso, medidas, NCM e categoria revisados', 'Relatório do que foi corrigido']],
    ['integracao-bling-marketplace', 990, 'Integração Bling com 1 marketplace', 'Mercado Livre ou Shopee conectado ao Bling, com estoque e pedidos sincronizados.', ['1 marketplace (Mercado Livre ou Shopee)', 'Estoque, preço e pedidos sincronizados', 'Teste de pedido ponta a ponta']],
    ['auditoria-notas', 790, 'Auditoria de notas fiscais', 'Cruzamos notas e pedidos de um mês para achar duplicidade, falta e erro.', ['1 mês, até 3.000 pedidos', 'Notas duplicadas, faltantes ou com valor divergente', 'Planilha com cada caso e a correção']],
    ['otimizacao-anuncios', 890, 'Otimização de 20 anúncios', 'Título, fotos, ficha técnica e preço revisados para vender mais.', ['20 anúncios no Mercado Livre ou na Shopee', 'Título, atributos e ficha técnica', 'Sugestão de preço e frete']],
    ['setup-google-ads', 1490, 'Setup de Google Ads para loja própria', 'Merchant Center, campanha Shopping ou PMax e conversões no GA4.', ['Merchant Center e feed', 'Campanha Shopping ou Performance Max', 'Conversões no GA4', 'Verba de anúncio paga por você, direto ao Google']],
    ['atendente-ia-whatsapp', 1990, 'Atendente de IA no WhatsApp', 'Responde as dúvidas mais comuns e passa para humano quando precisa.', ['n8n, 1 número de WhatsApp', 'Até 20 perguntas e respostas', 'Encaminhamento para humano', 'Infraestrutura (servidor e API) paga à parte']],
    ['alerta-estoque-pedidos', 690, 'Alerta de estoque e pedidos', 'Aviso automático do Bling no WhatsApp ou no e-mail.', ['Estoque baixo e pedido novo', 'WhatsApp ou e-mail', 'Configurado no seu Bling']],
    ['conciliacao-repasses', 990, 'Conciliação de repasses dos marketplaces', 'Quanto entrou de cada marketplace, quanto foi de taxa e quanto caiu na conta.', ['1 mês', 'Mercado Livre e Shopee'], 'oculto'],
    ['painel-vendas', 1290, 'Painel de vendas', 'Painel com faturamento, margem e pedidos por canal.', ['Conectado ao Bling', 'Atualização automática'], 'oculto'],
    ['abertura-magalu-tiktok', 1190, 'Abertura de conta Magalu ou TikTok Shop', 'Conta aberta, configurada e integrada.', ['1 canal', 'Integração com o Bling'], 'oculto'],
  ].map(([sku, preco, titulo, resumo, itens, status]) => ({
    sku, preco, titulo, resumo, itens: [...itens, '1 rodada de ajuste'], grupo: 'servico', compra: 'direta', status: status || 'ativo',
    entrega: 'Prazo de 5 a 10 dias úteis a partir do recebimento dos acessos. Depois do pagamento você preenche os acessos na sua área.',
    briefing: true,
  })),

  // Sob orçamento (o pagamento vem pela proposta no portal)
  {
    sku: 'implantacao-start', grupo: 'implantacao', compra: 'orcamento', status: 'ativo', preco: 4900, apartir: true,
    titulo: 'Implantação Start', resumo: '1 marketplace integrado ao Bling, pronto para vender.',
    itens: ['Mercado Livre ou Shopee', 'Integração com Bling', 'Até 50 SKUs com anúncios otimizados', 'Precificação com margem', 'No ar em até 30 dias'],
  },
  {
    sku: 'implantacao-multicanal', grupo: 'implantacao', compra: 'orcamento', status: 'ativo', preco: 9900, apartir: true,
    titulo: 'Implantação Multicanal', resumo: 'Até 3 marketplaces com ERP e rotina de pedidos.',
    itens: ['Até 3 marketplaces', 'Bling ou Omie', 'Até 200 SKUs', 'Rotina de pedidos e expedição', 'No ar em até 45 dias'],
  },
  {
    sku: 'implantacao-completo', grupo: 'implantacao', compra: 'orcamento', status: 'ativo', preco: 16900, apartir: true,
    titulo: 'Implantação Completa', resumo: 'Loja própria, marketplaces, ERP, Ads e automação.',
    itens: ['Loja própria (Nuvemshop ou Tray)', 'Marketplaces + ERP', 'Setup de Google Ads', '1 automação de WhatsApp', '60 a 90 dias'],
  },
  {
    sku: 'gestao-essencial', grupo: 'gestao', compra: 'orcamento', status: 'ativo', preco: 2500, mensal: true,
    titulo: 'Gestão Essencial', resumo: 'A gente opera seus canais todo mês.',
    itens: ['Até 2 canais', 'Anúncios, preço e reputação', 'Relatório mensal e painel', '1 reunião por mês', 'Mínimo de 6 meses'],
  },
  {
    sku: 'gestao-crescimento', grupo: 'gestao', compra: 'orcamento', status: 'ativo', preco: 4500, mensal: true,
    titulo: 'Gestão Crescimento', resumo: 'Mais canais, Google Ads e campanhas sazonais.',
    itens: ['Até 4 canais + Google Ads', 'Campanhas sazonais', 'Reunião quinzenal', '+2% do faturamento online acima de R$ 100 mil/mês', 'Mínimo de 6 meses'],
  },
  {
    sku: 'mentoria', grupo: 'mentoria', compra: 'orcamento', status: 'ativo', preco: 5400,
    titulo: 'Mentoria estratégica', resumo: 'Para quem quer executar com o próprio time.',
    itens: ['3 meses, 6 encontros de 90 minutos', 'Suporte por WhatsApp em horário definido', 'Até 3 mentorados ao mesmo tempo', '3x de R$ 1.800'],
  },
];

const BY_SKU = new Map(CATALOGO.map((p) => [p.sku, p]));
const GRUPOS = { entrada: 'Comece por aqui', diagnostico: 'Diagnóstico', servico: 'Serviços pontuais', implantacao: 'Implantação', gestao: 'Gestão mensal', mentoria: 'Mentoria' };

function publico(p) {
  const { sku, grupo, compra, status, preco, titulo, resumo, itens, entrega, apartir, mensal } = p;
  return { sku, grupo, compra, status, preco, titulo, resumo, itens, entrega: entrega || null, apartir: !!apartir, mensal: !!mensal };
}

module.exports = {
  CATALOGO, GRUPOS,
  get: (sku) => BY_SKU.get(sku),
  vitrine: () => CATALOGO.filter((p) => p.status !== 'oculto').map(publico),
  compravel: (p) => p && p.compra === 'direta' && (p.status === 'ativo' || p.status === 'pre_venda'),
};
