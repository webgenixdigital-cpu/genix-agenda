// Menu do painel (reorganização, etapa 2, 18/12): poucos itens por papel; o resto mora em cards
// dentro de um grupo (Configurações, Financeiro, Rotina). Os endereços das telas não mudam.
// Usado pelo menu lateral, pela barra de baixo e pelo “‹ voltar” do grupo (HubBackLink).
import {
  CalendarDays, HandCoins, LayoutDashboard, ListChecks, PiggyBank, Scissors, Settings, Target, UserRound, Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type NavRole = "owner" | "reception" | "staff" | "viewer";
const ALL: NavRole[] = ["owner", "reception", "staff", "viewer"];
const OWNER: NavRole[] = ["owner", "viewer"];
const TEAM: NavRole[] = ["reception", "staff"];

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: NavRole[];
  /** texto do cadeado quando o recurso não vale para todos os planos pagos */
  lock?: string;
  /** false = fora da barra de baixo do celular (Configurações vai para a engrenagem do topo) */
  bar?: boolean;
};

export const NAV: NavItem[] = [
  { href: "/admin", label: "Início", icon: LayoutDashboard, roles: ALL },
  { href: "/admin/agenda", label: "Agenda", icon: CalendarDays, roles: ALL },
  // etapa 4: o caixa do dia fica a um toque (era a 1ª aba do Financeiro)
  { href: "/admin/caixa", label: "Caixa", icon: Wallet, roles: OWNER },
  { href: "/admin/clientes", label: "Clientes", icon: UserRound, roles: ALL },
  { href: "/admin/servicos", label: "Serviços", icon: Scissors, roles: OWNER },
  { href: "/admin/ganhos", label: "Meus ganhos", icon: HandCoins, roles: ["staff"] },
  { href: "/admin/metas", label: "Metas", icon: Target, roles: ["reception"], lock: "planos Profissional e Equipe" },
  { href: "/admin/financeiro", label: "Financeiro", icon: PiggyBank, roles: OWNER },
  { href: "/admin/rotina", label: "Rotina", icon: ListChecks, roles: TEAM },
  { href: "/admin/configuracoes", label: "Configurações", icon: Settings, roles: OWNER, bar: false },
];

/** Telas que saíram do menu: ficam dentro do grupo (o item do grupo fica marcado e a tela ganha “‹ grupo”) */
export const HUB_CHILDREN: Record<string, string[]> = {
  "/admin/configuracoes": ["/admin/lembretes", "/admin/bloqueios", "/admin/leva-e-traz", "/admin/profissionais", "/admin/assinatura"],
  "/admin/financeiro": ["/admin/metas"],
  "/admin/rotina": ["/admin/lembretes", "/admin/bloqueios", "/admin/leva-e-traz"],
};

export const navFor = (role: NavRole) => NAV.filter((i) => i.roles.includes(role));

const matches = (href: string, pathname: string) =>
  href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);

/** Item do menu que fica marcado: a própria tela ou o grupo que a contém */
export function activeNavHref(role: NavRole, pathname: string): string | null {
  const items = navFor(role);
  const direct = items.find((i) => matches(i.href, pathname));
  if (direct) return direct.href;
  return items.find((i) => HUB_CHILDREN[i.href]?.some((c) => matches(c, pathname)))?.href ?? null;
}

/** Grupo de uma tela que não está no menu deste papel (para o “‹ voltar”); null = tela do próprio menu */
export function hubOf(role: NavRole, pathname: string): NavItem | null {
  const items = navFor(role);
  if (items.some((i) => matches(i.href, pathname))) return null;
  return items.find((i) => HUB_CHILDREN[i.href]?.some((c) => matches(c, pathname))) ?? null;
}
