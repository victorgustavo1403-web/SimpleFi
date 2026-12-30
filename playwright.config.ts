import { defineConfig, devices } from "@playwright/test";

const PORTA = Number(process.env.PORTA_TESTE ?? 3399);
// Usa o navegador do sistema quando PW_CHANNEL está definido (ex.: chrome)
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // os testes dividem o mesmo banco temporário
  timeout: 60_000, // a conferência de acessibilidade leva alguns segundos por tela
  retries: 0,
  // No GitHub, a falha aparece como anotação, sem precisar abrir o registro
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  // Sem animações: o contraste medido no meio de uma troca de cor daria falha falsa
  use: { contextOptions: { reducedMotion: "reduce" }, baseURL: `http://localhost:${PORTA}`, locale: "pt-BR", channel, trace: "retain-on-failure" },
  projects: [
    { name: "computador", use: { ...devices["Desktop Chrome"], channel } },
    { name: "celular", use: { ...devices["Pixel 7"], channel } },
  ],
  webServer: {
    command: "npm start",
    url: `http://localhost:${PORTA}/api/saude`,
    env: { PORTA: String(PORTA), SIMPLEFI_DB: ":memory:" },
    reuseExistingServer: false,
  },
});
