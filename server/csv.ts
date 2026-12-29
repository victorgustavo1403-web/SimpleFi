// Formato que o Excel em português abre direto: ponto e vírgula, vírgula decimal e marca de UTF-8.

/** Texto que começa com estes sinais viraria fórmula na planilha. */
const FORMULA = /^[=+\-@\t\r]/;

function celula(valor: string): string {
  const texto = FORMULA.test(valor) ? `'${valor}` : valor;
  return /[;"\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

export function montarCsv(linhas: string[][]): string {
  return "\uFEFF" + linhas.map((l) => l.map(celula).join(";") + "\r\n").join("");
}
