// URL の ?token= を読み取って保持し、読み込み後にアドレスバーから消す。
export interface TokenLocation {
  search: string;
  pathname: string;
  hash: string;
}

export function initToken(
  loc: TokenLocation,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  history: Pick<History, 'replaceState'>,
): string | undefined {
  const params = new URLSearchParams(loc.search);
  const fromUrl = params.get('token');
  if (fromUrl) {
    storage.setItem('wb_token', fromUrl);
    params.delete('token');
    const rest = params.toString();
    history.replaceState(null, '', loc.pathname + (rest ? `?${rest}` : '') + loc.hash);
    return fromUrl;
  }
  return storage.getItem('wb_token') ?? undefined;
}
