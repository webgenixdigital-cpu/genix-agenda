import Image from "next/image";
import { cn } from "@/lib/utils";

/** Selo “pela Nix” (103, etapa 4): pedido que o cliente montou com a Nix atendente na vitrine */
export function NixBadge({ show, className, testId }: { show: boolean | null | undefined; className?: string; testId?: string }) {
  if (!show) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1C1917] py-0.5 pl-1 pr-2 text-[11px] font-medium text-[#F5D9B4]",
        className
      )}
      title="Pedido montado pela Nix atendente na sua vitrine"
      data-testid={testId}
    >
      <Image src="/nix/nix.webp" alt="" width={16} height={16} className="size-4 object-contain" /> pela Nix
    </span>
  );
}
