import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Categoria, Conta, Graficos, Mes } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>, conta: string, cats: Categoria[];
const ler = async (ate: string, meses: number) => (await request(app).get(`/api/graficos?ate=${ate}&meses=${meses}`).expect(200)).body as Graficos;
const lancar = (tipo: string, valor: number, nome: string, data: string, contaId = conta) => request(app).post("/api/lancamentos")
  .send({ tipo, valor, descricao: "", categoriaId: cats.find((c) => c.nome === nome)!.id, contaId, data }).expect(201);

beforeEach(async () => {
  app = criarApp(abrirBanco(":memory:"), { hoje: () => "2026-12-15" });
  conta = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
  cats = (await request(app).get("/api/categorias")).body;
});

it("mês sem lançamento aparece com zero, e o saldo continua o anterior", async () => {
  await lancar("entrada", 5000, "Salário", "2026-09-30");
  await lancar("saida", 2000, "Mercado", "2026-12-01");
  await lancar("saida", 700, "Mercado", "2026-12-20"); // ainda não chegou
  expect((await ler("2026-12", 5)).meses).toEqual([
    { mes: "2026-08", entradas: 0, saidas: 0, saldo: 0 },
    { mes: "2026-09", entradas: 5000, saidas: 0, saldo: 5000 },
    { mes: "2026-10", entradas: 0, saidas: 0, saldo: 5000 },
    { mes: "2026-11", entradas: 0, saidas: 0, saldo: 5000 },
    { mes: "2026-12", entradas: 0, saidas: 2700, saldo: 3000 },
  ]);
});

it("os totais são iguais aos da lista, com cartão, transferência e excluído", async () => {
  const cartao = (await request(app).post("/api/cartoes").send({ nome: "Visa", limite: 100000, fechamento: 10, vencimento: 17 })).body.id;
  const outra = (await request(app).post("/api/contas").send({ nome: "Outra", saldoInicial: 300 })).body.id;
  await lancar("saida", 1500, "Lazer", "2026-11-05", cartao);
  await lancar("saida", 900, "Mercado", "2026-11-30");
  await lancar("saida", 800, "Mercado", "2026-12-01");
  await lancar("entrada", 4000, "Salário", "2026-12-05");
  await request(app).post("/api/lancamentos").send({ tipo: "transferencia", valor: 100, descricao: "", contaId: conta, contaDestinoId: outra, data: "2026-12-02" }).expect(201);
  const { body } = await lancar("saida", 9999, "Lazer", "2026-12-03");
  await request(app).delete(`/api/lancamentos/${body.id}`);

  const g = await ler("2026-12", 3);
  const porCategoria = new Map<string, number>();
  for (const m of g.meses) {
    const lista = (await request(app).get(`/api/meses/${m.mes}`)).body as Mes;
    const soma = (tipo: string) => lista.lancamentos.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0);
    expect([m.entradas, m.saidas]).toEqual([soma("entrada"), soma("saida")]);
    for (const l of lista.lancamentos) if (l.tipo === "saida") porCategoria.set(l.categoriaId, (porCategoria.get(l.categoriaId) ?? 0) + l.valor);
    if (m.mes === "2026-12") expect(m.saldo).toBe(lista.saldo);
  }
  expect(g.categorias).toEqual([...porCategoria].map(([categoriaId, total]) => ({ categoriaId, total })).sort((a, b) => b.total - a.total));
});

it("recusa período inválido", async () => {
  for (const q of ["", "?ate=2026-13&meses=3", "?ate=2026-12&meses=0", "?ate=2026-12&meses=25", "?ate=2026-12&meses=x"])
    expect((await request(app).get(`/api/graficos${q}`)).status).toBe(400);
});
