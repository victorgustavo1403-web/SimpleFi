import { dataValida } from "./datas.ts";

/** Uma linha do extrato. `valor` em centavos, negativo quando o dinheiro sai. */
export interface ItemExtrato {
  data: string;
  valor: number;
  descricao: string;
  /** Identifica a linha: o mesmo arquivo lido duas vezes gera as mesmas chaves */
  chave: string;
}

export const MAX_ITENS = 2000;

export const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** "1.234,56", "-1234.56" ou "R$ 10,00" em centavos */
export function lerNumero(texto: string): number | null {
  const t = texto.replace(/R\$|\s/g, "").replace("−", "-");
  if (!/^[-+]?[\d.,]*\d[-+]?$/.test(t)) return null;
  const negativo = t.includes("-");
  const n = t.replace(/[-+]/g, "");
  const corte = Math.max(n.lastIndexOf(","), n.lastIndexOf("."));
  const casas = corte < 0 ? 0 : n.length - corte - 1;
  // O último separador é o decimal, a não ser um ponto sozinho antes de três números: 1.234
  const decimal = corte >= 0 && (casas <= 2 || (n[corte] === "," ? n.includes(".") || casas !== 3 : n.includes(",")));
  const inteiro = (decimal ? n.slice(0, corte) : n).replace(/[.,]/g, "") || "0";
  const centavos = Number(inteiro) * 100 + (decimal ? Math.round(Number(`0.${n.slice(corte + 1) || "0"}`) * 100) : 0);
  return Number.isSafeInteger(centavos) ? (negativo && centavos ? -centavos : centavos) : null;
}

function lerData(texto: string): string | null {
  const t = texto.trim();
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(t);
  const iso = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(t);
  const [a, m, d] = br ? [br[3]!.length === 2 ? `20${br[3]}` : br[3]!, br[2]!, br[1]!] : iso ? [iso[1]!, iso[2]!, iso[3]!] : ["", "", ""];
  const data = `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return dataValida(data) ? data : null;
}

const limpar = (t: string) => t.replace(/"/g, "").replace(/\s+/g, " ").trim().slice(0, 120);

function lerOfx(texto: string) {
  const entidades: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&nbsp;": " " };
  return texto.split(/<STMTTRN>/i).slice(1).flatMap((bloco) => {
    const campo = (nome: string) => (new RegExp(`<${nome}>([^<\\r\\n]*)`, "i").exec(bloco)?.[1] ?? "")
      .replace(/&\w+;/g, (e) => entidades[e.toLowerCase()] ?? e).trim();
    const data = lerData(campo("DTPOSTED")), valor = lerNumero(campo("TRNAMT"));
    if (!data || !valor) return [];
    return [{ data, valor, descricao: limpar(campo("MEMO") || campo("NAME")), base: `ofx:${campo("FITID")}` }];
  });
}

/** Separa as colunas respeitando textos entre aspas */
function lerLinhas(texto: string, separador: string): string[][] {
  const linhas: string[][] = [[""]];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!, linha = linhas.at(-1)!;
    if (c === '"') {
      if (aspas && texto[i + 1] === '"') { linha[linha.length - 1] += '"'; i++; } else aspas = !aspas;
    } else if (!aspas && c === separador) linha.push("");
    else if (!aspas && c === "\n") linhas.push([""]);
    else if (c !== "\r") linha[linha.length - 1] += c;
  }
  return linhas;
}

function lerCsv(texto: string) {
  for (const separador of [";", ",", "\t"]) {
    const linhas = lerLinhas(texto, separador);
    // Alguns bancos põem nome, conta e saldo antes do cabeçalho
    for (let i = 0; i < Math.min(linhas.length, 40); i++) {
      const nomes = linhas[i]!.map((c) => semAcento(c).trim());
      const achar = (r: RegExp) => nomes.findIndex((n) => r.test(n));
      const data = achar(/^(data|date|dt)\b/), valor = achar(/^(valor|amount|value|quantia)\b/);
      const credito = achar(/^(credito|entradas?)\b/), debito = achar(/^(debito|saidas?)\b/);
      if (data < 0 || (valor < 0 && (credito < 0 || debito < 0))) continue;
      if (nomes.includes("conta de destino")) throw new Error("Este arquivo foi exportado pelo SimpleFi. Use o extrato baixado do banco.");
      const textos = nomes.flatMap((n, j) => j !== data && /descri|historico|title|memo|lancamento|detalhe|estabelecimento/.test(n) ? [j] : []);
      const tipo = achar(/^(tipo|d\/c|natureza)\b/);
      return linhas.slice(i + 1).flatMap((l) => {
        const quando = lerData(l[data] ?? "");
        let quanto = valor >= 0 ? lerNumero(l[valor] ?? "") : Math.abs(lerNumero(l[credito] ?? "") ?? 0) - Math.abs(lerNumero(l[debito] ?? "") ?? 0);
        if (!quando || !quanto) return [];
        if (tipo >= 0 && /^(d|debito|saida)$/.test(semAcento(l[tipo] ?? "").trim())) quanto = -Math.abs(quanto);
        const descricao = limpar([...new Set(textos.map((j) => (l[j] ?? "").trim()).filter(Boolean))].join(" "));
        return [{ data: quando, valor: quanto, descricao, base: `csv:${semAcento(descricao)}` }];
      });
    }
  }
  return null;
}

/** Lê um extrato OFX ou CSV. Lança erro com uma mensagem para a pessoa se não der. */
export function lerExtrato(texto: string): ItemExtrato[] {
  const t = texto.replace(/^\uFEFF/, "");
  const lidos = /<OFX>|<STMTTRN>/i.test(t) ? lerOfx(t) : lerCsv(t);
  if (!lidos) throw new Error("Não reconheci este arquivo. Baixe o extrato no site do banco em OFX ou CSV.");
  if (!lidos.length) throw new Error("Não encontrei movimentações neste arquivo.");
  if (lidos.length > MAX_ITENS) throw new Error(`O arquivo tem mais de ${MAX_ITENS} movimentações. Baixe um período menor.`);
  const vezes = new Map<string, number>();
  return lidos.map(({ base, ...item }) => {
    // Duas compras iguais no mesmo dia são duas compras: a contagem separa uma da outra
    const igual = `${base}:${item.data}:${item.valor}`;
    const n = (vezes.get(igual) ?? 0) + 1;
    vezes.set(igual, n);
    return { ...item, chave: `${igual}:${n}` };
  });
}
