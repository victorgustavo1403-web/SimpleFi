import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { abrirBanco } from "./banco.ts";
import { criarBackups } from "./backup.ts";
import { criarPin } from "./pin.ts";
import { criarApp } from "./app.ts";

const raiz = join(import.meta.dirname, "..");
const porta = Number(process.env.PORTA ?? 3333);
const caminho = process.env.SIMPLEFI_DB ?? join(raiz, "dados", "simplefi.db");
const db = abrirBanco(caminho);
const pasta = caminho === ":memory:" ? mkdtempSync(join(tmpdir(), "simplefi-")) : dirname(caminho);
const backups = criarBackups(db, join(pasta, "backups"));
const pin = criarPin(join(pasta, "pin.json"));

// Falha no backup não impede de usar o app; a tela avisa quando falta o do dia.
function backupDoDia() {
  try { backups.diario(); } catch (e) { console.error("Não foi possível fazer o backup de hoje:", e); }
}

// 127.0.0.1: nada da rede local ou da internet alcança o servidor diretamente.
const servidor = criarApp(db, { pastaTela: process.env.SIMPLEFI_TELA ?? join(raiz, "dist"), backups, pin }).listen(porta, "127.0.0.1", (erro?: Error) => {
  if (erro) {
    console.error(`Não foi possível abrir a porta ${porta}. O SimpleFi já está aberto?`);
    process.exit(1);
  }
  backupDoDia();
  setInterval(backupDoDia, 10 * 60_000).unref(); // app aberto de um dia para o outro
  console.log(`SimpleFi aberto em http://localhost:${porta}`);
});

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.on(sinal, () => {
    servidor.close();
    db.close();
    process.exit(0);
  });
}
