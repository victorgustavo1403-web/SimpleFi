// Datas são texto "AAAA-MM-DD" e meses "AAAA-MM", sem horário nem fuso.

const dois = (n: number) => String(n).padStart(2, "0");

export function dataLocal(d: Date = new Date()): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export function dataValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

export function mesValido(texto: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(texto);
}

export function somarMeses(mes: string, quantidade: number): string {
  const [ano = 0, m = 1] = mes.split("-").map(Number);
  const total = ano * 12 + (m - 1) + quantidade;
  return `${Math.floor(total / 12)}-${dois((total % 12) + 1)}`;
}

export function nomeDoMes(mes: string): string {
  const nome = new Date(`${mes}-01T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long", year: "numeric", timeZone: "UTC",
  });
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

/** "2026-12-05" -> "05/12" */
export const diaMes = (data: string) => `${data.slice(8)}/${data.slice(5, 7)}`;

export function rotuloDoDia(data: string, hoje: string): string {
  if (data === hoje) return "Hoje";
  return new Date(`${data}T12:00:00Z`).toLocaleDateString("pt-BR", {
    weekday: "short", day: "2-digit", month: "short", timeZone: "UTC",
  });
}
