import { expect, it } from "vitest";
import { escala } from "../../shared/escala.ts";

it("usa marcas redondas que cobrem os valores e incluem o zero", () => {
  expect(escala([0, 390_00])).toEqual([0, 100_00, 200_00, 300_00, 400_00]);
  expect(escala([-150_00, 250_00])).toEqual([-200_00, -100_00, 0, 100_00, 200_00, 300_00]);
  expect(escala([0, 0])).toEqual([0, 100_00]);
  for (const v of [1, 99, 12345, 9_999_999, -7, -88_888]) {
    const m = escala([v]);
    expect(m).toContain(0);
    expect(m[0]! <= v && m.at(-1)! >= v && m.length <= 7).toBe(true);
  }
});
