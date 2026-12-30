/** Marcas redondas para o eixo de um gráfico, em centavos. Sempre inclui o zero. */
export function escala(valores: number[]): number[] {
  const min = Math.min(0, ...valores), max = Math.max(0, ...valores);
  if (min === max) return [0, 10_000];
  const bruto = Math.max((max - min) / 4, 100);
  const base = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 5, 10].map((n) => n * base).find((n) => n >= bruto)!;
  const inicio = Math.floor(min / passo), fim = Math.ceil(max / passo);
  return Array.from({ length: fim - inicio + 1 }, (_, i) => (inicio + i) * passo);
}
