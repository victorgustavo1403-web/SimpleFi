import { join } from "node:path";
import { abrirBanco } from "./banco.ts";
import { criarApp } from "./app.ts";

const raiz = join(import.meta.dirname, "..");
const porta = Number(process.env.PORTA ?? 3333);
const db = abrirBanco(process.env.SIMPLEFI_DB ?? join(raiz, "dados", "simplefi.db"));

// 127.0.0.1: nada da rede local ou da internet alcança o servidor diretamente.
const servidor = criarApp(db, { pastaTela: join(raiz, "dist") }).listen(porta, "127.0.0.1", (erro?: Error) => {
  if (erro) {
    console.error(`Não foi possível abrir a porta ${porta}. O SimpleFi já está aberto?`);
    process.exit(1);
  }
  console.log(`SimpleFi aberto em http://localhost:${porta}`);
});

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.on(sinal, () => {
    servidor.close();
    db.close();
    process.exit(0);
  });
}
