import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const unico = (nome: string) => `${nome} ${Math.random().toString(36).slice(2, 8)}`;
const conta = (page: Page, nome: string) => page.locator(".conta", { hasText: nome });

async function criarConta(page: Page, nome: string, saldo: string) {
  await page.getByRole("button", { name: "Nova conta" }).click();
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("Saldo inicial (R$)").fill(saldo);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
}

async function transferir(page: Page, valor: string, de: string, para: string) {
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Transferência" }).click();
  await page.getByLabel("Valor (R$)").fill(valor);
  await page.getByRole("combobox", { name: "De", exact: true }).selectOption({ label: de });
  await page.getByRole("combobox", { name: "Para", exact: true }).selectOption({ label: para });
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

test.beforeEach(async ({ page }) => { await page.goto("/"); });

test("transfere, arquiva com saldo zero e reativa", async ({ page }) => {
  const a = unico("Banco"), b = unico("Cofre");
  await criarConta(page, a, "100");
  await criarConta(page, b, "-20,50");
  await expect(conta(page, b)).toContainText("-R$ 20,50");
  const saidas = page.getByRole("region", { name: "Saídas", exact: true }).locator("strong");
  const antes = await saidas.textContent();

  await transferir(page, "40", a, b);
  await expect(conta(page, a)).toContainText("60,00");
  await expect(conta(page, b)).toContainText("19,50");
  await expect(saidas).toHaveText(antes!);

  await conta(page, a).click();
  await page.getByRole("button", { name: "Arquivar conta" }).click();
  await expect(page.getByRole("alert")).toContainText("Zere o saldo");
  await page.getByRole("button", { name: "Cancelar" }).click();

  await transferir(page, "60", a, b);
  await conta(page, a).click();
  await page.getByRole("button", { name: "Arquivar conta" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByText(/^Arquivadas/).click();
  await conta(page, a).click();
  await page.getByRole("button", { name: "Reativar conta" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator(".contas > .contas-lista").getByText(a)).toBeVisible();
});

test("lembra a última conta usada", async ({ page }) => {
  const nome = unico("Carteira");
  await criarConta(page, nome, "50");
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Valor (R$)").fill("5");
  await page.getByRole("radio", { name: "Lazer" }).check();
  await page.getByRole("combobox", { name: "Conta", exact: true }).selectOption({ label: nome });
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(conta(page, nome)).toContainText("45,00");
  await page.reload();
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await expect(page.getByRole("combobox", { name: "Conta", exact: true }).locator("option:checked")).toHaveText(nome);
});

for (const tema of ["claro", "escuro"]) {
  test(`contas acessíveis e sem rolagem lateral no tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    await page.reload();
    const nome = unico("Conta com um nome bem comprido");
    await criarConta(page, nome, "1234567,89");
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await conta(page, nome).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("button", { name: "Novo lançamento" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Transferência" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
