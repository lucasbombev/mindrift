import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { auth, createTestContext } from './helpers.js';

const ctx = await createTestContext();
const admin = await ctx.loginAdmin();
const adminToken = admin.token;
const createdOperator = await ctx.createOperator(adminToken, 'operador1');
assert.equal(createdOperator.status, 201, JSON.stringify(createdOperator.body));
const operator = await ctx.loginOperator('operador1', 'operador123');
const operatorToken = operator.token;

after(() => ctx.close());

async function getCarts(token = adminToken) {
  const res = await request(ctx.app).get('/api/carts').set(auth(token));
  assert.equal(res.status, 200);
  return res.body.items;
}

async function startSession(cartId, token = adminToken) {
  const plans = await request(ctx.app).get('/api/plans').set(auth(token));
  assert.equal(plans.status, 200);
  const plan = plans.body.items.find((item) => !item.categoryId) || plans.body.items[0];
  const started = await request(ctx.app)
    .post('/api/sessions')
    .set(auth(token))
    .send({ cart_id: cartId, cliente_nome: 'Criança Teste', plano_id: plan.id });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  return started.body.sessao;
}

async function getCartByCode(code) {
  const carts = await getCarts();
  return carts.find((cart) => cart.codigo === code);
}

test('operador cancela sessão ativa sem cobrança e evento fica na auditoria', async () => {
  const c01 = await getCartByCode('C01');
  const session = await startSession(c01.id);

  const cancelled = await request(ctx.app)
    .post(`/api/sessions/${session.id}/cancel`)
    .set(auth(operatorToken))
    .send({ motivo: 'Desistência do cliente' });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal(cancelled.body.sessao.status, 'cancelada');
  assert.equal(cancelled.body.sessao.valorCentavos, 0);
  assert.equal(cancelled.body.sessao.valorAdiantadoCentavos, 0);
  assert.equal(cancelled.body.sessao.motivoCancelamento, 'Desistência do cliente');

  const released = await getCartByCode('C01');
  assert.equal(released.status, 'disponivel');

  const details = await request(ctx.app)
    .get(`/api/sessions/${session.id}`)
    .set(auth(operatorToken));
  assert.equal(details.status, 200);
  const cancelEvent = details.body.eventos.find((event) => event.tipo === 'cancelamento');
  assert.ok(cancelEvent, 'evento de cancelamento deve existir');
  assert.equal(cancelEvent.payload.semCobranca, true);
  assert.equal(cancelEvent.payload.valorNovoCentavos, 0);
});

test('transferência mantém timer, atualiza cart_id e registra a troca', async () => {
  const c02 = await getCartByCode('C02');
  const c01 = await getCartByCode('C01');
  const session = await startSession(c02.id);

  const transferred = await request(ctx.app)
    .post(`/api/sessions/${session.id}/transfer`)
    .set(auth(operatorToken))
    .send({ cart_id: c01.id, motivo: 'Brinquedo A apresentou falha' });
  assert.equal(transferred.status, 200, JSON.stringify(transferred.body));
  assert.equal(transferred.body.sessao.id, session.id);
  assert.equal(transferred.body.sessao.cartId, c01.id);
  assert.equal(transferred.body.sessao.cartCodigo, 'C01');
  assert.equal(transferred.body.sessao.iniciadoEm, session.iniciadoEm);
  assert.equal(transferred.body.sessao.fimPrevistoEm, session.fimPrevistoEm);

  const carts = await getCarts();
  assert.equal(carts.find((cart) => cart.id === c02.id).status, 'disponivel');
  assert.equal(carts.find((cart) => cart.id === c01.id).status, 'em_uso');

  const details = await request(ctx.app)
    .get(`/api/sessions/${session.id}`)
    .set(auth(operatorToken));
  const transferEvent = details.body.eventos.find((event) => event.tipo === 'transferencia');
  assert.ok(transferEvent, 'evento de transferência deve existir');
  assert.equal(transferEvent.payload.deCartCodigo, 'C02');
  assert.equal(transferEvent.payload.paraCartCodigo, 'C01');
  assert.equal(transferEvent.payload.motivo, 'Brinquedo A apresentou falha');
  assert.equal(transferEvent.payload.timerPreservado, true);

  // C01 já está ocupado pela sessão transferida; uma nova sessão em C02 não
  // pode ser transferida para o destino sem vaga.
  const another = await startSession(c02.id);
  const blocked = await request(ctx.app)
    .post(`/api/sessions/${another.id}/transfer`)
    .set(auth(operatorToken))
    .send({ cart_id: c01.id });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.erro.codigo, 'equipamento_lotado');
});

test('operador recebe 403 no caixa/relatórios e admin acessa os aliases', async () => {
  const blockedRoutes = [
    '/api/caixa/summary',
    '/api/cash/summary',
    '/api/relatorios/financeiro',
    '/api/reports/summary',
  ];
  for (const path of blockedRoutes) {
    const res = await request(ctx.app).get(path).set(auth(operatorToken));
    assert.equal(res.status, 403, `${path} deveria retornar 403`);
  }

  const cash = await request(ctx.app).get('/api/caixa/summary').set(auth(adminToken));
  assert.equal(cash.status, 200);
  const report = await request(ctx.app)
    .get('/api/relatorios/financeiro')
    .set(auth(adminToken));
  assert.equal(report.status, 200);
  assert.equal(typeof report.body.faturamentoCentavos, 'number');
});
