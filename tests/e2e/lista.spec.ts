import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { escolher } from "./escolher.ts";

const unico = (nome: string) => `${nome} ${Math.random().toString(36).slice(2, 8)}`;
const semFalhas = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
const linha = (page: Page, nome: string) => page.locator(".dias .lancamento", { hasText: nome });

async function preencher(page: Page, descricao: string, valor = "10", categoria = "Mercado") {
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  await page.getByLabel("Valor (R$)").fill(valor);
  await page.getByRole("radio", { name: categoria, exact: true }).check();
  await page.getByLabel("Descrição (opcional)").fill(descricao);
  await page.getByRole("button", { name: "Salvar" }).click();
}

test("a lista começa curta, mostra mais, e o filtro procura em tudo", async ({ page, request, isMobile }) => {
  const mes = isMobile ? "2020-03" : "2020-05"; // computador e celular dividem o mesmo banco
  const conta = (await (await request.get("/api/contas")).json())[0].id;
  const categorias = await (await request.get("/api/categorias")).json() as { id: string; nome: string }[];
  const id = (nome: string) => categorias.find((c) => c.nome === nome)!.id;
  const nome = unico("Linha"), nova = unico("Reserva");
  const outra = (await (await request.post("/api/contas", { data: { nome: nova, saldoInicial: 0 } })).json()).id;
  const lancar = (i: number, contaId: string, categoria: string) => request.post("/api/lancamentos", {
    data: { tipo: "saida", valor: 100, descricao: `${nome} n${i}`, categoriaId: id(categoria), contaId, data: `${mes}-10` },
  });
  for (let i = 0; i < 12; i++) await lancar(i, conta, "Mercado");
  await lancar(99, outra, "Lazer");
  // O app abre sempre no mês atual: aqui ele recebe um mês antigo, onde só há estes lançamentos
  await page.route(/\/api\/meses\/\d{4}-\d{2}$/, async (rota) => {
    const pedido = new URL(rota.request().url());
    const antigo = await (await rota.fetch({ url: new URL(`/api/meses/${mes}`, pedido).href })).json() as object;
    await rota.fulfill({ json: { ...antigo, mes: pedido.pathname.slice(-7) } });
  });
  await page.goto("/");
  const linhas = page.locator(".dias .lancamento");
  await expect(linhas).toHaveCount(10);
  await page.getByRole("button", { name: /^Mostrar mais/ }).click();
  await expect(linhas).toHaveCount(13);
  await page.getByRole("button", { name: "Mostrar menos" }).click();
  await expect(linhas).toHaveCount(10);

  await page.getByRole("button", { name: /^Filtrar/ }).click();
  await escolher(page, "Conta ou cartão", nova);
  await expect(linhas).toHaveCount(1);
  await semFalhas(page);
  await escolher(page, "Categoria", "Mercado");
  await expect(page.getByText("Nada encontrado com esses filtros.")).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await page.getByLabel("Buscar lançamento").fill(`${nome} n0`);
  await expect(linhas).toHaveCount(1);
});

test("limite por categoria mostra o uso e avisa quando passa", async ({ page }) => {
  const nome = unico("Pets");
  await page.goto("/");
  await page.getByRole("button", { name: "Editar categorias" }).click();
  await page.getByRole("button", { name: "Nova categoria" }).click();
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel(/^Limite por mês/).fill("abc");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("alert")).toContainText("Informe um limite");
  await page.getByLabel(/^Limite por mês/).fill("100,00");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator(".janela .previsto", { hasText: nome })).toContainText("Limite de R$ 100,00 por mês");
  await page.getByRole("button", { name: "Fechar" }).click();
  const gasto = page.locator(".gastos li", { hasText: nome });
  await expect(gasto).toContainText("0% de R$ 100,00");
  await preencher(page, unico("Ração"), "85", nome);
  await expect(page.locator(".aviso")).toContainText("já usou 85% do limite");
  await expect(gasto).toContainText("Perto do limite: 85%");
  await preencher(page, unico("Banho"), "20", nome);
  await expect(page.locator(".aviso")).toContainText("passou R$ 5,00 do limite");
  await expect(gasto).toContainText("Passou R$ 5,00 do limite de R$ 100,00");
  await semFalhas(page);
});

test("importa um extrato, não repete e desfaz", async ({ page }) => {
  const nome = unico("Padaria"), hoje = await page.evaluate(() => new Date().toLocaleDateString("pt-BR"));
  // valor diferente a cada vez: um igual, no mesmo dia, viria desmarcado como "Parece já lançado"
  const valor = `-${Math.floor(Math.random() * 9000) + 1000},50`;
  const arquivo = { name: "extrato.csv", mimeType: "text/csv", buffer: Buffer.from(`Data;Descrição;Valor\n${hoje};${nome};${valor}\n${hoje};${nome};${valor}\n`) };
  const escolherArquivo = async () => {
    await page.getByRole("button", { name: "Dados e segurança" }).click();
    await page.getByRole("button", { name: "Importar extrato" }).click();
    await page.locator("input[type=file]").setInputFiles(arquivo);
    await expect(page.locator(".extrato li")).toHaveCount(2);
  };
  await page.goto("/");
  await escolherArquivo();
  await semFalhas(page);
  await page.locator(".extrato select").first().selectOption({ label: "Alimentação" });
  await page.getByRole("button", { name: "Importar 2" }).click();
  await expect(page.locator(".aviso")).toContainText("2 lançamentos importados");
  await expect(linha(page, nome)).toHaveCount(2);

  await escolherArquivo();
  await expect(page.locator(".extrato")).toContainText("Já importado");
  await expect(page.getByRole("button", { name: "Importar 0" })).toBeDisabled();
  await page.getByRole("button", { name: "Voltar" }).click();
  await page.locator("input[type=file]").setInputFiles({ ...arquivo, buffer: Buffer.from("nada aqui") });
  await expect(page.getByRole("alert")).toContainText("Não reconheci este arquivo");
});

test("sem conexão, o lançamento espera no aparelho e é enviado uma vez só", async ({ page, context }) => {
  const nome = unico("Feira"), outro = unico("Pão");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Novo lançamento" })).toBeEnabled();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(page.getByRole("button", { name: "Novo lançamento" })).toBeEnabled();
  const esperando = page.locator("section", { has: page.getByRole("heading", { name: "A enviar" }) });

  // cai com o app aberto; a resposta do servidor se perde depois de gravar
  await page.route("**/api/lancamentos", async (rota) => { await rota.fetch(); await rota.abort(); });
  await preencher(page, nome);
  await expect(esperando).toContainText(nome);
  await context.setOffline(true);
  await page.unroute("**/api/lancamentos");

  // reabre sem conexão: dá para lançar, corrigir e excluir
  await page.reload();
  await expect(page.getByRole("heading", { name: "Computador fora do ar" })).toBeVisible();
  await page.getByRole("button", { name: "Lançar assim mesmo" }).click();
  await semFalhas(page);
  await page.getByLabel("Valor (R$)").fill("5");
  await page.getByRole("radio", { name: "Mercado", exact: true }).check();
  await page.getByLabel("Descrição (opcional)").fill(outro);
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(esperando.locator(".lancamento")).toHaveCount(2);
  await semFalhas(page);
  await esperando.getByText(outro).click();
  await page.getByLabel("Valor (R$)").fill("6");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(esperando).toContainText("6,00");

  // volta: envia tudo, e o que já tinha chegado não se repete
  await context.setOffline(false);
  await expect(linha(page, outro)).toHaveCount(1);
  await expect(linha(page, outro)).toContainText("6,00");
  await expect(linha(page, nome)).toHaveCount(1);
  await expect(esperando).toHaveCount(0);
});

test("ao abrir uma janela, o X não fica contornado e nada passa da largura", async ({ page, isMobile }) => {
  await page.goto("/");
  for (const botao of ["Novo lançamento", "Dados e segurança"]) {
    await page.getByRole("button", { name: botao }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await page.getByRole("button", { name: "Fechar" }).evaluate((e) => getComputedStyle(e).outlineStyle)).toBe("none");
    expect(await page.locator("dialog .form").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    const [a, b] = await page.locator("dialog .form").evaluate((e) => [...e.querySelectorAll(".campo > input[type=date]")].map((i) => i.getBoundingClientRect().toJSON() as DOMRect));
    if (a && b) expect(isMobile ? b.top >= a.bottom : b.left >= a.right).toBe(true);
    await page.getByRole("button", { name: "Fechar" }).click();
  }
});
