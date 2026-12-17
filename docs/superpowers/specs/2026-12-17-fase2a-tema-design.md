# Fase 2A de UX: tema "Noite de festa"

Data: 2026-12-17
Plano de origem: https://claude.ai/artifact/NvmTk5CxHBZjpJhcNfCtgH (fase 2 do roadmap)
Fase 2 dividida em: **2A** (esta: tema e nova cara das telas atuais), **2B** (Home com decks, deck do dia, prévia com anúncio, arte dos decks), **2C** (tutorial jogável).

## Objetivo

Tirar o visual "feito por IA" das telas que o jogador vê durante e depois da partida, com uma identidade própria, simples e legível de longe, e deixar a base (tema e componentes) que a 2B reaproveita.

Sucesso:

- nenhuma cor solta nas telas da 2A: tudo vem do tema;
- a palavra na testa lê de 2 m num ambiente escuro, sem ofuscar;
- o acerto e o passe são reconhecíveis de relance (tela inteira colorida);
- nenhum texto da 2A em peso 900; hierarquia por tamanho;
- comportamento, fluxo, eventos de analytics e textos iguais aos da Fase 1, salvo o que esta spec lista.

## Decisões tomadas com o dono do produto

| Tema | Decisão |
|---|---|
| Ordem | 2A primeiro |
| Home e Categorias | Ficam como estão; a 2B as reconstrói. A 2A só vai para a loja junto com a 2B |
| Direção | "Noite de festa": fundo uva escuro, palavra em amarelo |
| Fonte | Rubik (família única) |
| Abordagem | Tema central + poucos componentes, sem biblioteca de estilo |

## Fora de escopo

`app/index.tsx`, `app/categories.tsx`, a splash nativa (continua amarela, igual ao ícone; mudar exige build nativo), arte de decks, recorde por deck, tutorial jogável, novos eventos de analytics.

## 1. Tema — `lib/theme.ts`

Objeto `theme` exportado (`as const`), sem dependências nativas:

```ts
colors: {
  background: '#1B1036',   // uva escuro: fundo de todas as telas da 2A
  surface: '#2E2152',      // cartões, botão secundário, trilho da barra de tempo
  surfaceRaised: '#3A2B66',// estado pressionado / bordas sutis
  text: '#FFFFFF',
  textMuted: '#B7A9E0',    // lavanda: dicas, legendas
  accent: '#FFD84D',       // amarelo: palavra, botão primário, números
  accentShadow: '#C9A21C', // sombra dura do botão primário
  onAccent: '#1B1036',     // texto sobre amarelo
  correct: '#19C37D',
  pass: '#FF5A4E',
  overlay: 'rgba(11, 6, 24, 0.72)', // fundo atrás de 3-2-1, pré-tela, sheets
}
fonts: { medium: 'Rubik_500Medium', bold: 'Rubik_700Bold', extraBold: 'Rubik_800ExtraBold' }
type: { // tamanho / altura de linha / fonte
  word:    { fontSize: 64, lineHeight: 66, fontFamily: extraBold }, // palavra em paisagem; adjustsFontSizeToFit
  display: { fontSize: 56, lineHeight: 58, fontFamily: extraBold }, // número do resultado, 3-2-1
  title:   { fontSize: 28, lineHeight: 32, fontFamily: extraBold },
  heading: { fontSize: 20, lineHeight: 24, fontFamily: bold },
  body:    { fontSize: 16, lineHeight: 22, fontFamily: medium },
  label:   { fontSize: 13, lineHeight: 16, fontFamily: bold },  // HUD, selos; mínimo de 13
}
radius: { sm: 10, md: 16, lg: 24, pill: 999 }
space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
```

- Texto sobre `background`: `text`, `textMuted` e `accent` precisam de contraste WCAG AA (≥ 4.5:1) — verificado por teste.
- `accent` sobre `onAccent` (texto do botão primário) também ≥ 4.5:1.

## 2. Fonte

- `npx expo install @expo-google-fonts/rubik expo-font` (expo-font já vem no SDK; é JS + módulo já presente, sem build nativo novo).
- `app/_layout.tsx`: `useFonts({ Rubik_500Medium, Rubik_700Bold, Rubik_800ExtraBold })`. `SplashScreen.preventAutoHideAsync()` no carregamento do módulo; `SplashScreen.hideAsync()` quando as fontes carregarem **ou** falharem (falha não bloqueia o app: cai na fonte do sistema e loga `console.warn`).

## 3. Componentes — `components/ui/`

- `GameText.tsx`: `<GameText variant="word|display|title|heading|body|label" tone="default|muted|accent|onAccent">`, repassa props de `Text` (`numberOfLines`, `adjustsFontSizeToFit` etc.). Cor padrão: `text`.
- `GameButton.tsx`: `<GameButton variant="primary|secondary|link" label onPress disabled size="lg|md">`.
  - primary: fundo `accent`, texto `onAccent`, sombra dura de 4 px (`accentShadow`) que vira 0 e desloca 4 px para baixo ao pressionar.
  - secondary: fundo `surface`, texto `text`.
  - link: sem fundo, texto `textMuted` sublinhado.
  - altura mínima 56 (lg) / 44 (md); `accessibilityRole="button"`; `disabled` reduz opacidade a 0.5.

Só esses dois. Outros elementos ficam como estilos locais usando o tema.

## 4. Partida — `app/game.tsx`

Mudança só de apresentação. Estado, gesto, sons, timers e analytics não mudam, exceto o item "Resultado".

- **Fundo** da tela: `background` em todos os estados.
- **HUD** (rodada em andamento, retrato e paisagem): uma barra de tempo fina (altura 6, trilho `surface`, preenchimento `accent`, `pass` nos últimos 10 s) e uma linha com o tempo (`0:56`) à esquerda e "N acertos" à direita, em `label`/`textMuted`. Saem as três caixas e o contador "1/626". No treino, no lugar do tempo aparece o texto de treino atual.
- **Carta**: sem moldura, borda nem pílula "QUEM SOU EU?". A área central inteira mostra a palavra (`word`, `accent`, `adjustsFontSizeToFit`, até 2 linhas em paisagem, 3 em retrato) e a dica numa linha (`body`, `textMuted`, `numberOfLines={1}`).
- **Acerto / passe**: o flash atual passa a cobrir a tela inteira com `correct` / `pass` em opacidade 1 (hoje é translúcido), com "Acertou!" / "Passou" em `display` na cor `onAccent` (uva escuro; branco sobre o verde não passa no contraste) centralizado. Mesma duração da animação atual. O "+1" atual sai.
- **Botões Acertou / Passar** durante a rodada: `GameButton` `md`, primary (`Acertou`) e secondary (`Passar`), no rodapé, lado a lado em paisagem. A frase longa de dica sob a carta sai (a dica do gesto continua no overlay das primeiras rodadas).
- **Overlay da dica do gesto** (Fase 1): mesmo comportamento; fundo `surface`, texto `label`, raio `md`.
- **3-2-1**: fundo `overlay` em tela cheia, número em `display`/`accent`, "Prepare-se" em `label`/`textMuted`. Sem painel com borda laranja.
- **Gire o celular**: fundo `background`, título `title`, texto `body`/`textMuted`, a imagem atual mantida, botão "Pular treino" como `GameButton` link.
- **Botão ×**: círculo `surface` 44×44, "×" em `text`.

## 5. Resultado — `app/game.tsx`

- Fundo `background`. "Tempo esgotado" em `heading`/`textMuted`; número de acertos em `display`/`accent` com "acertos" em `label` abaixo; número de passes em `heading`/`text` com "passes".
- **Lista única** na ordem em que as cartas saíram: cada linha com o nome (`body`) e, à direita, "✓" em `correct` ou "passou" em `label`/`textMuted`. Rolagem própria se passar da altura disponível. Lista vazia: "Nenhuma carta nesta rodada" (`body`/`textMuted`), chave nova `app.game.noCards` em pt/en/es.
- Estado: `correctItems` e `missedItems` viram uma só lista `roundCards: { name: string; result: 'correct' | 'pass' }[]` na ordem das respostas; `score` e `passes` continuam como hoje. Nenhum evento de analytics muda.
- Botões: "Próximo jogador" (`GameButton` primary lg) e "Trocar deck" (secondary lg), mesmas ações e ordem da Fase 1.
- Chaves que ficarem sem uso (`correctDetails`, `noCorrect`, `noPasses`, se for o caso) saem dos três idiomas.

## 6. Outras telas

- **Paywall** (`components/PremiumOfferModal.tsx`): mesmo conteúdo, ordem, textos, callbacks e eventos. Fundo da sheet `background`, alça `textMuted`; título `title`; subtítulo e benefícios `body`/`textMuted`; cartão Pass com fundo `accent` e textos `onAccent`, selo "Mais popular" `surface`/`text`; cartão "Para sempre" com fundo `surface` e borda `accent` 2 px, selo "Melhor valor" em contorno `accent`; link grátis como `GameButton` link; utilitários e "Agora não" como link. Backdrop `overlay`.
- **Tutorial** (`components/FirstRunTutorial.tsx`): fundo `background`, título `title`, passos em cartões `surface` com `body`, celular animado em `accent` com texto `onAccent`, rótulos ↑/↓ em `pass`/`correct`, botão principal `GameButton` primary, "Pular" `GameButton` link.
- **Pré-tela do ATT** (`components/TrackingPrePrompt.tsx`): fundo `background`, título `title`, texto `body`/`textMuted`, botão `GameButton` primary centralizado (largura até 420).
- **Erro** (`ErrorFallback` em `app/_layout.tsx`): fundo `background`, título `title`, texto `body`/`textMuted`, botão primary.
- **Survey do PostHog** (`surveyAppearance` em `_layout.tsx`): cores do tema (fundo `background`, botões `accent`/`onAccent`, inputs `surface`).

## Testes

- `__tests__/theme.test.ts`:
  - contraste ≥ 4.5:1 para `text`, `textMuted`, `accent` sobre `background` e sobre `surface`; `onAccent` sobre `accent`, `correct` e `pass`.
  - "sem cor solta": lê como texto `app/game.tsx`, `components/PremiumOfferModal.tsx`, `components/FirstRunTutorial.tsx`, `components/TrackingPrePrompt.tsx`, `components/ui/*.tsx` e `app/_layout.tsx` e falha se achar `#RRGGBB`, `#RGB` ou `rgba(` fora de `lib/theme.ts`.
  - "sem peso 900": os mesmos arquivos não contêm `fontWeight: '900'`.
- `npm test`, `npx tsc --noEmit`, `npm run lint` sem erros.

## Verificação

Simulador iOS em pt-BR, com a paisagem forçada no código só durante a captura (revertida antes do commit): tutorial, carta, acerto, passe, 3-2-1, dica do gesto, gire o celular, resultado com lista, pré-tela do ATT, paywall. Capturas lado a lado com as da Fase 1 no PR.

## Riscos

- Fonte não carrega (ela vem no bundle, então só num erro raro): o app segue com a fonte do sistema.
- Telas fora da 2A (Home, Categorias) ficam no visual antigo até a 2B: por decisão, a 2A não vai para a loja sozinha.
- Tela de acerto/passe opaca esconde a palavra por ~300 ms: é o comportamento desejado (a carta já troca no fim do flash).
