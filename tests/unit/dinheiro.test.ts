import { describe, expect, it } from "vitest";
import { centavosParaCampo, formatarCentavos, lerSaldo, lerValor } from "../../shared/dinheiro.ts";

describe("lerValor", () => {
  it.each([
    ["45,90", 4590], ["45.9", 4590], ["45", 4500], ["0,05", 5], ["1.234", 123400],
    ["1.234,56", 123456], ["R$ 1.234.567,89", 123456789], [" 10 ", 1000], ["1234,5", 123450],
  ])("lê %s", (texto, centavos) => expect(lerValor(texto)).toBe(centavos));

  it.each(["", "abc", "-5", "1,234", "12.34.56", "1,2,3", "1e5"])("recusa %j", (t) => expect(lerValor(t)).toBeNull());

  it("volta ao mesmo valor depois de ir para o campo", () => {
    for (const c of [1, 10, 99, 1990, 4590, 123456]) expect(lerValor(centavosParaCampo(c))).toBe(c);
  });
});

it("formata em reais", () => {
  expect(formatarCentavos(123456).replace(/\s/g, " ")).toBe("R$ 1.234,56");
});

it.each([["", 0], ["-20,50", -2050], ["− 5", -500], ["1.000", 100000], ["-0", 0], ["--5", null], ["abc", null]])(
  "lê o saldo %j", (texto, centavos) => expect(lerSaldo(texto)).toBe(centavos));

it("mostra saldo negativo no campo", () => {
  expect(centavosParaCampo(-2050)).toBe("-20,50");
  expect(centavosParaCampo(-5)).toBe("-0,05");
});
