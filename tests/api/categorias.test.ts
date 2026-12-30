import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Categoria, Conta, Lancamento } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>, conta: string;
const listar = async () => (await request(app).get("/api/categorias")).body as Categoria[];
const achar = async (nome: string) => (await listar()).find((c) => c.nome === nome)!;
const nomes = async (tipo: string) => (await listar()).filter((c) => c.tipo === tipo).map((c) => c.nome);
const nova = (extra = {}) => ({ nome: "Pets", tipo: "saida", cor: "#0064af", icone: "pet", ...extra });
const acao = (id: string, nome: string, corpo = {}) => request(app).post(`/api/categorias/${id}/${nome}`).send(corpo);

beforeEach(async () => {
  app = criarApp(abrirBanco(":memory:"), { hoje: () => "2026-12-15" });
  conta = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
});

it("as categorias que já existiam ganham ícone", async () => {
  expect(await achar("Mercado")).toMatchObject({ icone: "mercado", arquivada: false });
  expect(await achar("Outros gastos")).toMatchObject({ icone: "etiqueta" });
});

it("cria no fim da lista, renomeia e troca cor e ícone", async () => {
  const { body } = await request(app).post("/api/categorias").send(nova()).expect(201);
  expect((await nomes("saida")).at(-1)).toBe("Pets");
  await request(app).put(`/api/categorias/${body.id}`).send(nova({ nome: "Bichos", cor: "#77b502", icone: "casa" })).expect(200);
  expect(await achar("Bichos")).toMatchObject({ id: body.id, cor: "#77b502", icone: "casa" });
});

it("recusa nome repetido no mesmo tipo, mas aceita no outro", async () => {
  expect((await request(app).post("/api/categorias").send(nova({ nome: " mercado " }))).body.erro).toContain("Já existe");
  await request(app).post("/api/categorias").send(nova({ nome: "Mercado", tipo: "entrada" })).expect(201);
  const lazer = await achar("Lazer");
  expect((await request(app).put(`/api/categorias/${lazer.id}`).send(nova({ nome: "SAÚDE" }))).status).toBe(400);
  await request(app).put(`/api/categorias/${lazer.id}`).send(nova({ nome: "lazer" })).expect(200);
});

it("recusa dados inválidos e troca de tipo", async () => {
  for (const extra of [{ nome: " " }, { nome: "x".repeat(31) }, { cor: "red" }, { icone: "foguete" }, { tipo: "transferencia" }])
    expect((await request(app).post("/api/categorias").send(nova(extra))).status).toBe(400);
  expect((await request(app).put(`/api/categorias/${(await achar("Lazer")).id}`).send(nova({ tipo: "entrada" }))).status).toBe(400);
});

it("sobe e desce só dentro do tipo", async () => {
  const antes = await nomes("saida"), entradas = await nomes("entrada");
  const { id } = await achar(antes[1]!);
  await acao(id, "mover", { passo: -1 }).expect(200);
  await acao(id, "mover", { passo: -1 }).expect(200); // já é a primeira
  expect(await nomes("saida")).toEqual([antes[1], antes[0], ...antes.slice(2)]);
  expect(await nomes("entrada")).toEqual(entradas);
  expect((await acao(id, "mover", { passo: 5 })).status).toBe(400);
});

it("arquivada sai dos lançamentos novos, mas os antigos continuam com ela", async () => {
  const { id } = await achar("Lazer");
  const dados = { tipo: "saida", valor: 1000, descricao: "", categoriaId: id, contaId: conta, data: "2026-12-10" };
  const l = (await request(app).post("/api/lancamentos").send(dados).expect(201)).body as Lancamento;
  await acao(id, "arquivar").expect(200);
  expect((await request(app).post("/api/lancamentos").send(dados)).body.erro).toContain("arquivada");
  expect((await request(app).get("/api/meses/2026-12")).body.lancamentos).toMatchObject([{ categoriaId: id }]);
  expect(await achar("Lazer")).toMatchObject({ arquivada: true });
  await request(app).put(`/api/lancamentos/${l.id}`).send({ ...dados, valor: 2000 }).expect(200);
  await acao(id, "reativar").expect(200);
  await request(app).post("/api/lancamentos").send(dados).expect(201);
});

it("não arquiva a última do tipo nem a que está em um recorrente", async () => {
  const entradas = (await listar()).filter((c) => c.tipo === "entrada");
  for (const c of entradas.slice(1)) await acao(c.id, "arquivar").expect(200);
  expect((await acao(entradas[0]!.id, "arquivar")).status).toBe(400);
  const { id } = await achar("Moradia");
  await request(app).post("/api/recorrentes")
    .send({ tipo: "saida", valor: 1, descricao: "", categoriaId: id, contaId: conta, data: "2026-12-20", frequencia: "mensal" }).expect(201);
  expect((await acao(id, "arquivar")).body.erro).toContain("recorrentes");
});

it("guarda o limite mensal só em categoria de saída", async () => {
  const { body } = await request(app).post("/api/categorias").send(nova({ limite: 50000 })).expect(201);
  expect(body.limite).toBe(50000);
  expect((await request(app).put(`/api/categorias/${body.id}`).send(nova({ limite: null })).expect(200)).body.limite).toBeNull();
  await request(app).post("/api/categorias").send(nova({ nome: "Outra", limite: 0 })).expect(400);
  expect((await request(app).post("/api/categorias").send(nova({ nome: "Aluguel", tipo: "entrada", limite: 50000 })).expect(201)).body.limite).toBeNull();
});

it("compra no cartão conta no mês da compra, e não no da fatura", async () => {
  const mercado = (await achar("Mercado")).id;
  const { body: cartao } = await request(app).post("/api/cartoes").send({ nome: "Visa", limite: 100000, fechamento: 5, vencimento: 12 }).expect(201);
  // fecha em janeiro
  await request(app).post("/api/lancamentos").send({ tipo: "saida", valor: 700, categoriaId: mercado, contaId: cartao.id, data: "2026-12-20" }).expect(201);
  const gasto = async (mes: string) => ((await request(app).get(`/api/meses/${mes}`)).body.lancamentos as Lancamento[])
    .reduce((s, l) => s + (l.tipo === "saida" && l.categoriaId === mercado ? l.valor : 0), 0);
  expect([await gasto("2026-12"), await gasto("2027-01")]).toEqual([700, 0]);
});
