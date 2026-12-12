import { MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/button";

// Busca da /espacos: só a cidade. Formulário GET comum (funciona sem JavaScript) → /espacos?cidade=...
export function CitySearch({ initial = "" }: { initial?: string }) {
  return (
    <form
      action="/espacos#resultados"
      method="get"
      role="search"
      className="mx-auto mt-10 flex max-w-xl flex-col gap-3 text-left sm:flex-row"
      data-testid="form-busca-cidade"
    >
      <label htmlFor="busca-cidade" className="sr-only">
        Sua cidade
      </label>
      <div className="relative flex-1">
        <MapPin className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="busca-cidade"
          name="cidade"
          type="search"
          defaultValue={initial}
          placeholder="Digite sua cidade"
          autoComplete="address-level2"
          minLength={2}
          maxLength={60}
          required
          className="h-12 w-full rounded-full border bg-white pl-12 pr-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="input-busca-cidade"
        />
      </div>
      <Button type="submit" size="lg" className="h-12 rounded-full px-7 text-base" data-testid="btn-busca-cidade">
        <Search className="mr-2 h-5 w-5" aria-hidden /> Buscar
      </Button>
    </form>
  );
}
