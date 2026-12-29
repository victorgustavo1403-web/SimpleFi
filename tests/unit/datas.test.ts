import { expect, it } from "vitest";
import { dataLocal, dataValida, mesValido, nomeDoMes, rotuloDoDia, somarMeses } from "../../shared/datas.ts";

it("vira o ano ao somar e subtrair meses", () => {
  expect(somarMeses("2026-12", 1)).toBe("2027-01");
  expect(somarMeses("2026-01", -1)).toBe("2025-12");
  expect(somarMeses("2026-05", 14)).toBe("2027-07");
});

it("recusa datas que não existem", () => {
  expect(dataValida("2028-02-29")).toBe(true);
  expect(dataValida("2026-02-29")).toBe(false);
  expect(dataValida("2026-13-01")).toBe(false);
  expect(dataValida("29/12/2026")).toBe(false);
  expect(mesValido("2026-00")).toBe(false);
});

it("usa o dia local, mesmo perto da meia-noite", () => {
  expect(dataLocal(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
});

it("escreve mês e dia em português", () => {
  expect(nomeDoMes("2026-03")).toBe("Março de 2026");
  expect(rotuloDoDia("2026-12-29", "2026-12-29")).toBe("Hoje");
});
