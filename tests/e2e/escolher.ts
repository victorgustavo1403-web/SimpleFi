import type { Page } from "@playwright/test";

/** Escolhe uma opção em um menu suspenso do app. */
export async function escolher(page: Page, menu: string, opcao: string) {
  await page.getByRole("combobox", { name: menu, exact: true }).click();
  await page.getByRole("option", { name: opcao, exact: true }).click();
}
