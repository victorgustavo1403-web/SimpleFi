import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { abrirBanco } from "./banco.ts";
import type { Banco } from "./banco.ts";
import { ErroDeUso } from "./erros.ts";
import { dataLocal } from "../shared/datas.ts";
import type { Backup } from "../shared/tipos.ts";

const GUARDAR = 30; // de cada tipo
const NOME = /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\d{5}-(diario|manual|restauracao)\.db$/;

export type Backups = ReturnType<typeof criarBackups>;

export function criarBackups(db: Banco, pasta: string, agora: () => Date = () => new Date()) {
  /** Do mais novo para o mais antigo. */
  function listar(): Backup[] {
    if (!existsSync(pasta)) return [];
    return readdirSync(pasta).sort().reverse().flatMap((arquivo) => {
      const p = NOME.exec(arquivo);
      return p ? [{ arquivo, data: p[1]!, hora: `${p[2]}:${p[3]}`, tipo: p[4] as Backup["tipo"] }] : [];
    });
  }

  function fazer(tipo: Backup["tipo"]): Backup {
    mkdirSync(pasta, { recursive: true });
    const d = agora();
    const n = (v: number, casas = 2) => String(v).padStart(casas, "0");
    const arquivo = `${dataLocal(d)}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}${n(d.getMilliseconds(), 3)}-${tipo}.db`;
    // Só recebe o nome final depois de pronto: cópia interrompida nunca aparece na lista.
    const parcial = join(pasta, "copiando.tmp");
    rmSync(parcial, { force: true });
    db.prepare("VACUUM INTO ?").run(parcial);
    renameSync(parcial, join(pasta, arquivo));
    for (const velho of listar().filter((b) => b.tipo === tipo).slice(GUARDAR)) rmSync(join(pasta, velho.arquivo), { force: true });
    return listar().find((b) => b.arquivo === arquivo)!;
  }

  /** Um por dia. Pode ser chamado várias vezes. */
  function diario() {
    const hoje = dataLocal(agora());
    if (!listar().some((b) => b.tipo === "diario" && b.data === hoje)) fazer("diario");
  }

  /** Troca todos os dados pelos do backup, guardando antes o estado atual. */
  function restaurar(arquivo: string) {
    if (!listar().some((b) => b.arquivo === arquivo)) throw new ErroDeUso(404, "Backup não encontrado");
    // Trabalha em uma cópia, atualizada para a versão atual do banco: o backup original não muda.
    const copia = join(pasta, "restaurando.tmp");
    const limpar = () => { for (const fim of ["", "-wal", "-shm"]) rmSync(copia + fim, { force: true }); };
    limpar();
    try {
      copyFileSync(join(pasta, arquivo), copia);
      try {
        const antigo = abrirBanco(copia);
        const teste = antigo.pragma("quick_check", { simple: true });
        antigo.close();
        if (teste !== "ok") throw new Error(String(teste));
      } catch (e) {
        console.error(e);
        throw new ErroDeUso(400, "Este backup está danificado ou é de uma versão mais nova. Nada foi alterado.");
      }
      fazer("restauracao");
      db.prepare("ATTACH ? AS copia").run(copia);
      try {
        db.transaction(() => {
          db.pragma("defer_foreign_keys = ON");
          const tabelas = db.prepare("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
            .pluck().all() as string[];
          for (const t of tabelas) {
            const colunas = (db.pragma(`main.table_info(${t})`) as { name: string }[]).map((c) => c.name).join(", ");
            db.exec(`DELETE FROM main.${t}; INSERT INTO main.${t} (${colunas}) SELECT ${colunas} FROM copia.${t} ORDER BY rowid;`);
          }
        })();
      } finally {
        db.exec("DETACH copia");
      }
    } finally {
      limpar();
    }
  }

  return { listar, fazer, diario, restaurar };
}
