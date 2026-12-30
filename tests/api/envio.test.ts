import { randomUUID } from "node:crypto";
import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Categoria, Conta, Mes } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>, base: { tipo: string; valor: number; categoriaId: string; contaId: string; data: string };
const enviar = (corpo: object) => request(app).post("/api/lancamentos").send(corpo);
const lista = async (mes = "2026-12") => ((await request(app).get(`/api/meses/${mes}`)).body as Mes).lancamentos;
const espera = () => new Promise((r) => setTimeout(r, 5)); // para a edição ter outro horário

beforeEach(async () => {
  app = criarApp(abrirBanco(":memory:"), { hoje: () => "2026-12-15" });
  const contaId = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
  const categoriaId = ((await request(app).get("/api/categorias")).body as Categoria[])[0]!.id;
  base = { tipo: "saida", valor: 1000, categoriaId, contaId, data: "2026-12-10" };
});

it("enviar duas vezes não duplica", async () => {
  const id = randomUUID();
  expect((await enviar({ ...base, id }).expect(201)).body.id).toBe(id);
  expect((await enviar({ ...base, id }).expect(200)).body.id).toBe(id);
  expect(await lista()).toHaveLength(1);
  await enviar({ ...base, id: "qualquer" }).expect(400);
});

it("não ressuscita o que foi excluído em outro aparelho", async () => {
  const id = randomUUID();
  await enviar({ ...base, id });
  await espera();
  await request(app).delete(`/api/lancamentos/${id}`).expect(204);
  await enviar({ ...base, id, corrigido: true }).expect(200);
  expect(await lista()).toHaveLength(0);
});

it("correção feita antes de saber que chegou vale, a não ser que já tenham editado no computador", async () => {
  const id = randomUUID();
  await enviar({ ...base, id });
  await enviar({ ...base, id, valor: 2000, corrigido: true }).expect(201);
  expect((await lista()).map((l) => l.valor)).toEqual([2000]);
  await espera();
  await request(app).put(`/api/lancamentos/${id}`).send({ ...base, valor: 3000 }).expect(200);
  await enviar({ ...base, id, valor: 4000, corrigido: true }).expect(200);
  expect((await lista()).map((l) => l.valor)).toEqual([3000]);
});

it("edição nos dois aparelhos: fica a última gravada", async () => {
  const id = randomUUID();
  await enviar({ ...base, id });
  await request(app).put(`/api/lancamentos/${id}`).send({ ...base, valor: 1 }).expect(200);
  await request(app).put(`/api/lancamentos/${id}`).send({ ...base, valor: 2 }).expect(200);
  expect((await lista()).map((l) => l.valor)).toEqual([2]);
});

it("compra parcelada também não duplica, e a correção troca todas as parcelas", async () => {
  const { body: cartao } = await request(app).post("/api/cartoes").send({ nome: "Visa", limite: 100000, fechamento: 1, vencimento: 10 });
  const id = randomUUID(), compra = { ...base, contaId: cartao.id, id };
  await enviar({ ...compra, parcelas: 3 }).expect(201);
  await enviar({ ...compra, parcelas: 3 }).expect(200);
  await enviar({ ...compra, parcelas: 2, corrigido: true }).expect(201);
  expect([(await lista()).length, (await lista("2027-01")).length, (await lista("2027-02")).length]).toEqual([1, 1, 0]);
});
