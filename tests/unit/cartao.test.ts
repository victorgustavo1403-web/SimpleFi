import { describe, expect, it } from "vitest";
import { datasDaFatura, diaNoMes, faturaDaCompra } from "../../shared/cartao.ts";

describe("faturaDaCompra", () => {
  it.each([
    ["antes do fechamento", "2026-12-09", 10, "2026-12"],
    ["no dia do fechamento", "2026-12-10", 10, "2027-01"],
    ["depois do fechamento, virando o ano", "2026-12-11", 10, "2027-01"],
    ["dia 31 em fevereiro, antes", "2026-02-27", 31, "2026-02"],
    ["dia 31 em fevereiro, no último dia", "2026-02-28", 31, "2026-03"],
    ["dia 31 em ano bissexto", "2028-02-28", 31, "2028-02"],
    ["dia 31 em mês de 30 dias", "2026-04-30", 31, "2026-05"],
  ])("%s", (_nome, data, fechamento, fatura) => expect(faturaDaCompra(data, fechamento)).toBe(fatura));
});

it("ajusta o dia ao tamanho do mês", () => {
  expect(diaNoMes("2026-02", 31)).toBe("2026-02-28");
  expect(diaNoMes("2028-02", 30)).toBe("2028-02-29");
  expect(diaNoMes("2026-12", 31)).toBe("2026-12-31");
});

it("vence no mesmo mês ou no seguinte", () => {
  expect(datasDaFatura("2026-12", { fechamento: 10, vencimento: 20 })).toEqual({ fecha: "2026-12-10", vence: "2026-12-20" });
  expect(datasDaFatura("2026-12", { fechamento: 28, vencimento: 5 })).toEqual({ fecha: "2026-12-28", vence: "2027-01-05" });
  expect(datasDaFatura("2026-01", { fechamento: 31, vencimento: 31 })).toEqual({ fecha: "2026-01-31", vence: "2026-02-28" });
});
