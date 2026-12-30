import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { escolher } from "./escolher.ts";

for (const tema of ["claro", "escuro"]) {
  test(`cria, confirma, ajusta, pula, pausa e encerra, acessível no tema ${tema}`, async ({ page }) => {
    test.slow(); // percorre o ciclo inteiro
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    await page.goto("/");
    const nome = `Assinatura ${Math.random().toString(36).slice(2, 8)}`;
    const previsto = page.locator(".previsto", { hasText: nome });
    const lancado = page.locator(".colunas .lancamento", { hasText: nome });
    const proximoMes = page.getByRole("button", { name: "Próximo mês" });
    const semFalhas = async () => {
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    };
    const abrirRecorrente = async () => {
      await page.getByRole("button", { name: "Recorrentes" }).click();
      await page.getByRole("dialog").getByRole("button", { name: nome }).click();
    };

    await page.getByRole("button", { name: "Novo lançamento" }).click();
    await page.getByLabel("Valor (R$)").fill("30");
    await page.getByRole("radio", { name: "Lazer" }).check();
    await page.getByLabel("Descrição (opcional)").fill(nome);
    await escolher(page, "Repetir", "Todo mês");
    await expect(page.getByText(/Este já entra como lançamento/)).toBeVisible();
    await semFalhas();
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(lancado).toHaveCount(1); // hoje já entrou
    await expect(previsto).toHaveCount(0);

    // confirma com um toque e desfaz
    await proximoMes.click();
    await expect(previsto).toHaveCount(1);
    await semFalhas();
    await previsto.getByRole("button", { name: /^Confirmar/ }).click();
    await expect(previsto).toHaveCount(0);
    await expect(lancado).toHaveCount(1);
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(previsto).toHaveCount(1);

    // confirma ajustando o valor
    await previsto.locator(".lancamento").click();
    await semFalhas();
    await page.getByLabel("Valor (R$)").fill("35");
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await expect(lancado).toContainText("35,00");

    // pula o seguinte
    await proximoMes.click();
    await previsto.locator(".lancamento").click();
    await page.getByRole("button", { name: "Pular desta vez" }).click();
    await expect(previsto).toHaveCount(0);

    // pausa, retoma e encerra
    await proximoMes.click();
    await expect(previsto).toHaveCount(1);
    await abrirRecorrente();
    await semFalhas();
    await page.getByRole("button", { name: "Pausar" }).click();
    await expect(previsto).toHaveCount(0);
    await abrirRecorrente();
    await page.getByRole("button", { name: "Retomar" }).click();
    await expect(previsto).toHaveCount(1);
    await abrirRecorrente();
    await page.getByRole("button", { name: "Encerrar" }).click();
    await expect(previsto).toHaveCount(0);
  });
}
