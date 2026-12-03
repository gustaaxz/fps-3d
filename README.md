# NEON BREACH

FPS multiplayer em 3D que roda direto no navegador. Entre na arena, escolha seu codinome e dispute uma partida de deathmatch.

> **Pessoas e agentes de IA: comecem por [`docs/`](docs/).** O [índice da documentação](docs/README.md) apresenta o projeto e aponta para os guias de [arquitetura](docs/ARCHITECTURE.md) e [protocolo WebSocket](docs/PROTOCOL.md).

## O jogo

- Arena 3D multiplayer para 2 a 8 operadores.
- Combate com fuzil automático e escopeta.
- Servidor Node.js autoritativo para dano, munição, eliminações e partidas.
- Cliente Three.js com movimentação em primeira pessoa, colisão, HUD e efeitos sonoros.
- Sem etapa de build: os módulos JavaScript são servidos diretamente.

No GitHub Pages, o jogo abre em **treino local com bots**. Para partidas online,
rode o servidor Node.js em uma hospedagem que aceite WebSocket e informe o
endereço com `?server=wss://seu-servidor/ws`.

**Jogar:** [NEON BREACH no GitHub Pages](https://gustaaxz.github.io/fps-3d/)

## Comece a jogar

### Requisitos

- [Node.js](https://nodejs.org/) com npm.

### Instalação e execução

```bash
git clone https://github.com/gustaaxz/fps-3d.git
cd fps-3d
npm install
npm start
```

Para gerar os arquivos estáticos do GitHub Pages localmente, use `npm run build:pages`.

Abra no navegador o endereço exibido no terminal — normalmente `http://localhost:3000`. Se essa porta estiver ocupada, o servidor tenta a próxima disponível.

O comando `npm install` baixa as dependências do projeto. A pasta `node_modules` é criada localmente e fica fora do repositório, conforme o `.gitignore`.

## Controles

| Ação | Controle |
| --- | --- |
| Mover | `W` `A` `S` `D` |
| Pular | `Espaço` |
| Correr | `Shift` |
| Agachar | `Ctrl` |
| Mirar | Mouse |
| Atirar | Clique esquerdo |
| Recarregar | `R` |
| Trocar arma | `1`, `2` ou `Q` |
| Ver placar | `Tab` |
| Pausar | `Esc` |

## Estrutura do projeto

```text
client/   jogo no navegador, renderização, controles e interface
server/   servidor HTTP e lógica autoritativa das partidas
shared/   regras, arena e cálculos compartilhados entre cliente e servidor
docs/     documentação para pessoas e agentes de IA
```

## Documentação

- [Índice e início rápido](docs/README.md)
- [Arquitetura do jogo](docs/ARCHITECTURE.md)
- [Protocolo de rede](docs/PROTOCOL.md)

## Para contribuir

Antes de alterar uma mecânica ou mensagem de rede, consulte os guias em [`docs/`](docs/). Atualize a documentação correspondente junto com mudanças de comportamento.
