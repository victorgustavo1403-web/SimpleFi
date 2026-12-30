import {
  ArrowRightLeft, Baby, BriefcaseBusiness, Bus, Car, Coins, Dumbbell, Gift, GraduationCap, HeartPulse, House, PartyPopper, PawPrint,
  PiggyBank, Plane, Receipt, Shirt, ShoppingCart, Smartphone, Tag, Utensils, Wrench,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import { TONS } from "../shared/categorias.ts";
import type { Cor, NomeIcone } from "../shared/categorias.ts";

const DESENHOS: Record<NomeIcone, LucideIcon> = {
  etiqueta: Tag, mercado: ShoppingCart, alimentacao: Utensils, carro: Car, onibus: Bus, casa: House, conta: Receipt, saude: HeartPulse,
  lazer: PartyPopper, estudos: GraduationCap, trabalho: BriefcaseBusiness, moedas: Coins, cofrinho: PiggyBank, presente: Gift, pet: PawPrint,
  viagem: Plane, roupa: Shirt, crianca: Baby, academia: Dumbbell, celular: Smartphone, ferramenta: Wrench,
};

/** Variáveis de cor da categoria, no tom vivo. */
export const pintar = (cor: Cor) => ({ "--cor": TONS[cor].fundo, "--tinta": TONS[cor].tinta }) as CSSProperties;

/** Bolinha com o ícone da categoria, na cor dela. Sem categoria, mostra uma transferência. */
export function Icone({ categoria: c }: { categoria?: { cor: Cor; icone: NomeIcone } }) {
  const Desenho = c ? DESENHOS[c.icone] : ArrowRightLeft;
  return (
    <span className="icone" aria-hidden="true" style={c && pintar(c.cor)}>
      <Desenho size="58%" />
    </span>
  );
}
