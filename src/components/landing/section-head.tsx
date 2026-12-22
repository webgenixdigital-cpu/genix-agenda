import { cn } from "@/lib/utils";
import { lpHeadTitle } from "./styles";

/** Título centralizado das seções da landing */
export function SectionHead({ title, text, dark }: { title: string; text?: string; dark?: boolean }) {
  return (
    <div className="lp-reveal mx-auto mb-10 max-w-[740px] text-center md:mb-14">
      <h2 className={cn(lpHeadTitle, dark && "text-[#FAF7F2]")}>{title}</h2>
      {text && <p className={cn("mt-4 text-lg leading-relaxed", dark ? "text-stone-300" : "text-muted-foreground")}>{text}</p>}
    </div>
  );
}
