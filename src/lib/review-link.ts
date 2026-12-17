// 101: link de avaliação do Google (Perfil da Empresa), informado em Configurações.
// Espelho da trava do banco (businesses_google_review_url_check): só https e
// endereços do Google, porque o link vai para os clientes pelo WhatsApp.

export const GOOGLE_REVIEW_URL_RE =
  /^https:\/\/(g\.page|maps\.app\.goo\.gl|goo\.gl|g\.co|search\.google\.com|maps\.google\.com(\.br)?|(www\.)?google\.com(\.br)?)\/\S*$/;

export const GOOGLE_REVIEW_URL_MAX = 500;

/** Limpa o que a pessoa colou: tira espaços e põe o https:// quando falta. Vazio = null. */
export function normalizeGoogleReviewUrl(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  return /^https?:\/\//i.test(v) ? v.replace(/^http:\/\//i, "https://") : `https://${v}`;
}

/** null = ok; senão a mensagem para a tela */
export function googleReviewUrlProblem(url: string | null): string | null {
  if (url === null) return null;
  if (url.length > GOOGLE_REVIEW_URL_MAX || !GOOGLE_REVIEW_URL_RE.test(url)) {
    return "Cole o link de avaliação do Google (ex.: https://g.page/r/…/review). Links de outros sites não são aceitos.";
  }
  return null;
}
