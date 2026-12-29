import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// O banco é dividido entre os testes: cada um usa uma descrição própria.
const unico = (nome: string) => `${nome} ${Math.random().toString(36).slice(2, 8)}`;

async function lancar(page: Page, valor: string, categoria: string, descricao: string) {
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Valor (R$)").fill(valor);
  await page.getByRole("radio", { name: categoria, exact: true }).check();
  await page.getByLabel("Descrição (opcional)").fill(descricao);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
}

test.beforeEach(async ({ page }) => { await page.goto("/"); });

test("registra uma saída com Enter e atualiza a lista", async ({ page }) => {
  const nome = unico("Feira");
  await lancar(page, "45,90", "Mercado", nome);
  const linha = page.getByRole("button", { name: nome });
  await expect(linha).toContainText("45,90");
  await expect(linha).toContainText("Mercado");
});

test("edita, exclui e desfaz", async ({ page }) => {
  const nome = unico("Cinema");
  await lancar(page, "30", "Lazer", nome);
  await page.getByRole("button", { name: nome }).click();
  await expect(page.getByLabel("Valor (R$)")).toHaveValue("30,00");
  await page.getByLabel("Valor (R$)").fill("35,50");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("button", { name: nome })).toContainText("35,50");

  await page.getByRole("button", { name: nome }).click();
  await page.getByRole("button", { name: "Excluir lançamento" }).click();
  await expect(page.getByRole("button", { name: nome })).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByRole("button", { name: nome })).toBeVisible();
});

test("avisa o que falta em vez de salvar", async ({ page }) => {
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("alert")).toContainText("Informe um valor");
  await page.getByLabel("Valor (R$)").fill("10");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("alert")).toContainText("Escolha uma categoria");
});

test("busca sem depender de acento", async ({ page }) => {
  const nome = unico("Pão");
  await lancar(page, "8", "Alimentação", nome);
  await page.getByLabel("Buscar lançamento").fill(nome.replace("ã", "a"));
  await expect(page.locator(".lancamento")).toHaveCount(1);
});

test("troca de mês", async ({ page }) => {
  const titulo = page.getByRole("heading", { level: 1 });
  const antes = await titulo.textContent();
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(titulo).not.toHaveText(antes!);
  await page.getByRole("button", { name: "Este mês" }).click();
  await expect(titulo).toHaveText(antes!);
});

for (const tema of ["claro", "escuro"]) {
  test(`acessível e sem rolagem lateral no tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    await page.reload();
    await lancar(page, "1234,56", "Moradia", unico("Aluguel"));
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Novo lançamento" }).click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
