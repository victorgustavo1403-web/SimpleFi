import { describe, expect, it } from "vitest";
import { centavosParaCampo, formatarCentavos, lerValor } from "../../shared/dinheiro.ts";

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
