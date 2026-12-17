# Fase 2C de UX: primeira partida com treino

Data: 2026-12-19
Plano de origem: https://claude.ai/artifact/NvmTk5CxHBZjpJhcNfCtgH (fase 2 do roadmap)
Fase 2: **2A** (tema, PR #30), **2B** (Home de decks, PR #31), **2C** (esta).
Esboço aprovado: `.superpowers/brainstorm/47381-1797475041/content/tutorial-2c.html` (local, fora do git).

## Objetivo

Quem abre o app pela primeira vez aprende o gesto e chega à primeira rodada de verdade sabendo que ela começou.

Dados do PostHog (60 dias):

- 15 pessoas começaram o tutorial. Todas foram para o treino, 13 tocaram em "Pular treino" e só 1 terminou.
- O "Pular treino" fica na tela de girar o celular. Isso combina com o defeito da trava de rotação, corrigido na 2B: a pessoa ficava presa e pulava.
- 108 pessoas abriram o app, e só 34 completaram uma partida.

Sucesso:

- a tela "Como jogar" cabe na tela de um iPhone pequeno, sem rolar, com o botão de treinar visível;
- o treino tem 3 cartas fáceis e termina sozinho;
- quem está com o celular na testa percebe a passagem do treino para a rodada que vale;
- medir, pelos eventos, quantos terminam o treino e quantos acertos e passes fazem nele.

## Decisões tomadas com o dono do produto

| Tema | Decisão |
|---|---|
| Como ensinar o gesto | Antes de ir para a testa, numa tela só, com o celular na mão. Depois, 3 cartas de treino na testa |
| Instrução na carta | Não. Na testa, a tela fica virada para os amigos, e quem joga não consegue ler. O retorno (tela colorida, som e vibração) confirma o gesto |
| Pular | Só na tela "Como jogar". A tela de girar o celular não tem mais "Pular treino"; o × continua |

## Fora de escopo

Amigos conduzindo o treino, treino que exija os dois gestos, tutorial para quem já jogou (a dica rápida das 3 primeiras rodadas fica como está), novos decks ou cartas.

## 1. Cartas de treino — `lib/practice.ts`

- `PRACTICE_ITEM_IDS = ['animals_1', 'food_1', 'countries_1']`, ou seja, Cachorro, Pizza e Brasil, nesta ordem.
- `getPracticeItems(): CategoryItem[]` devolve essas cartas na ordem, a partir de `getCategoryItems`.
- Sai de `app/game.tsx` a lista de 4 ids (`PRACTICE_ITEM_IDS`, `PRACTICE_CATEGORY_IDS` e `practiceItems`), que passa a importar daqui.

## 2. Tela "Como jogar" — `components/FirstRunTutorial.tsx`

- Mantém o título "Como jogar" e a animação do celular acenando, com "↑ Passou" e "↓ Acertou" acendendo.
- As três caixas (`stepHold`, `stepCorrect`, `stepPass`) viram duas linhas de texto centralizadas, `body` em `muted`:
  - `app.game.firstRun.lineHold`: "Celular na testa, tela virada para os amigos.";
  - `app.game.firstRun.lineGesture`: "Acertou? Abaixe a cabeça. Não sabe? Levante.".
- O botão primário continua "Treinar com %{count} cartas", agora com 3.
- O link troca de "Pular" para "Pular treino" (`app.game.firstRun.skipPractice`).
- Os textos `stepHold`, `stepCorrect`, `stepPass` e `skip` saem de pt, en e es.

## 3. Treino na testa — `app/game.tsx`

- Topo: em vez de "Treino", mostra "Treino · 1 de 3" (`app.game.practiceProgress`: "Treino · %{current} de %{total}"). O número é a carta atual.
- A carta, a dica do gesto por cima e o retorno de acerto e passe continuam como hoje.
- A tela de girar o celular não recebe mais as propriedades de pular. `RotatePhoneHint` perde `skipLabel` e `onSkip`.

## 4. "Pronto! Agora vale" — `components/PracticeDoneOverlay.tsx`

- Aparece quando a última carta do treino recebe acerto ou passe, depois do retorno daquela carta.
- Ocupa a tela inteira, com fundo `accent` e texto `onAccent`, centralizado:
  - selo "Treino concluído" (`label`, fundo `surface`, texto `accent`);
  - título "Pronto! Agora vale" (`display`, ajustando para caber numa linha);
  - linha "A rodada começa em 3…" (`heading`).
- Toca `gameFeedback.end()` ao aparecer.
- Fica `PRACTICE_DONE_MS = 1200` ms. Depois a rodada de verdade começa como hoje (`startRealRoundAfterTutorial`: reinicia a rodada, contagem 3-2-1 e dica do gesto).
- Enquanto está na tela, gestos e botões não fazem nada.
- Se a pessoa sair da partida (×), o temporizador é cancelado.
- Se o app for para o fundo, o temporizador para e recomeça ao voltar, para a tela não ficar presa.

## 5. Textos (pt, en, es)

- Entram:
  - `app.game.firstRun.lineHold`;
  - `app.game.firstRun.lineGesture`;
  - `app.game.practiceProgress`;
  - `app.game.practiceDone.badge`: "Treino concluído";
  - `app.game.practiceDone.title`: "Pronto! Agora vale";
  - `app.game.practiceDone.body`: "A rodada começa em 3…".
- Saem: `app.game.firstRun.stepHold`, `stepCorrect`, `stepPass` e `skip`, e `app.game.practiceLabel`.

## 6. Analytics

- `tutorial_completed` ganha `correct_count` e `pass_count`, os acertos e passes do treino, contando a última carta.
- `tutorial_started`, `tutorial_practice_started` e `tutorial_skipped` ficam iguais. O `tutorial_skipped` agora só pode vir com `step: 'intro'`.

## 7. Testes

- `practice`: são 3 cartas, na ordem `animals_1`, `food_1`, `countries_1`, e todas existem no catálogo.
- `FirstRunTutorial`:
  - mostra o título e as duas linhas;
  - o botão mostra "Treinar com 3 cartas" e chama `onPractice`;
  - o link "Pular treino" chama `onSkip`;
  - não mostra os textos antigos.
- `PracticeDoneOverlay`: mostra o selo, o título e a linha.
- `RotatePhoneHint`: não mostra nenhum link de pular.
- Textos: as chaves novas existem em pt, en e es, e "Treino · 1 de 3" sai certo.
- Tema: `components/PracticeDoneOverlay.tsx` entra na lista do guard de cores soltas.
- Simulador (pt-BR), com a paisagem forçada só durante a captura:
  - limpar o estado de primeira vez;
  - "Como jogar" sem rolar;
  - treino com "Treino · 1 de 3";
  - "Pronto! Agora vale" seguido da contagem;
  - rodada de verdade começando.
