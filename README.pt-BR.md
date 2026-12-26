# toolverdict

[English](README.md)

**Descubra se as novas descrições das suas ferramentas ajudam mesmo os modelos de IA ou só custam mais.**

Modelos de IA usam ferramentas, como ler um arquivo ou consultar uma agenda, por meio de servidores MCP. Eles escolhem a ferramenta lendo a descrição dela, então reescrever esse texto pode ajudar ou atrapalhar.

O toolverdict responde com um experimento controlado. Ele dá as mesmas tarefas aos mesmos modelos, várias vezes, com as descrições atuais (A) e com as novas (B). Cada modelo recebe um veredito: melhorou, piorou ou inconclusivo. Junto vêm a margem de erro, a mudança no custo e as tarefas que pioraram.

No primeiro estudo, uma reescrita oficial usou cerca de 53% mais tokens, e o teste não conseguiu mostrar que ela ajudou.

**[Ver os resultados do estudo](https://zeroum2345.github.io/mcp-tester/)**, em inglês, ou [o design system da página](https://zeroum2345.github.io/mcp-tester/design.html).

![Antes e depois: as mesmas 80 tarefas com as descrições atuais e as novas. O veredito é inconclusivo, e a versão B usou 54% mais tokens.](docs/images/before-after.png)

## O que este projeto mostra

- **Avaliação de IA:** um experimento A/B pareado sobre o uso de ferramentas, com tarefas de ajuste e de teste separadas e intervalos de confiança por bootstrap.
- **Python:** um programa de linha de comando com o SDK oficial de MCP e SQLite. Ele respeita limites de uso e continua de onde parou.
- **Frontend:** uma página em React e TypeScript com design system próprio, responsiva e com modos claro e escuro.
- **Qualidade:** testes com pytest e Playwright. O GitHub Actions confere a página em cada pull request e a publica.

## O diferencial

Outras ferramentas medem quantas vezes o modelo chama a ferramenta certa. O toolverdict mede se a **sua mudança** fez diferença, e diz "inconclusivo" quando os dados não permitem afirmar.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/drawers-dark.png">
  <img align="right" width="220" src="docs/images/drawers-light.png" alt="Um gaveteiro com etiquetas quase iguais e uma gaveta entreaberta">
</picture>

O modelo escolhe uma ferramenta como você escolheria uma destas gavetas: lendo a etiqueta. Uma etiqueta melhor pode ajudar, mas uma mais longa também custa tokens em todo pedido e pode levar o modelo à gaveta errada.

- **Comparação pareada:** cada tarefa é comparada com ela mesma, A contra B.
- **Margem de erro honesta:** intervalo de 95%, sorteando as tarefas de novo. Se incluir o zero, o veredito é inconclusivo. Com menos de 40 tarefas de teste, também.
- **Grupos separados:** você melhora as descrições com as tarefas de ajuste, e só as de teste contam para o veredito.
- **Seguro:** a ferramenta que o modelo escolhe nunca é executada, só registrada.

## O estudo: uma reescrita oficial ficou melhor?

Os mantenedores do [servidor MCP filesystem](https://github.com/modelcontextprotocol/servers) reescreveram as descrições das ferramentas. Comparamos os textos da versão 1.0.0 (A) com os da 2.6.0 (B), nas mesmas 14 ferramentas, com 80 tarefas de teste e 3 repetições: 960 respostas de dois modelos locais.

| Modelo | Ferramenta certa, A | Ferramenta certa, B | Diferença (intervalo de 95%) | Tokens | Veredito |
|---|---|---|---|---|---|
| `qwen3:8b` | 94,2% | 95,8% | +1,7 ponto (-0,8 a +4,6) | +53,8% | Inconclusivo |
| `qwen3:1.7b` | 82,5% | 79,6% | -2,9 pontos (-10,0 a +4,2) | +53,0% | Inconclusivo |

O estudo não mostrou que a reescrita ajuda esses modelos a escolher a ferramenta certa, e ela usou cerca de 53% mais tokens. Inconclusivo não quer dizer igual: um ganho ou uma perda pequena ainda é possível.

Todas as respostas brutas estão em [`studies/filesystem/results.db`](studies/filesystem).

## Como rodar

Os comandos são os mesmos no Windows, no macOS e no Linux, exceto onde indicado. Você precisa do [Git](https://git-scm.com) e do [uv](https://docs.astral.sh/uv/), que também instala o Python.

Instalar o uv no Windows (PowerShell):

```powershell
winget install --id=astral-sh.uv -e
```

Instalar o uv no macOS ou no Linux:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Abra um terminal novo e baixe o projeto:

```bash
git clone https://github.com/Zeroum2345/mcp-tester
```

```bash
cd mcp-tester
```

**Ver o relatório do estudo**, recalculado a partir das respostas brutas, sem modelo e sem chave:

```bash
uv run toolverdict report studies/filesystem/experiment.toml --db studies/filesystem/results.db
```

**Fazer uma execução completa** com um modelo simulado, em poucos segundos. Ela mostra como o programa funciona e não diz nada sobre modelos reais:

```bash
uv run toolverdict run examples/issue_tracker/experiment.toml
```

**Abrir a tela de antes e depois** com o resultado do estudo. Precisa do [Node](https://nodejs.org) 22.12 ou mais novo:

```bash
cd web
```

```bash
npm ci
```

```bash
npm run dev
```

Se o PowerShell disser que a execução de scripts está desabilitada, use `npm.cmd` no lugar de `npm`.

**Rodar os testes**, na pasta do projeto:

```bash
uv run pytest
```

A tela tem os próprios testes, no navegador. Na pasta `web`, depois do `npm ci`:

```bash
npx playwright install chromium
```

```bash
npm test
```

## Repetir o estudo

Leva cerca de 40 minutos em uma RTX 5070 de 12 GB. Instale o [Ollama](https://ollama.com) e feche-o se estiver aberto. Depois, abra com um contexto maior, porque o padrão pode cortar pedidos longos.

Windows (PowerShell):

```powershell
$env:OLLAMA_CONTEXT_LENGTH=8192; ollama serve
```

macOS ou Linux:

```bash
OLLAMA_CONTEXT_LENGTH=8192 ollama serve
```

Em outro terminal, na pasta do projeto:

```bash
ollama pull qwen3:8b
```

```bash
ollama pull qwen3:1.7b
```

```bash
uv run toolverdict run studies/filesystem/experiment.toml
```

As respostas novas vão para `toolverdict.db`, e as publicadas ficam como estão. Se parar no meio, rode o mesmo comando: ele continua sem repetir chamadas. Seus números vão variar um pouco, porque os modelos nem sempre respondem igual.

## Testar o seu servidor

1. Copie a pasta `examples/issue_tracker` e apague o `tools.json` e o `server.py` da cópia.
2. No `experiment.toml`, descreva A e B, configure o seu servidor e escolha os modelos. O comando em `[server]` roda na sua máquina, então use só um servidor em que você confia.
3. Importe as ferramentas com `uv run toolverdict import <pasta>/experiment.toml`. É a única etapa que fala com o servidor.
4. Escreva os pedidos e as chamadas certas em `tasks.toml`, com pelo menos 40 no grupo `test` e alguns que não precisam de ferramenta.
5. Escreva as descrições novas em `version_b.toml`. O seu servidor não é alterado.
6. Melhore a versão B com `run <pasta>/experiment.toml --group tuning`. Quando estiver pronta, rode uma vez sem `--group` para ter o veredito.
7. Para ver na tela, use `uv run toolverdict export <pasta>/experiment.toml --out web/public/result.json`.

Serve qualquer API compatível com a da OpenAI. Se ela precisar de chave, copie `.env.example` para `.env`, preencha a chave e use `uv run --env-file .env toolverdict run ...`. Antes de qualquer chamada, o programa mostra quantas serão feitas e uma estimativa de tokens.

## Limitações

- O estudo cobre um servidor, dois modelos pequenos da mesma família e um pedido por tarefa. Ele não diz nada sobre modelos maiores ou conversas mais longas.
- Ele testa os textos da versão 2.6.0, não a versão inteira: as ferramentas e os parâmetros são os da 1.0.0.
- O `qwen3:8b` já acertava 94,2% com A, então havia pouco espaço para melhorar.
- Uma IA escreveu as tarefas de teste depois de ver as duas versões, e uma pessoa revisou. A proporção entre as ferramentas não segue o uso real.
- O intervalo trata as tarefas como uma amostra aleatória, e cada modelo a mais aumenta a chance de um veredito errado por acaso.
- O programa já rodou no Windows e no Linux, com modelos reais ou simulados. O macOS e o Groq ainda não foram testados.

## Como construí com IA

Eu defini a pergunta, as regras do experimento e as de segurança, escolhi entre as opções em cada etapa e aprovei as tarefas de teste antes de qualquer chamada de teste. O Claude Code pesquisou as opções, escreveu o código, os testes e as tarefas de teste, e propôs os designs.

O arquivo [`docs/decisions.md`](docs/decisions.md), em inglês, registra cada decisão, as alternativas, quem fez o quê e onde a IA errou. Pesquisa relacionada: [um estudo com 856 ferramentas de 103 servidores MCP](https://arxiv.org/abs/2602.14878) sobre problemas nas descrições.

## Licença

[MIT](LICENSE). Os nomes e as descrições das ferramentas em `studies/filesystem` vêm do projeto [MCP servers](https://github.com/modelcontextprotocol/servers) e mantêm [a licença deles](studies/filesystem/LICENSE-mcp-servers).
