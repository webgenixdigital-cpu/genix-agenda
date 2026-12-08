// Rótulos do caixa (usados no servidor e no navegador)
export type CashCategory = "atendimento" | "pacote" | "leva_e_traz" | "comissao" | "produtos" | "aluguel" | "outros";
export type CashMethod = "pix" | "dinheiro" | "credito" | "debito";

export const CATEGORY_LABEL: Record<CashCategory, string> = {
  atendimento: "Atendimento",
  pacote: "Pacote",
  /** 86: parte do leva e traz do pacote (lançada à parte) e lançamentos avulsos */
  leva_e_traz: "Leva e traz",
  comissao: "Comissão",
  produtos: "Produtos",
  aluguel: "Aluguel e contas",
  outros: "Outros",
};

export const METHOD_LABEL: Record<CashMethod, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  credito: "Cartão de crédito",
  debito: "Cartão de débito",
};