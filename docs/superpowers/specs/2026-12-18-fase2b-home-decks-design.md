# Fase 2B de UX: Home com decks, deck do dia e prévia

Data: 2026-12-18
Plano de origem: https://claude.ai/artifact/NvmTk5CxHBZjpJhcNfCtgH (fase 2 do roadmap)
Fase 2: **2A** (tema, mergeada no PR #30), **2B** (esta), **2C** (tutorial jogável).
Esboço aprovado: `.superpowers/brainstorm/25910-1797472455/content/home-e-previa.html` (local, fora do git).

## Objetivo

Home e Categorias viram uma tela só, no tema "Noite de festa". A rodada começa em 1 ou 2 toques. Os decks pagos ficam à vista e o anúncio premiado vira o caminho natural para jogar um deck bloqueado.

Dados do PostHog (60 dias, cerca de 80 jogadores):

- 43 pessoas tocaram num deck bloqueado e viram o paywall;
- só 3 liberaram por anúncio, e não há nenhuma compra registrada;
- 11 pessoas viram 64 vezes o aviso "jogue uma partida primeiro";
- quando a pessoa escolhe os decks, 215 de 247 rodadas usam um deck só.

Sucesso:

- quem abre o app joga com 1 toque (deck do dia) ou 2 toques (qualquer deck liberado);
- todo deck abre a mesma prévia, e todo deck bloqueado oferece o anúncio na prévia;
- nenhuma cor solta nas telas novas (o teste de tema da 2A cobre todas);
- medir, pelos eventos novos, quantas prévias de deck bloqueado viram anúncio assistido.

## Decisões tomadas com o dono do produto

| Tema | Decisão |
|---|---|
| Botão principal | "Jogar" no cartão do deck do dia, que começa a rodada direto |
| Toque num deck | Sempre abre a prévia (liberado ou bloqueado) |
| Antes da 1ª partida | A prévia do deck bloqueado já oferece anúncio e "Liberar todos". O aviso sai |
| Misturar | Um cartão "Misturar tudo" na grade. A seleção múltipla sai |
| Arte dos decks | Emoji grande (v1) |
| Folha da prévia | `@gorhom/bottom-sheet`, que o paywall já usa. Nenhuma dependência nova |

## Fora de escopo

Tutorial jogável (2C), arte desenhada, decks novos, mudanças na partida além da origem da rodada e do "Trocar deck", preços e regras de monetização (cooldown, 5 rodadas por anúncio, interrupções).

## 1. Home — `app/index.tsx` (reescrita)

ScrollView no fundo `background`, com estes blocos de cima para baixo:

1. **Barra do topo.**
   - À esquerda, o logo "Quem sou eu?" (`GameText` `title`).
   - À direita, a pílula de premium: "👑" mais o rótulo atual (`removeAds`, `passTimeLeft` ou `premiumActive`, com a mesma lógica de hoje). Ela abre o paywall com o gatilho `home`.
2. **Chip de duração.**
   - Texto "⏱ 90 s". Cada toque alterna 60 → 90 → 120 → 60.
   - A escolha fica salva (seção 4).
   - Rótulo de acessibilidade: "Duração da rodada: 90 segundos. Toque para mudar."
3. **Cartão do deck do dia.**
   - Fundo `accent`, sombra dura `accentShadow` de 4 pt (o mesmo padrão do `GameButton` primário).
   - Etiqueta "DECK DO DIA · GRÁTIS HOJE". Para quem é premium, só "DECK DO DIA".
   - Emoji (48 pt) e nome do deck.
   - Botão "Jogar" escuro (fundo `background`, texto `accent`), que começa a rodada direto com esse deck e a duração escolhida.
   - Linha "Grátis por mais 6h", que some para quem é premium. Usa o formato do passe: horas arredondadas para cima, ou minutos abaixo de 1 h. Atualiza a cada minuto.
   - Na virada do dia (meia-noite de Brasília), o cartão troca sozinho para o novo deck, sem precisar reabrir o app.
4. **"Todos os decks"** (`label`, `muted`) e a grade de 3 colunas:
   - O primeiro cartão é **"Misturar tudo"**: emoji 🎲, fundo `surfaceRaised`, borda tracejada `accent`.
   - Depois vêm os 16 decks em `order`. Cada cartão tem fundo `surface`, emoji de 32 pt e o nome em 2 linhas no máximo.
   - O deck do dia também aparece na grade, com o selo "Hoje".
   - Os decks bloqueados mostram 🔒 no canto e o emoji com opacidade 0,5. O rótulo de acessibilidade é "Nome, bloqueado".
   - Tocar abre a prévia (seção 2).
5. **"Privacidade e anúncios"**: o link UMP de hoje, com a mesma condição. Vira um `GameButton` `link`.

Ao chegar à Home com `from=round_end`, ela dispara `new_match_opened`, que é o gatilho da pesquisa de hoje, uma vez por visita.

## 2. Prévia — `components/DeckPreviewSheet.tsx`

`BottomSheetModal` com o mesmo fundo, alça e backdrop do paywall. Props:

```ts
type DeckPreviewSheetProps = {
  deck: DeckTile | 'mix' | null;   // null = fechada
  roundSeconds: number;
  onPlay: (categoryIds: string[]) => void;
  onWatchAdAndPlay: (categoryId: string) => void;
  onUnlockAll: (categoryId: string) => void;
  onClose: () => void;
  isAdLoading: boolean;
  adError: string | null;
  adCooldownRemainingMs: number;
  canWatchAd: boolean;
};
```

Conteúdo:

- Cabeçalho: emoji (40 pt), nome do deck e 🔒 quando bloqueado. Abaixo, a descrição (`body`, `muted`).
- Cartas de exemplo:
  - 3 cartas em linha, com fundo `background` e o nome em `accent`.
  - Abaixo delas, "+ N cartas" (`label`, `muted`), com N = total − 3.
  - As cartas são sorteadas ao abrir e ficam fixas enquanto a folha estiver aberta. As ainda não vistas têm prioridade.
  - Os ids já vistos vêm de uma função nova, `getSeenCardIds(categoryId): Set<string>`, em `lib/card-history.ts`.
  - Ao abrir, as 3 cartas entram no histórico como vistas (`markCardSeen`) e por isso vão para o fim do deck na próxima rodada.
- Ações, quando o deck está **liberado**:
  - `GameButton` primário "Jogar · 90 s", que chama `onPlay`.
  - Para deck liberado por anúncio, uma linha extra: "Liberado por mais 3 rodadas".
- Ações, quando o deck está **bloqueado**:
  - Primário: "▶ Ver 1 anúncio e jogar 5 rodadas". Ele chama `onWatchAdAndPlay`.
  - Durante o carregamento, o rótulo vira "Carregando anúncio…" e o botão fica desabilitado.
  - Na espera entre anúncios, o rótulo vira "Próximo anúncio em 2:13" (contagem por segundo) e o botão fica desabilitado.
  - Secundário: "Liberar todos os decks", que chama `onUnlockAll`.
  - `adError`, quando existe, aparece abaixo dos botões (`label`, cor `pass`).
- **Misturar tudo**:
  - Mostra como descrição "Cartas de todos os decks liberados para você."
  - As 3 cartas vêm de decks diferentes entre os liberados. O "+ N" soma todas as cartas desses decks.
  - Botão "Jogar · 90 s". Nunca aparece como bloqueado.

Fluxos, ligados na Home:

- **Jogar**: fecha a folha e abre `/game` com `categories`, `autostart` igual ao modo salvo e `source` (`deck_preview` ou `mix`).
- **Anúncio**:
  1. Chama `showRewardedAdForPremiumSession()`.
  2. Se o resultado for `rewarded`, chama `watchAdToUnlockSession(id)`. Se isso der certo, fecha a folha e começa a rodada com o deck (`source: 'deck_preview'`).
  3. `load_timeout` e `load_failed` mostram `app.premium.adLoadFailed`.
  4. Fechar o anúncio sem a recompensa não mostra nada.
- **Liberar todos**:
  - Fecha a prévia e abre o paywall da 2A com o gatilho `locked_category` e `categoryName`.
  - O link gratuito do paywall continua fazendo anúncio e rodada, como no fluxo acima.
  - Se a compra der certo, o paywall fecha e a prévia do mesmo deck reabre, agora liberada.

## 3. Catálogo — `lib/deck-catalog.ts` (lógica pura, testada)

```ts
type DeckTile = {
  category: Category;
  emoji: string;
  isDeckOfDay: boolean;
  isLocked: boolean;
  adRoundsLeft: number | null;   // só para deck liberado por anúncio
};

buildDeckTiles(now: number, unlock: (id: string, requiresUnlock: boolean) => UnlockState,
               adSessionUnlocks: Record<string, { roundsRemaining: number }>): DeckTile[]
getDeckOfDay(tiles: DeckTile[]): DeckTile | null
getMixCategoryIds(tiles: DeckTile[]): string[]          // todos os !isLocked, em order
pickSampleCards(items: CategoryItem[], seenIds: Set<string>, count: number, random?: () => number): CategoryItem[]
msUntilNextRotation(now: number): number                // até a próxima meia-noite UTC-3
formatTimeLeft(ms: number): string                      // "6h" | "12min" (mínimo 1min)
```

- O emoji entra como campo `emoji` em `assets/categories/categories.json`:
  - Filmes e TV 🎬, Super-heróis e Vilões 🦸, Personagens de Videogame 🎮, Celebridades ⭐;
  - Atletas 🏆, Músicos 🎤, Desenhos e Animação 📺, Criaturas Fantásticas 🐉;
  - Animais 🐶, Comida 🍕, Profissões 💼, Objetos do Dia a Dia 🔑;
  - Marcas Famosas 🛍️, Países 🌎, Modo Festa 🎉, Personalidades Brasileiras 🇧🇷.
- O emoji do "Misturar tudo" é 🎲.
- `formatPassTimeLeft` da Home antiga vira `formatTimeLeft`, usado pela pílula do passe e pelo cartão do deck do dia.
- `pickSampleCards` para o "Misturar tudo" é chamado por deck: no máximo 1 carta de cada um, nos 3 primeiros decks liberados de uma ordem sorteada.

## 4. Duração da rodada — `lib/round-mode.ts`

- `ROUND_MODE_SECONDS = { quick: 60, normal: 90, party: 120 }` sai de `app/game.tsx`, que passa a importar daqui.
- `type RoundMode`.
- `nextRoundMode(mode)` segue o ciclo quick → normal → party → quick.
- `loadRoundMode()` e `saveRoundMode(mode)` gravam em `preferences.json`, com o mesmo padrão de `onboarding.ts`: leitura síncrona com cache, falha só avisa no console e o padrão é `normal`.

## 5. Navegação e partida

- Apagar `app/categories.tsx` e o `Stack.Screen name="categories"` de `app/_layout.tsx`.
- Em `game.tsx`:
  - "Trocar deck" (`performNewMatch`) passa a fazer `router.dismissAll()` e depois `router.replace({ pathname: '/', params: { from: 'round_end' } })`.
  - `RoundSource` passa a ser `'deck_of_day' | 'deck_preview' | 'mix' | 'restart'`. `toRoundSource` cai em `deck_preview` para qualquer valor desconhecido.
- O resto da partida não muda.

## 6. Textos (pt, en, es)

- Saem as chaves `app.categories.*` e, em `app.home`: `badge`, `title`, `subtitle`, `previewWord`, `start`, `startHint` e `categories`.
- Também sai `app.navigation.categories`, se não tiver outro uso.
- Entram, em `app.home`:
  - `pace`: "⏱ %{seconds} s";
  - `paceA11y`;
  - `deckOfDay`: "Deck do dia";
  - `deckOfDayFree`: "Deck do dia · grátis hoje";
  - `deckOfDayLeft`: "Grátis por mais %{time}";
  - `todayBadge`: "Hoje";
  - `play`: "Jogar";
  - `allDecks`: "Todos os decks";
  - `mixName`: "Misturar tudo";
  - `mixDescription`;
  - `lockedA11y`: "%{name}, bloqueado".
- Entram, em `app.preview`:
  - `moreCards`, plural {one, other}: "+ 1 carta" / "+ %{count} cartas";
  - `play`: "Jogar · %{seconds} s";
  - `watchAd`: "Ver 1 anúncio e jogar %{rounds} rodadas";
  - `adLoading`;
  - `adCooldown`: "Próximo anúncio em %{time}";
  - `unlockAll`: "Liberar todos os decks";
  - `adRoundsLeft`, plural: "Liberado por mais 1 rodada" / "… %{count} rodadas";
  - `close`.

## 7. Analytics

- Mantém `game_started`, com o `source` novo, `category_ids` e `category_count`, mais `round_seconds`.
- Mantém também `category_unlocked_by_ad`, `paywall_viewed`, `new_match_opened` e os eventos de compra.
- Saem: `home_start_tapped`, `category_toggled` e `locked_category_notice_shown`.
- Entram:
  - `deck_preview_opened`: `{ category_id | 'mix', is_locked, is_deck_of_day, rounds_played }`;
  - `deck_ad_tapped`: `{ category_id, can_watch_ad }`;
  - `pace_changed`: `{ round_seconds }`.

## 8. Erros e casos de borda

- Falha ao ler ou gravar `preferences.json` ou o histórico: o app segue com `normal` e com o deck inteiro. Só avisa no console.
- Se o `getDeckOfDay` não achar deck (catálogo sem pago), o cartão não aparece e a grade sobe.
- Folha aberta e o deck muda de estado (passe comprado, anúncio liberado, virada do dia): a folha mostra o estado novo sem fechar.
- Tela pequena (iPhone SE, 320 pt): a grade continua com 3 colunas e o nome quebra em 2 linhas com `adjustsFontSizeToFit`.
- Toque duplo em "Jogar" ou no anúncio: o botão fica desabilitado enquanto a navegação ou o anúncio está em andamento.

## 9. Testes

- `deck-catalog`:
  - estado de cada deck para grátis, do dia, liberado por anúncio, passe, vitalício e bloqueado;
  - lista do "Misturar tudo";
  - cartas de exemplo com prioridade para as não vistas e sem repetição;
  - virada às 03:00 UTC;
  - `formatTimeLeft` com 59 s → "1min", 61 min → "2h" e 6 h → "6h";
  - todo deck do catálogo com `emoji` não vazio.
- `round-mode`: o ciclo completo, o padrão `normal` e a leitura de valor inválido.
- `DeckPreviewSheet`, com `react-test-renderer` e o mock do bottom-sheet:
  - deck liberado mostra "Jogar · 90 s";
  - deck bloqueado mostra o anúncio e "Liberar todos";
  - na espera, o botão fica desabilitado com o tempo;
  - `adError` aparece.
- Textos: toda chave nova existe em pt, en e es, e os plurais têm `one` e `other`.
- Tema: `app/index.tsx` e `components/DeckPreviewSheet.tsx` entram na lista do guard de cores soltas.
- Simulador (pt-BR):
  - Home com deck do dia;
  - prévia liberada e bloqueada;
  - "Jogar" do deck do dia começa a rodada;
  - "Trocar deck" volta à Home;
  - chip de duração;
  - paywall vindo da prévia.
