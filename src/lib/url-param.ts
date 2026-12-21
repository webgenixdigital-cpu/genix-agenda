/** Tira um parâmetro do endereço sem recarregar (ex.: `?novo=1` depois de abrir o diálogo). Só no navegador. */
export function dropQueryParam(name: string) {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(name)) return;
  url.searchParams.delete(name);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}
