import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const unico = (nome: string) => `${nome} ${Math.random().toString(36).slice(2, 8)}`;

async function lancar(page: Page, nome: string) {
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Valor (R$)").fill("10");
  await page.getByRole("radio", { name: "Mercado" }).check();
  await page.getByLabel("Descrição (opcional)").fill(nome);
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator(".lancamento", { hasText: nome })).toBeVisible();
}

test.beforeEach(async ({ page }) => { await page.goto("/"); });

test("faz backup, restaura e volta atrás", async ({ page }) => {
  const antes = unico("Antes"), depois = unico("Depois");
  const item = (nome: string) => page.locator(".lancamento", { hasText: nome });
  await lancar(page, antes);
  await page.getByRole("button", { name: "Backup e exportação" }).click();
  await expect(page.locator(".backups li", { hasText: "automático" })).toHaveCount(1);
  const manuais = page.locator(".backups li", { hasText: "manual" });
  const n = await manuais.count();
  await page.getByRole("button", { name: "Fazer backup agora" }).click();
  await expect(manuais).toHaveCount(n + 1);
  await page.getByRole("button", { name: "Fechar" }).click();
  await lancar(page, depois);

  await page.getByRole("button", { name: "Backup e exportação" }).click();
  await manuais.first().getByRole("button").click();
  await page.getByRole("button", { name: "Restaurar", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(item(depois)).toHaveCount(0);
  await expect(item(antes)).toBeVisible();

  await page.getByRole("button", { name: "Backup e exportação" }).click();
  await page.locator(".backups li", { hasText: "antes de restaurar" }).first().getByRole("button").click();
  await page.getByRole("button", { name: "Restaurar", exact: true }).click();
  await expect(item(depois)).toBeVisible();
});

test("baixa o CSV do mês", async ({ page }) => {
  const nome = unico("Planilha");
  await lancar(page, nome);
  await page.getByRole("button", { name: "Backup e exportação" }).click();
  const espera = page.waitForEvent("download");
  await page.getByRole("link", { name: "Baixar CSV" }).click();
  const arquivo = await espera;
  expect(arquivo.suggestedFilename()).toMatch(/^simplefi-.*\.csv$/);
  expect(readFileSync(await arquivo.path(), "utf8")).toContain(nome);
});

for (const tema of ["claro", "escuro"]) {
  test(`backup acessível no tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    await page.reload();
    await page.getByRole("button", { name: "Backup e exportação" }).click();
    await expect(page.locator(".backups li").first()).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.locator(".backups li").first().getByRole("button").click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
