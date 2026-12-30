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
