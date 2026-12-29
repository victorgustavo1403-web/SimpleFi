import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { dataLocal } from "../../shared/datas.ts";

const unico = (nome: string) => `${nome} ${Math.random().toString(36).slice(2, 8)}`;
const bloco = (page: Page, nome: string) => page.locator(".conta", { hasText: nome });

async function criar(page: Page, conta: string, cartao: string) {
  await page.getByRole("button", { name: "Nova conta" }).click();
  await page.getByLabel("Nome").fill(conta);
  await page.getByLabel("Saldo inicial (R$)").fill("500");
  await page.keyboard.press("Enter");
  await expect(bloco(page, conta)).toBeVisible();
  await page.getByRole("button", { name: "Novo cartão" }).click();
  await page.getByLabel("Nome").fill(cartao);
  await page.getByLabel("Limite (R$)").fill("1.000");
  await page.getByRole("combobox", { name: "Fecha no dia" }).selectOption("10");
  await page.getByRole("combobox", { name: "Vence no dia" }).selectOption("17");
  await page.keyboard.press("Enter");
  await expect(bloco(page, cartao)).toContainText("Fatura aberta");
}

async function comprar(page: Page, cartao: string, valor: string, data?: string) {
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Valor (R$)").fill(valor);
  await page.getByRole("radio", { name: "Mercado" }).check();
  await page.getByRole("combobox", { name: "Conta", exact: true }).selectOption({ label: cartao });
  if (data) await page.getByLabel("Data").fill(data);
  await expect(page.getByText(/Entra na fatura que vence em/)).toBeVisible();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

test.beforeEach(async ({ page }) => { await page.goto("/"); });

test("compra no cartão, paga a fatura e as saídas não mudam", async ({ page }) => {
  const conta = unico("Corrente"), cartao = unico("Visa");
  await criar(page, conta, cartao);
  await comprar(page, cartao, "100");
  await expect(bloco(page, cartao)).toContainText("900,00");
  await expect(bloco(page, conta)).toContainText("500,00");
  const saidas = page.getByRole("region", { name: "Saídas", exact: true }).locator("strong");
  const antes = await saidas.textContent();

  await bloco(page, cartao).click();
  await page.getByRole("button", { name: "Antecipar pagamento" }).click();
  await page.getByRole("combobox", { name: "Pagar com" }).selectOption({ label: conta });
  await page.getByRole("button", { name: "Pagar fatura" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(bloco(page, conta)).toContainText("400,00");
  await expect(bloco(page, cartao)).toContainText("1.000,00");
  await expect(saidas).toHaveText(antes!);

  // o pagamento na lista abre a fatura, onde pode ser excluído
  await page.getByRole("button", { name: new RegExp(`Pagamento de fatura.*${conta}`) }).click();
  await page.getByRole("button", { name: /^Excluir pagamento/ }).click();
  await expect(bloco(page, conta)).toContainText("500,00");
});

test("mostra e paga a fatura fechada", async ({ page }) => {
  const conta = unico("Corrente"), cartao = unico("Master");
  await criar(page, conta, cartao);
  const passado = new Date();
  passado.setDate(passado.getDate() - 40);
  await comprar(page, cartao, "80", dataLocal(passado));
  await expect(bloco(page, cartao)).toContainText("Fatura fechada");
  await bloco(page, cartao).click();
  await page.getByRole("combobox", { name: "Pagar com" }).selectOption({ label: conta });
  await page.getByRole("button", { name: "Pagar fatura" }).click();
  await expect(bloco(page, conta)).toContainText("420,00");
  await expect(bloco(page, cartao)).toContainText("Fatura aberta");
});

for (const tema of ["claro", "escuro"]) {
  test(`cartões acessíveis e sem rolagem lateral no tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    await page.reload();
    const cartao = unico("Elo");
    await criar(page, unico("Corrente"), cartao);
    const passado = new Date();
    passado.setDate(passado.getDate() - 80); // vencida
    await comprar(page, cartao, "80", dataLocal(passado));
    await expect(bloco(page, cartao)).toContainText("venceu");
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await bloco(page, cartao).click();
    await expect(page.getByRole("button", { name: "Pagar fatura" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Editar cartão" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
