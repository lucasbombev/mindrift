import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { statusLabel } from '../lib/format.js';
import { Button, EmptyState, Input, PageHeader, Spinner } from '../components/ui.jsx';
import { Icon } from '../components/Icons.jsx';
import { SafeImage } from '../components/SafeImage.jsx';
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
  const [view, setView] = useState('home');
  const [carts, setCarts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedCart, setSelectedCart] = useState(null);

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
    if (view === 'list' && carts.length === 0) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, load]);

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

  const handleStarted = () => {
    setSelectedCart(null);
    navigate('/');
  };

  return (
    <div className="container rental-page">
      <PageHeader
        title={view === 'home' ? 'Novo aluguel' : 'Escolher brinquedo'}
        eyebrow="Operação"
        subtitle={
          view === 'home'
            ? 'Comece pelo QR Code: é o caminho mais rápido e à prova de frota grande.'
            : 'Busque pelo código, nome ou descrição. Só aparecem brinquedos prontos para alugar.'
        }
        actions={
          <Button
            variant="ghost"
            icon={view === 'home' ? 'home' : 'chevronLeft'}
            onClick={() => (view === 'home' ? navigate('/') : setView('home'))}
          >
            {view === 'home' ? 'Voltar ao painel' : 'Voltar'}
          </Button>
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
          <Button size="lg" icon="camera" block onClick={() => navigate('/scan')}>
            Escanear QR Code
          </Button>
          <button type="button" className="rental-list-link" onClick={openList}>
            <Icon name="search" size={18} />
            Ver lista de brinquedos
          </button>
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
                autoFocus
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
            <Button variant="secondary" icon="camera" onClick={() => navigate('/scan')}>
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
