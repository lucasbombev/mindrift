import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useNow } from '../hooks/useServerClock.js';
import { brl, clientName, formatCountdown, formatElapsed, formatTime, paymentLabel, statusLabel } from '../lib/format.js';
import { Badge, Button, Field, InlineError, InfoNote, Input, Spinner } from '../components/ui.jsx';
import { Icon } from '../components/Icons.jsx';
import {
  EditClientModal,
  EndSessionModal,
  PayActiveModal,
  RenewSessionModal,
  StartSessionModal,
} from '../components/sessionModals.jsx';

function ScanResult({ token, onScanAnother }) {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [observacao, setObservacao] = useState('');
  const [checkinLoading, setCheckinLoading] = useState(false);
  const [serverOffset, setServerOffset] = useState(0);
  const localNow = useNow(1000);
  const now = localNow + serverOffset;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await api.get(`/scan/${encodeURIComponent(token)}`);
      setData(next);
      if (next.serverNow) setServerOffset(new Date(next.serverNow).getTime() - Date.now());
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const checkin = async () => {
    setCheckinLoading(true);
    try {
      await api.post(`/carts/${data.cart.id}/checkin`, { observacao: observacao.trim() || undefined });
      toast('Check-in concluído. Brinquedo disponível.', { type: 'success' });
      setObservacao('');
      await load();
    } catch (err) {
      toast(err.message, { type: 'error' });
    } finally {
      setCheckinLoading(false);
    }
  };

  if (loading && !data) return <div className="center-pad"><Spinner size={30} /></div>;

  if (error) {
    return (
      <div className="container">
        <div className="error-panel">
          <span className="error-panel__icon"><Icon name="qr" size={30} /></span>
          <h1>QR não reconhecido neste negócio</h1>
          <p>{error}</p>
          <div className="scan-result__actions">
            <Button icon="scan" onClick={onScanAnother}>Abrir Alugar</Button>
            <Button variant="secondary" icon="home" onClick={() => window.location.assign('/')}>Voltar ao início</Button>
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;
  const { cart, activeSession } = data;
  const activeSessions = data.sessoesAtivas || (activeSession ? [activeSession] : []);
  const capacity = Number(cart.capacidadeMaxima) || 1;
  const collective = capacity > 1;
  const occupancy = Number(cart.ocupacaoAtual ?? activeSessions.length) || 0;
  const openTimer = Boolean(activeSession && !activeSession.fimPrevistoEm);
  const remaining = activeSession && !openTimer
    ? new Date(activeSession.fimPrevistoEm).getTime() - now
    : null;
  const elapsed = activeSession ? Math.max(0, now - new Date(activeSession.iniciadoEm).getTime()) : 0;
  const countdown = activeSession
    ? openTimer
      ? { text: formatElapsed(elapsed), expired: false }
      : formatCountdown(remaining)
    : null;
  const pending = Number(activeSession?.valorPendenteCentavos) || 0;

  return (
    <div className="container scan-result">
      <div className="scan-result__top">
        <button type="button" className="back-link" onClick={onScanAnother}>
          <Icon name="chevronLeft" size={18} /> Voltar para Alugar
        </button>
        <span className="scan-result__tenant">{data.tenant?.nome}</span>
      </div>

      <div className="scan-cart-head" style={{ '--category-color': cart.category?.cor }}>
        <div className="scan-cart-head__icon">{cart.category?.icone || '🏁'}</div>
        <div className="scan-cart-head__body">
          <span className="eyebrow">{cart.category?.nome || 'Equipamento'}</span>
          <h1>{cart.codigo}</h1>
          <div className="scan-cart-head__badges">
            <Badge tone={cart.status === 'disponivel' ? 'green' : cart.status === 'em_uso' ? 'blue' : cart.status === 'carregando' ? 'amber' : 'red'}>
              {statusLabel(cart.status)}
            </Badge>
            {cart.observacao && <span className="muted small">{cart.observacao}</span>}
          </div>
        </div>
      </div>

      {cart.status === 'disponivel' && !activeSession && !collective && (
        <section className="scan-action-card">
          <div className="scan-action-card__head">
            <span className="scan-action-card__icon is-ready"><Icon name="play" size={28} /></span>
            <div>
              <h2>Pronto para alugar</h2>
              <p>Check-out: inicie o timer agora. O brinquedo passa para “em uso”.</p>
            </div>
          </div>
          <Button size="lg" icon="play" block onClick={() => setModal({ type: 'start' })}>
            Iniciar aluguel agora
          </Button>
        </section>
      )}

      {collective && ['disponivel', 'em_uso', 'lotado'].includes(cart.status) && (
        <section className="scan-action-card">
          <div className="scan-action-card__head">
            <span className="scan-action-card__icon is-ready"><Icon name="cart" size={28} /></span>
            <div>
              <h2>{cart.codigo} · {occupancy}/{capacity} ocupados</h2>
              <p>Cada criança tem timer, plano e encerramento individual.</p>
            </div>
          </div>
          {activeSessions.length > 0 && (
            <div className="scan-session-list">
              {activeSessions.map((item) => (
                <div key={item.id} className="scan-session-list__item">
                  <strong>{clientName(item.clienteNome)}</strong>
                  <span>
                    {item.fimPrevistoEm
                      ? `${formatCountdown(new Date(item.fimPrevistoEm).getTime() - now).text} restantes`
                      : `${formatElapsed(now - new Date(item.iniciadoEm).getTime())} decorrido`}
                  </span>
                </div>
              ))}
            </div>
          )}
          {occupancy >= capacity ? (
            <InfoNote tone="warning" icon="lock">Equipamento lotado. Aguarde uma saída.</InfoNote>
          ) : (
            <Button size="lg" icon="plus" block onClick={() => setModal({ type: 'start' })}>
              Adicionar Criança
            </Button>
          )}
          <Button variant="secondary" icon="timer" block onClick={() => window.location.assign('/em-uso')}>
            Gerenciar em “Em uso”
          </Button>
        </section>
      )}

      {activeSession && !collective && (
        <section className="scan-action-card">
          <div className="scan-session-head">
            <div>
              <span className="eyebrow">Sessão ativa</span>
              <h2>{clientName(activeSession.clienteNome)}</h2>
              <p>{activeSession.planoNome} · {openTimer ? 'Timer livre' : `${activeSession.minutosContratados} min`} · {brl(activeSession.valorCentavos)}</p>
            </div>
            <div className={`scan-timer ${countdown?.expired ? 'is-expired' : ''}`}>
              <strong>{countdown?.text}</strong>
              <span>{openTimer ? 'decorrido' : countdown?.expired ? 'excedido' : 'restantes'}</span>
            </div>
          </div>
          <div className="scan-session-meta">
            <span><Icon name="clock" size={15} /> Início {formatTime(activeSession.iniciadoEm)}</span>
            <span><Icon name="timer" size={15} /> {openTimer ? 'Sem fim previsto' : `Fim ${formatTime(activeSession.fimPrevistoEm)}`}</span>
            <span><Icon name="cash" size={15} /> {activeSession.pago ? `Pago${activeSession.formaPagamento ? ` · ${paymentLabel(activeSession.formaPagamento)}` : ''}` : pending > 0 ? `Falta ${brl(pending)}` : 'Pago'}</span>
          </div>
          <div className="scan-session-actions">
            {!openTimer && <Button variant="secondary" icon="plus" onClick={() => setModal({ type: 'renew' })}>Renovar</Button>}
            <Button variant="success" icon="stop" onClick={() => setModal({ type: 'end' })}>Encerrar</Button>
            {pending > 0 && (
              <Button variant="ghost" icon="cash" onClick={() => setModal({ type: 'pay' })}>Registrar pagamento</Button>
            )}
            <Button variant="ghost" icon="edit" onClick={() => setModal({ type: 'client' })}>Editar cliente</Button>
          </div>
        </section>
      )}

      {cart.status === 'carregando' && !activeSession && (
        <section className="scan-action-card">
          <div className="scan-action-card__head">
            <span className="scan-action-card__icon is-charging"><Icon name="refresh" size={28} /></span>
            <div>
              <h2>Na carga</h2>
              <p>Check-in: marque quando o equipamento estiver pronto para voltar a funcionar.</p>
            </div>
          </div>
          <Button size="lg" icon="check" block loading={checkinLoading} onClick={checkin}>
            Marcar como Disponível
          </Button>
        </section>
      )}

      {cart.status === 'manutencao' && !activeSession && (
        <section className="scan-action-card">
          <div className="scan-action-card__head">
            <span className="scan-action-card__icon is-maintenance"><Icon name="settings" size={28} /></span>
            <div>
              <h2>Em manutenção</h2>
              <p>Este equipamento não pode ser alugado até ser liberado.</p>
            </div>
          </div>
          <Field label="Observação do check-in" htmlFor="scan-obs" hint="Ex.: troca de bateria concluída.">
            <Input id="scan-obs" value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={300} disabled={!isAdmin || checkinLoading} placeholder={isAdmin ? 'Opcional' : 'Apenas administradores liberam'} />
          </Field>
          {isAdmin ? (
            <Button size="lg" icon="check" block loading={checkinLoading} onClick={checkin}>
              Liberar e marcar como Disponível
            </Button>
          ) : (
            <InfoNote tone="warning" icon="lock">
              Peça a um administrador para liberar este brinquedo da manutenção.
            </InfoNote>
          )}
        </section>
      )}

      {cart.status === 'em_uso' && !activeSession && !collective && (
        <InfoNote tone="warning" icon="alert">
          O brinquedo está marcado como em uso, mas não há sessão ativa. Peça ao administrador para
          ajustar o status.
        </InfoNote>
      )}

      {modal?.type === 'start' && (
        <StartSessionModal
          open
          onClose={() => setModal(null)}
          carts={[cart]}
          preselectedCart={cart}
          lockCart
          onSuccess={() => { setModal(null); load(); }}
        />
      )}
      {modal?.type === 'renew' && activeSession && (
        <RenewSessionModal
          open
          onClose={() => setModal(null)}
          session={activeSession}
          offset={serverOffset}
          onSuccess={() => { setModal(null); load(); }}
        />
      )}
      {modal?.type === 'end' && activeSession && (
        <EndSessionModal
          open
          onClose={() => setModal(null)}
          session={activeSession}
          offset={serverOffset}
          onSuccess={() => { setModal(null); load(); }}
        />
      )}
      {modal?.type === 'pay' && activeSession && (
        <PayActiveModal
          open
          onClose={() => setModal(null)}
          session={activeSession}
          onSuccess={() => { setModal(null); load(); }}
        />
      )}
      {modal?.type === 'client' && activeSession && (
        <EditClientModal
          open
          onClose={() => setModal(null)}
          session={activeSession}
          onSuccess={() => { setModal(null); load(); }}
        />
      )}
    </div>
  );
}

export function ScanPage() {
  const { qrToken } = useParams();
  const navigate = useNavigate();
  if (!qrToken) return <Navigate to="/" replace />;
  return <ScanResult token={qrToken} onScanAnother={() => navigate('/')} />;
}
