# SimpleFi.

Controle de finanças pessoais que roda no seu computador. Os dados ficam em um único arquivo local e nunca vão para o GitHub.

## Como abrir

**Windows:** instale o [Node.js 22 ou mais novo](https://nodejs.org) e dê dois cliques em `iniciar.bat`. O app abre em http://localhost:3333. Para fechar, feche a janela preta.

**Pelo terminal:**

```
npm install
npm run build
npm start
```

Para programar, use `npm run dev` e abra http://localhost:5173.

## Seus dados

Ficam em `dados/simplefi.db`.

- **Backup automático:** uma cópia por dia, em `dados/backups`, com o app aberto. Ficam as 30 mais recentes.
- **Restaurar:** botão "Backup e exportação", no topo da tela. O estado atual é salvo antes, então dá para voltar atrás.
- **Exportar:** no mesmo lugar, um CSV do período escolhido, que abre no Excel em português.

Essas cópias ficam no mesmo disco. Para se proteger de um defeito nele, feche o app e copie a pasta `dados` para outro lugar de vez em quando.

O repositório ignora a pasta `dados`, bancos `.db`, `.csv` e `.ofx`. Não coloque valores reais em issues nem em testes.

## Testes

| Comando | O que confere |
|---|---|
| `npm test` | Regras de valores e datas, e a API |
| `npm run test:e2e` | A tela no computador e no celular, nos dois temas |
| `npm run verificar` | Tudo, incluindo tipos, lint e montagem |

Antes do primeiro teste de tela, rode `npx playwright install chromium`. O GitHub roda `verificar` a cada envio.

## Organização

```
server/   API (Express) e banco (SQLite)
shared/   regras usadas pela tela e pelo servidor
src/      tela (React), no padrão visual do Notice.
tests/    unit, api e e2e
```

## Decisões

- Valores são centavos inteiros, para não haver erro de arredondamento.
- Excluir só marca o lançamento. Isso permite desfazer e prepara a sincronização futura.
- O banco muda por versões em `server/banco.ts`. Versão publicada não se edita: acrescenta-se outra.
- O servidor só atende pelo próprio computador. O celular vai chegar pelo Tailscale.
- Transferência é um único registro. Muda o saldo das duas contas e não conta como entrada nem saída.
- Conta não se apaga, arquiva-se, e só com saldo zero. O histórico continua nos meses antigos.
- Compra no cartão conta como saída no dia da compra. Pagar a fatura é uma transferência da conta para o cartão, então não conta de novo.
- Compra no dia do fechamento entra na fatura seguinte. Se o fechamento mudar, faturas já fechadas ficam como estavam.
- Cada parcela é um lançamento no seu mês e na sua fatura. O total da compra ocupa o limite desde o início, e a sobra dos centavos fica na primeira.
- Previsto não é gravado: é calculado a partir da repetição e some quando é confirmado ou pulado. Excluir o lançamento confirmado traz o previsto de volta.
- O saldo soma só as contas. A dívida do cartão aparece na fatura e no limite disponível.
- Lançamento com data futura só entra no saldo quando a data chega.
