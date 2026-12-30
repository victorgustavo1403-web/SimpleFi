import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import { lerExtrato } from "../../shared/extrato.ts";
import type { Categoria, Conta, ItemConferido, Mes } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>, conta: string, poupanca: string, cat: Record<string, string>;
const csv = "Data;Descrição;Valor\n01/12/2026;Pix enviado TAXI AZUL LTDA;-31,00\n02/12/2026;Salário;5.000,00\n03/12/2026;Aplicação CDB;-100,00\n03/12/2026;Café;-5,00\n03/12/2026;Café;-5,00\n";
const conferir = async (texto = csv) =>
  (await request(app).post("/api/importar/conferir").send({ contaId: conta, itens: lerExtrato(texto) }).expect(200)).body as ItemConferido[];
const importar = (itens: ItemConferido[], contaId = conta) => request(app).post("/api/importar").send({ contaId, itens });
const mes = async () => (await request(app).get("/api/meses/2026-12")).body as Mes;
const saldo = async (id: string) => ((await request(app).get("/api/contas")).body as Conta[]).find((c) => c.id === id)!.saldo;

beforeEach(async () => {
  app = criarApp(abrirBanco(":memory:"), { hoje: () => "2026-12-15" });
  conta = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
  poupanca = (await request(app).post("/api/contas").send({ nome: "Poupança", saldoInicial: 0 })).body.id;
  cat = Object.fromEntries(((await request(app).get("/api/categorias")).body as Categoria[]).map((c) => [c.nome, c.id]));
});

it("importar o mesmo arquivo duas vezes não duplica", async () => {
  const itens = await conferir();
  expect(itens.map((i) => i.situacao)).toEqual(Array(5).fill("novo"));
  expect((await importar(itens).expect(201)).body).toMatchObject({ importados: 5, repetidos: 0 });
  expect((await importar(itens).expect(201)).body).toMatchObject({ importados: 0, repetidos: 5 });
  expect((await mes()).lancamentos).toHaveLength(5);
  expect((await conferir()).map((i) => i.situacao)).toEqual(Array(5).fill("importado"));
});

it("sugere pelo histórico e usa Outros quando não conhece", async () => {
  await request(app).post("/api/lancamentos").send({ tipo: "saida", valor: 1, descricao: "Taxi azul", categoriaId: cat["Transporte"], contaId: conta, data: "2026-11-01" }).expect(201);
  await request(app).post("/api/lancamentos").send({ tipo: "transferencia", valor: 1, descricao: "Aplicação no CDB", contaId: conta, contaDestinoId: poupanca, data: "2026-11-01" }).expect(201);
  const [corrida, salario, cdb, cafe] = await conferir();
  expect(corrida).toMatchObject({ destino: `c:${cat["Transporte"]}`, sugerido: true });
  expect(cdb).toMatchObject({ destino: `t:${poupanca}`, sugerido: true });
  expect(salario).toMatchObject({ destino: `c:${cat["Outras entradas"]}`, sugerido: false });
  expect(cafe).toMatchObject({ destino: `c:${cat["Outros gastos"]}`, sugerido: false });
});

it("avisa do que já foi lançado à mão, uma vez para cada lançamento", async () => {
  await request(app).post("/api/lancamentos").send({ tipo: "saida", valor: 500, descricao: "", categoriaId: cat["Lazer"], contaId: conta, data: "2026-12-03" }).expect(201);
  expect((await conferir()).map((i) => i.situacao)).toEqual(["novo", "novo", "novo", "parecido", "novo"]);
});

it("transferência muda o saldo das duas contas e não conta como gasto; desfazer tira tudo", async () => {
  const itens = (await conferir()).map((i) => i.descricao.startsWith("Aplicação") ? { ...i, destino: `t:${poupanca}` } : i);
  const { body } = await importar(itens).expect(201);
  expect(await saldo(poupanca)).toBe(10000);
  expect(await saldo(conta)).toBe(500000 - 3100 - 10000 - 1000);
  expect((await mes()).saidas).toBe(4100);
  await request(app).delete(`/api/importar/${body.lote}`).expect(204);
  await request(app).delete(`/api/importar/${body.lote}`).expect(404);
  expect((await mes()).lancamentos).toHaveLength(0);
  expect((await conferir())[0]!.situacao).toBe("novo");
});

it("se uma linha for inválida, nada entra", async () => {
  const itens = await conferir();
  await importar(itens.map((i, n) => n === 3 ? { ...i, destino: `c:${cat["Salário"]}` } : i)).expect(400);
  await importar(itens, "outra").expect(404);
  const { body: cartao } = await request(app).post("/api/cartoes").send({ nome: "Visa", limite: 1000, fechamento: 1, vencimento: 10 });
  await importar(itens, cartao.id).expect(400);
  await request(app).post("/api/importar").send({}).expect(400);
  expect((await mes()).lancamentos).toHaveLength(0);
});
