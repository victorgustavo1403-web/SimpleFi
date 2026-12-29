// Todo valor circula em centavos inteiros: 45,90 -> 4590.
// Assim não existe erro de arredondamento de número decimal.

const formatador = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarCentavos(centavos: number): string {
  return formatador.format(centavos / 100);
}

/** Centavos -> texto do campo de valor ("1234,56"). */
export function centavosParaCampo(centavos: number): string {
  const c = Math.abs(centavos);
  return `${centavos < 0 ? "-" : ""}${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;
}

/**
 * Lê o que a pessoa digitou no formato brasileiro.
 * "45,90" "45.9" "R$ 1.234,56" "1.234" (mil duzentos e trinta e quatro)
 * Devolve null quando não é um valor válido.
 */
export function lerValor(texto: string): number | null {
  let t = texto.replace(/R\$|\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replaceAll(".", "");
  t = t.replace(",", ".");
  const partes = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(t);
  if (!partes) return null;
  return Number(partes[1]) * 100 + Number((partes[2] ?? "").padEnd(2, "0"));
}

/** Como lerValor, mas aceita sinal de menos. Campo vazio vale zero. */
export function lerSaldo(texto: string): number | null {
  const t = texto.trim();
  if (t === "") return 0;
  const negativo = /^[-−]/.test(t);
  const valor = lerValor(negativo ? t.slice(1) : t);
  return valor && negativo ? -valor : valor;
}
