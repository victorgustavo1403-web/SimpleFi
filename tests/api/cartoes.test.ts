import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Cartao, Categoria, Conta, FaturaDetalhada } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>;
let hoje: string, banco: string, cartao: string, mercado: string, salario: string;

const dados = { nome: "Roxinho", limite: 100000, fechamento: 10, vencimento: 17 };
const lerCartao = async () => ((await request(app).get("/api/cartoes")).body as Cartao[]).find((c) => c.id === cartao)!;
const saldo = async () => ((await request(app).get("/api/contas")).body as Conta[]).find((c) => c.id === banco)!.saldo;
const fatura = async (mes: string) => (await request(app).get(`/api/cartoes/${cartao}/faturas/${mes}`)).body as FaturaDetalhada;
const mes = async (m = "2026-12") => (await request(app).get(`/api/meses/${m}`)).body;
const comprar = (valor: number, data: string, extra = {}) =>
  request(app).post("/api/lancamentos").send({ tipo: "saida", valor, categoriaId: mercado, contaId: cartao, data, ...extra });
const pagar = (m: string, valor: number, extra = {}) =>
  request(app).post(`/api/cartoes/${cartao}/faturas/${m}/pagamentos`).send({ valor, contaId: banco, data: hoje, ...extra });
const editar = (extra: object) => request(app).put(`/api/cartoes/${cartao}`).send({ ...dados, ...extra });

beforeEach(async () => {
  hoje = "2026-12-15";
  app = criarApp(abrirBanco(":memory:"), { hoje: () => hoje });
  banco = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
  await request(app).put(`/api/contas/${banco}`).send({ nome: "Banco", saldoInicial: 50000 });
  cartao = (await request(app).post("/api/cartoes").send(dados)).body.id;
  const cats = (await request(app).get("/api/categorias")).body as Categoria[];
  mercado = cats.find((c) => c.nome === "Mercado")!.id;
  salario = cats.find((c) => c.nome === "Salário")!.id;
});

describe("compras", () => {
  it("contam como saída na data da compra, sem mexer no saldo das contas", async () => {
    await comprar(3000, "2026-12-09");
    expect(await mes()).toMatchObject({ saidas: 3000, saldo: 50000 });
    expect((await lerCartao()).disponivel).toBe(97000);
  });

  it("vão para a fatura certa antes, no dia e depois do fechamento", async () => {
    await comprar(100, "2026-12-09");
    await comprar(200, "2026-12-10");
    await comprar(400, "2026-12-11");
    expect((await lerCartao()).faturas).toMatchObject([
      { mes: "2026-12", status: "fechada", total: 100, fecha: "2026-12-10", vence: "2026-12-17" },
      { mes: "2027-01", status: "aberta", total: 600 },
    ]);
  });

  it("mudam de fatura quando a data muda, e saem dela quando vão para uma conta", async () => {
    const { body } = await comprar(100, "2026-12-09");
    const corpo = { tipo: "saida", valor: 100, categoriaId: mercado };
    await request(app).put(`/api/lancamentos/${body.id}`).send({ ...corpo, contaId: cartao, data: "2026-12-12" }).expect(200);
    expect((await fatura("2027-01")).total).toBe(100);
    await request(app).put(`/api/lancamentos/${body.id}`).send({ ...corpo, contaId: banco, data: "2026-12-12" }).expect(200);
    expect((await fatura("2027-01")).total).toBe(0);
    expect(await saldo()).toBe(49900);
  });

  it("recusa entrada e transferência comum no cartão", async () => {
    expect((await comprar(100, "2026-12-09", { tipo: "entrada", categoriaId: salario })).status).toBe(400);
    const t = { tipo: "transferencia", valor: 100, data: hoje };
    expect((await request(app).post("/api/lancamentos").send({ ...t, contaId: banco, contaDestinoId: cartao })).status).toBe(400);
    expect((await request(app).post("/api/lancamentos").send({ ...t, contaId: cartao, contaDestinoId: banco })).status).toBe(400);
  });
});

describe("pagamento", () => {
  it("tira o dinheiro da conta e quita, sem mudar o total de saídas", async () => {
    await comprar(3000, "2026-12-09");
    await pagar("2026-12", 3000).expect(201);
    expect(await mes()).toMatchObject({ saidas: 3000, entradas: 0, saldo: 47000 });
    expect(await saldo()).toBe(47000);
    expect(await fatura("2026-12")).toMatchObject({ status: "paga", total: 3000, pago: 3000 });
    expect((await lerCartao()).disponivel).toBe(100000);
  });

  it("aceita pagar em partes e desfazer", async () => {
    await comprar(3000, "2026-12-09");
    const { body } = await pagar("2026-12", 1000);
    expect(await fatura("2026-12")).toMatchObject({ status: "fechada", pago: 1000 });
    await pagar("2026-12", 2000).expect(201);
    expect((await fatura("2026-12")).status).toBe("paga");
    await request(app).delete(`/api/lancamentos/${body.id}`).expect(204);
    expect(await fatura("2026-12")).toMatchObject({ status: "fechada", pago: 2000 });
    expect(await saldo()).toBe(48000);
  });

  it("antecipado mantém a fatura aberta até o fechamento", async () => {
    await comprar(500, "2026-12-12");
    await pagar("2027-01", 500).expect(201);
    expect((await fatura("2027-01")).status).toBe("aberta");
    hoje = "2027-01-10";
    expect((await fatura("2027-01")).status).toBe("paga");
  });

  it("recusa valor maior, fatura vazia, data futura e pagar com cartão", async () => {
    await comprar(3000, "2026-12-09");
    expect((await pagar("2026-12", 3001)).status).toBe(400);
    expect((await pagar("2026-11", 100)).status).toBe(400);
    expect((await pagar("2026-12", 100, { data: "2026-12-16" })).status).toBe(400);
    expect((await pagar("2026-12", 100, { contaId: cartao })).status).toBe(400);
    expect(await saldo()).toBe(50000);
  });

  it("não é editado como lançamento comum", async () => {
    await comprar(3000, "2026-12-09");
    const { body } = await pagar("2026-12", 1000);
    const r = await request(app).put(`/api/lancamentos/${body.id}`)
      .send({ tipo: "saida", valor: 1, categoriaId: mercado, contaId: banco, data: hoje });
    expect(r.status).toBe(400);
  });
});

describe("cartão", () => {
  it("mudar o fechamento preserva faturas fechadas e redistribui a aberta", async () => {
    await comprar(100, "2026-12-09");
    await comprar(200, "2026-12-12");
    await editar({ fechamento: 20, vencimento: 27 }).expect(200);
    // 12/12 agora fecha em 20/12, junto com a fatura que voltou a ficar aberta
    expect((await lerCartao()).faturas).toMatchObject([{ mes: "2026-12", status: "aberta", total: 300 }]);
    await editar({ fechamento: 5, vencimento: 12 }).expect(200);
    expect((await lerCartao()).faturas).toMatchObject([{ mes: "2027-01", status: "aberta", total: 300 }]);
  });

  it("recusa dados inválidos e nome igual ao de uma conta", async () => {
    for (const extra of [{ nome: " " }, { nome: "banco" }, { limite: 0 }, { fechamento: 0 }, { vencimento: 32 }])
      expect((await editar(extra)).status).toBe(400);
  });

  it("não aparece entre as contas nem é editado como conta", async () => {
    expect((await request(app).get("/api/contas")).body).toHaveLength(1);
    expect((await request(app).put(`/api/contas/${cartao}`).send({ nome: "X", saldoInicial: 1 })).status).toBe(404);
  });

  it("só é arquivado quitado, e não conta como conta ativa", async () => {
    await comprar(3000, "2026-12-09");
    const arquivar = (id: string) => request(app).post(`/api/contas/${id}/arquivar`);
    expect((await arquivar(cartao)).body.erro).toContain("Quite");
    await pagar("2026-12", 3000);
    expect((await arquivar(banco)).body.erro).toContain("pelo menos uma conta");
    await arquivar(cartao).expect(200);
    expect((await comprar(1, hoje)).status).toBe(400);
  });
});
