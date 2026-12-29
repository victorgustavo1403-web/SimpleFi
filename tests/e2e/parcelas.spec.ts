import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const unico = (nome: string) => `${nome} ${Math.random().toString(36).slice(2, 8)}`;

for (const tema of ["claro", "escuro"]) {
  test(`parcela, edita, exclui e desfaz, acessível no tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    await page.goto("/");
    const cartao = unico("Parcelado"), nome = unico("Geladeira");
    const bloco = page.locator(".conta", { hasText: cartao });
    const item = page.locator(".lancamento", { hasText: nome });
    const semFalhas = async () => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByRole("button", { name: "Novo cartão" }).click();
    await page.getByLabel("Nome").fill(cartao);
    await page.getByLabel("Limite (R$)").fill("1.000");
    await page.getByRole("combobox", { name: "Fecha no dia" }).selectOption("10");
    await page.getByRole("combobox", { name: "Vence no dia" }).selectOption("17");
    await page.keyboard.press("Enter");
    await expect(bloco).toBeVisible();

    await page.getByRole("button", { name: "Novo lançamento" }).click();
    await page.getByLabel("Valor (R$)").fill("100");
    await page.getByRole("radio", { name: "Moradia" }).check();
    await page.getByLabel("Descrição (opcional)").fill(nome);
    await page.getByRole("combobox", { name: "Conta", exact: true }).selectOption({ label: cartao });
    await page.getByRole("combobox", { name: "Parcelas" }).selectOption("3");
    await expect(page.getByText(/Primeira parcela de R\$\s33,34 e as outras 2 de R\$\s33,33/)).toBeVisible();
    await semFalhas();
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(item).toContainText("1/3");
    await expect(bloco).toContainText("900,00");
    await semFalhas();

    await page.getByRole("button", { name: "Próximo mês" }).click();
    await expect(item).toContainText("2/3");
    await item.click();
    await expect(page.getByLabel("Data")).toBeDisabled();
    await semFalhas();
    await page.getByRole("button", { name: "Esta e as próximas" }).click();
    await page.getByLabel("Valor da parcela (R$)").fill("50");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(bloco).toContainText("866,66");

    await item.click();
    await page.getByRole("button", { name: "Esta e as próximas" }).click();
    await page.getByRole("button", { name: "Excluir esta e as próximas parcelas" }).click();
    await expect(item).toHaveCount(0);
    await expect(bloco).toContainText("966,66");
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(bloco).toContainText("866,66");
  });
}
