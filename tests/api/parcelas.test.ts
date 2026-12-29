import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Cartao, Categoria, Conta, Lancamento } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>;
let banco: string, cartao: string, lazer: string;

const dados = { nome: "Visa", limite: 100000, fechamento: 10, vencimento: 17 };
const lerCartao = async () => ((await request(app).get("/api/cartoes")).body as Cartao[])[0]!;
const totais = async () => (await lerCartao()).faturas.filter((f) => f.total > 0).map((f) => [f.mes, f.total]);
const mes = async (m: string) => (await request(app).get(`/api/meses/${m}`)).body as { saidas: number; saldo: number; lancamentos: Lancamento[] };
const comprar = (parcelas: unknown, extra = {}) => request(app).post("/api/lancamentos")
  .send({ tipo: "saida", valor: 10000, descricao: "TV", categoriaId: lazer, contaId: cartao, data: "2026-12-12", parcelas, ...extra });
const parcelaDe = async (m: string) => (await mes(m)).lancamentos[0]!;
const editar = (l: Lancamento, extra: object, escopo = "esta") => request(app).put(`/api/lancamentos/${l.id}?escopo=${escopo}`)
  .send({ tipo: "saida", valor: l.valor, descricao: l.descricao, categoriaId: lazer, contaId: l.contaId, data: l.data, ...extra });

beforeEach(async () => {
  app = criarApp(abrirBanco(":memory:"), { hoje: () => "2026-12-15" });
  banco = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
  cartao = (await request(app).post("/api/cartoes").send(dados)).body.id;
  lazer = ((await request(app).get("/api/categorias")).body as Categoria[]).find((c) => c.nome === "Lazer")!.id;
});

describe("lançar", () => {
  it("cada parcela entra no seu mês e na sua fatura, e o total ocupa o limite", async () => {
    const { body } = await comprar(3).expect(201);
    expect(body).toMatchObject({ valor: 3334, parcela: 1, parcelas: 3, fatura: "2027-01" });
    expect(await totais()).toEqual([["2027-01", 3334], ["2027-02", 3333], ["2027-03", 3333]]);
    expect((await mes("2026-12")).saidas).toBe(3334);
    expect((await mes("2027-02")).lancamentos).toMatchObject([{ parcela: 3, valor: 3333, data: "2027-02-12" }]);
    expect((await mes("2027-03")).saidas).toBe(0);
    expect((await lerCartao()).disponivel).toBe(90000);
  });

  it("não pula nem repete fatura com compra e fechamento no fim do mês", async () => {
    await request(app).put(`/api/cartoes/${cartao}`).send({ ...dados, fechamento: 31, vencimento: 7 }).expect(200);
    await comprar(4, { data: "2026-12-30" });
    expect((await totais()).map(([m]) => m)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03"]);
    await request(app).put(`/api/cartoes/${cartao}`).send({ ...dados, fechamento: 30, vencimento: 7 }).expect(200);
    expect((await totais()).map(([m]) => m)).toEqual(["2027-01", "2027-02", "2027-03", "2027-04"]);
  });

  it("à vista continua sendo um lançamento comum", async () => {
    expect((await comprar(1)).body).toMatchObject({ valor: 10000, compraId: null, parcela: null, parcelas: null });
    expect((await comprar(undefined)).status).toBe(201);
  });

  it("recusa parcelar fora do cartão, quantidade inválida e valor baixo demais", async () => {
    expect((await comprar(2, { contaId: banco })).status).toBe(400);
    for (const n of [0, -1, 1.5, 49, "3"]) expect((await comprar(n)).status).toBe(400);
    expect((await comprar(3, { valor: 2 })).status).toBe(400);
    expect(await totais()).toEqual([]);
  });
});

describe("corrigir", () => {
  beforeEach(async () => { await comprar(3); });

  it("edita só uma parcela", async () => {
    await editar(await parcelaDe("2027-01"), { valor: 5000 }).expect(200);
    expect((await totais()).map(([, v]) => v)).toEqual([3334, 5000, 3333]);
  });

  it("edita esta e as próximas", async () => {
    await editar(await parcelaDe("2027-01"), { valor: 5000, descricao: "TV nova" }, "proximas").expect(200);
    expect((await totais()).map(([, v]) => v)).toEqual([3334, 5000, 5000]);
    expect((await parcelaDe("2026-12")).descricao).toBe("TV");
    expect((await parcelaDe("2027-02")).descricao).toBe("TV nova");
  });

  it("não deixa mudar data nem cartão de uma parcela", async () => {
    const l = await parcelaDe("2027-01");
    expect((await editar(l, { data: "2027-01-20" })).status).toBe(400);
    expect((await editar(l, { contaId: banco })).status).toBe(400);
  });

  it("exclui só uma e desfaz só ela", async () => {
    const l = await parcelaDe("2027-01");
    await request(app).delete(`/api/lancamentos/${l.id}`).expect(204);
    expect((await totais()).map(([m]) => m)).toEqual(["2027-01", "2027-03"]);
    await request(app).post(`/api/lancamentos/${l.id}/restaurar`).expect(200);
    expect(await totais()).toHaveLength(3);
  });

  it("exclui esta e as próximas, devolve o limite e desfaz todas juntas", async () => {
    const l = await parcelaDe("2027-01");
    await request(app).delete(`/api/lancamentos/${l.id}?escopo=proximas`).expect(204);
    expect((await totais()).map(([m]) => m)).toEqual(["2027-01"]);
    expect((await lerCartao()).disponivel).toBe(96666);
    await request(app).post(`/api/lancamentos/${l.id}/restaurar`).expect(200);
    expect(await totais()).toHaveLength(3);
  });

  it("não alcança outra compra nem lançamento comum", async () => {
    const comum = (await comprar(1, { data: "2027-01-12", descricao: "Outro" })).body as Lancamento;
    await comprar(2, { valor: 2000, data: "2027-01-12" });
    await request(app).delete(`/api/lancamentos/${comum.id}?escopo=proximas`).expect(204);
    expect((await mes("2027-01")).lancamentos).toHaveLength(2);
  });
});
