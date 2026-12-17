# Fase 1 de UX: consertar o jogo

Data: 2026-12-16
Plano de origem: https://claude.ai/artifact/NvmTk5CxHBZjpJhcNfCtgH (fase 1 do roadmap)
Fora de escopo: nova identidade visual, Home + decks, carta branca, tutorial jogável (fase 2); times, decks de temporada, compartilhamento (fase 3).

## Objetivo

Deixar o jogo fácil de jogar e com mais emoção sem mexer no visual. Sucesso:

- o grupo entende o gesto sem ler parágrafos;
- a sala ouve o jogo (acerto, passe, tempo acabando, fim);
- o celular passa de mão sem sair da partida;
- a primeira coisa que a pessoa vê é o jogo, não um pedido de permissão;
- o paywall leva primeiro a uma oferta paga.

## Decisões tomadas com o dono do produto

| Tema | Decisão |
|---|---|
| Gesto | Abaixar a cabeça = acertou; levantar = passou |
| Sons | Gerados por código (sem arquivos de terceiros) |
| ATT | Depois da 1ª rodada completa, com pré-tela |
| Paywall | Pass 24h em destaque; Lifetime em seguida; grátis vira link no rodapé |

Assumido e aceito: "Próximo jogador" usa o mesmo deck com cartas novas; "Trocar deck" leva às categorias; ritmo fixo em 90 s; tutorial continua como tela, com texto novo; textos em pt, en e es.

## 1. Gesto — `lib/tilt.ts`

Função pura, sem React e sem sensores, testável:

```ts
type TiltAction = 'correct' | 'pass';
type TiltState = { ready: boolean; lastTriggerAt: number };

function readTilt(
  sample: { x: number; y: number; z: number },
  state: TiltState,
  now: number,
  platform: 'ios' | 'android'
): { action: TiltAction | null; state: TiltState };
```

- Usa o eixo z (inclinação para frente e para trás com o celular na testa, em paisagem). O eixo lateral deixa de ser lido.
- `pitch = z * DOWN_SIGN[platform]`. `DOWN_SIGN` é uma constante por plataforma; o valor inicial sai da documentação do `expo-sensors` e é confirmado no aparelho (ver Verificação).
- Regras mantidas do código atual: `|pitch| <= 0.14` arma o gesto (`ready = true`); dispara quando `ready` e `|pitch| >= 0.58`; cooldown de 500 ms; depois de disparar, `ready = false` até voltar ao neutro.
- `pitch > 0` → `correct` (cabeça para baixo); `pitch < 0` → `pass`.
- `app/game.tsx` mantém o listener do `Accelerometer` e as condições de bloqueio atuais (paisagem, rodada ativa, sem contagem, sem feedback), mas delega a decisão a `readTilt`. `getHorizontalTilt` sai.
- Sai o toque nas metades da carta (`handleStageTap`). Os botões "Acertou" e "Passar" continuam.
- Quem já jogava aprendeu o gesto lateral. `lib/onboarding.ts` ganha `gestureVersion` (atual: 2). Se o valor salvo for menor que 2, a dica rápida do gesto aparece na próxima rodada mesmo com 3+ rodadas jogadas, e o valor é salvo como 2. Jogador novo recebe 2 ao terminar ou pular o tutorial.

## 2. Som e vibração — `lib/game-feedback.ts`

- `scripts/generate-sounds.ts` (rodado com `tsx`, script `npm run generate:sounds`) sintetiza WAV PCM 16-bit mono 44,1 kHz em `assets/sounds/`: `correct.wav`, `pass.wav`, `tick.wav`, `tick-urgent.wav`, `countdown.wav`, `end.wav`. Cada um com menos de 0,6 s, com fade de entrada e saída para não estalar. Os WAVs gerados são commitados.
- Dependências novas: `expo-audio` e `expo-haptics` (instaladas com `npx expo install`). São nativas: exigem novo build de desenvolvimento em iOS e Android.
- API:

```ts
export const gameFeedback = {
  prepare(): Promise<void>; // modo de áudio + pré-carrega os players (idempotente)
  stopAll(): void;          // pausa todos os players sem descarregar
  release(): void;          // descarrega os players (usado nos testes)
  correct(): void;          // som + Haptics.notificationAsync(Success)
  pass(): void;             // som + Haptics.impactAsync(Light)
  tick(urgent: boolean): void; // som + Haptics.selectionAsync()
  countdown(): void;        // som + Haptics.impactAsync(Medium), a cada número do 3-2-1
  end(): void;              // som + Haptics.notificationAsync(Warning)
};
```

- Áudio toca no modo silencioso (`playsInSilentMode: true`), não pausa a música de outros apps (mistura).
- Toda chamada é à prova de falha: erro de áudio ou haptics vira `console.warn`, nunca quebra a partida.
- `prepare()` roda uma vez na abertura do app (`app/_layout.tsx`), para o primeiro bipe do 3-2-1 já tocar; a tela de jogo chama de novo ao montar (idempotente). Ao desmontar, a tela de jogo chama `stopAll()` (silencia sem descarregar), não `release()`, para a próxima rodada não começar muda.
- Repetir um som que já tocou espera o `seekTo(0)` terminar antes do `play()` (no iOS o player fica parado no fim e o replay sairia mudo).
- Substitui em `app/game.tsx`: `playTone`, `playFeedbackSound`, `playCountdownSound`, `playRoundCompleteSound`, `vibrateRoundComplete` e as chamadas a `Vibration` da partida.

## 3. Fluxo da partida

- **Sem tela de ritmo.** Categorias → jogo passa `autostart: 'normal'`, como o "Jogar agora". Se o jogo abrir sem `autostart`, também começa em `normal`. O bloco `setupContainer` (escolha Quick/Normal/Party) sai. `TIME_MODES` continua para analytics.
- **Botão fechar.** Um "×" no canto superior esquerdo da tela de jogo, escondido enquanto a rodada corre com cartas na tela (`isRoundActive && !isFinished && !isResumeCountingDown && !isOrientationBlocked && !isAppPaused`) e no flash de feedback; aparece no tutorial, no 3-2-1, com o jogo pausado (celular em pé ou app inativo) e no resultado. Chama `router.back()` (ou `router.replace('/')` se não houver para onde voltar). O `round_abandoned` com `reason: 'left_game'` já dispara no desmonte.
- **Resultado.**
  - HUD (acertos, tempo, deck) escondido quando a rodada terminou.
  - Botão principal: "Próximo jogador" → `handleRestart` atual (mesmo deck, cartas novas, 3-2-1).
  - Botão secundário: "Trocar deck" → `handleNewMatch` atual.
  - Lista "Erros" passa a se chamar "Passes".
  - Os valores de `source` (`restart`, `new_match`) não mudam.

## 4. ATT — `lib/tracking-permission.ts` + `components/TrackingPrePrompt.tsx`

- `_layout.tsx`: o bootstrap para de pedir ATT e de esperar o app ficar ativo. Chama `initializeGoogleMobileAds()` sem esperar (`void`) e libera a interface imediatamente. Sai a tela "Preparing personalized ads…". O lock em retrato continua.
- Os pedidos de anúncio já leem o status do ATT a cada pedido (`getAdRequestOptions`); antes da permissão saem não personalizados. A implementação confirma que `showRewardedAdForPremiumSession` e `showInterstitialAdBetweenRounds` aguardam `initializeGoogleMobileAds()` antes de carregar; se não aguardarem, passam a aguardar.
- Regra pura (testada):

```ts
function shouldOfferTrackingPrompt(input: {
  platform: string;
  status: 'undetermined' | 'granted' | 'denied' | 'restricted';
  completedRounds: number;
  alreadyOfferedThisSession: boolean;
  isPracticeRound: boolean;
  isPaywallOpen: boolean;
}): boolean; // true só se ios, undetermined, completedRounds >= 1, ainda não ofertado, fora do treino e sem paywall aberto
```

- Na tela de resultado, 1500 ms depois do fim da rodada, se a regra der `true` e não houver paywall pós-rodada aberto, mostra `TrackingPrePrompt`: título e uma frase ("Os anúncios mantêm o jogo grátis. Na próxima tela, você escolhe se eles podem ser personalizados.") e um único botão "Continuar", que chama `requestTrackingPermissionsAsync()` e fecha a pré-tela. Sem botão que pule o pedido do sistema.
- Eventos: `tracking_preprompt_shown`, `tracking_permission_result` com `status`.
- A pré-tela não disputa espaço com intersticial: a 1ª rodada nunca tem intersticial (mínimo 3 rodadas).
- Texto do sistema: corrigir "anuncios" → "anúncios" e localizar `NSUserTrackingUsageDescription` por idioma nos arquivos `locales/app/*.json` (hoje é um texto em português para todos).

## 5. Paywall e textos

`components/PremiumOfferModal.tsx`:

- Sai a fileira de comparação (Free / Pass 24h / Lifetime).
- Ordem: Pass 24h (selo "Mais popular") → Lifetime (selo "Melhor valor") → opção grátis como link de texto no rodapé, com os mesmos textos e estados de hoje (assistir anúncio, carregando, cooldown, continuar).
- Botões utilitários (ver ofertas, restaurar, gerenciar) e "Agora não" continuam no rodapé, abaixo do link grátis.
- Eventos e callbacks não mudam.

Textos (`locales/ui/{pt,en,es}.json`):

- Gesto: tutorial, dica da partida e dica rápida reescritos para "abaixe a cabeça / levante a cabeça" e "ou use os botões".
- pt e es sem palavras em inglês: `PRO` → "Premium", `On` → "Escolhido"/"Elegido", `Pass` (badge) → "Liberado", `UPGRADE` → "Premium", `Free` → "Grátis", `Lifetime` → "Para sempre"/"Para siempre", `Pass 24h` mantém o nome do produto.
- Novas chaves: `app.game.nextPlayer`, `app.game.changeDeck`, `app.game.close`, `app.premium.bestValue`, `app.tracking.*`.
- Chaves de ritmo (`timeModeEyebrow`, `timeModeTitle`, `timeModes.*`) ficam sem uso e saem.
- O texto que ficar sem uso sai dos três arquivos.

## Testes

- Adicionar `jest-expo` e `@types/jest`, script `npm test`.
- `__tests__/tilt.test.ts`: neutro arma; para baixo dispara `correct`; para cima dispara `pass`; sem voltar ao neutro não dispara de novo; cooldown de 500 ms; sinal invertido no Android.
- `__tests__/tracking-permission.test.ts`: cada condição da regra.
- `__tests__/sounds.test.ts`: o gerador produz WAV com cabeçalho RIFF válido e duração dentro do limite (testa a função de síntese, não os arquivos).
- `npm run lint` e `npx tsc --noEmit` sem erros novos.

## Verificação

1. Simulador iOS em pt-BR: Home → Jogar agora → tutorial → partida (paisagem forçada só durante a captura, revertida antes do commit) → resultado com "Próximo jogador" → pré-tela do ATT → pedido do sistema. Categorias → deck → jogo sem tela de ritmo. Paywall na ordem nova.
2. Checklist para o dono do produto, num iPhone e num Android reais: abaixar acerta, levantar passa, nada dispara com o celular parado na testa, som toca no silencioso, vibração em cada ação.

## Riscos

- Sinal do eixo z por plataforma: coberto por constante + teste + checklist no aparelho.
- Novo build nativo obrigatório por causa de `expo-audio` e `expo-haptics`.
- Mudança de gesto afeta quem já joga: tratado com `gestureVersion` (seção 1).
