import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { abrirBanco } from "../../server/banco.ts";
import { criarApp } from "../../server/app.ts";
import { criarPin } from "../../server/pin.ts";

let pasta: string, agora: number, app: ReturnType<typeof criarApp>;
const arquivo = () => join(pasta, "pin.json");
const abrir = () => criarApp(abrirBanco(":memory:"), { pin: criarPin(arquivo(), () => agora) });
const entrar = (pin: unknown, a = app) => request(a).post("/api/pin/entrar").send({ pin });
const cookieDe = (r: request.Response) => r.headers["set-cookie"]![0]!.split(";")[0]!;

beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), "simplefi-")); agora = 1_000_000; app = abrir(); });
afterEach(() => rmSync(pasta, { recursive: true, force: true }));

describe("endereço", () => {
  const pedir = (cabecalhos: Record<string, string>) => request(app).get("/api/contas").set(cabecalhos);
  it("aceita só o computador e a rede privada", async () => {
    for (const Host of ["localhost:3333", "127.0.0.1", "pc.rede.ts.net"]) await pedir({ Host }).expect(200);
    for (const Host of ["192.168.0.10", "site.com", "ts.net.site.com", "meu-ts.net"]) await pedir({ Host }).expect(403);
  });
  it("recusa outro site, mesmo que ele também seja .ts.net", async () => {
    await pedir({ Host: "pc.rede.ts.net", Origin: "https://pc.rede.ts.net" }).expect(200);
    await pedir({ Host: "127.0.0.1:3333", Origin: "http://localhost:5173" }).expect(200);
    for (const Origin of ["https://outro.ts.net", "https://site.com", "null"]) {
      await pedir({ Host: "pc.rede.ts.net", Origin }).expect(403);
      await pedir({ Host: "localhost:3333", Origin }).expect(403);
    }
  });
  it("recusa o Funnel, que é aberto para a internet", async () => {
    await pedir({ Host: "pc.rede.ts.net", "Tailscale-Funnel-Request": "?1" }).expect(403);
  });
});

describe("PIN", () => {
  const criar = (novo: unknown, atual?: string, cookie = "") => request(app).post("/api/pin").set("Cookie", cookie).send({ novo, atual });

  it("sem PIN, tudo abre; com PIN, nada responde antes dele", async () => {
    await request(app).get("/api/contas").expect(200);
    const cookie = cookieDe(await criar("1234").expect(204));
    await request(app).get("/api/contas").set("Cookie", cookie).expect(200);
    for (const rota of ["/api/contas", "/api/meses/2026-12", "/api/graficos?ate=2026-12&meses=3", "/api/lancamentos.csv?de=2026-01-01&ate=2026-12-31", "/api/CONTAS"])
      await request(app).get(rota).expect(401);
    await request(app).post("/api/lancamentos").send({}).expect(401);
    expect((await criar(null)).status).toBe(401);
    expect((await request(app).get("/api/pin")).body).toEqual({ ativo: true, liberado: false });

    const r = await entrar("1234").expect(204);
    expect(r.headers["set-cookie"]![0]).toMatch(/HttpOnly.*SameSite=Strict/);
    await request(app).get("/api/contas").set("Cookie", cookieDe(r)).expect(200);
  });

  it("continua valendo depois de reiniciar, e não fica escrito no arquivo", async () => {
    await criar("73915");
    expect(readFileSync(arquivo(), "utf8")).not.toContain("73915");
    app = abrir();
    await request(app).get("/api/contas").expect(401);
    await entrar("73915").expect(204);
  });

  it("pede de novo depois de 30 minutos sem uso", async () => {
    const cookie = cookieDe(await criar("1234"));
    const usar = () => request(app).get("/api/contas").set("Cookie", cookie);
    agora += 29 * 60_000;
    await usar().expect(200);
    agora += 29 * 60_000;
    await usar().expect(200);
    agora += 31 * 60_000;
    await usar().expect(401);
  });

  it("bloqueia depois de 5 erros, e a espera cresce", async () => {
    await criar("1234");
    for (let i = 0; i < 5; i++) await entrar("0000").expect(403);
    await entrar("1234").expect(429);
    agora += 61_000;
    await entrar("0000").expect(403);
    agora += 61_000;
    await entrar("1234").expect(429);
    agora += 61_000;
    await entrar("1234").expect(204);
  });

  it("trocar ou remover exige o PIN atual, e trocar derruba os outros aparelhos", async () => {
    const celular = cookieDe(await criar("1234"));
    expect((await criar("5678", "9999", celular)).status).toBe(403);
    expect((await criar(null, undefined, celular)).status).toBe(403);
    const pc = cookieDe(await criar("5678", "1234", celular).expect(204));
    await request(app).get("/api/contas").set("Cookie", celular).expect(401);
    await criar(null, "5678", pc).expect(204);
    await request(app).get("/api/contas").expect(200);
  });

  it("recusa PIN inválido", async () => {
    for (const novo of ["123", "123456789", "12a4", "", 1234, undefined]) expect((await criar(novo)).status).toBe(400);
    await request(app).get("/api/contas").expect(200);
  });
});
