import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { statusLabel } from '../lib/format.js';
import { useToast } from '../context/ToastContext.jsx';
import { Button, EmptyState, Input, PageHeader, Spinner } from '../components/ui.jsx';
import { Icon } from '../components/Icons.jsx';
import { SafeImage } from '../components/SafeImage.jsx';
import { QrScannerModal } from '../components/QrScannerModal.jsx';
import { StartSessionModal } from '../components/sessionModals.jsx';

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function isStartable(cart) {
  if (cart.status === 'disponivel') return true;
  const capacity = Number(cart.capacidadeMaxima) || 1;
  const occupancy = Number(cart.ocupacaoAtual) || 0;
  return capacity > 1 && cart.status === 'em_uso' && occupancy < capacity;
}

function RentalCartCard({ cart, onChoose }) {
  const capacity = Number(cart.capacidadeMaxima) || 1;
  const occupancy = Number(cart.ocupacaoAtual) || 0;
  return (
    <button type="button" className="rental-option" onClick={() => onChoose(cart)}>
      <span className="rental-option__media">
        {cart.fotoUrl ? (
          <SafeImage
            src={cart.fotoUrl}
            alt={`Brinquedo ${cart.codigo}`}
            loading="lazy"
            fallback={
              <span className="rental-option__placeholder" aria-hidden="true">
                <Icon name="cart" size={38} />
              </span>
            }
          />
        ) : (
          <span className="rental-option__placeholder" aria-hidden="true">
            <Icon name="cart" size={38} />
          </span>
        )}
        <span className="rental-option__code">{cart.codigo}</span>
      </span>
      <span className="rental-option__body">
        <strong>{cart.descricao || cart.codigo}</strong>
        <span className="rental-option__meta">
          <span aria-hidden="true">{cart.category?.icone || '🏁'}</span>
          {cart.category?.nome || 'Sem categoria'}
          {capacity > 1 ? ` · ${occupancy}/${capacity} vagas` : ''}
        </span>
        <span className={`rental-option__status rental-option__status--${cart.status}`}>
          {capacity > 1 && cart.status === 'em_uso'
            ? `${statusLabel(cart.status)} · ainda cabe`
            : statusLabel(cart.status)}
        </span>
      </span>
    </button>
  );
}

export function NewRentalPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [view, setView] = useState('home');
  const [carts, setCarts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedCart, setSelectedCart] = useState(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cartData, categoryData] = await Promise.all([
        api.get('/carts'),
        api.get('/categories'),
      ]);
      setCarts(cartData.items || []);
      setCategories(categoryData.items || []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const startableCarts = useMemo(() => carts.filter(isStartable), [carts]);

  const filteredCarts = useMemo(() => {
    const term = normalizeText(query.trim());
    return startableCarts.filter((cart) => {
      if (categoryFilter !== 'all' && String(cart.categoryId) !== categoryFilter) return false;
      if (!term) return true;
      return [cart.codigo, cart.descricao, cart.category?.nome]
        .map(normalizeText)
        .some((value) => value.includes(term));
    });
  }, [startableCarts, query, categoryFilter]);

  const openList = () => {
    setView('list');
    setQuery('');
    setCategoryFilter('all');
  };

  const handleScannedToken = async (token) => {
    try {
      const data = await api.get(`/scan/${encodeURIComponent(token)}`);
      const cart = data.cart;
      setScannerOpen(false);
      if (!cart) {
        toast('QR não encontrado para este negócio.', { type: 'error' });
        return;
      }
      if (!isStartable(cart)) {
        setView('list');
        toast(
          `${cart.codigo} não está disponível para um novo aluguel. Use "Em uso" para renovar, transferir ou encerrar.`,
          { type: 'warning', title: 'Brinquedo indisponível' },
        );
        return;
      }

      setCarts((current) => {
        const exists = current.some((item) => item.id === cart.id);
        if (!exists) return [cart, ...current];
        return current.map((item) => (item.id === cart.id ? { ...item, ...cart } : item));
      });
      setQuery('');
      setCategoryFilter('all');
      setView('list');
      setSelectedCart(cart);
    } catch (err) {
      toast(err.message, { type: 'error', title: 'Não foi possível ler o QR' });
    }
  };

  const handleStarted = () => {
    setSelectedCart(null);
    navigate('/em-uso');
  };

  return (
    <div className="container rental-page">
      <PageHeader
        title={view === 'home' ? 'Novo aluguel' : 'Escolher brinquedo'}
        eyebrow="Operação"
        subtitle={
          view === 'home'
            ? 'Escaneie o QR ou busque na lista. Só aparecem brinquedos prontos para alugar.'
            : 'Busque pelo código, nome ou descrição. Só aparecem brinquedos prontos para alugar.'
        }
        actions={
          view === 'list' ? (
            <Button variant="ghost" icon="chevronLeft" onClick={() => setView('home')}>
              Voltar
            </Button>
          ) : null
        }
      />

      {view === 'home' ? (
        <section className="rental-scan-card">
          <span className="rental-scan-card__badge">
            <Icon name="qr" size={18} />
            Aluguel rápido
          </span>
          <span className="rental-scan-card__icon" aria-hidden="true">
            <Icon name="scan" size={54} />
          </span>
          <h2>Para iniciar um aluguel rapidamente, use o botão Escanear</h2>
          <p>
            Aponte a câmera para o QR colado no brinquedo. O aluguel já abre no
            equipamento certo, sem procurar em uma lista enorme.
          </p>
          <div className="rental-scan-card__actions">
            <Button size="lg" icon="camera" block onClick={() => setScannerOpen(true)}>
              Escanear QR Code
            </Button>
            <Button size="lg" icon="search" block onClick={openList}>
              Ver lista de brinquedos
            </Button>
          </div>
        </section>
      ) : (
        <div className="rental-picker">
          <div className="rental-search">
            <div className="rental-search__field">
              <Icon name="search" size={19} />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por código ou descrição…"
                aria-label="Buscar brinquedo"
                maxLength={60}
                autoFocus={!selectedCart}
                inputMode="search"
              />
              {query && (
                <button
                  type="button"
                  className="rental-search__clear"
                  aria-label="Limpar busca"
                  onClick={() => setQuery('')}
                >
                  <Icon name="close" size={17} />
                </button>
              )}
            </div>
            <Button variant="secondary" icon="camera" onClick={() => setScannerOpen(true)}>
              Escanear
            </Button>
          </div>

          {categories.length > 0 && (
            <div className="category-filter" aria-label="Filtrar por categoria">
              <button
                type="button"
                className={`filter-chip ${categoryFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setCategoryFilter('all')}
              >
                <Icon name="filter" size={15} /> Todas
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`filter-chip ${categoryFilter === String(category.id) ? 'is-active' : ''}`}
                  style={{ '--category-color': category.cor }}
                  onClick={() => setCategoryFilter(String(category.id))}
                >
                  <span aria-hidden="true">{category.icone}</span> {category.nome}
                </button>
              ))}
            </div>
          )}

          <p className="rental-picker__count">
            {loading ? 'Carregando…' : `${filteredCarts.length} brinquedo(s) pronto(s) para alugar`}
          </p>

          {loading ? (
            <div className="center-pad">
              <Spinner size={28} />
            </div>
          ) : error ? (
            <div className="error-panel error-panel--inline">
              <p>{error}</p>
              <Button size="sm" icon="refresh" onClick={load}>
                Tentar novamente
              </Button>
            </div>
          ) : filteredCarts.length === 0 ? (
            <EmptyState
              icon={startableCarts.length === 0 ? 'cart' : 'search'}
              title={startableCarts.length === 0 ? 'Nenhum brinquedo livre agora' : 'Nada encontrado'}
              text={
                startableCarts.length === 0
                  ? 'Encerre um aluguel ou faça check-in de um brinquedo para liberar.'
                  : 'Tente outro código, descrição ou categoria.'
              }
              action={
                startableCarts.length > 0 ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setCategoryFilter('all');
                    }}
                  >
                    Limpar busca
                  </Button>
                ) : (
                  <Button variant="secondary" icon="timer" onClick={() => navigate('/em-uso')}>
                    Ver aluguéis em uso
                  </Button>
                )
              }
            />
          ) : (
            <div className="rental-grid">
              {filteredCarts.map((cart) => (
                <RentalCartCard key={cart.id} cart={cart} onChoose={setSelectedCart} />
              ))}
            </div>
          )}
        </div>
      )}

      <div className="admin-hint">
        <Icon name="info" size={17} />
        <p>
          Para renovar ou encerrar um aluguel, use <strong>Em uso</strong> ou escaneie o QR do
          brinquedo.{' '}
          {view === 'list'
            ? 'A lista acima mostra apenas equipamentos disponíveis para uma nova entrada.'
            : 'A busca mostra apenas equipamentos disponíveis para uma nova entrada.'}
        </p>
      </div>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={handleScannedToken}
      />

      {selectedCart && (
        <StartSessionModal
          open
          onClose={() => setSelectedCart(null)}
          carts={filteredCarts}
          preselectedCart={selectedCart}
          lockCart
          onSuccess={handleStarted}
        />
      )}
    </div>
  );
}
