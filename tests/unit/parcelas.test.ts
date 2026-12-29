import { expect, it } from "vitest";
import { dataDaParcela, dividirParcelas } from "../../shared/parcelas.ts";

it("divide sem perder nem criar centavos", () => {
  expect(dividirParcelas(10000, 3)).toEqual([3334, 3333, 3333]);
  expect(dividirParcelas(9000, 3)).toEqual([3000, 3000, 3000]);
  for (const total of [48, 99, 10001, 123457])
    for (let n = 1; n <= 48; n++) expect(dividirParcelas(total, n).reduce((s, v) => s + v, 0)).toBe(total);
});

it("mantém o dia, recuando em mês curto e virando o ano", () => {
  expect([0, 1, 2, 3].map((i) => dataDaParcela("2026-12-31", i))).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
});
