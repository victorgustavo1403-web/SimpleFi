import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import type { Categoria, Conta } from "../../shared/tipos.ts";

let app: ReturnType<typeof criarApp>;
let mercado: string, salario: string, conta: string;

beforeEach(async () => {
  app = criarApp(abrirBanco(":memory:"), { hoje: () => "2026-12-15" });
  const cats = (await request(app).get("/api/categorias")).body as Categoria[];
  mercado = cats.find((c) => c.nome === "Mercado")!.id;
  salario = cats.find((c) => c.nome === "Salário")!.id;
  conta = ((await request(app).get("/api/contas")).body as Conta[])[0]!.id;
});

const saida = (extra = {}) => ({ tipo: "saida", valor: 4590, descricao: "Feira", categoriaId: mercado, contaId: conta, data: "2026-12-10", ...extra });
const entrada = (extra = {}) => ({ tipo: "entrada", valor: 300000, categoriaId: salario, contaId: conta, data: "2026-12-05", ...extra });
const criar = (d: object) => request(app).post("/api/lancamentos").send(d);
const mes = async (m = "2026-12") => (await request(app).get(`/api/meses/${m}`)).body;

describe("mês", () => {
  it("soma entradas, saídas e saldo", async () => {
    await criar(entrada());
    await criar(saida());
    await criar(saida({ valor: 1010 }));
    expect(await mes()).toMatchObject({ entradas: 300000, saidas: 5600, saldo: 294400 });
  });

  it("separa os meses e compara com o anterior", async () => {
    await criar(saida({ data: "2026-11-30", valor: 100 }));
    await criar(saida({ data: "2026-12-01", valor: 200 }));
    await criar(saida({ data: "2026-12-31", valor: 300 }));
    const dez = await mes();
    expect(dez.saidas).toBe(500);
    expect(dez.anterior.saidas).toBe(100);
    expect(dez.lancamentos.map((l: { valor: number }) => l.valor)).toEqual([300, 200]);
  });

  it("não conta lançamento futuro no saldo de hoje", async () => {
    await criar(entrada());
    await criar(saida({ data: "2026-12-20" }));
    expect((await mes()).saldo).toBe(300000);
  });

  it("recusa mês inválido", async () => {
    expect((await request(app).get("/api/meses/2026-13")).status).toBe(400);
  });
});

describe("lançamentos", () => {
  it("edita", async () => {
    const { body } = await criar(saida());
    const r = await request(app).put(`/api/lancamentos/${body.id}`).send(saida({ valor: 5000 }));
    expect(r.body).toMatchObject({ id: body.id, valor: 5000 });
    expect((await mes()).saidas).toBe(5000);
  });

  it("exclui e desfaz", async () => {
    const { body } = await criar(saida());
    expect((await request(app).delete(`/api/lancamentos/${body.id}`)).status).toBe(204);
    expect(await mes()).toMatchObject({ saidas: 0, saldo: 0, lancamentos: [] });
    expect((await request(app).put(`/api/lancamentos/${body.id}`).send(saida())).status).toBe(404);
    await request(app).post(`/api/lancamentos/${body.id}/restaurar`).expect(200);
    expect((await mes()).saidas).toBe(4590);
  });

  it.each([
    ["valor zero", { valor: 0 }], ["valor negativo", { valor: -1 }], ["valor quebrado", { valor: 10.5 }],
    ["valor em texto", { valor: "10" }], ["data impossível", { data: "2026-02-30" }],
    ["categoria que não existe", { categoriaId: "x" }], ["conta que não existe", { contaId: "x" }],
    ["tipo desconhecido", { tipo: "outro" }],
  ])("recusa %s", async (_nome, extra) => {
    const r = await criar(saida(extra));
    expect(r.status).toBe(400);
    expect(r.body.erro).toBeTruthy();
    expect((await mes()).lancamentos).toHaveLength(0);
  });

  it("recusa categoria de entrada em uma saída", async () => {
    expect((await criar(saida({ categoriaId: salario }))).status).toBe(400);
  });
});

describe("segurança e banco", () => {
  it("só atende este computador e o Tailscale", async () => {
    expect((await request(app).get("/api/saude").set("Host", "site-ruim.com")).status).toBe(403);
    expect((await request(app).get("/api/saude").set("Host", "x.ts.net.site-ruim.com")).status).toBe(403);
    expect((await request(app).get("/api/saude").set("Host", "pc.rede.ts.net")).status).toBe(200);
  });

  it("mantém os dados ao reabrir, sem repetir as categorias", () => {
    const pasta = mkdtempSync(join(tmpdir(), "simplefi-"));
    try {
      const contar = () => {
        const db = abrirBanco(join(pasta, "dados", "t.db"));
        const n = db.prepare("SELECT COUNT(*) AS n FROM categorias").get();
        db.close();
        return n;
      };
      expect(contar()).toEqual(contar());
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});
