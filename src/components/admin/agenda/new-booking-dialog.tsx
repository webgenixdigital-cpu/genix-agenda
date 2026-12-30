"use client";

import { Ajuda } from "@/components/ajuda";
import { useEffect, useRef, useState, useTransition } from "react";
import { dropQueryParam } from "@/lib/url-param";
import { ReadOnlyLink, usePlanFlags } from "@/components/admin/plan-flags";
import { useNicheFlags } from "@/components/admin/niche-flags";
import { AddressFields } from "@/components/admin/clientes/address-fields";
import { EMPTY_ADDRESS, addressProblem, districtFee, feeInput, type AddressValue, type District } from "@/lib/address";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, Car, Check, Layers2, Loader2, Lock, Package, PawPrint, Plus, Repeat, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import {
  createManualBooking,
  createOverlayBooking,
  createSeries,
  listActiveDrivers,
  listDistricts,
  listManualSlots,
  listServiceVariants,
  listVisitSlots,
  lookupCustomer,
  petPricesFor,
  previewSeries,
  type PetPriceInfo,
  type CustomerPackage,
  type LookupPet,
  type ManualSlot,
  type Transport,
  type SeriesDate,
  type SeriesFrequency,
  type SeriesInput,
} from "@/app/admin/(painel)/agenda/actions";
import { startPackageSale } from "@/app/admin/(painel)/clientes/actions";
import { SellPackageDialog } from "@/components/admin/clientes/packages-card";
import { PetCompleteBlock, PetSizeCoatFields } from "@/components/admin/clientes/pet-complete";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PET_SIZES, labelOf, petIncomplete, petSizeCoatProblem } from "@/lib/pets";
import type { SaleProfessional, SaleTemplate } from "@/lib/package-sale";
import { FREQUENCY_LABEL, SKIP_REASON } from "@/lib/series";
import {
  COAT_LABEL,
  PET_SIZE_LABEL,
  defaultVariant,
  parseVariantKey,
  petCoatKey,
  variantKey as toVariantKey,
  variantLabel,
  variantOptions,
  variantRange,
  variantTerms,
  type CoatKey,
  type PetSize,
  type VariantData,
} from "@/lib/pet-price";
import { CustomerSearch } from "@/components/admin/agenda/customer-search";
import { OverlayPreview } from "@/components/admin/agenda/overlay-preview";
import { OverlapConfirmDialog, type OverlapDate } from "@/components/admin/agenda/overlap-confirm-dialog";
import { LOCKED_FEATURES, minPlanLabel } from "@/lib/plan-features";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { brl, duration } from "@/lib/format";
import { BR, cleanCountry, displayPhone, isPhoneShapeValid, normalizePhone, phoneError } from "@/lib/phone";
import { PhoneInput } from "@/components/phone-input-lazy";

type Props = {
  defaultDate: string;
  services: { id: string; name: string; price: number; duration_min: number; kind?: string | null }[];
  /** profissionais que quem está logado pode agendar (profissional: só ele mesmo) */
  professionals: { id: string; name: string }[];
  /** Profissional ou Equipe (67): libera encaixe, encaixe sobreposto e "Repetir" (recorrência) */
  fitAccess?: boolean;
  /** Profissional ou Equipe: libera "Vender pacote" (sem ele, botão com cadeado) */
  packagesAccess?: boolean;
  /** matriz e recepção: botão "Vender pacote" (no Grátis aparece com cadeado) */
  canSellPackages?: boolean;
  /** matriz, recepção e profissional: "Encaixe sobreposto" (por cima de outro atendimento; 50/51) */
  canOverlay?: boolean;
  /** modo controlado (grade semanal): abre por fora, sem o botão próprio */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** pré-preenchimento ao abrir (clique num horário vazio da grade) */
  initial?: { date: string; time: string; professionalId?: string | null };
  /** etapa 5: abre sozinho (atalho “Novo agendamento” do Início, `?novo=1`) */
  autoOpen?: boolean;
};

type Preview = { dates: SeriesDate[]; packageFit: number | null; packageExpires: string | null };
/** cliente achado pelo WhatsApp: null = ainda não procurou; found false = cliente novo */
type Lookup = { found: boolean; packages: CustomerPackage[]; pets: LookupPet[] } | null;

const AUTO_DRIVER = "__auto__";

const TRANSPORT_OPTIONS: { value: Transport; label: string }[] = [
  { value: "nenhum", label: "Não" },
  { value: "busca", label: "Só ida (busca)" },
  { value: "entrega", label: "Só volta (entrega)" },
  { value: "busca_entrega", label: "Ida e volta" },
];

const shortDate = (iso: string) => format(parseISO(iso), "EEE, dd/MM/yyyy", { locale: ptBR });
const br = (iso: string) => iso.split("-").reverse().join("/");

// encaixe: 06:00 até 22:00, de 15 em 15 minutos (a lista de sempre do agendamento manual)
const TIMES = Array.from({ length: 65 }, (_, i) => {
  const m = 6 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

export function NewBookingDialog({
  defaultDate,
  services,
  professionals,
  fitAccess = false,
  packagesAccess = false,
  canSellPackages = false,
  canOverlay = false,
  open: openProp,
  onOpenChange,
  initial,
  autoOpen = false,
}: Props) {
  const controlled = openProp !== undefined;
  const { readOnly } = usePlanFlags();   // 59: Grátis vencido = só consulta
  const { petMode } = useNicheFlags();   // 64: banho e tosa = quem é atendido é o pet
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlled ? openProp : innerOpen;
  const setOpen = (v: boolean) => (controlled ? onOpenChange?.(v) : setInnerOpen(v));
  const [calOpen, setCalOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // ------------------------------------------------------------------ 1. cliente
  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState(BR);
  const [name, setName] = useState("");
  const [lookup, setLookup] = useState<Lookup>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const phoneNational = normalizePhone(phone, phoneCountry);
  // regra do banco (a validação completa, com libphonenumber, fica no servidor)
  const phoneOk = isPhoneShapeValid(phoneCountry, phoneNational);
  // chave do número (país + número) para refazer buscas quando muda
  const phoneKey = phoneOk ? `${phoneCountry}:${phoneNational}` : "";

  // WhatsApp completo: procura o cliente; achou = preenche o nome e traz os pacotes
  useEffect(() => {
    setLookup(null);
    if (!open || !phoneKey) return;
    let alive = true;
    const [c, p] = phoneKey.split(":");
    setLookingUp(true);
    lookupCustomer(p, c).then((r) => {
      if (!alive) return;
      setLookingUp(false);
      if (r) {
        setName(r.name);
        setLookup({ found: true, packages: r.packages, pets: r.pets });
        setAddress(r.address);
        // 1 pet só: já vem escolhido
        if (r.pets.length === 1) {
          setPetId(r.pets[0].id);
          setNewPetName("");
        }
      } else setLookup({ found: false, packages: [], pets: [] });
    });
    return () => {
      alive = false;
    };
  }, [open, phoneKey]);

  // ------------------------------------------------------------------ 1b. pet (64, banho e tosa)
  /** pet já cadastrado do tutor; null + newPetName = cadastra junto */
  const [petId, setPetId] = useState<string | null>(null);
  const [newPetName, setNewPetName] = useState("");
  // 90: pet novo nasce com porte e pelagem (obrigatórios)
  const [newPetSize, setNewPetSize] = useState("");
  const [newPetCoat, setNewPetCoat] = useState("");
  /** sobe quando o porte/pelagem de um pet é completado (recarrega valores e tempos) */
  const [petRev, setPetRev] = useState(0);
  // 91: outros pets do mesmo tutor na mesma visita (em sequência, mesmo profissional)
  const [extras, setExtras] = useState<{ petId: string; serviceId: string }[]>([]);
  const extrasKey = extras.map((e) => `${e.petId}:${e.serviceId}`).join("|");
  const [visitTotal, setVisitTotal] = useState<number | null>(null);
  // 89: porte e pelagem escolhidos para o atendimento ("" = segue a ficha do pet)
  const [vKey, setVKey] = useState("");
  const chosenVariant = petMode ? parseVariantKey(vKey) : null;
  const [variants, setVariants] = useState<VariantData | null>(null);
  /** pets já agendados nesta abertura (para "agendar o próximo pet") */
  const [donePets, setDonePets] = useState<string[]>([]);
  const pets = lookup?.pets ?? [];
  // 4a: leva e traz (matriz e recepção); a taxa é cobrada à parte
  const [transport, setTransport] = useState<Transport>("nenhum");
  const [fee, setFee] = useState("");
  // 85: endereço em partes + bairros (a taxa vem do bairro e continua editável)
  const [address, setAddress] = useState<AddressValue>(EMPTY_ADDRESS);
  const [districts, setDistricts] = useState<District[]>([]);
  const autoFee = (t: Transport, a: AddressValue) => {
    const f = districtFee(districts.find((d) => d.id === a.districtId), t);
    return f == null ? null : f > 0 ? feeInput(f) : "";
  };
  const pickTransport = (t: Transport) => {
    setTransport(t);
    const f = autoFee(t, address);
    if (f != null) setFee(f);
  };
  const changeAddress = (a: AddressValue) => {
    if (a.districtId !== address.districtId) {
      const f = autoFee(transport, a);
      if (f != null) setFee(f);
    }
    setAddress(a);
  };
  const canTransport = petMode && !!canSellPackages;
  // motorista: com 1 ativo o sistema escolhe sozinho; com 2+ aparece a escolha ("" = automático, livre no horário)
  const [drivers, setDrivers] = useState<{ id: string; name: string }[] | null>(null);
  const [driverId, setDriverId] = useState("");
  useEffect(() => {
    if (!open || !canTransport || transport === "nenhum" || drivers !== null) return;
    let alive = true;
    listActiveDrivers().then((d) => alive && setDrivers(d ?? []));
    return () => {
      alive = false;
    };
  }, [open, canTransport, transport, drivers]);
  // 85: bairros carregam uma vez por abertura (antes de escolher o leva e traz, para a taxa já vir certa)
  const [districtsLoaded, setDistrictsLoaded] = useState(false);
  useEffect(() => {
    if (!open || !canTransport || districtsLoaded) return;
    let alive = true;
    listDistricts().then((d) => {
      if (!alive) return;
      setDistricts(d ?? []);
      setDistrictsLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [open, canTransport, districtsLoaded]);
  const petChoice = petMode
    ? {
        petId,
        newPetName: petId ? "" : newPetName,
        ...(petId ? {} : { newPetSize, newPetCoatType: newPetCoat }),
        ...(chosenVariant ? { petSize: chosenVariant.size, petCoat: chosenVariant.coat } : {}),
        ...(canTransport && transport !== "nenhum"
          ? { transport, transportFee: fee, transportAddress: address, transportDriverId: driverId || null }
          : {}),
      }
    : {};
  const petLabel = petId ? pets.find((p) => p.id === petId)?.name ?? "" : newPetName.trim();

  // preço do pet escolhido (porte × pelagem), mostrado ANTES de salvar; o banco grava o mesmo (76)
  const [petPrices, setPetPrices] = useState<{
    petId: string;
    size: string | null;
    coat: string | null;
    prices: Record<string, PetPriceInfo>;
    durations?: Record<string, number>;
  } | null>(null);
  useEffect(() => {
    if (!open || !petMode || !petId) return setPetPrices(null);
    let alive = true;
    petPricesFor(petId).then((r) => alive && r && setPetPrices({ petId, ...r }));
    return () => {
      alive = false;
    };
  }, [open, petMode, petId, petRev]);
  const chosenPet = petId ? pets.find((p) => p.id === petId) ?? null : null;
  const chosenPetIncomplete = petMode && !!chosenPet && petIncomplete(chosenPet);
  /** 90: porte e pelagem completados no bloco: atualiza o pet na lista e recarrega os valores */
  function petCompleted(id: string, size: string, coatType: string) {
    setLookup((l) => (l ? { ...l, pets: l.pets.map((p) => (p.id === id ? { ...p, size, coat_type: coatType } : p)) } : l));
    setPetRev((n) => n + 1);
  }
  /** 91: valor e tempo do serviço para um pet extra da visita (pela ficha dele; o banco grava o mesmo) */
  function extraTerms(extraPetId: string, sid: string): { price: number; duration: number } | null {
    const svc = services.find((x) => x.id === sid);
    if (!svc) return null;
    const pet = pets.find((p) => p.id === extraPetId);
    const size = pet?.size && (PET_SIZES as readonly { value: string }[]).some((x) => x.value === pet.size) ? (pet.size as PetSize) : null;
    const t = variants && size ? variantTerms(sid, variants, { size, coat: petCoatKey(pet?.coat_type) }) : null;
    return t ?? { price: svc.price, duration: svc.duration_min };
  }
  function toggleExtra(id: string) {
    setExtras((list) => (list.some((e) => e.petId === id) ? list.filter((e) => e.petId !== id) : [...list, { petId: id, serviceId: services.some((s) => s.id === serviceId) ? serviceId : "" }]));
    // com vários pets: sem repetir e sem sobreposto (cada pet entra em sequência)
    setRepeat(false);
    setOverlay(false);
  }
  // trocou o pet principal ou o tutor: o principal não pode estar entre os extras
  useEffect(() => {
    setExtras((list) => list.filter((e) => e.petId !== petId && pets.some((p) => p.id === e.petId)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [petId, lookup]);
  useEffect(() => {
    if (!open || !petMode || variants) return;
    let alive = true;
    listServiceVariants().then((d) => alive && d && setVariants(d));
    return () => {
      alive = false;
    };
  }, [open, petMode, variants]);
  const petPriceOf = (serviceId: string) => (petPrices?.petId === petId ? petPrices?.prices[serviceId] : undefined);
  /** 88: tempo do porte do pet (min), quando muda */
  const petDurationOf = (serviceId: string) => (petPrices?.petId === petId ? petPrices?.durations?.[serviceId] : undefined);
  /** " (Grande, pelagem longa)" / " (Grande)" */
  const petPriceWhy = (source: PetPriceInfo["source"]) => {
    const size = petPrices?.size ? PET_SIZE_LABEL[petPrices.size as PetSize] ?? petPrices.size : null;
    if (!size) return "";
    const coat = source === "porte_pelagem" && petPrices?.coat ? COAT_LABEL[petPrices.coat as CoatKey] : null;
    return coat ? ` (${size}, pelagem ${coat.toLowerCase()})` : ` (${size})`;
  };

  // trocou de tutor: pet de outro tutor sai
  useEffect(() => {
    if (petId && lookup && !lookup.pets.some((p) => p.id === petId)) setPetId(null);
  }, [lookup, petId]);

  // no banho e tosa, só aparecem os pacotes do pet escolhido (ou sem pet)
  const allPackages = lookup?.packages ?? [];
  const packages = petMode ? allPackages.filter((p) => !p.petId || p.petId === petId) : allPackages;

  // ------------------------------------------------------------------ 2. pacote
  const [packageId, setPackageId] = useState<string | null>(null);
  /** pacote com vários serviços: mostra a escolha do serviço */
  const [packageChoosing, setPackageChoosing] = useState<string | null>(null);
  const pkg = packages.find((p) => p.id === packageId) ?? null;

  // trocou de cliente: pacote de outra pessoa sai
  useEffect(() => {
    if (packageId && lookup && !packages.some((p) => p.id === packageId)) setPackageId(null);
    if (packageChoosing && lookup && !lookup.packages.some((p) => p.id === packageChoosing)) setPackageChoosing(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup, packageId, packageChoosing, petId]);

  function applyPackage(p: CustomerPackage, serviceIdToUse?: string) {
    const item = serviceIdToUse
      ? p.items.find((i) => i.serviceId === serviceIdToUse)
      : p.items.length === 1
        ? p.items[0]
        : p.items.find((i) => i.serviceId === serviceId);
    if (!item) {
      setPackageChoosing(p.id); // vários serviços: a pessoa escolhe qual
      return;
    }
    setPackageChoosing(null);
    setPackageId(p.id);
    if (item.serviceId !== serviceId) changeService(item.serviceId, p);
  }

  // "Vender pacote": acha/cadastra o cliente pelo WhatsApp e abre o diálogo da ficha
  const [sale, setSale] = useState<{
    customerId: string;
    templates: SaleTemplate[];
    professionals: SaleProfessional[];
    renewEnabled: boolean;
  } | null>(null);
  const [saleOpen, setSaleOpen] = useState(false);
  const [saleLoading, startSale] = useTransition();

  function openSale() {
    if (name.trim().length < 2) return void toast.error("Informe o nome do cliente para vender o pacote.");
    startSale(async () => {
      const r = await startPackageSale({ name, phone, phoneCountry });
      if (!r) return; // demonstração: o servidor redirecionou
      if (!r.ok) return void toast.error(r.error);
      setSale({ customerId: r.customerId, templates: r.templates, professionals: r.professionals, renewEnabled: r.renewEnabled });
      setSaleOpen(true);
    });
  }

  // vendeu: recarrega os pacotes e já marca o novo (pacote com datas fixas já nasce com as visitas)
  async function afterSale() {
    const before = new Set(packages.map((p) => p.id));
    const r = await lookupCustomer(phoneNational, phoneCountry);
    const list = r?.packages ?? [];
    setLookup({ found: true, packages: list, pets: r?.pets ?? [] });
    const fresh = list.find((p) => !before.has(p.id));
    if (fresh) applyPackage(fresh);
    else toast.info("Pacote vendido. As sessões com data já estão na agenda.");
  }

  // ------------------------------------------------------------------ 3. serviço
  const [serviceId, setServiceId] = useState("");

  /** serviços do pacote em uso que foram desativados: fora da lista de venda, mas o pacote vendido ainda usa */
  const packageOnly = (pkg?.items ?? [])
    .filter((i) => i.serviceId && !services.some((s) => s.id === i.serviceId))
    .map((i) => ({ id: i.serviceId, name: i.serviceName, price: i.price, duration_min: i.durationMin, kind: "servico" }));
  const serviceList: Props["services"] = [...packageOnly, ...services];

  // deixou de usar o pacote: serviço desativado não pode ser cobrado avulso
  useEffect(() => {
    if (serviceId && !pkg && !services.some((s) => s.id === serviceId)) setServiceId("");
  }, [serviceId, pkg, services]);

  function changeService(id: string, keepPackage: CustomerPackage | null = pkg) {
    // o seletor avisa "" quando a lista muda junto com o valor: não é escolha da pessoa
    if (!id) return;
    setServiceId(id);
    if (keepPackage && !keepPackage.items.some((i) => i.serviceId === id)) {
      setPackageId(null);
      toast.info("O pacote escolhido não inclui este serviço; ficou sem pacote.");
    }
  }

  // ------------------------------------------------------------------ 4. data e horário
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("");
  /** 91: pet principal + outros pets da visita (null = 1 pet só) */
  const visitItems =
    petMode && petId && extras.length > 0 && serviceId
      ? [
          { serviceId, petId, size: chosenVariant?.size ?? null, coat: chosenVariant?.coat ?? null },
          ...extras.map((e) => ({ serviceId: e.serviceId, petId: e.petId })),
        ]
      : null;
  const [slots, setSlots] = useState<ManualSlot[] | null>(null);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  // encaixe: horário fora da lista (sem expediente; bloqueio e ocupado continuam valendo)
  const [fit, setFit] = useState(false);
  const [fitTime, setFitTime] = useState("");
  const [fitSlot, setFitSlot] = useState<ManualSlot | null | undefined>(undefined); // undefined = carregando
  // encaixe sobreposto (50): horário livre, por cima de outro atendimento do mesmo profissional
  const [overlay, setOverlay] = useState(false);
  const [ovTime, setOvTime] = useState("");
  const [ovOk, setOvOk] = useState(false);
  // clique na grade semanal: aplica horário e profissional quando os horários chegam
  const pendingInitial = useRef<Props["initial"] | null>(null);

  useEffect(() => {
    setSlots(null);
    setSlotsError(null);
    if (!open || !serviceId) return;
    let alive = true;
    // 91: com outros pets na visita, os horários são os que cabem a soma (mesmo profissional)
    if (visitItems) {
      if (!visitItems.every((i) => i.serviceId)) {
        setSlots([]);
        return;
      }
      listVisitSlots(visitItems, date).then((r) => {
        if (!alive || !r) return;
        if (r.ok) {
          setSlots(r.slots);
          setVisitTotal(r.totalMin);
        } else setSlotsError(r.error);
      });
      return () => {
        alive = false;
      };
    }
    // 88: com pet, os horários livres usam o tempo do porte dele
    listManualSlots(serviceId, date, null, petMode ? petId : null, chosenVariant).then((r) => {
      if (!alive || !r) return;
      if (r.ok) setSlots(r.slots);
      else setSlotsError(r.error);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chosenVariant sai do vKey; visitItems do extrasKey
  }, [open, serviceId, date, petMode, petId, vKey, extrasKey]);

  useEffect(() => {
    setFitSlot(undefined);
    if (!open || !fit || !serviceId || !fitTime) return;
    let alive = true;
    const load = visitItems
      ? visitItems.every((i) => i.serviceId)
        ? listVisitSlots(visitItems, date, fitTime)
        : Promise.resolve({ ok: true as const, slots: [] })
      : listManualSlots(serviceId, date, fitTime, petMode ? petId : null, chosenVariant);
    load.then((r) => {
      if (!alive || !r) return;
      setFitSlot(r.ok ? (r.slots[0] ?? null) : null);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chosenVariant sai do vKey; visitItems do extrasKey
  }, [open, fit, serviceId, date, fitTime, petMode, petId, vKey, extrasKey]);

  // horários chegaram: aplica o clique da grade; senão, tira o horário que deixou de valer
  useEffect(() => {
    if (!slots) return;
    const init = pendingInitial.current;
    if (init?.time) {
      pendingInitial.current = init.professionalId ? { ...init, time: "" } : null;
      if (slots.some((s) => s.time === init.time)) {
        setFit(false);
        setTime(init.time);
      } else if (fitAccess) {
        setFit(true);
        setFitTime(init.time);
      }
      // Grátis e Básico (67): sem encaixe, fica na grade de horários livres
      return;
    }
    if (!fit && time && !slots.some((s) => s.time === time)) setTime("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  const chosenTime = overlay ? ovTime : fit ? fitTime : time;
  // 75: horário ocupado → pergunta "Agendar mesmo assim?" (Profissional+, quem pode agendar)
  const overlapAllowed = canOverlay && fitAccess;
  const [ovConfirm, setOvConfirm] = useState<{ items: OverlapDate[]; overlayDates?: string[] } | null>(null);
  const times = !fitTime || TIMES.includes(fitTime) ? TIMES : [...TIMES, fitTime].sort();

  // ------------------------------------------------------------------ 5. profissional
  const [professionalId, setProfessionalId] = useState("");
  const onlyOne = professionals.length === 1;
  const service = serviceList.find((s) => s.id === serviceId);

  // 89: opções do serviço e a da ficha do pet (marcada ao trocar de serviço ou de pet)
  const vOptions = petMode && variants && serviceId ? variantOptions(serviceId, variants) : [];
  const petForVariant = petPrices?.petId === petId ? { size: petPrices?.size ?? null, coat: petPrices?.coat ?? null } : null;
  const vDefault = defaultVariant(vOptions, petForVariant);
  useEffect(() => {
    setVKey(vDefault);
  }, [serviceId, petId, vDefault]);
  const vTerms = petMode && variants && service ? variantTerms(service.id, variants, chosenVariant) : null;
  /** preço da lista: com pet, o dele; serviço com preço 0 e opções = “a partir de” */
  const listPrice = (s: { id: string; price: number; duration_min: number }) => {
    const own = petPriceOf(s.id)?.price;
    if (own !== undefined) return brl(own);
    const r = petMode && variants ? variantRange(s.price, s.duration_min, variants.cells[s.id]) : null;
    return r && s.price === 0 ? `a partir de ${brl(r.minPrice)}` : brl(s.price);
  };
  /** profissionais livres no horário escolhido (null = ainda carregando / sem horário) */
  const freeIds: string[] | null = !chosenTime || overlay
    ? null
    : fit
      ? fitSlot === undefined ? null : (fitSlot?.professionalIds ?? [])
      : (slots?.find((s) => s.time === time)?.professionalIds ?? null);
  // 75: no encaixe, os ocupados também aparecem (salvar pergunta se agenda por cima)
  const busyChoosable = fit && overlapAllowed;
  const freePros = freeIds ? professionals.filter((p) => busyChoosable || freeIds.includes(p.id)) : [];
  const freeKey = freeIds?.join(",") ?? "";

  useEffect(() => {
    if (overlay) {
      // sobreposto: escolhe entre todos (o banco confere se faz o serviço)
      if (!professionalId && onlyOne) setProfessionalId(professionals[0].id);
      return;
    }
    if (freeIds === null) {
      if (!chosenTime) setProfessionalId("");
      return;
    }
    const wanted = pendingInitial.current?.professionalId;
    if (wanted) {
      pendingInitial.current = null;
      if (busyChoosable || freeIds.includes(wanted)) return setProfessionalId(wanted);
    }
    if (busyChoosable) {
      if (!professionalId && onlyOne) setProfessionalId(professionals[0].id);
      return;
    }
    if (freeIds.length === 1) setProfessionalId(freeIds[0]);
    else if (professionalId && !freeIds.includes(professionalId)) setProfessionalId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freeKey, chosenTime, overlay, busyChoosable]);

  // pacote que vence antes da data escolhida sai
  useEffect(() => {
    if (pkg?.expires_at && pkg.expires_at < date) {
      setPackageId(null);
      toast.info(`O pacote ${pkg.name} vence em ${br(pkg.expires_at)}, antes desta data; ficou sem pacote.`);
    }
  }, [pkg, date]);

  // ------------------------------------------------------------------ 6. observações e repetir
  const [notes, setNotes] = useState("");
  const [repeat, setRepeat] = useState(false);
  const [frequency, setFrequency] = useState<SeriesFrequency>("weekly");
  const [count, setCount] = useState("4");
  const [preview, setPreview] = useState<Preview | null>(null);
  // recorrência: qualquer mudança nos dados invalida a prévia
  useEffect(() => {
    setPreview(null);
  }, [serviceId, professionalId, date, chosenTime, phoneKey, packageId, repeat, frequency, count]);

  const n = Math.min(Math.max(Number(count) || 0, 0), 52);
  // 75: datas ocupadas que dá para sobrepor contam como criáveis (pedem confirmação)
  const overlapDates = (canOverlay && fitAccess && preview?.dates.filter((d) => d.issue === "OCUPADO" && d.overlaps)) || [];
  const okDates = [...(preview?.dates.filter((d) => !d.issue) ?? []), ...overlapDates];
  const packageShort = preview && packageId && preview.packageFit !== null && preview.packageFit < n ? preview.packageFit : null;

  // ------------------------------------------------------------------ abrir / enviar
  function fill(init?: Props["initial"]) {
    setPhone("");
    setPhoneCountry(BR);
    setName("");
    setLookup(null);
    setPetId(null);
    setNewPetName("");
    setNewPetSize("");
    setNewPetCoat("");
    setExtras([]);
    setVisitTotal(null);
    setDonePets([]);
    setTransport("nenhum");
    setDrivers(null);
    setDriverId("");
    setFee("");
    setAddress(EMPTY_ADDRESS);
    setPackageId(null);
    setPackageChoosing(null);
    setServiceId("");
    setDate(init?.date ?? defaultDate);
    setTime("");
    setFit(false);
    setFitTime("");
    setOverlay(false);
    setOvTime("");
    setOvOk(false);
    setProfessionalId("");
    pendingInitial.current = init?.time ? init : null;
    setNotes("");
    setError(null);
    setRepeat(false);
    setPreview(null);
  }

  function openDialog() {
    fill();
    setOpen(true);
  }

  // atalho do Início: abre uma vez e limpa o `?novo=1` (voltar ou atualizar não reabre)
  useEffect(() => {
    if (!autoOpen || controlled || readOnly) return;
    openDialog();
    dropQueryParam("novo");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  // modo controlado: preenche a cada abertura
  useEffect(() => {
    if (controlled && openProp) fill(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlled, openProp, initial]);

  function seriesInput(): SeriesInput {
    return {
      serviceId, professionalId, date, time: chosenTime, frequency, count: n,
      customerName: name, customerPhone: phone, customerPhoneCountry: phoneCountry, notes, packageId,
    };
  }

  function validPet() {
    if (!petMode) return true;
    const msg = !petId && !newPetName.trim()
      ? "Escolha o pet que vai ser atendido."
      : !petId
        ? petSizeCoatProblem(newPetSize, newPetCoat)
        : chosenPetIncomplete
          ? `Complete o porte e a pelagem de ${chosenPet?.name} (logo abaixo do pet).`
          : extras.some((e) => !e.serviceId)
            ? "Escolha o serviço de cada pet da visita."
            : extras.length > 0 && (repeat || overlay)
              ? "Com mais de um pet na visita, não dá para repetir nem sobrepor."
              : canTransport && transport !== "nenhum"
        ? addressProblem(address, true)
        : null;
    if (msg) setError(msg);
    return !msg;
  }

  /** Banho e tosa: depois de salvar, segue aberto para o próximo pet do tutor (se houver) */
  /** quiet: o aviso já saiu (visita com vários pets); also: outros pets agendados junto */
  async function afterSaved(msg: string, also: string[] = [], quiet = false) {
    if (!petMode) {
      if (!quiet) toast.success(msg);
      setOpen(false);
      return;
    }
    const done = [...donePets, petLabel, ...also];
    const r = lookup?.found || newPetName.trim() ? await lookupCustomer(phoneNational, phoneCountry) : null;
    const fresh = r?.pets ?? pets;
    const left = fresh.filter((p) => !done.includes(p.name));
    if (left.length === 0) {
      if (!quiet) toast.success(`${msg} para ${petLabel}`);
      setOpen(false);
      return;
    }
    if (quiet) toast.message("Escolha o próximo pet ou feche.");
    else toast.success(`${msg} para ${petLabel}`, { description: "Escolha o próximo pet ou feche." });
    if (r) setLookup({ found: true, packages: r.packages, pets: r.pets });
    setDonePets(done);
    setPetId(null);
    setNewPetName("");
    setNewPetSize("");
    setNewPetCoat("");
    setPackageId(null);
    setTime("");
    setPreview(null);
  }

  function validCustomer() {
    const msg = !phoneOk ? phoneError(phoneCountry) : name.trim().length < 2 ? "Informe o nome do cliente." : null;
    if (msg) setError(msg);
    return !msg;
  }

  function submitSeries() {
    if (n < 1) return setError("Escolha de 1 a 52 vezes.");
    if (!validCustomer() || !validPet()) return;
    start(async () => {
      // 1º toque: prévia das datas
      if (!preview) {
        const r = await previewSeries(seriesInput());
        if (!r) return;
        if (r.ok) setPreview({ dates: r.dates, packageFit: r.packageFit, packageExpires: r.packageExpires });
        else setError(r.error);
        return;
      }
      // 2º toque: datas ocupadas que dá para sobrepor → 1 confirmação para todas (75)
      const overlappable = overlapAllowed ? preview.dates.filter((d) => d.issue === "OCUPADO" && d.overlaps) : [];
      if (overlappable.length > 0) {
        setOvConfirm({
          items: overlappable.map((d) => ({ date: d.date, overlaps: d.overlaps! })),
          overlayDates: overlappable.map((d) => d.date),
        });
        return;
      }
      await saveSeries();
    });
  }

  /** cria as datas livres (e as sobrepostas confirmadas) e pula as recusadas */
  async function saveSeries(overlayDates?: string[]) {
    const r = await createSeries({ ...seriesInput(), ...petChoice, overlayDates });
    if (!r) return; // demonstração: o servidor redirecionou
    if (!r.ok) return setError(r.error);
    const msg = `${r.created} ${r.created === 1 ? "criado" : "criados"}, ${r.skipped.length} ${r.skipped.length === 1 ? "pulado" : "pulados"}`;
    if (r.skipped.length > 0) {
      toast.warning(msg, {
        description: r.skipped.map((s) => `${shortDate(s.date)}: ${SKIP_REASON[s.issue ?? ""] ?? s.issue}`).join("\n"),
        duration: 10000,
      });
    } else if (!petMode) toast.success(msg);
    if (r.created > 0) {
      if (petMode) await afterSaved(msg);
      else setOpen(false);
    } else setPreview(null);
  }

  const bookingData = () => ({
    serviceId, professionalId, date, time: chosenTime, customerName: name, customerPhone: phone,
    customerPhoneCountry: phoneCountry, notes, packageId, ...petChoice,
  });

  // 90: resumo antes de gravar (evita agendamento com dado errado)
  const [review, setReview] = useState(false);
  function summaryRows(): { label: string; value: string }[] {
    const rows: { label: string; value: string }[] = [{ label: petMode ? "Tutor" : "Cliente", value: name.trim() }];
    if (petMode) {
      const size = chosenVariant
        ? variantLabel(chosenVariant.size, chosenVariant.coat)
        : chosenPet
          ? [labelOf(PET_SIZES, chosenPet.size).split(" (")[0], chosenPet.coat_type].filter(Boolean).join(", pelagem ")
          : [labelOf(PET_SIZES, newPetSize).split(" (")[0], newPetCoat].filter(Boolean).join(", pelagem ");
      rows.push({ label: "Pet", value: `${petLabel}${chosenPet ? "" : " (novo)"}${size ? ` · ${size}` : ""}` });
    }
    if (pkg) rows.push({ label: "Pacote", value: pkg.name });
    if (service) {
      const price = vTerms?.price ?? petPriceOf(service.id)?.price ?? service.price;
      const mins = vTerms?.duration ?? petDurationOf(service.id) ?? service.duration_min;
      rows.push({ label: "Serviço", value: `${service.name} · ${pkg ? "pelo pacote" : brl(price)} · ${duration(mins)}` });
    }
    extras.forEach((e, i) => {
      const pet = pets.find((p) => p.id === e.petId);
      const svc = services.find((x) => x.id === e.serviceId);
      const t = extraTerms(e.petId, e.serviceId);
      rows.push({
        label: `Pet ${i + 2}`,
        value: `${pet?.name ?? ""} · ${svc?.name ?? ""}${t ? ` · ${brl(t.price)} · ${duration(t.duration)}` : ""} (em seguida)`,
      });
    });
    if (extras.length > 0 && visitTotal) rows.push({ label: "Tempo total", value: duration(visitTotal) });
    rows.push({ label: "Quando", value: `${shortDate(date)} às ${chosenTime}${overlay ? " (encaixe sobreposto)" : ""}` });
    const pro = professionals.find((p) => p.id === professionalId);
    if (pro) rows.push({ label: "Profissional", value: pro.name });
    if (petMode && canTransport && transport !== "nenhum") {
      const label = TRANSPORT_OPTIONS.find((o) => o.value === transport)?.label ?? transport;
      rows.push({ label: "Leva e traz", value: `${label}${fee ? ` · taxa R$ ${fee}` : ""}` });
    }
    if (notes.trim()) rows.push({ label: "Observações", value: notes.trim() });
    return rows;
  }

  function submit() {
    setError(null);
    if (repeat && !overlay) return submitSeries();
    if (!validCustomer() || !validPet()) return;
    setReview(true);
  }

  function createNow() {
    start(async () => {
      if (extras.length > 0) return createVisit();
      const r = overlay ? await createOverlayBooking(bookingData()) : await createManualBooking(bookingData());
      setReview(false);
      if (!r) return; // demonstração: o servidor redirecionou
      if (r.ok) {
        await afterSaved(overlay ? "Encaixe sobreposto criado" : "Agendamento criado");
      } else if ("overlap" in r && Array.isArray(r.overlap) && r.overlap.length > 0) {
        // 75: ocupado, mas dá para agendar por cima → pergunta
        setOvConfirm({ items: [{ date, overlaps: r.overlap as OverlapDate["overlaps"] }] });
      } else {
        setError(r.error);
      }
    });
  }

  /** 91: visita com vários pets — 1 agendamento por pet, em sequência, ligados pela visita */
  async function createVisit() {
    const visitId = crypto.randomUUID();
    const first = await createManualBooking({ ...bookingData(), visitId });
    setReview(false);
    if (!first) return; // demonstração
    if (!first.ok) return setError(first.error);
    let at = first.endTime;
    const done = [petLabel];
    const failed: string[] = [];
    for (const e of extras) {
      const pet = pets.find((p) => p.id === e.petId);
      if (!at) {
        failed.push(`${pet?.name}: não achei o término do anterior`);
        continue;
      }
      const r = await createManualBooking({
        serviceId: e.serviceId, professionalId, date, time: at, customerName: name, customerPhone: phone,
        customerPhoneCountry: phoneCountry, notes, packageId: null, petId: e.petId, newPetName: "", visitId,
      });
      if (!r) return;
      if (r.ok) {
        done.push(pet?.name ?? "");
        at = r.endTime;
      } else failed.push(`${pet?.name}: ${r.error}`);
    }
    if (failed.length > 0) {
      toast.warning(`Agendado: ${done.join(", ")}. Não coube: ${failed.length}`, { description: failed.join("\n"), duration: 12000 });
    } else {
      toast.success(`Visita agendada: ${done.join(" + ")}`);
    }
    setExtras([]);
    await afterSaved("Agendamento criado", done.slice(1), true);
  }

  /** 75: "Agendar sobreposto" no aviso */
  function confirmOverlap() {
    const c = ovConfirm;
    if (!c) return;
    start(async () => {
      if (c.overlayDates) {
        await saveSeries(c.overlayDates);
        setOvConfirm(null);
        return;
      }
      const r = await createManualBooking({ ...bookingData(), overlay: true });
      if (!r) return; // demonstração: o servidor redirecionou
      setOvConfirm(null);
      if (r.ok) await afterSaved("Agendamento sobreposto criado");
      else setError(r.error);
    });
  }


  return (
    <>
      {!controlled && readOnly && <ReadOnlyLink label="Novo agendamento" testid="btn-novo-agendamento-travado" />}
      {!controlled && !readOnly && (
        <Button className="h-11" onClick={openDialog} data-testid="btn-novo-agendamento">
          <Plus className="mr-1.5 h-4 w-4" /> Novo agendamento
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">Novo agendamento <Ajuda id="novo-agendamento" className="-ml-2" /></DialogTitle>
            <DialogDescription>Para clientes que marcaram por telefone ou no balcão. Já entra como confirmado.</DialogDescription>
          </DialogHeader>

          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {/* 1. Cliente: WhatsApp primeiro; achou = nome preenchido */}
            <section className="space-y-3" aria-labelledby="nb-sec-cliente">
              <h3 id="nb-sec-cliente" className="text-sm font-semibold">{petMode ? "Tutor" : "Cliente"}</h3>
              <div className="space-y-1.5">
                <Label htmlFor="nb-phone">WhatsApp</Label>
                <PhoneInput
                  id="nb-phone"
                  value={phone}
                  country={phoneCountry}
                  onChange={(v, c) => {
                    setPhone(v);
                    setPhoneCountry(c);
                  }}
                  testId="input-whatsapp-manual"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nb-name">
                  {lookup?.found === false && !name ? "Nome (cliente novo)" : "Nome do cliente"}
                </Label>
                <CustomerSearch
                  id="nb-name"
                  value={name}
                  onChange={setName}
                  // escolher preenche nome + WhatsApp; os pacotes vêm pela busca do WhatsApp
                  onPick={(c) => {
                    setName(c.name);
                    setPhoneCountry(cleanCountry(c.phoneCountry));
                    setPhone(displayPhone(c.phone, cleanCountry(c.phoneCountry)));
                  }}
                  onDigitsOnly={(digits) => {
                    setPhone(displayPhone(normalizePhone(digits, phoneCountry), phoneCountry));
                    setName("");
                  }}
                  onClear={() => {
                    setName("");
                    setPhone("");
                  }}
                />
                <p className="min-h-5 text-xs text-muted-foreground" aria-live="polite" data-testid="status-cliente-manual">
                  {lookingUp && phoneKey ? (
                    "Procurando cliente…"
                  ) : lookup?.found ? (
                    <span className="inline-flex items-center gap-1 text-green-700">
                      <UserRound className="h-3.5 w-3.5" /> Cliente cadastrado
                    </span>
                  ) : lookup?.found === false ? (
                    "Cliente novo: confira o nome. O cadastro é feito ao salvar."
                  ) : (
                    "Digite o WhatsApp ou busque pelo nome."
                  )}
                </p>
              </div>
            </section>

            {/* 1b. Pet (64, banho e tosa): quem vai ser atendido */}
            {petMode && phoneOk && lookup && (
              <section className="space-y-2" aria-labelledby="nb-sec-pet" data-testid="opcoes-pet-manual">
                <h3 id="nb-sec-pet" className="flex items-center gap-1.5 text-sm font-semibold">
                  <PawPrint className="h-4 w-4 text-primary" /> Pet
                </h3>
                {donePets.length > 0 && (
                  <p className="text-xs text-green-700" data-testid="pets-agendados">
                    <Check className="mr-1 inline h-3.5 w-3.5" /> Já agendado: {donePets.join(", ")}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {pets.map((p) => {
                    const on = petId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          setPetId(on ? null : p.id);
                          setNewPetName("");
                        }}
                        className={cn(
                          "min-h-11 rounded-full border px-4 text-sm font-medium",
                          on ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                          donePets.includes(p.name) && !on && "opacity-60",
                        )}
                        data-testid="btn-escolher-pet"
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
                {!petId && (
                  <div className="space-y-1.5">
                    <Label htmlFor="nb-pet-novo">{pets.length ? "Ou cadastre outro pet" : "Nome do pet"}</Label>
                    <Input
                      id="nb-pet-novo"
                      className="h-11"
                      maxLength={60}
                      value={newPetName}
                      placeholder="ex.: Thor"
                      onChange={(e) => setNewPetName(e.target.value)}
                      data-testid="input-pet-novo"
                    />
                    {newPetName.trim() && (
                      <div className="pt-1">
                        <PetSizeCoatFields size={newPetSize} coatType={newPetCoat} onSize={setNewPetSize}
                          onCoatType={setNewPetCoat} idPrefix="nb-pet-novo" />
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      O pet é cadastrado ao salvar, já com porte e pelagem (eles definem o valor e o tempo). O resto completa depois, na ficha do tutor.
                    </p>
                  </div>
                )}
                {chosenPet && chosenPetIncomplete && (
                  <PetCompleteBlock pet={chosenPet} onDone={(size, coatType) => petCompleted(chosenPet.id, size, coatType)} />
                )}
                {/* 91: outros pets do tutor na mesma visita (em sequência, mesmo profissional) */}
                {chosenPet && !chosenPetIncomplete && pets.length > 1 && (
                  <div className="space-y-2 rounded-xl border p-3" data-testid="visita-outros-pets">
                    <p className="flex items-center gap-1 text-sm font-medium">
                      Outros pets no mesmo horário <span className="font-normal text-muted-foreground">(opcional)</span>
                      <Ajuda id="visita-varios-pets" className="-my-2" />
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {pets.filter((p) => p.id !== petId).map((p) => {
                        const on = extras.some((e) => e.petId === p.id);
                        const incomplete = petIncomplete(p);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            aria-pressed={on}
                            disabled={incomplete && !on}
                            onClick={() => toggleExtra(p.id)}
                            className={cn(
                              "min-h-11 rounded-full border px-4 text-sm font-medium disabled:opacity-50",
                              on ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                            )}
                            data-testid={`btn-pet-extra-${p.id}`}
                          >
                            {on ? <Check className="mr-1 inline h-3.5 w-3.5" /> : <Plus className="mr-1 inline h-3.5 w-3.5" />}
                            {p.name}
                            {incomplete ? " (complete o cadastro)" : ""}
                          </button>
                        );
                      })}
                    </div>
                    {extras.map((e) => {
                      const pet = pets.find((p) => p.id === e.petId);
                      const terms = e.serviceId ? extraTerms(e.petId, e.serviceId) : null;
                      return (
                        <div key={e.petId} className="space-y-1.5 rounded-lg bg-secondary/40 p-2">
                          <Label htmlFor={`nb-extra-${e.petId}`}>Serviço de {pet?.name}</Label>
                          <Select
                            value={e.serviceId || undefined}
                            onValueChange={(v) => setExtras((list) => list.map((x) => (x.petId === e.petId ? { ...x, serviceId: v } : x)))}
                          >
                            <SelectTrigger id={`nb-extra-${e.petId}`} className="h-11" data-testid={`select-servico-pet-extra-${e.petId}`}>
                              <SelectValue placeholder="Escolha o serviço" />
                            </SelectTrigger>
                            <SelectContent className="max-h-64">
                              {services.map((sv) => (
                                <SelectItem key={sv.id} value={sv.id}>
                                  {sv.kind === "combo" ? "Combo " : ""}{sv.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {terms && (
                            <p className="text-xs text-muted-foreground">
                              {brl(terms.price)} · {duration(terms.duration)} pelo porte de {pet?.name}. Entra logo depois do anterior, com o mesmo profissional.
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {extras.length > 0 && (
                      <p className="text-xs text-muted-foreground" data-testid="visita-tempo-total">
                        Os horários abaixo já contam o tempo de todos os pets{visitTotal ? ` (${duration(visitTotal)} no total)` : ""}.
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* 2. Pacote (opcional) */}
            {(packages.length > 0 || (canSellPackages && phoneOk)) && (
              <section className="space-y-2" aria-labelledby="nb-sec-pacote" data-testid="opcoes-pacote-manual">
                <h3 id="nb-sec-pacote" className="text-sm font-semibold">
                  Pacote <span className="font-normal text-muted-foreground">(opcional)</span>
                </h3>

                {packages.map((p) => {
                  const expired = !!p.expires_at && p.expires_at < date;
                  const using = packageId === p.id;
                  const usingItem = using ? p.items.find((i) => i.serviceId === serviceId) : null;
                  return (
                    <div
                      key={p.id}
                      className={cn("space-y-2 rounded-xl border p-3", using ? "border-primary bg-secondary/50" : "border-primary/30 bg-secondary/20")}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 text-sm">
                          <p className="font-semibold">{p.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {p.items.map((i) => `${i.serviceName}: restam ${i.remaining}`).join(" · ")}
                            {p.expires_at && ` · ${expired ? "vence antes desta data" : `vale até ${br(p.expires_at)}`}`}
                          </p>
                        </div>
                        {using ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="tap-target h-10"
                            onClick={() => setPackageId(null)}
                            data-testid={`btn-nao-usar-pacote-${p.id}`}
                          >
                            <X className="mr-1 h-4 w-4" /> Não usar
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="tap-target h-10"
                            disabled={expired}
                            onClick={() => applyPackage(p)}
                            data-testid={`btn-usar-pacote-${p.id}`}
                          >
                            <Package className="mr-1 h-4 w-4" /> Usar pacote
                          </Button>
                        )}
                      </div>
                      {using && usingItem && (
                        <p className="flex items-center gap-1 text-xs font-medium text-green-700">
                          <Check className="h-3.5 w-3.5" /> Usando 1 sessão de {usingItem.serviceName}
                        </p>
                      )}
                      {packageChoosing === p.id && !using && (
                        <div className="flex flex-wrap gap-2" data-testid={`servicos-pacote-${p.id}`}>
                          <p className="w-full text-xs text-muted-foreground">Qual serviço do pacote?</p>
                          {p.items.map((i) => (
                            <Button
                              key={i.serviceId}
                              type="button"
                              variant="outline"
                              className="h-11"
                              onClick={() => applyPackage(p, i.serviceId)}
                              data-testid={`btn-pacote-servico-${i.serviceId}`}
                            >
                              {i.serviceName} · restam {i.remaining}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* vender pacote sem sair da Agenda (mesmo diálogo da ficha do cliente) */}
                {canSellPackages && phoneOk && (
                  packagesAccess ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 w-full"
                      disabled={saleLoading}
                      onClick={openSale}
                      data-testid="btn-vender-pacote-agenda"
                    >
                      {saleLoading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Package className="mr-1.5 h-4 w-4" />}
                      Vender pacote
                    </Button>
                  ) : (
                    <Button asChild variant="outline" className="h-11 w-full" data-testid="btn-liberar-pacotes-agenda">
                      <Link href="/admin/assinatura">
                        <Lock className="mr-1.5 h-4 w-4" /> Vender pacote · requer o plano Profissional do Genix
                      </Link>
                    </Button>
                  )
                )}
              </section>
            )}

            {/* 3. Serviço (inclui combos) */}
            <div className="space-y-1.5">
              <Label>Serviço</Label>
              <Select value={serviceId} onValueChange={(v) => changeService(v)}>
                <SelectTrigger className="h-11" data-testid="select-servico-manual"><SelectValue placeholder="Escolha o serviço" /></SelectTrigger>
                <SelectContent>
                  {serviceList.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.kind === "combo" ? "Combo " : ""}{s.name} · {duration(petDurationOf(s.id) ?? s.duration_min)} ·{" "}
                      {pkg?.items.some((i) => i.serviceId === s.id) ? "pelo pacote" : listPrice(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {/* 89: porte e pelagem do atendimento (vem marcado o da ficha do pet; dá para trocar) */}
              {petMode && service && vOptions.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <Label className="flex items-center gap-1.5">
                    <PawPrint className="h-3.5 w-3.5 text-primary" aria-hidden /> Porte e pelagem
                  </Label>
                  <Select value={vKey || "none"} onValueChange={(v) => setVKey(v === "none" ? "" : v)}>
                    <SelectTrigger className="h-11" data-testid="select-porte-pelagem"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {petForVariant?.size ? "Pela ficha do pet" : "Valor normal do serviço"}
                      </SelectItem>
                      {vOptions.map((o) => {
                        const t = variants ? variantTerms(service.id, variants, o) : null;
                        return (
                          <SelectItem key={toVariantKey(o.size, o.coat)} value={toVariantKey(o.size, o.coat)}>
                            {variantLabel(o.size, o.coat)}
                            {t ? ` · ${brl(t.price)} · ${duration(t.duration)}` : ""}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {vTerms && chosenVariant && (
                    <p className="text-xs text-muted-foreground" data-testid="preco-pet-agendamento">
                      Para {petLabel || "este pet"}: <strong className="text-foreground">{brl(vTerms.price)}</strong> ·{" "}
                      <strong className="text-foreground">{duration(vTerms.duration)}</strong>. Os horários abaixo já contam com esse tempo.
                    </p>
                  )}
                </div>
              )}
              {/* sem opções no serviço: valor e tempo pela ficha do pet (76/88) */}
              {petMode && service && vOptions.length === 0 && petPriceOf(service.id) && (
                <p className="flex items-start gap-1.5 text-xs text-muted-foreground" data-testid="preco-pet-agendamento">
                  <PawPrint className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>
                    Valor para {petLabel || "este pet"}{petPriceWhy(petPriceOf(service.id)!.source)}:{" "}
                    <strong className="text-foreground">{brl(petPriceOf(service.id)!.price)}</strong> · preço normal {brl(service.price)}
                  </span>
                </p>
              )}
            </div>

            {/* 4. Data e horário */}
            <section className="space-y-3" aria-labelledby="nb-sec-horario">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label id="nb-sec-horario">Data</Label>
                  <Popover open={calOpen} onOpenChange={setCalOpen}>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" className="h-11 justify-start gap-2 font-normal" data-testid="btn-data-manual">
                        <CalendarDays className="h-4 w-4 text-primary" />
                        {format(parseISO(date), "EEE, dd/MM/yyyy", { locale: ptBR })}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        locale={ptBR}
                        selected={parseISO(date)}
                        onSelect={(d) => {
                          if (!d) return;
                          setDate(format(d, "yyyy-MM-dd"));
                          setCalOpen(false);
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                {serviceId && !fitAccess && (
                  <Link
                    href="/admin/assinatura"
                    className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-primary"
                    data-testid="link-liberar-encaixe"
                  >
                    <Lock className="h-4 w-4" /> Encaixe · {minPlanLabel(LOCKED_FEATURES.encaixe.minPlan)}
                  </Link>
                )}
                {serviceId && fitAccess && (
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-primary"
                      checked={fit}
                      onChange={(e) => {
                        setFit(e.target.checked);
                        if (e.target.checked) setOverlay(false);
                        if (e.target.checked && !fitTime && time) setFitTime(time);
                      }}
                      data-testid="check-encaixe-manual"
                    />
                    Encaixe (fora da lista)
                  </label>
                )}
                {serviceId && <Ajuda id="encaixe" className="-ml-2 self-center" />}
              </div>

              {!serviceId ? (
                <p className="rounded-lg bg-secondary/40 p-3 text-sm text-muted-foreground">Escolha o serviço para ver os horários livres.</p>
              ) : overlay ? null : fit ? (
                <div className="space-y-1.5">
                  <Label>Horário do encaixe</Label>
                  <Select value={fitTime} onValueChange={setFitTime}>
                    <SelectTrigger className="h-11 w-40" data-testid="select-horario-manual"><SelectValue placeholder="--:--" /></SelectTrigger>
                    <SelectContent className="max-h-64">
                      {times.map((t) => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Sem conferir o expediente. Bloqueios e horários ocupados continuam valendo.
                  </p>
                </div>
              ) : slotsError ? (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{slotsError}</p>
              ) : !slots ? (
                <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground" data-testid="horarios-carregando">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando horários…
                </p>
              ) : slots.length === 0 ? (
                <p className="rounded-lg bg-secondary/40 p-3 text-sm text-muted-foreground" data-testid="sem-horarios-manual">
                  Nenhum horário livre nesta data{service ? ` para ${service.name}` : ""}. Escolha outra data{fitAccess ? " ou use o encaixe" : ""}.
                </p>
              ) : (
                <div
                  role="radiogroup"
                  aria-label="Horários livres"
                  className="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto p-0.5 sm:grid-cols-5"
                  data-testid="grade-horarios-manual"
                >
                  {slots.map((s) => {
                    const sel = time === s.time;
                    const many = s.professionalIds.length;
                    return (
                      <button
                        key={s.time}
                        type="button"
                        role="radio"
                        aria-checked={sel}
                        aria-label={many > 1 ? `${s.time}, ${many} profissionais livres` : s.time}
                        onClick={() => setTime(s.time)}
                        className={cn(
                          "h-11 rounded-lg border text-sm font-medium tabular-nums transition-colors",
                          sel ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/60"
                        )}
                        data-testid={`btn-horario-${s.time.replace(":", "")}`}
                      >
                        {s.time}
                        {many > 1 && (
                          <span className={cn("ml-1 text-xs font-normal", sel ? "text-primary-foreground/80" : "text-muted-foreground")}>
                            · {many}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 4b. Encaixe sobreposto (50/51): matriz, recepção e profissional (na própria agenda) */}
            {canOverlay && serviceId && !fitAccess && (
              <Link
                href="/admin/assinatura"
                className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed p-3 text-sm text-muted-foreground hover:text-primary"
                data-testid="link-liberar-encaixe-sobreposto"
              >
                <Lock className="h-4 w-4 shrink-0" /> Encaixe sobreposto · {minPlanLabel(LOCKED_FEATURES.encaixe.minPlan)}
              </Link>
            )}
            {canOverlay && serviceId && fitAccess && (
              <div className={cn("space-y-3 rounded-xl border p-3", overlay && "border-dashed border-primary/60")}>
                <div className="flex items-center gap-1">
                  <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm font-semibold">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 accent-primary"
                      checked={overlay}
                      onChange={(e) => {
                        setOverlay(e.target.checked);
                        if (e.target.checked) {
                          setFit(false);
                          setRepeat(false);
                          if (!ovTime) setOvTime(fitTime || time);
                        }
                      }}
                      data-testid="check-encaixe-sobreposto"
                    />
                    <Layers2 className="h-4 w-4 shrink-0 text-primary" />
                    <span>
                      Encaixe sobreposto <span className="font-normal text-muted-foreground">(por cima de outro atendimento)</span>
                    </span>
                  </label>
                  <Ajuda id="encaixe-sobreposto" />
                </div>

                {overlay && (
                  <>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="nb-ov-time">Horário</Label>
                        <Input
                          id="nb-ov-time"
                          type="time"
                          className="h-11 w-36"
                          value={ovTime}
                          onChange={(e) => setOvTime(e.target.value.slice(0, 5))}
                          data-testid="input-sobreposto-horario"
                        />
                      </div>
                      <div className="min-w-0 flex-1 basis-40 space-y-1.5">
                        <Label>Profissional</Label>
                        {onlyOne ? (
                          <p className="flex min-h-11 items-center rounded-lg border bg-secondary/30 px-3 text-sm" data-testid="profissional-fixo-sobreposto">
                            {professionals[0].name}
                          </p>
                        ) : (
                          <Select value={professionalId} onValueChange={setProfessionalId}>
                            <SelectTrigger className="h-11" data-testid="select-profissional-sobreposto"><SelectValue placeholder="Escolha" /></SelectTrigger>
                            <SelectContent>
                              {professionals.map((p) => (
                                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>
                    <OverlayPreview
                      serviceId={serviceId}
                      professionalId={professionalId}
                      date={date}
                      time={ovTime}
                      onReady={setOvOk}
                    />
                  </>
                )}
              </div>
            )}

            {/* 5. Profissional: só os livres no horário */}
            {chosenTime && serviceId && !overlay && (
              <div className="space-y-1.5">
                <Label>Profissional</Label>
                {freeIds === null ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Conferindo quem está livre…
                  </p>
                ) : freePros.length === 0 ? (
                  <p className="rounded-lg bg-secondary/40 p-3 text-sm text-muted-foreground" data-testid="sem-profissional-manual">
                    Nenhum profissional livre às {chosenTime} para este serviço.
                  </p>
                ) : onlyOne ? (
                  <p className="flex min-h-11 items-center rounded-lg border bg-secondary/30 px-3 text-sm" data-testid="profissional-fixo-manual">
                    {freePros[0].name}
                    {!freeIds.includes(freePros[0].id) && <span className="ml-1 text-muted-foreground">· ocupado nesse horário</span>}
                  </p>
                ) : (
                  <Select value={professionalId} onValueChange={setProfessionalId}>
                    <SelectTrigger className="h-11" data-testid="select-profissional-manual"><SelectValue placeholder="Escolha o profissional" /></SelectTrigger>
                    <SelectContent>
                      {freePros.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                          {!freeIds.includes(p.id) && " · ocupado"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {busyChoosable && !!professionalId && !freeIds?.includes(professionalId) && (
                  <p className="flex items-start gap-1.5 text-xs text-amber-800" data-testid="aviso-profissional-ocupado">
                    <Layers2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Já tem atendimento nesse horário. Ao salvar, o sistema pergunta se quer agendar por cima.
                  </p>
                )}
              </div>
            )}

            {/* 5b. Leva e traz (4a): matriz e recepção; 90: depois do horário e do profissional (a rota depende deles) */}
            {canTransport && phoneOk && lookup && (
              <section className="space-y-2" aria-labelledby="nb-sec-transporte" data-testid="opcoes-leva-traz">
                <h3 id="nb-sec-transporte" className="flex items-center gap-1.5 text-sm font-semibold">
                  <Car className="h-4 w-4 text-primary" /> Leva e traz
                </h3>
                <div className="flex flex-wrap gap-2">
                  {TRANSPORT_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      aria-pressed={transport === o.value}
                      onClick={() => pickTransport(o.value)}
                      className={cn(
                        "min-h-11 rounded-full border px-4 text-sm font-medium",
                        transport === o.value ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                      )}
                      data-testid={`btn-leva-traz-${o.value}`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                {transport !== "nenhum" && (
                  <div className="space-y-3 rounded-xl border bg-secondary/30 p-3">
                    <p className="text-sm font-medium">Endereço do tutor</p>
                    <AddressFields value={address} onChange={changeAddress} districts={districts} testPrefix="input-endereco-tutor" />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="nb-taxa">Taxa (R$)</Label>
                        <Input id="nb-taxa" className="h-11" inputMode="decimal" placeholder="0,00" value={fee}
                          onChange={(e) => setFee(e.target.value.replace(/[^\d,.]/g, "").slice(0, 8))} data-testid="input-taxa-leva-traz" />
                      </div>
                    </div>
                    {drivers && drivers.length > 1 && (
                      <div className="space-y-1.5">
                        <Label htmlFor="nb-motorista">Motorista</Label>
                        <Select value={driverId || AUTO_DRIVER} onValueChange={(v) => setDriverId(v === AUTO_DRIVER ? "" : v)}>
                          <SelectTrigger id="nb-motorista" className="h-11" data-testid="select-motorista-agendamento"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={AUTO_DRIVER}>Automático (livre no horário)</SelectItem>
                            {drivers.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {drivers && drivers.length === 1 && (
                      <p className="text-xs text-muted-foreground">Motorista: <strong>{drivers[0].name}</strong></p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      A taxa soma na comanda do dia (no pacote com leva e traz fixo, no total do pacote). Sem taxa, fica isento. O endereço fica salvo na ficha do tutor.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* 6. Observações e repetir */}
            <div className="space-y-1.5">
              <Label htmlFor="nb-notes">Observações (opcional)</Label>
              <Textarea id="nb-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 500))} />
            </div>

            {/* Repetir (recorrência) — Profissional e Equipe (67) */}
            {overlay ? null : fitAccess ? (
              <div className="space-y-3 rounded-xl border p-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-primary"
                    checked={repeat}
                    onChange={(e) => setRepeat(e.target.checked)}
                    data-testid="check-repetir"
                  />
                  <Repeat className="h-4 w-4 text-primary" /> Repetir este horário
                  <Ajuda id="repetir" className="ml-auto" />
                </label>

                {repeat && (
                  <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                    <div className="space-y-1.5">
                      <Label>Frequência</Label>
                      <Select value={frequency} onValueChange={(v) => setFrequency(v as SeriesFrequency)}>
                        <SelectTrigger className="h-11" data-testid="select-frequencia"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(FREQUENCY_LABEL) as SeriesFrequency[]).map((f) => (
                            <SelectItem key={f} value={f}>{FREQUENCY_LABEL[f]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="nb-count">Vezes</Label>
                      <Input
                        id="nb-count"
                        className="h-11 w-20"
                        inputMode="numeric"
                        value={count}
                        onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 2))}
                        data-testid="input-vezes"
                      />
                    </div>
                    {frequency === "monthly" && Number(date.slice(8)) >= 29 && (
                      <p className="col-span-2 text-xs text-muted-foreground">
                        Nos meses sem esse dia, o horário cai no último dia do mês.
                      </p>
                    )}
                  </div>
                )}

                {repeat && preview && (
                  <div className="space-y-2" data-testid="previa-recorrencia">
                    {packageShort !== null && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                        <span>
                          Só cabem {packageShort} {packageShort === 1 ? "sessão" : "sessões"} no pacote
                          {preview.packageExpires ? ` até ${br(preview.packageExpires)}` : ""}.
                        </span>
                        {packageShort > 0 && (
                          <Button type="button" size="sm" variant="outline" className="h-10" onClick={() => setCount(String(packageShort))} data-testid="btn-ajustar-vezes">
                            Usar {packageShort}
                          </Button>
                        )}
                      </div>
                    )}
                    <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg bg-secondary/40 p-2 text-sm">
                      {preview.dates.map((d) =>
                        overlapAllowed && d.overlaps ? (
                          // 75: ocupada, mas dá para agendar por cima (confirmação ao criar)
                          <li key={d.seq} className="flex flex-wrap items-center gap-x-2" data-testid={`previa-data-${d.seq}`}>
                            <Layers2 className="h-4 w-4 shrink-0 text-amber-700" />
                            <span>{shortDate(d.date)} às {chosenTime}</span>
                            <span className="text-xs text-amber-800">
                              sobrepõe {d.overlaps.map((o) => `${o.customer} (${o.start}–${o.end})`).join(", ")}
                            </span>
                          </li>
                        ) : (
                          <li key={d.seq} className="flex items-center gap-2" data-testid={`previa-data-${d.seq}`}>
                            {d.issue ? <X className="h-4 w-4 shrink-0 text-destructive" /> : <Check className="h-4 w-4 shrink-0 text-green-700" />}
                            <span className={cn(d.issue && "text-muted-foreground line-through")}>{shortDate(d.date)} às {chosenTime}</span>
                            {d.issue && <span className="text-xs text-destructive">{SKIP_REASON[d.issue] ?? d.issue}</span>}
                          </li>
                        )
                      )}
                    </ul>
                    <p className="text-xs text-muted-foreground">
                      {overlapDates.length > 0 ? "Datas sobrepostas pedem confirmação ao criar. " : ""}
                      Datas com ✕ serão puladas (sem data extra no fim).
                      {packageId ? " Sessão pulada não usa o saldo do pacote." : ""}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/admin/assinatura"
                className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed p-3 text-sm text-muted-foreground hover:text-foreground"
                data-testid="link-repetir-bloqueado"
              >
                <Lock className="h-4 w-4 text-primary" /> Repetir este horário · {minPlanLabel(LOCKED_FEATURES.recorrencia.minPlan)}
              </Link>
            )}

            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-destructive">{error}</p>}

            <Button
              type="submit"
              className="h-12 w-full text-base"
              disabled={
                pending || !serviceId || !professionalId || !chosenTime ||
                (overlay
                  ? !ovOk
                  : (!freeIds?.includes(professionalId) && !(busyChoosable && freeIds !== null && !!professionalId)) ||
                    (repeat && !!preview && (okDates.length === 0 || packageShort !== null)))
              }
              data-testid="btn-salvar-agendamento-manual"
            >
              {pending ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : overlay ? (
                "Revisar encaixe sobreposto"
              ) : !repeat ? (
                "Revisar e salvar"
              ) : !preview ? (
                "Ver datas"
              ) : (
                `Criar ${okDates.length} ${okDates.length === 1 ? "agendamento" : "agendamentos"}`
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={review}
        onOpenChange={setReview}
        title="Conferir agendamento"
        description={
          <span className="block space-y-1.5 text-left">
            {summaryRows().map((r) => (
              <span key={r.label} className="flex gap-2 text-sm">
                <span className="w-24 shrink-0 text-muted-foreground">{r.label}</span>
                <span className="min-w-0 break-words font-medium text-foreground">{r.value}</span>
              </span>
            ))}
          </span>
        }
        confirmLabel="Confirmar agendamento"
        cancelLabel="Voltar e corrigir"
        pending={pending}
        onConfirm={createNow}
        testId="resumo-agendamento"
      />

      <OverlapConfirmDialog
        open={!!ovConfirm}
        onOpenChange={(o) => !o && setOvConfirm(null)}
        items={ovConfirm?.items ?? []}
        pending={pending}
        onConfirm={confirmOverlap}
      />

      {sale && (
        <SellPackageDialog
          open={saleOpen}
          onOpenChange={setSaleOpen}
          customerId={sale.customerId}
          templates={sale.templates}
          professionals={sale.professionals}
          onSold={afterSale}
          renewEnabled={sale.renewEnabled}
          pets={petMode ? pets : undefined}
          defaultPetId={petId}
        />
      )}
    </>
  );
}
