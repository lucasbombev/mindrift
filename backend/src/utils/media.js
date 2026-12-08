/**
 * Fotos de brinquedos são sempre servidas pelo próprio app, em `/uploads/...`.
 *
 * Bancos antigos podem ter URLs absolutas gravadas (por exemplo
 * `http://localhost:3000/uploads/foto.jpg` ou `http://192.168.0.10:3000/...`),
 * que deixam de funcionar no celular fora da rede local. A normalização abaixo
 * descarta o host antigo e devolve o caminho relativo: o navegador resolve a
 * imagem contra o domínio atual (Cloudflare, Tailscale ou LAN).
 */
export function normalizePhotoUrl(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^(data|blob):/i.test(raw)) return raw;

  try {
    const parsed = new URL(raw, 'http://app.local');
    if (parsed.pathname.startsWith('/uploads/')) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return raw;
  } catch {
    return raw;
  }
}
