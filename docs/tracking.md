# Tracking (PostHog)

Catálogo dos eventos do app. Propriedades em `snake_case`. Atualize este arquivo quando criar, renomear ou remover um evento.

## Propriedades globais

| Onde | Propriedade | Valores |
|---|---|---|
| Super property (todo evento) | `is_premium`, `premium_type`, `has_active_pass` | `premium_type`: `lifetime` / `pass_24h` / `none` |
| Pessoa (`$set`) | `is_premium`, `premium_type`, `has_active_pass` | gravadas quando o estado do RevenueCat é conhecido (`app/_layout.tsx`) |
| Pessoa (`$set`) | `rounds_played_total` | a cada `game_completed` |
| Pessoa (`$set_once`) | `first_round_completed_at` | no primeiro `game_completed` |
| Super property e pessoa | `app_language` | `en` / `es` / `pt`: idioma da interface do app (`lib/posthog.ts`). Usado para direcionar os surveys |

O RevenueCat recebe o atributo `$posthogUserId` (distinct id do PostHog, enviado depois de `posthog.ready()`). Com a integração PostHog ativada no painel do RevenueCat, compras, renovações e reembolsos chegam ao mesmo person.

**Receita:** use uma fonte só no Revenue Analytics, `purchase_completed` (`revenue` + `currency`) **ou** os eventos da integração do RevenueCat. As duas juntas contam a mesma compra duas vezes.

## Rodadas

Toda rodada jogada gera **um** `round_started` e depois **um** entre `game_completed` e `round_abandoned`. A rodada de treino do tutorial não entra.

| Evento | Quando | Propriedades |
|---|---|---|
| `game_started` | Entrou na tela de jogo (antes da escolha de tempo e da contagem) | `category_ids`, `category_count`, `source`, `quick_start?` |
| `round_started` | Primeira carta na tela: depois do 3-2-1, com o celular deitado | `time_mode`, `category_ids`, `category_count`, `round_index_in_session`, `source`, `rounds_played_total` |
| `round_paused` | A rodada parou | `reason`: `orientation` / `app_background`, + estatísticas da rodada |
| `game_completed` | O tempo acabou | `score`, `passes`, `cards_answered`, `time_mode`, `category_ids`, `category_count`, `round_index_in_session`, `source`, `rounds_played_total` |
| `round_abandoned` | Rodada iniciada que não terminou | `reason`: `left_game` (saiu da tela) / `app_closed_in_background` (o sistema encerrou o app em background; enviado na abertura seguinte), + `seconds_played`, `cards_answered`, `score`, `passes`, `time_mode`, `source`, `round_index_in_session` |
| `word_guessed_correct` / `word_passed` | Acertou / passou uma carta | `word` (nome traduzido), `item_id`, `category_id`, `category_ids`, `round_index_in_session` |

`source`: `categories` (escolheu os decks), `quick_start` ("Jogar agora" na home), `new_match` (nova partida depois de uma rodada), `restart` (jogar de novo).

## Primeira vez

| Evento | Quando |
|---|---|
| `tutorial_started` | Tela "Como jogar" aberta (`time_mode`) |
| `tutorial_practice_started` | Começou o treino (`card_count`) |
| `tutorial_completed` | Terminou as cartas do treino |
| `tracking_preprompt_shown` | Pré-tela do ATT exibida, depois da primeira rodada completa (iOS) |
| `tracking_permission_result` | Respondeu o aviso do sistema. Propriedade `status`: `granted` / `denied` / `undetermined` |
| `tutorial_skipped` | Pulou (`step`: `intro` / `practice`) |
| `locked_category_notice_shown` | Tocou num deck PRO antes da primeira partida (no lugar do paywall) |
| `home_start_tapped` | "Jogar agora" na home |
| `new_match_opened` | Abriu a escolha de decks por "Nova partida" depois de uma rodada. Dispara o survey de feedback do jogo |
| `category_toggled` | Selecionou/desmarcou deck: `category_id`, `action`, `requires_unlock` (bloqueio real), `is_premium_catalog` (atributo do catálogo), `is_free_today` |

## Monetização

| Evento | Quando | Propriedades |
|---|---|---|
| `paywall_viewed` | Paywall exibido | `trigger`: `home` / `locked_category` / `post_round`, `category_id?`, `rounds_played?` |
| `paywall_purchase_tapped` | Tocou em comprar (paywall próprio) | `product_id` (`pass_24h` / `lifetime`), `store_product_id`, `trigger`, `paywall` (`custom`), `price`, `currency`, `price_string` |
| `purchase_completed` | Compra concluída na loja, no paywall próprio ou no do RevenueCat | as de cima com o preço e a moeda **reais** do produto, `revenue`, `transaction_id`. `paywall`: `custom` ou `revenuecat_native`. No nativo, o produto vem das transações novas no customer info; se não der para identificar, `product_id` = `unknown` e preço nulo |
| `purchase_failed` | Erro ou cancelamento | as de cima + `error_code`, `error_message`, `user_cancelled` |
| `paywall_dismissed` | O paywall fechou | `trigger`, `has_category`, `became_premium` (fechou por causa de uma compra), `alternative` (`watch_ad` / `revenuecat_paywall` / `null`), `purchase_pending` (fechou com uma compra ainda em andamento na loja) |
| `paywall_declined` | O paywall próprio fechou sem compra, sem compra em andamento e sem escolher o anúncio ou o paywall nativo | `trigger`, `has_category`. Dispara o survey "por que não agora?" |
| `restore_purchases_tapped` / `_completed` / `_failed` | Restaurar compras | `has_lifetime_access`, `restored_pass_24h` / `error_code`, `user_cancelled` |
| `revenuecat_paywall_closed` | Paywall nativo do RevenueCat fechou | `result` (`PURCHASED`, `RESTORED`, `CANCELLED`, `ERROR`, `NOT_PRESENTED`), `conditional`, `trigger` |
| `rewarded_ad_watched`, `category_unlocked_by_ad` | Anúncio premiado liberou deck | `category_id`, `rounds` |
| `interstitial_ad_requested` / `_shown` / `_skipped` | Intersticial entre rodadas | `action`, `rounds_played` |
| `admob_diagnostic` | Ciclo de vida do AdMob, incluindo o consentimento UMP (`consent_resolved`, `consent_failed`, `init_skipped_no_consent`) | `stage`, `ad_format`, `error_code`, `consent_status`, `can_request_ads`, ... |

Funil de compra: `paywall_viewed` → `paywall_purchase_tapped` → `purchase_completed` / `purchase_failed`, quebrado por `trigger`.

## Erros (Error tracking)

| Fonte | O que vira `$exception` |
|---|---|
| Autocapture (`lib/posthog.ts`) | Exceções JS não tratadas (`$exception_level: fatal` quando derrubam o app) e promises rejeitadas sem `catch` |
| `PostHogErrorBoundary` (`app/_layout.tsx`) | Erro de render em qualquer tela. Mostra a tela "Algo deu errado" com "Tentar de novo", que remonta o app |

- O autocapture só funciona com **Exception autocapture** ligado nas configurações de Error tracking do projeto: a config remota desliga os handlers do SDK quando está `false`. O error boundary captura de qualquer jeito.
- `console.error` não é capturado (ruído de bibliotecas). Erros tratados no app (compra, anúncios) já viram eventos próprios, como `purchase_failed`.
- Sem source maps, a stack trace aparece com o bundle Hermes minificado. O upload de source maps é um passo de build separado.
- Crashes nativos (iOS/Android) não são capturados nesta versão do SDK.

## Surveys

O `PostHogSurveyProvider` (`app/_layout.tsx`) mostra os surveys popover do PostHog com as cores do jogo. Quem decide o que aparece, quando e para quem é o PostHog.

Esta versão do SDK (`posthog-react-native` 4.42) **não aplica traduções** de survey, e a API do PostHog não aceita filtro por propriedade do evento no gatilho. Por isso cada survey existe uma vez por idioma (público: pessoa com `app_language`) e é disparado por um evento dedicado:

| Survey | Gatilho | Público | Perguntas |
|---|---|---|---|
| Paywall: por que não agora? (pt / en / es) | `paywall_declined` | `app_language` | Motivo (escolha única + "outro" aberto) |
| Feedback do jogo (pt / en / es) | `new_match_opened` | `app_language` e `rounds_played_total` >= 3 | Nota de 1 a 5 (emoji) + sugestão aberta opcional |

- Quem compra não vê o survey do paywall: enquanto a compra está em andamento o paywall não fecha (arrasto, fundo e "Agora não" travados), e se a tela o fechar nesse meio-tempo o `paywall_declined` não é enviado.
- Cada pessoa vê cada survey uma vez, e nenhum survey aparece se ela viu outro nos últimos 7 dias.
- `rounds_played_total` é gravado no servidor: quem chega a 3 rodadas passa a ser elegível na próxima abertura do app.
- Respostas parciais ficam salvas (a nota vale mesmo sem a sugestão).

## Feature flags e experimentos

`monetization-interruptions` (payload com as regras de interrupção) é lido com `getFeatureFlagPayload`, que não envia exposição. Por isso `reportInterruptionsExposure()` (`lib/monetization.tsx`) chama `getFeatureFlag` sempre que um jogador não premium passa por uma decisão de interrupção: o SDK envia `$feature_flag_called` uma vez por valor por sessão, e um experimento nessa flag conta a exposição certa.

### Removidos

- `pass_24h_purchase_initiated` e `lifetime_purchase_initiated`: eram enviados **depois** da compra, com preço fixo em BRL. Use `paywall_purchase_tapped`.
- `paywall_viewed.categoryId` virou `category_id`; `category_toggled.is_premium` virou `is_premium_catalog` (o nome `is_premium` é do status do jogador).
