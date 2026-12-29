import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { criarApp } from "../../server/app.ts";
import { criarBackups } from "../../server/backup.ts";
import { abrirBanco } from "../../server/banco.ts";
import type { Banco } from "../../server/banco.ts";
import type { Backup, Categoria, Conta } from "../../shared/tipos.ts";

let raiz: string, pasta: string, db: Banco, relogio: Date;
let app: ReturnType<typeof criarApp>, backups: ReturnType<typeof criarBackups>;
let mercado: string, conta: string;

const tudo = () => ["contas", "categorias", "lancamentos"].map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
const lancar = (extra = {}) => request(app).post("/api/lancamentos")
  .send({ tipo: "saida", valor: 1000, descricao: "Feira", categoriaId: mercado, contaId: conta, data: "2026-12-10", ...extra }).expect(201);
const restaurar = (arquivo: string) => request(app).post(`/api/backups/${encodeURIComponent(arquivo)}/restaurar`);
const csv = async (de = "2026-01-01", ate = "2027-12-31") => (await request(app).get(`/api/lancamentos.csv?de=${de}&ate=${ate}`).expect(200)).text;

beforeEach(async () => {
  raiz = mkdtempSync(join(tmpdir(), "simplefi-"));
  pasta = join(raiz, "backups");
  relogio = new Date(2026, 11, 15, 9, 30);
  db = abrirBanco(join(raiz, "simplefi.db"));
  backups = criarBackups(db, pasta, () => relogio);
  app = criarApp(db, { hoje: () => "2026-12-15", backups });
  mercado = ((await request(app).get("/api/categorias")).body as Categoria[]).find((c) => c.nome === "Mercado")!.id;
  conta = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
});
afterEach(() => { db.close(); rmSync(raiz, { recursive: true, force: true }); });

describe("backup diário", () => {
  it("faz um só por dia e guarda os 30 mais recentes", () => {
    for (let dia = 1; dia <= 33; dia++) {
      relogio = new Date(2026, 9, dia, 8);
      backups.diario();
      backups.diario();
    }
    const lista = backups.listar();
    expect(lista).toHaveLength(30);
    expect([lista[0]!.data, lista[29]!.data]).toEqual(["2026-11-02", "2026-10-04"]);
  });

  it("não apaga os manuais nem arquivos de outra origem", () => {
    backups.fazer("manual");
    writeFileSync(join(pasta, "meu-arquivo.db"), "x");
    for (let dia = 1; dia <= 31; dia++) { relogio = new Date(2027, 0, dia); backups.diario(); }
    expect(backups.listar().filter((b) => b.tipo === "manual")).toHaveLength(1);
    expect(readdirSync(pasta)).toContain("meu-arquivo.db");
  });
});

describe("restaurar", () => {
  it("devolve exatamente os mesmos dados, com cartão, parcelas e excluídos, e dá para voltar atrás", async () => {
    const cartao = (await request(app).post("/api/cartoes").send({ nome: "Visa", limite: 100000, fechamento: 10, vencimento: 17 })).body.id;
    await lancar({ contaId: cartao, parcelas: 3 });
    const { body } = await lancar();
    await request(app).delete(`/api/lancamentos/${body.id}`);
    const antes = tudo();
    const copia = (await request(app).post("/api/backups").expect(201)).body as Backup;

    await lancar({ descricao: "Depois do backup" });
    await request(app).post("/api/contas").send({ nome: "Nova", saldoInicial: 5 }).expect(201);
    const depois = tudo();
    expect(depois).not.toEqual(antes);

    await restaurar(copia.arquivo).expect(204);
    expect(tudo()).toEqual(antes);

    const lista = (await request(app).get("/api/backups")).body as Backup[];
    await restaurar(lista.find((b) => b.tipo === "restauracao")!.arquivo).expect(204);
    expect(tudo()).toEqual(depois);
    expect(readdirSync(pasta).filter((a) => a.includes("tmp"))).toEqual([]);
    await lancar(); // o app continua gravando depois de restaurar
  });

  it("aceita backup feito por uma versão antiga", async () => {
    await lancar();
    backups.fazer("manual"); // cria a pasta
    const nome = "2026-01-01-080000000-manual.db";
    const antigo = abrirBanco(join(pasta, nome), 1);
    antigo.exec("UPDATE contas SET nome = 'Antiga'");
    antigo.close();
    await restaurar(nome).expect(204);
    expect((await request(app).get("/api/contas")).body).toMatchObject([{ nome: "Antiga", saldo: 0 }]);
  });

  it("não altera nada se o backup estiver danificado ou não existir", async () => {
    await lancar();
    const antes = tudo();
    backups.fazer("manual");
    const ruim = "2026-01-01-080000000-diario.db";
    writeFileSync(join(pasta, ruim), "isto não é um banco ".repeat(100));
    expect((await restaurar(ruim)).body.erro).toContain("danificado");
    expect((await restaurar("2020-01-01-080000000-diario.db")).status).toBe(404);
    expect((await restaurar("../simplefi.db")).status).toBe(404);
    expect(tudo()).toEqual(antes);
  });

  it("recusa comando vindo de outro site", async () => {
    const copia = backups.fazer("manual");
    for (const origem of ["https://site-ruim.com", "null"]) await restaurar(copia.arquivo).set("Origin", origem).expect(403);
    await restaurar(copia.arquivo).set("Origin", "http://localhost:3333").expect(204);
  });
});

describe("CSV", () => {
  it("abre no Excel em português, com acentos, vírgulas, aspas e ponto e vírgula", async () => {
    await lancar({ valor: 123456, descricao: 'Pão, "queijo"; café' });
    expect(await csv()).toBe("\uFEFFData;Tipo;Descrição;Categoria;Conta;Conta de destino;Valor;Parcela;Vencimento da fatura\r\n"
      + '10/12/2026;Saída;"Pão, ""queijo""; café";Mercado;Conta principal;;1234,56;;\r\n');
  });

  it("não deixa texto virar fórmula", async () => {
    for (const descricao of ["=1+1", "+55 11", "-10", "@soma"]) await lancar({ descricao });
    const texto = await csv();
    for (const d of ["=1+1", "+55 11", "-10", "@soma"]) expect(texto).toContain(`;'${d};`);
  });

  it("traz parcelas e pagamento de fatura, só do período e sem excluídos", async () => {
    const cartao = (await request(app).post("/api/cartoes").send({ nome: "Visa", limite: 100000, fechamento: 12, vencimento: 20 })).body.id;
    await lancar({ contaId: cartao, parcelas: 2 });
    await request(app).post(`/api/cartoes/${cartao}/faturas/2026-12/pagamentos`).send({ valor: 500, contaId: conta, data: "2026-12-15" }).expect(201);
    const { body } = await lancar({ descricao: "Apagado" });
    await request(app).delete(`/api/lancamentos/${body.id}`);
    expect((await csv("2026-12-01", "2026-12-31")).split("\r\n").slice(1, -1)).toEqual([
      "10/12/2026;Saída;Feira;Mercado;Visa;;5,00;1 de 2;20/12/2026",
      "15/12/2026;Pagamento de fatura;;;Conta principal;Visa;5,00;;20/12/2026",
    ]);
  });

  it("recusa período inválido", async () => {
    for (const q of ["", "?de=2026-12-31&ate=2026-12-01", "?de=x&ate=2026-12-01"])
      expect((await request(app).get(`/api/lancamentos.csv${q}`)).status).toBe(400);
  });
});
