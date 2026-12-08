import { dayBounds } from '../utils/time.js';
import { getSetting } from '../db.js';
import { buildReceipts, filterReceipts, sessionAmounts } from './payments.js';
import { serializeCategory } from './categories.js';
import { cartCapacity, computedCartStatus } from './cartCapacity.js';
import { normalizePhotoUrl } from '../utils/media.js';

export function serializeCart(row, activeCount = 0) {
  const count = Number(row.ocupacao_atual ?? activeCount) || 0;
  const capacity = cartCapacity(row);
  const status = computedCartStatus(row, count);
  return {
    id: row.id,
    codigo: row.codigo,
    descricao: row.descricao || null,
    qrToken: row.qr_token || null,
    fotoUrl: normalizePhotoUrl(row.foto_url),
    status,
    statusOperacional: row.status,
    capacidadeMaxima: capacity,
    ocupacaoAtual: count,
    vagasDisponiveis: Math.max(0, capacity - count),
    observacao: row.observacao || null,
    categoryId: row.category_id ?? null,
    category: row.category_nome
      ? {
          id: row.category_id,
          nome: row.category_nome,
          slug: row.category_slug,
          icone: row.category_icone || '🏁',
          cor: row.category_cor || '#f97316',
          ativo: row.category_ativo === undefined ? true : Boolean(row.category_ativo),
        }
      : null,
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
  };
}

export function getDashboard(db, tenantId) {
  const now = new Date();
  const { start, end } = dayBounds();
  const nomeEstabelecimento = getSetting(db, tenantId, 'nome_estabelecimento', 'Leao Brinquedos');
  const alertLeadSeconds = Number(getSetting(db, tenantId, 'alert_lead_seconds', '60')) || 0;
  const somFim = getSetting(db, tenantId, 'som_fim', 'alarme');
  const somRepetir = getSetting(db, tenantId, 'som_repetir', '1') === '1';
  const globalBanner = db
    .prepare('SELECT mensagem, tipo FROM global_announcements WHERE id = 1 AND ativo = 1')
    .get();

  const categories = db
    .prepare('SELECT * FROM categories WHERE tenant_id = ? ORDER BY nome COLLATE NOCASE')
    .all(tenantId)
    .map(serializeCategory);

  const carts = db
    .prepare(
      `SELECT c.*, cat.nome AS category_nome, cat.slug AS category_slug,
              cat.icone AS category_icone, cat.cor AS category_cor, cat.ativo AS category_ativo
       FROM carts c JOIN categories cat ON cat.id = c.category_id
       WHERE c.tenant_id = ? AND c.excluido_em IS NULL
       ORDER BY cat.nome COLLATE NOCASE, c.codigo COLLATE NOCASE`,
    )
    .all(tenantId);

  const activeRows = db
    .prepare(
      `SELECT s.*, c.codigo AS cart_codigo, c.category_id AS cart_category_id,
              c.foto_url AS cart_foto_url, c.descricao AS cart_descricao,
              c.capacidade_maxima AS cart_capacidade_maxima,
              cat.nome AS cart_category_nome, cat.icone AS cart_category_icone,
              cat.cor AS cart_category_cor, u.nome AS operador_nome
       FROM sessions s
       JOIN carts c ON c.id = s.cart_id
       JOIN categories cat ON cat.id = c.category_id
       LEFT JOIN users u ON u.id = s.operador_id
       WHERE s.tenant_id = ? AND s.status = 'em_andamento' AND s.excluida_em IS NULL
       ORDER BY s.fim_previsto_em IS NULL, s.fim_previsto_em ASC`,
    )
    .all(tenantId);

  const activeByCart = new Map();
  for (const row of activeRows) {
    if (!activeByCart.has(row.cart_id)) activeByCart.set(row.cart_id, []);
    activeByCart.get(row.cart_id).push(row);
  }
  const activeCountByCart = new Map(
    [...activeByCart.entries()].map(([cartId, rows]) => [cartId, rows.length]),
  );

  const activeSessionDto = (row) => {
    const amounts = sessionAmounts(row);
    return {
      id: row.id,
      cartId: row.cart_id,
      cartCodigo: row.cart_codigo,
      cartDescricao: row.cart_descricao || null,
      cartFotoUrl: normalizePhotoUrl(row.cart_foto_url),
      cartCategoryId: row.cart_category_id ?? null,
      cartCategoryNome: row.cart_category_nome || null,
      cartCategoryIcone: row.cart_category_icone || null,
      cartCategoryCor: row.cart_category_cor || null,
      cartCapacidadeMaxima: Number(row.cart_capacidade_maxima) || 1,
      cartOcupacaoAtual: activeCountByCart.get(row.cart_id) || 0,
      clienteNome: row.cliente_nome || null,
      planoNome: row.plano_nome,
      minutosContratados: row.minutos_contratados,
      valorCentavos: row.valor_centavos,
      valorPagoCentavos: amounts.pagoCentavos,
      valorPendenteCentavos: amounts.pendenteCentavos,
      valorAdiantadoCentavos: amounts.adiantadoCentavos,
      pagamentoAdiantado: Boolean(row.pagamento_adiantado),
      formaPagamento: row.forma_pagamento || null,
      formaAdiantado: row.forma_adiantado || null,
      adiantadoEm: row.adiantado_em || null,
      pagoEm: row.pago_em || null,
      iniciadoEm: row.iniciado_em,
      fimPrevistoEm: row.fim_previsto_em || null,
      operadorNome: row.operador_nome || null,
      pago: Boolean(row.pago),
    };
  };

  const activeSessions = activeRows.map(activeSessionDto);

  const cartsWithSessions = carts.map((cart) => {
    const activeList = activeByCart.get(cart.id) || [];
    const serialized = serializeCart(cart, activeList.length);
    return {
      ...serialized,
      sessaoAtiva: activeList.length ? activeSessionDto(activeList[0]) : null,
      sessoesAtivas: activeList.map(activeSessionDto),
    };
  });

  const paymentRows = db
    .prepare(
      `SELECT s.*, c.codigo AS cart_codigo, u.nome AS operador_nome
       FROM sessions s
       JOIN carts c ON c.id = s.cart_id
       LEFT JOIN users u ON u.id = s.operador_id
       WHERE s.tenant_id = ? AND s.excluida_em IS NULL AND s.status != 'cancelada'
         AND (
           (s.valor_adiantado_centavos > 0 AND s.adiantado_em >= ? AND s.adiantado_em < ?)
           OR (s.pago = 1 AND s.pago_em >= ? AND s.pago_em < ?)
         )`,
    )
    .all(tenantId, start, end, start, end);
  const receipts = filterReceipts(paymentRows.flatMap(buildReceipts), start, end);
  const revenue = {
    total: receipts.reduce((sum, receipt) => sum + receipt.valorCentavos, 0),
    qtd: receipts.length,
  };

  const pendingRows = db
    .prepare(
      `SELECT * FROM sessions
       WHERE tenant_id = ? AND status = 'encerrada' AND pago = 0 AND excluida_em IS NULL
         AND encerrado_em >= ? AND encerrado_em < ?`,
    )
    .all(tenantId, start, end);
  const pendingItems = pendingRows
    .map((row) => sessionAmounts(row).pendenteCentavos)
    .filter((value) => value > 0);
  const pending = {
    total: pendingItems.reduce((sum, value) => sum + value, 0),
    qtd: pendingItems.length,
  };

  const startedToday = db
    .prepare(
      `SELECT COUNT(*) AS qtd FROM sessions
       WHERE tenant_id = ? AND iniciado_em >= ? AND iniciado_em < ? AND excluida_em IS NULL`,
    )
    .get(tenantId, start, end).qtd;

  const byStatus = cartsWithSessions.reduce(
    (acc, cart) => {
      acc[cart.status] = (acc[cart.status] || 0) + 1;
      return acc;
    },
    { disponivel: 0, em_uso: 0, lotado: 0, carregando: 0, manutencao: 0 },
  );

  return {
    serverNow: now.toISOString(),
    nomeEstabelecimento,
    alertLeadSeconds,
    somFim,
    somRepetir,
    globalBanner: globalBanner ? { mensagem: globalBanner.mensagem, tipo: globalBanner.tipo } : null,
    categories,
    summary: {
      totalCarrinhos: carts.length,
      emUso: activeSessions.length,
      equipamentosEmUso: cartsWithSessions.filter((cart) => cart.status === 'em_uso' || cart.status === 'lotado').length,
      disponiveis: byStatus.disponivel,
      lotados: byStatus.lotado,
      carregando: byStatus.carregando,
      manutencao: byStatus.manutencao,
      faturamentoHojeCentavos: revenue.total,
      pagamentosHoje: revenue.qtd,
      pendenteHojeCentavos: pending.total,
      pendentesHoje: pending.qtd,
      sessoesHoje: startedToday,
    },
    carts: cartsWithSessions,
    sessoesAtivas: activeSessions,
    horarioServidor: now.toISOString(),
  };
}

export function getActiveSessionsMinimal(db, tenantId = null) {
  const params = [];
  let tenantFilter = '';
  if (tenantId) {
    tenantFilter = 'AND s.tenant_id = ?';
    params.push(tenantId);
  }
  return db
    .prepare(
      `SELECT s.id, s.tenant_id, s.cliente_nome, s.fim_previsto_em, c.codigo AS cart_codigo
       FROM sessions s JOIN carts c ON c.id = s.cart_id
       WHERE s.status = 'em_andamento' AND s.excluida_em IS NULL ${tenantFilter}`,
    )
    .all(...params);
}
