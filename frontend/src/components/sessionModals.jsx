import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { brl, clientName, formatDateTime, formatDuration, formatTime, paymentLabel, parseMoneyToCents } from '../lib/format.js';
import { useToast } from '../context/ToastContext.jsx';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  InlineError,
  Input,
  InfoNote,
  MoneyInput,
  Modal,
  Segmented,
  Spinner,
  Textarea,
  Toggle,
} from './ui.jsx';
import { Icon } from './Icons.jsx';

const PAYMENT_OPTIONS = [
  { value: 'dinheiro', label: 'Dinheiro', icon: 'cash' },
  { value: 'pix', label: 'Pix', icon: 'banknote' },
  { value: 'cartao', label: 'Cartão', icon: 'receipt' },
];

function usePlans(open = true) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(open);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setLoading(true);
    api
      .get('/plans')
      .then((data) => {
        if (!alive) return;
        setPlans(data.items || []);
        setError('');
      })
      .catch((err) => alive && setError(err.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open]);
  return { plans, loading, error };
}

function applicablePlans(plans, categoryId) {
  return plans.filter((plan) => !plan.categoryId || plan.categoryId === categoryId);
}

function selectedPlan(plans, pricing) {
  return plans.find((plan) => plan.id === Number(pricing.planoId)) || null;
}

export function pricingResult(plans, pricing) {
  if (pricing.modo === 'plano') {
    const plan = selectedPlan(plans, pricing);
    return plan
      ? { minutes: plan.minutos, cents: plan.valorCentavos, name: plan.nome, valid: true }
      : { minutes: 0, cents: 0, name: 'Plano', valid: false };
  }
  const minutes = Number(pricing.minutos);
  const cents = Number(pricing.valorCentavos);
  return {
    minutes,
    cents,
    name: 'Avulso',
    valid: Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440 && Number.isFinite(cents) && cents >= 0,
  };
}

export function pricingPayload(pricing, plans) {
  if (pricing.modo === 'plano') {
    return { plano_id: Number(pricing.planoId) };
  }
  return { minutos: Number(pricing.minutos), valor_centavos: Number(pricing.valorCentavos) };
}

function PricingSelector({ plans, pricing, setPricing, disabled, loading }) {
  const isCustom = pricing.modo === 'avulso';
  return (
    <div className="pricing-selector">
      {loading ? (
        <div className="pricing-loading">
          <Spinner size={18} /> Carregando planos…
        </div>
      ) : null}
      <div className="plan-grid">
        {plans.map((plan) => {
          const active = pricing.modo === 'plano' && Number(pricing.planoId) === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              className={`plan-card ${active ? 'is-selected' : ''}`}
              onClick={() => setPricing({ ...pricing, modo: 'plano', planoId: plan.id })}
              disabled={disabled}
              aria-pressed={active}
            >
              <span className="plan-card__radio">{active ? <Icon name="check" size={13} /> : null}</span>
              <strong>{plan.nome}</strong>
              <span className="plan-card__minutes">{plan.minutos} minutos</span>
              <span className="plan-card__price">{brl(plan.valorCentavos)}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`plan-card plan-card--custom ${isCustom ? 'is-selected' : ''}`}
          onClick={() => setPricing({ ...pricing, modo: 'avulso' })}
          disabled={disabled}
          aria-pressed={isCustom}
        >
          <span className="plan-card__radio">{isCustom ? <Icon name="check" size={13} /> : null}</span>
          <strong>Outro valor</strong>
          <span className="plan-card__minutes">Tempo e valor livres</span>
          <span className="plan-card__price">Personalizar</span>
        </button>
      </div>
      {isCustom && (
        <div className="form-grid form-grid--2">
          <Field label="Minutos (0 = livre)" htmlFor="avulso-minutos">
            <Input
              id="avulso-minutos"
              type="number"
              min="0"
              max="1440"
              inputMode="numeric"
              value={pricing.minutos}
              onChange={(event) => setPricing({ ...pricing, minutos: event.target.value })}
              disabled={disabled}
            />
          </Field>
          <Field label="Valor" htmlFor="avulso-valor">
            <MoneyInput
              id="avulso-valor"
              valueCents={pricing.valorCentavos}
              onChangeCents={(cents) =>
                setPricing({ ...pricing, valorCentavos: cents === null ? 0 : cents })
              }
              disabled={disabled}
            />
          </Field>
        </div>
      )}
    </div>
  );
}

function initialPricing() {
  return { modo: 'plano', planoId: null, minutos: 10, valorCentavos: 1000 };
}

function normalizeSearch(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function StartSessionModal({ open, onClose, carts, preselectedCart, onSuccess, lockCart = false }) {
  const { plans, loading: plansLoading, error: plansError } = usePlans(open);
  const [cartId, setCartId] = useState(preselectedCart?.id || carts[0]?.id || '');
  const [cliente, setCliente] = useState('');
  const [observacao, setObservacao] = useState('');
  const [pagamentoAdiantado, setPagamentoAdiantado] = useState(false);
  const [formaPagamento, setFormaPagamento] = useState('pix');
  const [pricing, setPricing] = useState(initialPricing);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const touched = useRef(false);

  const selectedCart = carts.find((cart) => cart.id === Number(cartId));
  const collective = (Number(selectedCart?.capacidadeMaxima) || 1) > 1;
  const availablePlans = applicablePlans(plans, selectedCart?.categoryId);

  useEffect(() => {
    if (!availablePlans.length) return;
    const currentIsValid = availablePlans.some((plan) => plan.id === Number(pricing.planoId));
    if (!currentIsValid) {
      setPricing((current) => ({ ...current, modo: 'plano', planoId: availablePlans[0].id }));
      touched.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartId, plans.length, selectedCart?.categoryId]);

  const result = pricingResult(availablePlans, pricing);
  const predictedEnd = result.minutes > 0 ? new Date(Date.now() + result.minutes * 60_000) : null;

  const handlePricing = (value) => {
    touched.current = true;
    setPricing(value);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!cartId) return setError('Escolha um brinquedo.');
    if (!result.valid) return setError('Escolha um plano válido ou informe minutos (0 = livre) e valor.');
    if (result.minutes === 0 && pagamentoAdiantado) return setError('Timer livre só pode ser pago no encerramento.');
    setLoading(true);
    try {
      const payload = {
        cart_id: Number(cartId),
        cliente_nome: cliente.trim() || null,
        observacao: observacao.trim() || undefined,
        pagamento_adiantado: result.minutes === 0 ? false : pagamentoAdiantado,
        forma_pagamento: pagamentoAdiantado ? formaPagamento : null,
        ...pricingPayload(pricing, availablePlans),
      };
      const data = await api.post('/sessions', payload);
      toast(
        `Aluguel de ${clientName(data.sessao.clienteNome)} iniciado no ${data.sessao.cartCodigo}.${
          result.minutes === 0 ? ' Timer livre iniciado; cobre no encerramento.' : pagamentoAdiantado ? ` Recebido adiantado: ${brl(data.sessao.valorAdiantadoCentavos)}.` : ' Pagamento no final.'
        }`,
        { type: 'success', title: 'Timer rodando' },
      );
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={collective ? 'Adicionar criança' : 'Iniciar aluguel'}
      subtitle={collective ? 'Cada criança tem seu próprio timer, plano e valor.' : 'O timer começa no servidor assim que você confirmar.'}
      icon="play"
      dismissible={!loading}
      footer={
        <Button type="submit" form="form-start-session" size="lg" loading={loading} icon="play" block>
          {result.valid
            ? result.minutes === 0
              ? collective ? 'Adicionar · timer livre' : 'Iniciar timer livre'
              : pagamentoAdiantado
                ? `${collective ? 'Adicionar' : 'Iniciar'} e receber · ${brl(result.cents)}`
                : `${collective ? 'Adicionar' : 'Iniciar'} · ${brl(result.cents)}`
            : collective ? 'Adicionar criança' : 'Iniciar aluguel'}
        </Button>
      }
    >
      <form id="form-start-session" onSubmit={submit} className="stack">
        <InlineError>{error || plansError}</InlineError>

        <Field label="Brinquedo" required>
          {lockCart && selectedCart ? (
            <div className="selected-cart-summary" style={{ '--category-color': selectedCart.category?.cor }}>
              <span className="selected-cart-summary__dot" />
              <div className="selected-cart-summary__text">
                <strong>{selectedCart.codigo}</strong>
                <small>
                  {selectedCart.category?.icone} {selectedCart.category?.nome}
                  {selectedCart.capacidadeMaxima > 1
                    ? ` · ${selectedCart.ocupacaoAtual || 0}/${selectedCart.capacidadeMaxima} ocupados`
                    : ''}
                </small>
                {selectedCart.descricao && (
                  <span className="selected-cart-summary__desc">{selectedCart.descricao}</span>
                )}
              </div>
              <Icon name="check" size={18} />
            </div>
          ) : (
            <div className="cart-picker">
              {carts.length === 0 && <p className="muted">Nenhum brinquedo disponível.</p>}
              {carts.map((cart) => (
                <button
                  key={cart.id}
                  type="button"
                  className={`cart-chip ${Number(cartId) === cart.id ? 'is-selected' : ''}`}
                  onClick={() => setCartId(cart.id)}
                  disabled={loading}
                  style={{ '--category-color': cart.category?.cor }}
                >
                  <span className="cart-chip__dot" />
                  <strong>{cart.codigo}</strong>
                  <small>{cart.category?.icone} {cart.category?.nome}{cart.capacidadeMaxima > 1 ? ` · ${cart.ocupacaoAtual || 0}/${cart.capacidadeMaxima}` : ''}</small>
                </button>
              ))}
            </div>
          )}
        </Field>

        <Field
          label={collective ? 'Nome da criança (opcional)' : 'Nome do cliente (opcional, padrão: ID do brinquedo)'}
          htmlFor="cliente"
          hint={collective
            ? 'Se deixar em branco, o sistema atribui Criança 1, Criança 2... automaticamente.'
            : `Se deixar em branco, será usado o código ${selectedCart?.codigo || 'do brinquedo'} como nome.`}
        >
          <Input
            id="cliente"
            value={cliente}
            onChange={(event) => setCliente(event.target.value)}
            placeholder={collective ? 'Ex.: João (ou deixe em branco)' : `Ex.: João (ou deixe em branco: ${selectedCart?.codigo || 'D01'})`}
            maxLength={80}
            autoComplete="off"
            disabled={loading}
          />
        </Field>

        <div>
          <span className="field__label">Plano</span>
          <PricingSelector
            plans={availablePlans}
            pricing={pricing}
            setPricing={handlePricing}
            disabled={loading}
            loading={plansLoading}
          />
        </div>

        {result.minutes === 0 ? (
          <InfoNote icon="clock">
            <strong>Timer livre:</strong> o tempo conta para cima e só para no botão
            <strong> Encerrar</strong>. O valor é digitado no encerramento.
          </InfoNote>
        ) : (
          <Field label="Pagamento">
            <Segmented
              options={[
                { value: 'final', label: 'No final', icon: 'clock' },
                { value: 'adiantado', label: 'Pago adiantado', icon: 'cash' },
              ]}
              value={pagamentoAdiantado ? 'adiantado' : 'final'}
              onChange={(value) => setPagamentoAdiantado(value === 'adiantado')}
              ariaLabel="Momento do pagamento"
            />
          </Field>
        )}

        {result.minutes > 0 && pagamentoAdiantado && (
          <>
            <Field label="Forma do pagamento adiantado">
              <Segmented
                options={PAYMENT_OPTIONS}
                value={formaPagamento}
                onChange={setFormaPagamento}
                ariaLabel="Forma de pagamento adiantado"
              />
            </Field>
            <InfoNote tone="success" icon="cash">
              O valor de <strong>{brl(result.cents)}</strong> será registrado agora como recebido. O
              aluguel já começa quitado; se houver renovação, o adicional fica para o encerramento.
            </InfoNote>
          </>
        )}
        {result.minutes > 0 && !pagamentoAdiantado && (
          <InfoNote icon="clock">
            O valor será cobrado no <strong>encerramento</strong>. Você também pode deixar pendente no
            histórico.
          </InfoNote>
        )}

        <Field label="Observação" htmlFor="observacao" hint="Opcional. Ex.: cliente pediu recibo.">
          <Input
            id="observacao"
            value={observacao}
            onChange={(event) => setObservacao(event.target.value)}
            maxLength={200}
            disabled={loading}
          />
        </Field>

        {result.valid && (
          <div className="session-preview">
            <div>
              <span>Tempo contratado</span>
              <strong>{result.minutes} min</strong>
            </div>
            <div>
              <span>Valor</span>
              <strong>{brl(result.cents)}</strong>
            </div>
            <div>
              <span>{predictedEnd ? 'Término previsto' : 'Tipo'}</span>
              <strong>{predictedEnd ? `~${formatTime(predictedEnd)}` : 'Livre'}</strong>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}

export function RenewSessionModal({ open, onClose, session, offset = 0, onSuccess }) {
  const { plans, loading: plansLoading, error: plansError } = usePlans(open);
  const availablePlans = applicablePlans(plans, session.cartCategoryId);
  const [pricing, setPricing] = useState(initialPricing);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const touched = useRef(false);

  useEffect(() => {
    if (!availablePlans.length) return;
    const currentIsValid = availablePlans.some((plan) => plan.id === Number(pricing.planoId));
    if (!currentIsValid) {
      setPricing((current) => ({ ...current, modo: 'plano', planoId: availablePlans[0].id }));
      touched.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availablePlans.length, session.cartCategoryId]);

  const openTimer = !session.fimPrevistoEm;
  const result = pricingResult(availablePlans, pricing);
  const base = openTimer ? Date.now() + offset : Math.max(Date.now() + offset, new Date(session.fimPrevistoEm).getTime());
  const predictedEnd = new Date(base + result.minutes * 60_000);

  const submit = async (event) => {
    event.preventDefault();
    if (openTimer) return setError('Timer livre só pode ser encerrado, não renovado.');
    if (!result.valid || result.minutes === 0) return setError('Escolha um plano com tempo maior que zero.');
    setLoading(true);
    setError('');
    try {
      const data = await api.post(`/sessions/${session.id}/renew`, pricingPayload(pricing, availablePlans));
      toast(`+${result.minutes} min para ${clientName(session.clienteNome)}. Novo total: ${brl(data.sessao.valorCentavos)}.`, {
        type: 'success',
        title: 'Tempo adicionado',
      });
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adicionar tempo"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="timer"
      dismissible={!loading}
      footer={
        <Button type="submit" form="form-renew-session" size="lg" loading={loading} icon="plus" block>
          {result.valid ? `Adicionar ${result.minutes} min · ${brl(result.cents)}` : 'Adicionar tempo'}
        </Button>
      }
    >
      <form id="form-renew-session" onSubmit={submit} className="stack">
        <InlineError>{error || plansError}</InlineError>
        <div className="session-preview session-preview--compact">
          <div>
            <span>Valor atual</span>
            <strong>{brl(session.valorCentavos)}</strong>
          </div>
          <div>
            <span>Termina às</span>
            <strong>{session.fimPrevistoEm ? formatTime(session.fimPrevistoEm) : 'Timer livre'}</strong>
          </div>
          <div>
            <span>Tempo total</span>
            <strong>{session.minutosContratados === 0 ? 'Livre' : `${session.minutosContratados} min`}</strong>
          </div>
        </div>
        <div>
          <span className="field__label">Adicionar</span>
          <PricingSelector
            plans={availablePlans}
            pricing={pricing}
            setPricing={(value) => {
              touched.current = true;
              setPricing(value);
            }}
            disabled={loading}
            loading={plansLoading}
          />
        </div>
        {!openTimer && result.valid && (
          <InfoNote icon="clock">
            Novo término previsto: <strong>{formatDateTime(predictedEnd)}</strong> · valor total{' '}
            <strong>{brl(session.valorCentavos + result.cents)}</strong>
          </InfoNote>
        )}
        {result.valid && session.pago && result.cents > 0 && (
          <InfoNote tone="warning" icon="cash">
            Este aluguel estava pago adiantado. O adicional de <strong>{brl(result.cents)}</strong>{' '}
            ficará pendente para receber no encerramento.
          </InfoNote>
        )}
      </form>
    </Modal>
  );
}

export function EndSessionModal({ open, onClose, session, offset = 0, onSuccess }) {
  const openTimer = !session.fimPrevistoEm;
  const [valorFinal, setValorFinal] = useState(Number(session.valorCentavos) || 0);
  const adiantado = Math.max(0, Number(session.valorAdiantadoCentavos) || 0);
  const effectiveTotal = openTimer ? Number(valorFinal) || 0 : Number(session.valorCentavos) || 0;
  const restante = Math.max(0, effectiveTotal - (openTimer ? 0 : adiantado));
  const jaPago = restante === 0;
  const [pago, setPago] = useState(!jaPago);
  const [forma, setForma] = useState(
    session.formaPagamento || session.formaAdiantado || 'pix',
  );
  const [destino, setDestino] = useState('disponivel');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();

  const now = Date.now() + offset;
  const elapsed = Math.max(0, Math.round((now - new Date(session.iniciadoEm).getTime()) / 1000));
  const remaining = openTimer ? null : new Date(session.fimPrevistoEm).getTime() - now;

  const submit = async () => {
    setError('');
    setLoading(true);
    try {
      const formaFinal = session.formaPagamento || session.formaAdiantado || 'pix';
      const receber = jaPago ? true : pago;
      const data = await api.post(`/sessions/${session.id}/end`, {
        pago: receber,
        forma_pagamento: receber ? (jaPago ? formaFinal : forma) : null,
        cart_destino: destino,
        valor_final_centavos: openTimer ? Number(valorFinal) || 0 : undefined,
      });
      let message;
      const destinationLabel = {
        disponivel: 'voltou para disponível',
        carregando: 'foi para carregamento',
        manutencao: 'foi para manutenção',
      }[destino];
      if (openTimer && jaPago) {
        message = 'Sessão de timer livre encerrada sem cobrança.';
      } else if (jaPago) {
        message = `Sessão encerrada. O pagamento de ${brl(session.valorPagoCentavos)} já havia sido recebido adiantado.`;
      } else if (pago) {
        message = `Restante de ${brl(restante)} recebido (${paymentLabel(forma)}). Total: ${brl(effectiveTotal)}.`;
      } else {
        message = `Sessão encerrada com ${brl(restante)} pendente.`;
      }
      message += ` Brinquedo ${destinationLabel}.`;
      toast(message, { type: 'success', title: 'Aluguel encerrado' });
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Encerrar aluguel"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="stop"
      dismissible={!loading}
      footer={
        <Button variant="success" size="lg" loading={loading} icon="check" onClick={submit} block>
          {jaPago
            ? `Encerrar · sem cobrança`
            : pago
              ? `Encerrar e receber · ${brl(restante)}`
              : `Encerrar · deixar ${brl(restante)} pendente`}
        </Button>
      }
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <div className="end-summary">
          <div>
            <span>Tempo real</span>
            <strong>{formatDuration(elapsed)}</strong>
          </div>
          <div>
            <span>Tempo contratado</span>
            <strong>{openTimer ? 'Livre' : `${session.minutosContratados} min`}</strong>
          </div>
          <div>
            <span>Valor total</span>
            <strong className="end-summary__value">{brl(effectiveTotal)}</strong>
          </div>
        </div>
        {openTimer && (
          <Field label="Valor a cobrar pelo tempo aberto" htmlFor="valor-final" hint="Digite o valor combinado. O tempo decorrido é mostrado acima.">
            <MoneyInput id="valor-final" valueCents={valorFinal} onChangeCents={(cents) => setValorFinal(cents || 0)} disabled={loading} />
          </Field>
        )}
        {!openTimer && remaining < 0 && (
          <InfoNote tone="warning" icon="alert">
            O tempo terminou há {formatDuration(Math.abs(remaining) / 1000)}. O valor cobrado é o
            contratado; ajuste manualmente no histórico, se necessário.
          </InfoNote>
        )}

        {jaPago && !openTimer ? (
          <InfoNote tone="success" icon="check">
            Já recebido adiantado: <strong>{brl(session.valorPagoCentavos)}</strong>
            {session.formaAdiantado ? ` em ${paymentLabel(session.formaAdiantado)}` : ''}. Não há
            nada a cobrar no encerramento.
          </InfoNote>
        ) : (
          <>
            {adiantado > 0 && (
              <InfoNote tone="success" icon="cash">
                Já recebido adiantado: <strong>{brl(adiantado)}</strong>. Restante a receber agora:{' '}
                <strong>{brl(restante)}</strong>.
              </InfoNote>
            )}
            <Toggle
              checked={pago}
              onChange={setPago}
              label={adiantado > 0 ? 'Receber o restante agora' : 'Pagamento recebido agora'}
              description={
                pago
                  ? adiantado > 0
                    ? `Será registrado o restante de ${brl(restante)}; o adiantado continua contando.`
                    : 'A sessão será encerrada como paga.'
                  : `O restante de ${brl(restante)} ficará pendente no caixa.`
              }
            />

            {pago && (
              <Field label="Forma de pagamento">
                <Segmented
                  options={PAYMENT_OPTIONS}
                  value={forma}
                  onChange={setForma}
                  ariaLabel="Forma de pagamento"
                />
              </Field>
            )}
            {!pago && (
              <InfoNote tone="warning" icon="alert">
                A sessão ficará com <strong>{brl(restante)} pendente</strong>. Você poderá marcar o
                pagamento no histórico depois.
              </InfoNote>
            )}
          </>
        )}

        <div className="destination-block">
          <span className="field__label">Destino do brinquedo</span>
          <p className="muted small">Escolha em 1 toque o que acontece com o equipamento.</p>
          <div className="destination-grid">
            <button type="button" className={`destination-btn ${destino === 'disponivel' ? 'is-selected' : ''}`} onClick={() => setDestino('disponivel')} disabled={loading}>
              <Icon name="check" size={22} />
              <strong>Voltar para Disponível</strong>
              <small>Pronto para alugar</small>
            </button>
            <button type="button" className={`destination-btn ${destino === 'carregando' ? 'is-selected' : ''}`} onClick={() => setDestino('carregando')} disabled={loading}>
              <Icon name="refresh" size={22} />
              <strong>Enviar para Carregamento</strong>
              <small>Check-in na carga</small>
            </button>
            <button type="button" className={`destination-btn ${destino === 'manutencao' ? 'is-selected' : ''}`} onClick={() => setDestino('manutencao')} disabled={loading}>
              <Icon name="settings" size={22} />
              <strong>Enviar para Manutenção</strong>
              <small>Precisa de cuidado</small>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function PaymentModal({ open, onClose, session, canUnpay, onSuccess }) {
  const total = Math.max(0, Number(session.valorCentavos) || 0);
  const adiantado = Math.max(0, Number(session.valorAdiantadoCentavos) || 0);
  const restante = Math.max(0, total - adiantado);
  const semParcelaFinal = adiantado > 0 && adiantado >= total;
  const [pago, setPago] = useState(true);
  const [forma, setForma] = useState(session.formaPagamento || session.formaAdiantado || 'pix');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();

  const submit = async () => {
    setError('');
    if (!pago && !canUnpay) return setError('Apenas administradores podem desmarcar pagamentos.');
    setLoading(true);
    try {
      const data = await api.post(`/sessions/${session.id}/payment`, {
        pago,
        forma_pagamento: pago ? forma : null,
      });
      let message = 'Pagamento atualizado.';
      if (!pago) {
        message = adiantado > 0
          ? `Parcela final desmarcada. O adiantado de ${brl(adiantado)} continua registrado.`
          : 'Pagamento desmarcado.';
      } else if (!session.pago && restante > 0) {
        message = `Restante de ${brl(restante)} registrado (${paymentLabel(forma)}).`;
      }
      toast(message, { type: 'success' });
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pagamento"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="cash"
      dismissible={!loading}
      footer={
        semParcelaFinal ? (
          <Button variant="ghost" onClick={onClose} block>
            Fechar
          </Button>
        ) : (
          <Button size="lg" loading={loading} icon="check" onClick={submit} block>
            Confirmar
          </Button>
        )
      }
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <div className="end-summary">
          <div>
            <span>Total</span>
            <strong>{brl(total)}</strong>
          </div>
          <div>
            <span>Adiantado</span>
            <strong>{brl(adiantado)}</strong>
          </div>
          <div>
            <span>{session.pago ? 'Situação' : 'Restante'}</span>
            <strong>{session.pago ? 'Quitado' : brl(restante)}</strong>
          </div>
        </div>
        {semParcelaFinal ? (
          <InfoNote tone="success" icon="check">
            Tudo foi pago adiantado
            {session.formaAdiantado ? ` em ${paymentLabel(session.formaAdiantado)}` : ''}. Não há
            parcela final para alterar.
          </InfoNote>
        ) : (
          <>
            <Toggle
              checked={pago}
              onChange={setPago}
              label="Pagamento quitado"
              description={
                !session.pago && adiantado > 0
                  ? `Registre o restante de ${brl(restante)}. O adiantado já está no caixa.`
                  : session.pago
                    ? 'Atualmente quitado. Desmarque para corrigir a parcela final.'
                    : 'Atualmente pendente.'
              }
              disabled={!canUnpay}
            />
            {pago && (
              <Field label="Forma de pagamento">
                <Segmented
                  options={PAYMENT_OPTIONS}
                  value={forma}
                  onChange={setForma}
                  ariaLabel="Forma de pagamento"
                />
              </Field>
            )}
          </>
        )}
        {session.pagoEm && !semParcelaFinal && (
          <p className="muted small">Parcela final registrada em {formatDateTime(session.pagoEm)}</p>
        )}
      </div>
    </Modal>
  );
}

export function ValueModal({ open, onClose, session, onSuccess }) {
  const [cents, setCents] = useState(session.valorCentavos);
  const [motivo, setMotivo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();

  const submit = async () => {
    if (cents === null || cents < 0) return setError('Informe um valor válido.');
    setLoading(true);
    setError('');
    try {
      const data = await api.patch(`/sessions/${session.id}/value`, {
        valor_centavos: cents,
        motivo: motivo.trim() || undefined,
      });
      toast(`Valor atualizado para ${brl(data.sessao.valorCentavos)}.`, { type: 'success' });
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Editar valor"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="edit"
      dismissible={!loading}
      footer={
        <Button loading={loading} icon="check" onClick={submit} block>
          Salvar valor
        </Button>
      }
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <div className="value-edit">
          <span className="muted">Valor atual</span>
          <strong>{brl(session.valorCentavos)}</strong>
        </div>
        <Field label="Novo valor" htmlFor="novo-valor" required>
          <MoneyInput id="novo-valor" valueCents={cents} onChangeCents={setCents} />
        </Field>
        <Field label="Motivo da alteração" htmlFor="motivo-valor" hint="Fica registrado na auditoria.">
          <Input
            id="motivo-valor"
            value={motivo}
            onChange={(event) => setMotivo(event.target.value)}
            maxLength={200}
            placeholder="Ex.: desconto combinado"
          />
        </Field>
      </div>
    </Modal>
  );
}

const CANCEL_REASONS = ['Desistência', 'Erro de operação', 'Troca de brinquedo'];

export function CancelSessionModal({ open, onClose, session, onSuccess }) {
  const [motivo, setMotivo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();

  const submit = async () => {
    if (motivo.trim().length < 3) return setError('Informe o motivo do cancelamento.');
    setLoading(true);
    setError('');
    try {
      await api.post(`/sessions/${session.id}/cancel`, { motivo: motivo.trim() });
      toast('Sessão cancelada sem cobrança e mantida no histórico.', {
        type: 'success',
        title: 'Aluguel cancelado',
      });
      onSuccess?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cancelar sessão"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="alert"
      dismissible={!loading}
      footer={
        <Button variant="danger" loading={loading} icon="close" onClick={submit} block>
          Cancelar sem cobrar
        </Button>
      }
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <InfoNote tone="warning" icon="alert">
          A sessão é encerrada agora com status <strong>cancelada</strong> e valor{' '}
          <strong>zerado</strong>. Nenhuma cobrança entra no caixa. O motivo fica na auditoria.
        </InfoNote>
        <div className="quick-reasons" aria-label="Motivos rápidos">
          {CANCEL_REASONS.map((reason) => (
            <button
              key={reason}
              type="button"
              className={`filter-chip ${motivo === reason ? 'is-active' : ''}`}
              onClick={() => setMotivo(reason)}
            >
              {reason}
            </button>
          ))}
        </div>
        <Field label="Motivo" htmlFor="motivo-cancel" required>
          <Textarea
            id="motivo-cancel"
            value={motivo}
            onChange={(event) => setMotivo(event.target.value)}
            placeholder="Ex.: cliente desistiu antes de começar"
            maxLength={300}
          />
        </Field>
      </div>
    </Modal>
  );
}


export function TransferSessionModal({ open, onClose, session, onSuccess }) {
  const [carts, setCarts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [targetId, setTargetId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setLoading(true);
    setError('');
    setTargetId('');
    setQuery('');
    setMotivo('');
    api
      .get('/carts')
      .then((data) => {
        if (alive) setCarts(data.items || []);
      })
      .catch((err) => {
        if (alive) setError(err.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const destinations = useMemo(() => {
    const term = normalizeSearch(query.trim());
    return carts.filter((cart) => {
      if (Number(cart.id) === Number(session.cartId)) return false;
      const capacity = Math.max(1, Number(cart.capacidadeMaxima) || 1);
      const occupancy = Number(cart.ocupacaoAtual) || 0;
      if (cart.status === 'carregando' || cart.status === 'manutencao') return false;
      if (occupancy >= capacity) return false;
      if (!term) return true;
      return normalizeSearch(
        [cart.codigo, cart.descricao, cart.category?.nome].filter(Boolean).join(' '),
      ).includes(term);
    });
  }, [carts, query, session.cartId]);

  const submit = async () => {
    if (!targetId) return setError('Escolha o brinquedo de destino.');
    setSubmitting(true);
    setError('');
    try {
      const data = await api.post(`/sessions/${session.id}/transfer`, {
        cart_id: Number(targetId),
        motivo: motivo.trim() || undefined,
      });
      const target = carts.find((cart) => Number(cart.id) === Number(targetId));
      toast(
        `Sessão transferida de ${session.cartCodigo} para ${target?.codigo || 'o novo brinquedo'} sem resetar o timer.`,
        { type: 'success', title: 'Transferência concluída' },
      );
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Transferir de brinquedo"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="arrowRight"
      dismissible={!submitting}
      footer={
        <Button
          size="lg"
          loading={submitting}
          icon="arrowRight"
          onClick={submit}
          disabled={!targetId}
          block
        >
          Transferir e manter timer
        </Button>
      }
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <InfoNote icon="timer">
          O <strong>timer continua correndo</strong>: a sessão, o horário de início e o término
          previsto não mudam. Apenas o brinquedo associado é atualizado.
        </InfoNote>
        <div className="session-preview session-preview--compact">
          <div>
            <span>Brinquedo atual</span>
            <strong>{session.cartCodigo}</strong>
          </div>
          <div>
            <span>Cliente</span>
            <strong>{clientName(session.clienteNome)}</strong>
          </div>
          <div>
            <span>Término previsto</span>
            <strong>{session.fimPrevistoEm ? formatTime(session.fimPrevistoEm) : 'Timer livre'}</strong>
          </div>
        </div>

        <Field label="Buscar destino" htmlFor="transfer-search">
          <Input
            id="transfer-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Código, descrição ou categoria…"
            maxLength={60}
            disabled={submitting}
          />
        </Field>

        <div>
          <span className="field__label">Brinquedo de destino</span>
          {loading ? (
            <div className="center-pad">
              <Spinner size={24} />
            </div>
          ) : destinations.length === 0 ? (
            <EmptyState
              compact
              icon="cart"
              title="Nenhum destino livre"
              text="Libere um brinquedo ou encerre uma sessão para transferir."
            />
          ) : (
            <div className="transfer-target-list">
              {destinations.map((cart) => {
                const capacity = Math.max(1, Number(cart.capacidadeMaxima) || 1);
                const occupancy = Number(cart.ocupacaoAtual) || 0;
                const selected = Number(targetId) === Number(cart.id);
                return (
                  <button
                    key={cart.id}
                    type="button"
                    className={`transfer-target ${selected ? 'is-selected' : ''}`}
                    onClick={() => setTargetId(String(cart.id))}
                    disabled={submitting}
                    aria-pressed={selected}
                  >
                    <span
                      className="transfer-target__dot"
                      style={{ background: cart.category?.cor || 'var(--orange)' }}
                    />
                    <span className="transfer-target__text">
                      <strong>{cart.codigo}</strong>
                      <small>
                        {cart.category?.icone} {cart.category?.nome || 'Sem categoria'}
                        {cart.descricao ? ` · ${cart.descricao}` : ''}
                      </small>
                    </span>
                    <span className="transfer-target__slots">
                      {occupancy}/{capacity}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <Field
          label="Motivo (opcional)"
          htmlFor="transfer-motivo"
          hint="Ex.: brinquedo A apresentou falha, criança quis trocar."
        >
          <Input
            id="transfer-motivo"
            value={motivo}
            onChange={(event) => setMotivo(event.target.value)}
            maxLength={200}
            disabled={submitting}
          />
        </Field>
      </div>
    </Modal>
  );
}

function eventDescription(event) {
  const payload = event.payload || {};
  switch (event.tipo) {
    case 'inicio':
      return `${payload.plano || 'Plano'} · ${payload.minutos || '—'} min · ${brl(payload.valorCentavos || 0)}`;
    case 'renovacao':
      return `+${payload.minutosAdicionados} min · +${brl(payload.valorAdicionadoCentavos || 0)}`;
    case 'transferencia':
      return `${payload.deCartCodigo || 'Brinquedo'} → ${payload.paraCartCodigo || 'Brinquedo'}${
        payload.motivo ? ` · ${payload.motivo}` : ''
      }`;
    case 'encerramento':
      return `${formatDuration(payload.duracaoSegundos || 0)} · ${payload.pago ? 'pago' : 'pendente'}`;
    case 'pagamento':
      return `${payload.pago === false ? 'Desmarcado' : `${brl(payload.valorCentavos || 0)} · ${paymentLabel(payload.formaPagamento)}`}`;
    case 'cancelamento':
      return `${payload.motivo || 'Sessão cancelada'} · sem cobrança`;
    case 'edicao_valor':
      return `${brl(payload.valorAnteriorCentavos || 0)} → ${brl(payload.valorNovoCentavos || 0)}`;
    case 'edicao_cliente':
      return `${clientName(payload.clienteAnterior)} → ${clientName(payload.clienteNovo)}`;
    case 'exclusao':
      return payload.motivo || 'Excluída do histórico';
    default:
      return '';
  }
}

const EVENT_LABEL = {
  inicio: 'Início',
  renovacao: 'Renovação',
  transferencia: 'Transferência',
  encerramento: 'Encerramento',
  pagamento: 'Pagamento',
  cancelamento: 'Cancelamento',
  edicao_valor: 'Valor editado',
  edicao_cliente: 'Cliente editado',
  exclusao: 'Exclusão',
};

function valorPendenteCentavos(session) {
  return Math.max(
    0,
    Number(session.valorPendenteCentavos ?? 0) ||
      Math.max(
        0,
        Number(session.valorCentavos || 0) - Number(session.valorAdiantadoCentavos || 0),
      ),
  );
}

export function SessionDetailsModal({ open, onClose, sessionId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!open || !sessionId) return undefined;
    let alive = true;
    setLoading(true);
    api
      .get(`/sessions/${sessionId}`)
      .then((res) => {
        if (alive) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => alive && setError(err.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, sessionId]);

  const session = data?.item;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Detalhes da sessão"
      subtitle={session ? `${session.cartCodigo} · ${clientName(session.clienteNome)}` : 'Carregando…'}
      icon="receipt"
      size="md"
    >
      {loading ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : error ? (
        <InlineError>{error}</InlineError>
      ) : session ? (
        <div className="stack">
          <div className="details-grid">
            <div>
              <span>Status</span>
              <strong>{session.status === 'em_andamento' ? 'Em andamento' : session.status === 'encerrada' ? 'Encerrada' : 'Cancelada'}</strong>
            </div>
            <div>
              <span>Plano inicial</span>
              <strong>{session.planoNome}</strong>
            </div>
            <div>
              <span>Tempo contratado</span>
              <strong>{session.minutosContratados === 0 ? 'Livre' : `${session.minutosContratados} min`}</strong>
            </div>
            <div>
              <span>Início</span>
              <strong>{formatDateTime(session.iniciadoEm)}</strong>
            </div>
            <div>
              <span>Término previsto</span>
              <strong>{session.fimPrevistoEm ? formatDateTime(session.fimPrevistoEm) : 'Timer livre'}</strong>
            </div>
            <div>
              <span>Encerrada em</span>
              <strong>{formatDateTime(session.encerradoEm)}</strong>
            </div>
            <div>
              <span>Duração real</span>
              <strong>{session.duracaoSegundos ? formatDuration(session.duracaoSegundos) : '—'}</strong>
            </div>
            <div>
              <span>Valor</span>
              <strong>{brl(session.valorCentavos)}</strong>
            </div>
            <div>
              <span>Pagamento</span>
              <strong>
                {session.status === 'cancelada'
                  ? 'Cancelado'
                  : session.pago
                    ? session.valorAdiantadoCentavos >= session.valorCentavos
                      ? 'Quitado · adiantado'
                      : 'Quitado'
                    : session.valorAdiantadoCentavos > 0
                      ? `Parcial · falta ${brl(valorPendenteCentavos(session))}`
                      : 'Pendente'}
              </strong>
            </div>
            {session.valorAdiantadoCentavos > 0 && (
              <>
                <div>
                  <span>Adiantado</span>
                  <strong>
                    {brl(session.valorAdiantadoCentavos)}
                    {session.formaAdiantado ? ` · ${paymentLabel(session.formaAdiantado)}` : ''}
                  </strong>
                </div>
                <div>
                  <span>Adiantado em</span>
                  <strong>{formatDateTime(session.adiantadoEm)}</strong>
                </div>
                {!session.pago && (
                  <div>
                    <span>Restante</span>
                    <strong>{brl(valorPendenteCentavos(session))}</strong>
                  </div>
                )}
              </>
            )}
            <div>
              <span>Operador</span>
              <strong>{session.operadorNome || '—'}</strong>
            </div>
            <div>
              <span>Observação</span>
              <strong>{session.observacao || '—'}</strong>
            </div>
          </div>
          {session.motivoCancelamento && (
            <InfoNote tone="danger" icon="alert">
              Motivo do cancelamento: <strong>{session.motivoCancelamento}</strong>
            </InfoNote>
          )}
          <div>
            <h3 className="section-title">Auditoria</h3>
            <ol className="timeline">
              {(data.eventos || []).map((event) => (
                <li key={event.id} className="timeline__item">
                  <span className="timeline__dot" />
                  <div className="timeline__content">
                    <div className="timeline__head">
                      <strong>{EVENT_LABEL[event.tipo] || event.tipo}</strong>
                      <span>{formatDateTime(event.criadoEm)}</span>
                    </div>
                    <p>
                      {eventDescription(event)}
                      {event.usuarioNome ? ` · por ${event.usuarioNome}` : ''}
                    </p>
                  </div>
                </li>
              ))}
              {!data.eventos?.length && <p className="muted">Nenhum evento registrado.</p>}
            </ol>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export { PAYMENT_OPTIONS };

export function PayActiveModal({ open, onClose, session, onSuccess }) {
  const restante = Math.max(0, Number(session.valorPendenteCentavos) || 0);
  const [forma, setForma] = useState(session.formaPagamento || session.formaAdiantado || 'pix');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();

  const submit = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.post(`/sessions/${session.id}/pay-active`, { forma_pagamento: forma });
      toast(`Recebido ${brl(restante)}. A sessão continua rodando.`, {
        type: 'success',
        title: 'Pagamento registrado',
      });
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registrar pagamento"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="cash"
      dismissible={!loading}
      footer={
        <Button size="lg" loading={loading} icon="check" onClick={submit} block>
          Receber {brl(restante)} agora
        </Button>
      }
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <div className="end-summary">
          <div><span>Total</span><strong>{brl(session.valorCentavos)}</strong></div>
          <div><span>Já recebido</span><strong>{brl(session.valorPagoCentavos)}</strong></div>
          <div><span>Restante</span><strong>{brl(restante)}</strong></div>
        </div>
        <Field label="Forma de pagamento">
          <Segmented
            options={PAYMENT_OPTIONS}
            value={forma}
            onChange={setForma}
            ariaLabel="Forma de pagamento"
          />
        </Field>
        <InfoNote icon="info">
          O valor entra no caixa agora. Se o aluguel for renovado, o novo adicional continua pendente.
        </InfoNote>
      </div>
    </Modal>
  );
}

export function EditClientModal({ open, onClose, session, onSuccess }) {
  const [cliente, setCliente] = useState(session?.clienteNome || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    if (open) setCliente(session?.clienteNome || '');
  }, [open, session?.clienteNome, session?.id]);

  const submit = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.patch(`/sessions/${session.id}/client`, {
        cliente_nome: cliente.trim() || null,
      });
      toast('Nome do cliente atualizado.', { type: 'success' });
      onSuccess?.(data.sessao);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Editar nome do cliente"
      subtitle={`${session.cartCodigo} · ${clientName(session.clienteNome)}`}
      icon="user"
      dismissible={!loading}
      footer={
        <Button size="lg" loading={loading} icon="check" onClick={submit} block>
          Salvar nome
        </Button>
      }
    >
      <div className="stack">
        <InlineError>{error}</InlineError>
        <Field label="Nome do cliente" htmlFor="edit-client" hint="Deixe em branco para ficar como não informado.">
          <Input
            id="edit-client"
            value={cliente}
            onChange={(event) => setCliente(event.target.value)}
            maxLength={80}
            autoFocus
            disabled={loading}
          />
        </Field>
        <InfoNote icon="history">A alteração fica registrada no histórico da sessão.</InfoNote>
      </div>
    </Modal>
  );
}
