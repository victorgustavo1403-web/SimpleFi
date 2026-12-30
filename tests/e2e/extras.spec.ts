import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const unico = (nome: string) => `${nome} ${Math.random().toString(36).slice(2, 8)}`;
async function semFalhas(page: Page) {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}
const abrirCategorias = (page: Page) => page.getByRole("button", { name: "Editar categorias" }).click();

test("cria, ordena, edita e arquiva uma categoria", async ({ page }) => {
  const nome = unico("Pets");
  await page.goto("/");
  await abrirCategorias(page);
  await page.getByRole("button", { name: "Nova categoria" }).click();
  await page.getByLabel("Nome").fill(nome);
  await page.getByRole("radio", { name: "Marrom" }).check();
  await page.getByRole("radio", { name: "Pet", exact: true }).check();
  await page.getByRole("button", { name: "Salvar" }).click();
  const itens = page.locator(".janela .previsto");
  await expect(itens.last()).toContainText(nome);
  await page.getByRole("button", { name: `Subir ${nome}` }).click();
  await expect(itens.last()).not.toContainText(nome);
  await page.getByRole("button", { name: "Fechar" }).click();

  // usa em um lançamento e arquiva: o lançamento continua mostrando a categoria
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Valor (R$)").fill("12");
  await page.getByRole("radio", { name: nome }).check();
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator(".colunas .lancamento", { hasText: nome })).toBeVisible();
  await abrirCategorias(page);
  await page.getByRole("button", { name: nome, exact: true }).click();
  await page.getByRole("button", { name: "Arquivar categoria" }).click();
  await expect(page.getByText(/^Arquivadas/)).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
  await expect(page.locator(".colunas .lancamento", { hasText: nome })).toBeVisible();
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await expect(page.getByRole("radio", { name: nome })).toHaveCount(0);
});

for (const tema of ["claro", "escuro"]) {
  test(`gráficos e categorias acessíveis no tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("simplefi-tema", t), tema);
    await page.goto("/");
    await page.getByRole("button", { name: "Gráficos" }).click();
    const tela = page.viewportSize()!.width;
    if (tela < 600) expect((await page.getByRole("dialog").boundingBox())!.width).toBe(tela);
    for (const n of [3, 12]) {
      await page.getByRole("button", { name: `${n} meses` }).click();
      await page.getByText("Ver em tabela").click();
      await expect(page.locator("tbody tr")).toHaveCount(n);
      await semFalhas(page);
      await page.getByText("Ver em tabela").click();
    }
    await page.getByRole("button", { name: "Fechar" }).click();
    await abrirCategorias(page);
    await semFalhas(page);
    await page.locator(".janela .previsto .lancamento").first().click();
    await semFalhas(page);
  });
}

test("menus funcionam pelo teclado, e Esc fecha só o menu", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Novo cartão" }).click();
  const menu = page.getByRole("combobox", { name: "Fecha no dia" });
  await menu.click();
  await expect(page.getByRole("option")).toHaveCount(31);
  await semFalhas(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option")).toHaveCount(31);
  await page.keyboard.type("12");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveText("12");
});

test.describe("PIN", () => {
  // O banco é dividido entre os testes: o PIN não pode sobrar para os outros
  test.afterEach(async ({ page }) => {
    await page.request.post("/api/pin/entrar", { data: { pin: "2468" } });
    await page.request.post("/api/pin", { data: { atual: "2468", novo: null } });
  });

  test("ativa, bloqueia e entra", async ({ page, context }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Dados e segurança" }).click();
    await page.getByLabel("PIN", { exact: true }).fill("2468");
    await page.getByRole("button", { name: "Ativar PIN" }).click();
    await expect(page.getByText(/^PIN salvo/)).toBeVisible();
    await semFalhas(page);

    await context.clearCookies(); // como em outro aparelho
    await page.reload();
    await expect(page.getByRole("button", { name: "Novo lançamento" })).toHaveCount(0);
    await semFalhas(page);
    await page.getByLabel("PIN").fill("1111");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("alert")).toHaveText("PIN incorreto");
    await page.getByLabel("PIN").fill("2468");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("button", { name: "Novo lançamento" })).toBeVisible();
  });
});

test("com o computador desligado, abre e avisa; valores e histórico não ficam guardados no aparelho", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Novo lançamento" })).toBeEnabled();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(page.getByRole("button", { name: "Novo lançamento" })).toBeEnabled();
  const guardados = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const nome of await caches.keys()) for (const r of await (await caches.open(nome)).keys()) urls.push(new URL(r.url).pathname);
    return urls;
  });
  expect(guardados).toContain("/");
  expect(guardados.filter((u) => u.startsWith("/api"))).toEqual([]);
  // Para lançar sem conexão ficam os nomes, sem saldo nem limite
  const listas = await page.evaluate(() => JSON.parse(localStorage.getItem("simplefi-listas")!)) as { contas: { saldo: number }[]; cartoes: { limite: number; faturas: unknown[] }[] };
  expect(listas.contas.every((c) => c.saldo === 0)).toBe(true);
  expect(listas.cartoes.every((c) => c.limite === 0 && c.faturas.length === 0)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Computador fora do ar" })).toBeVisible();
  await semFalhas(page);
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("heading", { name: "Computador fora do ar" })).toBeVisible();
  // a conexão volta e o app abre sozinho
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Novo lançamento" })).toBeEnabled();
});
