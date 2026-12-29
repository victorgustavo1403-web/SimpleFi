import { expect, it } from "vitest";
import { ocorrencias } from "../../shared/recorrencia.ts";
import type { Frequencia } from "../../shared/tipos.ts";

function primeiras(n: number, inicio: string, frequencia: Frequencia, de?: string, fim: string | null = null) {
  const lista: string[] = [];
  for (const d of ocorrencias({ inicio, frequencia, fim }, de)) if (lista.push(d) === n) break;
  return lista;
}

it("repete por semana, mês e ano", () => {
  expect(primeiras(3, "2026-12-25", "semanal")).toEqual(["2026-12-25", "2027-01-01", "2027-01-08"]);
  expect(primeiras(3, "2026-12-05", "mensal")).toEqual(["2026-12-05", "2027-01-05", "2027-02-05"]);
  expect(primeiras(5, "2028-02-29", "anual")).toEqual(["2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
});

it("dia 31 recua em mês curto e volta a ser 31", () => {
  expect(primeiras(5, "2026-12-31", "mensal")).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
});

it("começa de qualquer ponto com as mesmas datas", () => {
  for (const f of ["semanal", "mensal", "anual"] as const) {
    const todas = primeiras(40, "2026-01-31", f);
    for (const de of ["2025-01-01", "2026-02-28", "2026-03-01", "2026-07-15"])
      expect(primeiras(3, "2026-01-31", f, de)).toEqual(todas.filter((d) => d >= de).slice(0, 3));
  }
});

it("para na data final, inclusive nela", () => {
  expect(primeiras(9, "2026-12-05", "mensal", undefined, "2027-02-05")).toEqual(["2026-12-05", "2027-01-05", "2027-02-05"]);
  expect(primeiras(9, "2026-12-05", "mensal", "2027-03-01", "2027-02-05")).toEqual([]);
});
