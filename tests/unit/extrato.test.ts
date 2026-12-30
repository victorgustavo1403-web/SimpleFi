import { expect, it } from "vitest";
import { lerExtrato, lerNumero } from "../../shared/extrato.ts";

const semChave = (t: string) => lerExtrato(t).map(({ data, valor, descricao }) => [data, valor, descricao]);

it("lê valores no formato brasileiro e no americano", () => {
  for (const [texto, centavos] of [["1.234,56", 123456], ["-1234.56", -123456], ["1,234.56", 123456], ["R$ 10,00", 1000], ["-R$ 0,75", -75],
    ["1.234", 123400], ["8", 800], ["+5,5", 550], ["0.10", 10], ["12,00-", -1200]] as const) expect(lerNumero(texto), texto).toBe(centavos);
  for (const texto of ["", "abc", "10/12", "-"]) expect(lerNumero(texto), texto).toBeNull();
});

const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203120000[-3:BRT]<TRNAMT>-20.00<FITID>A1<MEMO>Compra &amp; caf&eacute;
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261204</DTPOSTED><TRNAMT>7,00</TRNAMT><FITID>A2</FITID><NAME>Pix recebido: "Ana"</NAME>
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

it("lê OFX com e sem fechamento das marcas", () => {
  expect(semChave(ofx)).toEqual([["2026-12-03", -2000, "Compra & caf&eacute;"], ["2026-12-04", 700, "Pix recebido: Ana"]]);
});

it("lê CSV com linhas antes do cabeçalho, como o do Inter", () => {
  const csv = `Extrato Conta Corrente\nConta ;123\nPeríodo ;01/12/2026 a 31/12/2026\nSaldo ;50,00\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n04/12/2026;Pix recebido;"Ana; Maria";1.200,00;1.250,00\n03/12/2026;Compra no débito;Padaria;-20,00;50,00\n`;
  expect(semChave(csv)).toEqual([["2026-12-04", 120000, "Pix recebido Ana; Maria"], ["2026-12-03", -2000, "Compra no débito Padaria"]]);
});

it("lê CSV com vírgula, como o do Nubank, e colunas separadas de crédito e débito", () => {
  expect(semChave("Data,Valor,Identificador,Descrição\n01/12/2026,-45.90,abc,Mercado Bom\n")).toEqual([["2026-12-01", -4590, "Mercado Bom"]]);
  expect(semChave("Data;Histórico;Crédito;Débito\n01/12/26;Salário;100,00;\n02/12/26;Luz;;30,00\n"))
    .toEqual([["2026-12-01", 10000, "Salário"], ["2026-12-02", -3000, "Luz"]]);
});

it("as chaves são estáveis, e duas compras iguais no mesmo dia continuam sendo duas", () => {
  const csv = "Data;Descrição;Valor\n01/12/2026;Café;-5,00\n01/12/2026;Café;-5,00\n";
  const chaves = lerExtrato(csv).map((i) => i.chave);
  expect(new Set(chaves).size).toBe(2);
  expect(lerExtrato(csv).map((i) => i.chave)).toEqual(chaves);
});

it("explica quando o arquivo não serve", () => {
  expect(() => lerExtrato("qualquer coisa")).toThrow(/Não reconheci/);
  expect(() => lerExtrato("Data;Descrição;Valor\n")).toThrow(/Não encontrei/);
  expect(() => lerExtrato("Data;Tipo;Descrição;Categoria;Conta;Conta de destino;Valor\n")).toThrow(/exportado pelo SimpleFi/);
});
