import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Categoria, Conta } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>;
let banco: string, poupanca: string, mercado: string;

const contas = async () => (await request(app).get("/api/contas")).body as Conta[];
const saldo = async (id: string) => (await contas()).find((c) => c.id === id)!.saldo;
const criarConta = (nome: string, saldoInicial = 0) => request(app).post("/api/contas").send({ nome, saldoInicial });
const lancar = (d: object) => request(app).post("/api/lancamentos").send(d);
const transferir = (extra = {}) =>
  lancar({ tipo: "transferencia", valor: 3000, contaId: banco, contaDestinoId: poupanca, data: "2026-12-10", ...extra });
const gastar = (extra = {}) =>
  lancar({ tipo: "saida", valor: 1000, categoriaId: mercado, contaId: banco, data: "2026-12-10", ...extra });
const mes = async () => (await request(app).get("/api/meses/2026-12")).body;

beforeEach(async () => {
  app = criarApp(abrirBanco(":memory:"), { hoje: () => "2026-12-15" });
  banco = (await contas())[0]!.id;
  await request(app).put(`/api/contas/${banco}`).send({ nome: "Banco", saldoInicial: 10000 });
  poupanca = (await criarConta("Poupança", 5000)).body.id;
  mercado = ((await request(app).get("/api/categorias")).body as Categoria[]).find((c) => c.nome === "Mercado")!.id;
});

describe("transferências", () => {
  it("move o dinheiro sem mudar o total, as entradas nem as saídas", async () => {
    await transferir();
    expect(await saldo(banco)).toBe(7000);
    expect(await saldo(poupanca)).toBe(8000);
    expect(await mes()).toMatchObject({ saldo: 15000, entradas: 0, saidas: 0, lancamentos: [{ tipo: "transferencia", valor: 3000 }] });
  });

  it("edita, exclui e desfaz nas duas contas", async () => {
    const { body } = await transferir();
    await request(app).put(`/api/lancamentos/${body.id}`)
      .send({ tipo: "transferencia", valor: 500, contaId: poupanca, contaDestinoId: banco, data: "2026-12-10" }).expect(200);
    expect([await saldo(banco), await saldo(poupanca)]).toEqual([10500, 4500]);
    await request(app).delete(`/api/lancamentos/${body.id}`).expect(204);
    expect([await saldo(banco), await saldo(poupanca)]).toEqual([10000, 5000]);
    await request(app).post(`/api/lancamentos/${body.id}/restaurar`).expect(200);
    expect([await saldo(banco), await saldo(poupanca)]).toEqual([10500, 4500]);
  });

  it("vira saída, e saída vira transferência", async () => {
    const { body } = await transferir();
    await request(app).put(`/api/lancamentos/${body.id}`)
      .send({ tipo: "saida", valor: 3000, categoriaId: mercado, contaId: banco, data: "2026-12-10" }).expect(200);
    expect(await saldo(poupanca)).toBe(5000);
    expect((await mes()).saidas).toBe(3000);
    await request(app).put(`/api/lancamentos/${body.id}`)
      .send({ tipo: "transferencia", valor: 3000, contaId: banco, contaDestinoId: poupanca, data: "2026-12-10" }).expect(200);
    expect(await saldo(poupanca)).toBe(8000);
  });

  it("futura ainda não muda os saldos", async () => {
    await transferir({ data: "2026-12-20" });
    expect(await saldo(banco)).toBe(10000);
  });

  it("recusa a mesma conta, conta inexistente e destino vazio", async () => {
    for (const contaDestinoId of [banco, "x", "", undefined]) {
      const r = await transferir({ contaDestinoId });
      expect(r.status).toBe(400);
      expect(r.body.erro).toBeTruthy();
    }
    expect((await mes()).lancamentos).toHaveLength(0);
  });
});

describe("contas", () => {
  it("soma saldo inicial e lançamentos, separado por conta", async () => {
    await gastar();
    expect([await saldo(banco), await saldo(poupanca)]).toEqual([9000, 5000]);
    expect((await mes()).saldo).toBe(14000);
  });

  it("aceita saldo inicial negativo", async () => {
    const { body } = await criarConta("Cheque especial", -2500);
    expect(body.saldo).toBe(-2500);
  });

  it("recusa nome vazio ou repetido, mas deixa salvar o próprio nome", async () => {
    expect((await criarConta("  ")).status).toBe(400);
    expect((await criarConta("POUPANÇA")).status).toBe(400);
    await request(app).put(`/api/contas/${poupanca}`).send({ nome: "Poupança", saldoInicial: 1 }).expect(200);
    await request(app).put("/api/contas/x").send({ nome: "Outra", saldoInicial: 0 }).expect(404);
  });
});

describe("arquivar", () => {
  const arquivar = (id: string) => request(app).post(`/api/contas/${id}/arquivar`);

  it("só com saldo zero, contando lançamentos futuros", async () => {
    expect((await arquivar(poupanca)).status).toBe(400);
    await transferir({ valor: 5000, contaId: poupanca, contaDestinoId: banco });
    const futuro = await gastar({ contaId: poupanca, data: "2027-01-10" });
    expect((await arquivar(poupanca)).status).toBe(400);
    await request(app).delete(`/api/lancamentos/${futuro.body.id}`);
    expect((await arquivar(poupanca)).body.arquivada).toBe(true);
  });

  it("mantém o histórico, bloqueia uso novo e pode ser reativada", async () => {
    const { body } = await transferir({ valor: 5000, contaId: poupanca, contaDestinoId: banco });
    await arquivar(poupanca).expect(200);
    expect((await mes()).lancamentos).toHaveLength(1);
    expect((await mes()).saldo).toBe(15000);
    expect((await gastar({ contaId: poupanca })).status).toBe(400);
    expect((await transferir()).status).toBe(400);
    // corrigir um lançamento antigo da conta continua possível
    await request(app).put(`/api/lancamentos/${body.id}`)
      .send({ tipo: "transferencia", valor: 5000, descricao: "Encerramento", contaId: poupanca, contaDestinoId: banco, data: "2026-12-10" }).expect(200);
    await request(app).post(`/api/contas/${poupanca}/reativar`).expect(200);
    expect((await gastar({ contaId: poupanca })).status).toBe(201);
  });

  it("não deixa ficar sem nenhuma conta", async () => {
    await transferir({ valor: 5000, contaId: poupanca, contaDestinoId: banco });
    await arquivar(poupanca).expect(200);
    await gastar({ valor: 15000 });
    expect((await arquivar(banco)).body.erro).toContain("pelo menos uma conta");
  });
});

it("atualiza um banco da primeira versão sem perder dados", () => {
  const pasta = mkdtempSync(join(tmpdir(), "simplefi-"));
  try {
    const caminho = join(pasta, "t.db");
    abrirBanco(caminho).close();
    const antigo = new Database(caminho);
    antigo.exec("ALTER TABLE contas DROP COLUMN arquivado_em; UPDATE contas SET nome = 'Minha conta'; PRAGMA user_version = 1");
    antigo.close();
    const db = abrirBanco(caminho);
    expect(db.prepare("SELECT nome, arquivado_em FROM contas").all()).toEqual([{ nome: "Minha conta", arquivado_em: null }]);
    db.close();
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
