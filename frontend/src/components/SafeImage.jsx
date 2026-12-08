import { useEffect, useState } from 'react';

/**
 * Converte um valor de foto em URL utilizável no domínio atual.
 *
 * A API grava caminhos relativos (`/uploads/foto.jpg`), mas bancos antigos
 * podem conter `http://localhost:3000/...` ou `http://192.168.x.x:3000/...`.
 * Esses hosts não existem no celular via 4G/Cloudflare. Quando o caminho é de
 * um upload local, mantemos apenas o pathname e deixamos o navegador resolver
 * contra o origin atual (Cloudflare, Tailscale ou LAN).
 */
export function resolveMediaUrl(value) {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim();
  if (!raw) return '';
  if (/^(data|blob):/i.test(raw)) return raw;

  try {
    const currentOrigin =
      typeof window !== 'undefined' ? window.location.origin : 'http://app.local';
    const parsed = new URL(raw, currentOrigin);
    if (parsed.pathname.startsWith('/uploads/')) {
      return `${parsed.pathname}${parsed.search}`;
    }
    if (parsed.origin === currentOrigin) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return raw;
  } catch {
    return raw;
  }
}

/**
 * `<img>` com fallback visual: se a foto falhar (404, host antigo, rede),
 * o componente renderiza o placeholder recebido em vez do ícone quebrado.
 */
export function SafeImage({
  src,
  alt = '',
  fallback = null,
  className = '',
  loading = 'lazy',
  decoding = 'async',
  ...props
}) {
  const resolved = resolveMediaUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved || failed) return fallback;

  return (
    <img
      {...props}
      src={resolved}
      alt={alt}
      className={className}
      loading={loading}
      decoding={decoding}
      onError={() => setFailed(true)}
    />
  );
}
