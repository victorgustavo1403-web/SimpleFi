import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Cartao, Categoria, Conta, Mes, Recorrencia } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>;
let hoje: string, conta: string, moradia: string;

const mes = async (m: string) => (await request(app).get(`/api/meses/${m}`)).body as Mes;
const previstas = async (m: string) => (await mes(m)).previstos.map((p) => p.data);
const dados = (extra = {}) => ({ tipo: "saida", valor: 100000, descricao: "Aluguel", categoriaId: moradia, contaId: conta, data: "2026-12-20", ...extra });
const criar = (extra = {}) => request(app).post("/api/recorrentes").send({ ...dados(), frequencia: "mensal", ...extra });
const acao = (id: string, nome: string, corpo = {}) => request(app).post(`/api/recorrentes/${id}/${nome}`).send(corpo);
const confirmar = (id: string, prevista: string, extra = {}) => acao(id, "confirmar", { ...dados({ data: prevista }), prevista, ...extra });
const editar = (id: string, extra = {}) => request(app).put(`/api/recorrentes/${id}`).send({ ...dados(), frequencia: "mensal", ...extra });
const lista = async () => (await request(app).get("/api/recorrentes")).body as Recorrencia[];

beforeEach(async () => {
  hoje = "2026-12-15";
  app = criarApp(abrirBanco(":memory:"), { hoje: () => hoje });
  conta = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
  moradia = ((await request(app).get("/api/categorias")).body as Categoria[]).find((c) => c.nome === "Moradia")!.id;
});

describe("previstos", () => {
  it("aparecem em cada mês sem mudar saldo nem totais, por mais que o app seja aberto", async () => {
    await criar().expect(201);
    for (let i = 0; i < 3; i++) {
      expect(await mes("2026-12")).toMatchObject({ saldo: 0, saidas: 0, lancamentos: [], previstos: [{ data: "2026-12-20", valor: 100000 }] });
      expect(await previstas("2027-02")).toEqual(["2027-02-20"]);
    }
    expect(await previstas("2026-11")).toEqual([]);
  });

  it("não mudam fatura nem limite do cartão até confirmar", async () => {
    const cartao = (await request(app).post("/api/cartoes").send({ nome: "Visa", limite: 500000, fechamento: 10, vencimento: 17 })).body.id;
    const ler = async () => ((await request(app).get("/api/cartoes")).body as Cartao[])[0]!;
    const { body } = await criar({ contaId: cartao });
    expect((await ler()).disponivel).toBe(500000);
    expect((await confirmar(body.id, "2026-12-20", { contaId: cartao })).body.fatura).toBe("2027-01");
    expect((await ler()).disponivel).toBe(400000);
  });

  it("os atrasados aparecem no mês atual", async () => {
    await criar();
    hoje = "2027-02-03";
    expect(await previstas("2027-02")).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
    expect(await previstas("2027-03")).toEqual(["2027-03-20"]);
  });

  it("criado com data de hoje ou anterior, o primeiro já entra como lançamento", async () => {
    await criar({ data: "2026-12-10" });
    expect(await mes("2026-12")).toMatchObject({ saidas: 100000, saldo: -100000, previstos: [] });
    expect(await previstas("2027-01")).toEqual(["2027-01-10"]);
  });

  it("param na data final", async () => {
    await criar({ fim: "2027-01-31" });
    expect([await previstas("2027-01"), await previstas("2027-02")]).toEqual([["2027-01-20"], []]);
  });
});

describe("confirmar e pular", () => {
  it("confirma com valor e data ajustados, uma vez só", async () => {
    const { body } = await criar();
    await confirmar(body.id, "2026-12-20", { valor: 90000, data: "2026-12-14" }).expect(201);
    expect(await mes("2026-12")).toMatchObject({ saidas: 90000, saldo: -90000, previstos: [] });
    expect((await confirmar(body.id, "2026-12-20")).status).toBe(400);
    expect((await mes("2026-12")).lancamentos).toHaveLength(1);
  });

  it("excluir o confirmado traz o previsto de volta, e desfazer não duplica", async () => {
    const { body } = await criar();
    const l = (await confirmar(body.id, "2026-12-20")).body.id;
    await request(app).delete(`/api/lancamentos/${l}`).expect(204);
    expect(await previstas("2026-12")).toEqual(["2026-12-20"]);
    await confirmar(body.id, "2026-12-20").expect(201);
    expect((await request(app).post(`/api/lancamentos/${l}/restaurar`)).status).toBe(400);
    expect((await mes("2026-12")).lancamentos).toHaveLength(1);
  });

  it("pula só uma vez e desfaz", async () => {
    const { body } = await criar();
    await acao(body.id, "pular", { prevista: "2026-12-20" }).expect(204);
    expect([await previstas("2026-12"), await previstas("2027-01")]).toEqual([[], ["2027-01-20"]]);
    await acao(body.id, "despular", { prevista: "2026-12-20" }).expect(204);
    expect(await previstas("2026-12")).toEqual(["2026-12-20"]);
  });

  it("recusa data que não faz parte da repetição", async () => {
    const { body } = await criar();
    for (const prevista of ["2026-12-21", "2026-11-20", "x", undefined]) {
      expect((await acao(body.id, "confirmar", { ...dados(), prevista })).status).toBe(400);
      expect((await acao(body.id, "pular", { prevista })).status).toBe(400);
    }
  });
});

describe("mudar, pausar e encerrar", () => {
  it("a edição vale para os previstos e preserva o confirmado", async () => {
    const { body } = await criar();
    await confirmar(body.id, "2026-12-20");
    await editar(body.id, { valor: 120000 }).expect(200);
    expect((await mes("2026-12")).saidas).toBe(100000);
    expect((await mes("2027-01")).previstos).toMatchObject([{ valor: 120000, data: "2027-01-20" }]);
  });

  it("trocar o dia não ressuscita o que já foi resolvido", async () => {
    const { body } = await criar();
    await confirmar(body.id, "2026-12-20");
    expect((await editar(body.id, { data: "2026-12-18" })).status).toBe(400);
    expect((await editar(body.id, { frequencia: "semanal" })).status).toBe(400);
    await editar(body.id, { data: "2027-01-05" }).expect(200);
    expect([await previstas("2026-12"), await previstas("2027-01")]).toEqual([[], ["2027-01-05"]]);
  });

  it("pausar esconde, e o período da pausa não volta como atrasado", async () => {
    const { body } = await criar();
    hoje = "2026-12-28"; // 20/12 já estava atrasado antes da pausa
    await acao(body.id, "pausar").expect(204);
    expect(await previstas("2026-12")).toEqual([]);
    expect((await confirmar(body.id, "2026-12-20")).status).toBe(400);
    hoje = "2027-03-01";
    expect((await lista())[0]).toMatchObject({ pausada: true, proxima: "2027-03-20" });
    await acao(body.id, "retomar").expect(204);
    expect(await previstas("2027-03")).toEqual(["2026-12-20", "2027-03-20"]);
  });

  it("encerrar mantém o histórico e pode ser desfeito", async () => {
    const { body } = await criar();
    await confirmar(body.id, "2026-12-20");
    await request(app).delete(`/api/recorrentes/${body.id}`).expect(204);
    expect(await previstas("2027-01")).toEqual([]);
    expect((await mes("2026-12")).saidas).toBe(100000);
    await acao(body.id, "restaurar").expect(200);
    expect(await previstas("2027-01")).toEqual(["2027-01-20"]);
  });

  it("recusa dados inválidos", async () => {
    for (const extra of [{ frequencia: "diaria" }, { fim: "2026-12-01" }, { fim: "x" }, { data: "2026-11-30" }, { valor: 0 }])
      expect((await criar(extra)).status).toBe(400);
    expect(await lista()).toEqual([]);
  });

  it("não deixa arquivar conta em uso", async () => {
    const outra = (await request(app).post("/api/contas").send({ nome: "Outra", saldoInicial: 0 })).body.id;
    const { body } = await criar({ contaId: outra });
    expect((await request(app).post(`/api/contas/${outra}/arquivar`)).body.erro).toContain("recorrentes");
    await request(app).delete(`/api/recorrentes/${body.id}`);
    await request(app).post(`/api/contas/${outra}/arquivar`).expect(200);
  });
});
