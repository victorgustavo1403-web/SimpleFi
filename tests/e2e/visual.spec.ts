import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("nada cobre nem corta a escultura, em nenhuma largura", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".indicador")).toHaveCount(4);
  for (const largura of [320, 390, 700, 820, 1061, 1200, 1366, 1920]) {
    await page.setViewportSize({ width: largura, height: 900 });
    const problemas = await page.evaluate(() => {
      scrollTo(0, 0);
      const q = document.querySelector(".escultura > i")!.getBoundingClientRect();
      // Parte desenhada da imagem: o resto da caixa é transparente
      const s = { left: q.left + q.width * 0.16, right: q.left + q.width * 0.89, top: q.top + q.height * 0.06, bottom: q.top + q.height * 0.96 };
      const nomes = [...document.querySelectorAll<HTMLElement>("h1, .chamada, .meses, .botao-novo, .indicador, .conteudo > *")]
        .filter((e) => getComputedStyle(e).position !== "fixed") // o "+" do celular flutua sobre a página inteira
        .filter((e) => { const r = e.getBoundingClientRect(); return r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top; })
        .map((e) => e.className || e.tagName);
      if (s.left < 0 || s.right > innerWidth) nomes.push("borda da tela");
      if (document.documentElement.scrollWidth > innerWidth) nomes.push("rolagem lateral");
      return nomes;
    });
    expect(problemas, `largura ${largura}`).toEqual([]);
  }
});

test("no Safari, a barra distorce uma cópia da página que acompanha a rolagem", async ({ page }) => {
  await page.addInitScript(() => { delete (Navigator.prototype as unknown as Record<string, unknown>).userAgentData; });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Novo lançamento" })).toBeEnabled();
  const copia = page.locator(".lupa main");
  await expect(copia).toHaveCount(1);
  expect(await page.locator(".lupa > div").evaluate((e) => getComputedStyle(e).filter)).toContain("#lupa");
  await page.evaluate(() => scrollTo(0, 300));
  const desvio = () => page.evaluate(() => {
    const [a, b] = ["body main:not(.lupa main) h1", ".lupa h1"].map((s) => document.querySelector(s)!.getBoundingClientRect());
    return Math.max(Math.abs(a!.top - b!.top), Math.abs(a!.left - b!.left), Math.abs(a!.width - b!.width));
  });
  await expect.poll(desvio).toBeLessThan(1);
  // o que muda na página muda na cópia
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect.poll(() => page.evaluate(() => document.querySelector(".lupa h1")!.textContent === document.querySelector("body main:not(.lupa main) h1")!.textContent)).toBe(true);
  expect(await page.locator(".lupa [id]").count()).toBe(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

for (const tema of ["claro", "escuro"]) {
  test(`o Resultado mostra + quando sobra e − quando falta, no tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    for (const [entradas, saidas, valor, nota] of [[5000, 2000, "+R$ 30,00", "sobrou no mês"], [2000, 5000, "−R$ 30,00", "faltou no mês"], [0, 0, "R$ 0,00", "entradas menos saídas"]] as const) {
      await page.route(/\/api\/meses\/\d{4}-\d{2}$/, async (rota) => rota.fulfill({ json: { ...(await (await rota.fetch()).json() as object), entradas, saidas } }));
      await page.goto("/");
      const cartao = page.getByRole("region", { name: "Resultado" });
      await expect(cartao.locator("strong")).toHaveText(valor);
      await expect(cartao).toContainText(nota);
      expect((await new AxeBuilder({ page }).include(".indicadores").analyze()).violations).toEqual([]);
      await page.unroute(/\/api\/meses\/\d{4}-\d{2}$/);
    }
  });
}
