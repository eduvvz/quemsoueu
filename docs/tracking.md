# Tracking (PostHog)

Catálogo dos eventos do app. Propriedades em `snake_case`. Atualize este arquivo quando criar, renomear ou remover um evento.

## Propriedades globais

| Onde | Propriedade | Valores |
|---|---|---|
| Super property (todo evento) | `is_premium`, `premium_type`, `has_active_pass` | `premium_type`: `lifetime` / `pass_24h` / `none` |
| Pessoa (`$set`) | `is_premium`, `premium_type`, `has_active_pass` | gravadas quando o estado do RevenueCat é conhecido (`app/_layout.tsx`) |
| Pessoa (`$set`) | `rounds_played_total` | a cada `game_completed` |
| Pessoa (`$set_once`) | `first_round_completed_at` | no primeiro `game_completed` |

O RevenueCat recebe o atributo `$posthogUserId` (distinct id do PostHog). Com a integração PostHog ativada no painel do RevenueCat, compras, renovações e reembolsos chegam ao mesmo person.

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
| `tutorial_skipped` | Pulou (`step`: `intro` / `practice`) |
| `locked_category_notice_shown` | Tocou num deck PRO antes da primeira partida (no lugar do paywall) |
| `home_start_tapped` | "Jogar agora" na home |
| `category_toggled` | Selecionou/desmarcou deck: `category_id`, `action`, `requires_unlock` (bloqueio real), `is_premium_catalog` (atributo do catálogo), `is_free_today` |

## Monetização

| Evento | Quando | Propriedades |
|---|---|---|
| `paywall_viewed` | Paywall exibido | `trigger`: `home` / `locked_category` / `post_round`, `category_id?`, `rounds_played?` |
| `paywall_purchase_tapped` | Tocou em comprar | `product_id` (`pass_24h` / `lifetime`), `store_product_id`, `trigger`, `price`, `currency`, `price_string` |
| `purchase_completed` | Compra concluída na loja | as de cima com o preço e a moeda **reais** do produto, `revenue`, `transaction_id` |
| `purchase_failed` | Erro ou cancelamento | as de cima + `error_code`, `error_message`, `user_cancelled` |
| `paywall_dismissed` | O paywall fechou | `trigger`, `has_category`, `became_premium` (fechou por causa de uma compra) |
| `restore_purchases_tapped` / `_completed` / `_failed` | Restaurar compras | `has_lifetime_access`, `restored_pass_24h` / `error_code`, `user_cancelled` |
| `revenuecat_paywall_closed` | Paywall nativo do RevenueCat fechou | `result` (`PURCHASED`, `RESTORED`, `CANCELLED`, `ERROR`, `NOT_PRESENTED`), `conditional` |
| `rewarded_ad_watched`, `category_unlocked_by_ad` | Anúncio premiado liberou deck | `category_id`, `rounds` |
| `interstitial_ad_requested` / `_shown` / `_skipped` | Intersticial entre rodadas | `action`, `rounds_played` |
| `admob_diagnostic` | Ciclo de vida do AdMob | `stage`, `ad_format`, `error_code`, ... |

Funil de compra: `paywall_viewed` → `paywall_purchase_tapped` → `purchase_completed` / `purchase_failed`, quebrado por `trigger`.

### Removidos

- `pass_24h_purchase_initiated` e `lifetime_purchase_initiated`: eram enviados **depois** da compra, com preço fixo em BRL. Use `paywall_purchase_tapped`.
- `paywall_viewed.categoryId` virou `category_id`; `category_toggled.is_premium` virou `is_premium_catalog` (o nome `is_premium` é do status do jogador).
