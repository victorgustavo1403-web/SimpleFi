# SimpleFi.

Controle de finanças pessoais que roda no seu computador. Os dados ficam em um único arquivo local e nunca vão para o GitHub.

## Como abrir

**Windows:** dê dois cliques em `iniciar.bat`. Se faltar o [Node.js 22 ou mais novo](https://nodejs.org), ele oferece a instalação. O app abre em http://localhost:3333. Para fechar, feche a janela preta.

**Pelo terminal:**

```
npm install
npm run build
npm start
```

**Junto com o Windows:** depois de usar o `iniciar.bat` uma vez, dê dois cliques em `iniciar-com-windows.bat`. O app passa a abrir sozinho, sem janela, quando você entra no Windows. Dois cliques de novo desativam e fecham o app. Se algo falhar, veja `dados/simplefi.log`.

Depois de atualizar o projeto, feche o app e use o `iniciar.bat` para montar a versão nova.

Para programar, use `npm run dev` e abra http://localhost:5173.

## Instalador para outras pessoas

`SimpleFi-Instalador.exe` instala o app em Windows de 64 bits, sem precisar de Node.js, internet ou senha de administrador. O app fica com um ícone perto do relógio, por onde se abre e se fecha. Os dados ficam em `%LOCALAPPDATA%\SimpleFi` e continuam lá ao atualizar ou desinstalar (é nessa pasta que fica o `pin.json`).

Para gerar um novo, instale o [Inno Setup 7](https://jrsoftware.org/isdl.php), aumente `version` no `package.json` e rode `powershell -ExecutionPolicy Bypass -File instalador\montar.ps1`.

## No celular, de qualquer lugar

O computador precisa estar ligado, sem suspender, e com o SimpleFi aberto. O Tailscale cria uma rede privada só entre os seus aparelhos.

1. Crie uma conta em [tailscale.com](https://tailscale.com) e instale o Tailscale no computador e no celular, com a mesma conta.
2. Na [página de DNS](https://login.tailscale.com/admin/dns) do Tailscale, ative **MagicDNS** e **HTTPS Certificates**. O nome do computador passa a constar em um registro público de certificados. Os seus dados, não.
3. No computador, dê dois cliques em `celular.bat`. Ele mostra um endereço que termina em `.ts.net`. Só é preciso fazer isso uma vez.
4. Abra o endereço no celular. No Android, use o menu do Chrome e "Instalar app". No iPhone, use Compartilhar e "Adicionar à Tela de Início".

Não use o Tailscale Funnel: ele abre o endereço para a internet, e o SimpleFi recusa esses acessos.

**PIN:** é opcional e fica em "Dados e segurança", no topo da tela. Se esquecer, feche o app e apague `dados/pin.json` no computador. Seus lançamentos não são afetados.

**Sem conexão:** o lançamento fica guardado no aparelho, em "A enviar", e segue sozinho quando o computador responde e o app está aberto. Para isso o aparelho guarda os nomes de contas, cartões e categorias. Saldos e histórico não ficam nele. Editar ou excluir o que já está no computador precisa de conexão.

## Importar extrato

Em "Dados e segurança", "Importar extrato". Aceita OFX e CSV baixados do banco (PDF não). Antes de gravar, você confere cada linha. A categoria vem sugerida pelo que já foi lançado com descrição parecida. O mesmo arquivo importado de novo não duplica, e linhas com o mesmo dia e valor de algo já lançado vêm desmarcadas.

## Limite por categoria

Em "Editar categorias", cada categoria de saída pode ter um limite por mês. O bloco Categorias mostra quanto já foi usado e avisa a partir de 80%. Compra no cartão conta no mês da compra.

## Seus dados

Ficam em `dados/simplefi.db`.

- **Backup automático:** uma cópia por dia, em `dados/backups`, com o app aberto. Ficam as 30 mais recentes.
- **Restaurar:** botão "Dados e segurança", no topo da tela. O estado atual é salvo antes, então dá para voltar atrás.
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
src/      tela (React)
tests/    unit, api e e2e
```

## Visual

- **Direção:** editorial e minimalista. Título grande com serifa, segunda linha em itálico, muito espaço e uma peça central.
- **Paleta:** papel `#F5F3EF`, tinta `#1B1A18` e cinzas quentes. O laranja `#FA5234` é o único destaque. As categorias usam tons bem claros da cor escolhida.
- **Escultura:** o mesmo "S" em 3D, feito para o projeto. Uma imagem por tema: `src/escultura-clara.webp` e `src/escultura-escura.webp`.
- **Vidro:** a barra do topo usa os mesmos valores da barra do Notice, com distorção (navegadores Chromium, no computador e no Android, com o ruído pronto em `src/ruido-vidro.png`). O Safari não distorce o que está atrás de um elemento: no iPhone a barra leva uma cópia da página dentro, que acompanha a rolagem e é distorcida (`Lupa`, em `src/Cenario.tsx`). Cartões, blocos e janelas usam vidro só fosco: `--fosco` e `--vidro-fosco`, em `src/estilos.css`.
- **Movimento:** quatro tempos (`--rapido`, `--curto`, `--normal`, `--cena`) e três curvas (`--entrar`, `--mover`, `--sair`), em `src/estilos.css`. Mouse em cima muda só cor; clique encolhe; o que chega sobe 8px; o que sai some mais rápido; o que muda de lugar desliza. Listas, janelas e tema usam `src/movimento.ts`. Quem pede menos movimento no sistema vê tudo parado.
- **Esferas:** quatro na abertura (`.bola`, em `src/estilos.css`), atrás dos cartões e das órbitas; em telas estreitas ficam só as duas das bordas.
- **Logo:** o "S" da letra do título com a esfera laranja na base, sem fundo, dentro da barra (`src/Logo.tsx`). No ícone do app (`public/icone.svg`) ele fica sobre uma folha preta. O nome fica no canto superior esquerdo da página.
- **Texto sobre laranja:** branco, com o fundo `--detalhe-fundo`, um tom abaixo do laranja da marca para dar leitura.
- **Laranja nos textos:** no ano do título, no maior gasto do mês e nos títulos dos blocos. Em texto pequeno usa `--detalhe-texto`, mais escuro, para dar leitura.
- **Ícones das ações:** ficam em `src/Rotulo.tsx`, um por ação.
- **Categorias:** os tons vivos ficam em `TONS`, em `shared/categorias.ts`. A cor gravada no banco não muda.
- **Letras:** Newsreader só no título principal. Todo o resto é Figtree, com peso e cor conforme a função (regra em `src/estilos.css`). **Rolagem suave:** Lenis, em `src/main.tsx`. **Menus:** Base UI, em `src/Seletor.tsx`.

## Decisões

- Valores são centavos inteiros, para não haver erro de arredondamento.
- Excluir só marca o lançamento. Isso permite desfazer, e o que foi excluído não volta se outro aparelho enviar de novo.
- O banco muda por versões em `server/banco.ts`. Versão publicada não se edita: acrescenta-se outra.
- O servidor só atende pelo próprio computador. O celular chega pelo Tailscale, que repassa o acesso.
- Transferência é um único registro. Muda o saldo das duas contas e não conta como entrada nem saída.
- Conta não se apaga, arquiva-se, e só com saldo zero. O histórico continua nos meses antigos.
- Compra no cartão conta como saída no dia da compra. Pagar a fatura é uma transferência da conta para o cartão, então não conta de novo.
- Compra no dia do fechamento entra na fatura seguinte. Se o fechamento mudar, faturas já fechadas ficam como estavam.
- Cada parcela é um lançamento no seu mês e na sua fatura. O total da compra ocupa o limite desde o início, e a sobra dos centavos fica na primeira.
- Previsto não é gravado: é calculado a partir da repetição e some quando é confirmado ou pulado. Excluir o lançamento confirmado traz o previsto de volta.
- Categoria não se apaga, arquiva-se. Ela sai dos formulários e continua nos lançamentos antigos.
- O celular guarda a tela do app, os nomes de contas, cartões e categorias, e o que ainda não foi enviado. Nunca saldos nem histórico.
- Quem cria o identificador do lançamento é o aparelho. Se a resposta se perder, enviar de novo não duplica.
- Edição do mesmo lançamento em dois aparelhos: fica a última gravada. Uma correção que esperava no aparelho não passa por cima do que já foi alterado ou excluído no computador.
- A linha importada guarda uma chave (identificador do banco no OFX; data, valor e descrição no CSV). Duas compras iguais no mesmo dia continuam sendo duas.
- A lista mostra os 10 lançamentos mais recentes do mês. Busca e filtros procuram em todos.
- O saldo soma só as contas. A dívida do cartão aparece na fatura e no limite disponível.
- Lançamento com data futura só entra no saldo quando a data chega.
