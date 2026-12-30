import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type { Express, Request, Response } from "express";
import { ErroDeUso } from "./erros.ts";

const DESCANSO = 30 * 60_000; // sem uso por este tempo, pede o PIN de novo
const TENTATIVAS = 5;
const COOKIE = "simplefi";

export type Pin = ReturnType<typeof criarPin>;

/** O PIN fica fora do banco, embaralhado: restaurar um backup não muda nem remove o PIN. */
export function criarPin(arquivo: string, agora: () => number = Date.now) {
  let guardado: { sal: string; resumo: string } | null = existsSync(arquivo) ? JSON.parse(readFileSync(arquivo, "utf8")) : null;
  const sessoes = new Map<string, number>(); // token -> último uso
  let erros = 0, esperaAte = 0;

  const resumir = (pin: string, sal: string) => scryptSync(pin, Buffer.from(sal, "hex"), 32);

  function conferir(pin: unknown) {
    if (!guardado) return;
    const falta = Math.ceil((esperaAte - agora()) / 60_000);
    if (falta > 0) throw new ErroDeUso(429, `Muitas tentativas. Espere ${falta === 1 ? "1 minuto" : `${falta} minutos`}.`);
    if (typeof pin === "string" && timingSafeEqual(resumir(pin, guardado.sal), Buffer.from(guardado.resumo, "hex"))) {
      erros = 0;
      return;
    }
    erros++;
    // A partir do quinto erro a espera dobra: 1, 2, 4... até 60 minutos
    if (erros >= TENTATIVAS) esperaAte = agora() + Math.min(60, 2 ** (erros - TENTATIVAS)) * 60_000;
    throw new ErroDeUso(403, "PIN incorreto");
  }

  function token(req: Request): string | undefined {
    return req.get("Cookie")?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  }

  function liberado(req: Request): boolean {
    if (!guardado) return true;
    const t = token(req);
    const uso = t && sessoes.get(t);
    if (!uso) return false;
    if (agora() - uso > DESCANSO) { sessoes.delete(t); return false; }
    sessoes.set(t, agora());
    return true;
  }

  function abrirSessao(req: Request, res: Response) {
    const t = randomBytes(32).toString("hex");
    sessoes.set(t, agora());
    res.cookie(COOKIE, t, { httpOnly: true, sameSite: "strict", path: "/api", secure: req.get("X-Forwarded-Proto") === "https" });
  }

  function rotas(app: Express) {
    app.get("/api/pin", (req, res) => { res.json({ ativo: guardado !== null, liberado: liberado(req) }); });

    app.post("/api/pin/entrar", (req, res) => {
      conferir(req.body?.pin);
      abrirSessao(req, res);
      res.status(204).end();
    });

    // Daqui para baixo, tudo em /api exige o PIN
    app.use("/api", (req, res, next) => {
      if (req.path === "/saude" || liberado(req)) return next();
      res.status(401).json({ erro: "Digite o PIN para continuar" });
    });

    app.post("/api/pin", (req, res) => {
      const { novo, atual } = req.body ?? {};
      if (novo !== null && !(typeof novo === "string" && /^\d{4,8}$/.test(novo))) throw new ErroDeUso(400, "Use de 4 a 8 números");
      conferir(atual);
      if (novo === null) {
        rmSync(arquivo, { force: true });
        guardado = null;
      } else {
        const sal = randomBytes(16).toString("hex");
        const proximo = { sal, resumo: resumir(novo, sal).toString("hex") };
        writeFileSync(`${arquivo}.tmp`, JSON.stringify(proximo));
        renameSync(`${arquivo}.tmp`, arquivo);
        guardado = proximo;
      }
      sessoes.clear(); // os outros aparelhos precisam digitar o PIN novo
      if (guardado) abrirSessao(req, res);
      res.status(204).end();
    });
  }

  return { rotas };
}
