# Fase 2C — Primeira partida com treino Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shorter "Como jogar" screen, a 3-card practice with "Treino · 1 de 3", and a "Pronto! Agora vale" screen between the practice and the real round.

**Architecture:** Practice cards move to `lib/practice.ts`. `FirstRunTutorial` is trimmed. A new `PracticeDoneOverlay` component is shown by `app/game.tsx` for 1200 ms after the last practice card, then the existing `startRealRoundAfterTutorial` runs. `RotatePhoneHint` loses its skip props.

**Tech Stack:** Expo SDK 54, React Native 0.81, TypeScript strict, jest-expo + react-test-renderer 19.1, i18n-js, theme and `GameText`/`GameButton` from Phase 2A.

**Spec:** `docs/superpowers/specs/2026-12-19-fase2c-treino-design.md`

## Global Constraints

- No new dependencies. No literal colors or `fontWeight: '900'` in new or changed components: everything from `theme`.
- Every visible string through `t()`, present in `locales/ui/{pt,en,es}.json`.
- Practice cards: `['animals_1', 'food_1', 'countries_1']` in this order.
- `PRACTICE_DONE_MS = 1200`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; check `git branch --show-current` is `feat/ux-fase2c` first.
- Gate per task: `npm test`, `npx tsc --noEmit`, `npm run lint`.

## Review Focus

1. A tilt or button tap while "Pronto! Agora vale" is up must not score, pass or start anything (Task 4 gates input; review the tilt listener and handlers).
2. App sent to background during "Pronto! Agora vale": on return the overlay must still lead to the real round, never stay stuck (Task 4: the timer only runs while the app is active and re-arms on return).
3. Leaving with × during the overlay must not start a round on an unmounted screen (Task 4: timer cleared on unmount).
4. `correct_count`/`pass_count` must include the last practice card (Task 4: counted in a ref inside the handlers, not read from state).
5. Upright phone during practice: the rotate screen shows no skip link, × still works (Task 3 test).

---

### Task 1: Practice cards

**Files:** Create `lib/practice.ts`; modify `app/game.tsx` (remove `PRACTICE_ITEM_IDS`, `PRACTICE_CATEGORY_IDS`, `practiceItems` definitions at lines ~79-81 and ~153-155); test `__tests__/practice.test.ts`.

**Interfaces — Produces:** `PRACTICE_ITEM_IDS: readonly string[]`; `getPracticeItems(): CategoryItem[]` (ordered as the ids; built once from `getCategoryItems` of the ids' categories). `game.tsx` uses `const practiceItems = getPracticeItems();` at module level.

- [ ] **Step 1: Failing test:** `getPracticeItems().map((i) => i.id)` equals `['animals_1', 'food_1', 'countries_1']`; every item has a pt name via `i18n.t(item.nameKey, { locale: 'pt' })` equal to `'Cachorro'`, `'Pizza'`, `'Brasil'`.
- [ ] **Step 2:** `npx jest __tests__/practice.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `lib/practice.ts`; switch `game.tsx` to it.
- [ ] **Step 4:** Test passes; full gate passes.
- [ ] **Step 5:** Commit `feat(tutorial): treino com 3 cartas`.

### Task 2: "Como jogar" screen

**Files:** Modify `components/FirstRunTutorial.tsx`, `locales/ui/{pt,en,es}.json`; test `__tests__/first-run-tutorial.test.tsx`.

**Interfaces:** props unchanged (`practiceCardCount`, `onPractice`, `onSkip`). Text keys:
- add `app.game.firstRun.lineHold` — pt "Celular na testa, tela virada para os amigos." · en "Phone on your forehead, screen facing your friends." · es "Teléfono en la frente, pantalla hacia tus amigos."
- add `app.game.firstRun.lineGesture` — pt "Acertou? Abaixe a cabeça. Não sabe? Levante." · en "Got it? Tilt your head down. Don't know? Tilt it up." · es "¿Acertaste? Baja la cabeza. ¿No sabes? Levántala."
- remove `app.game.firstRun.stepHold`, `stepCorrect`, `stepPass`, `skip`.

- [ ] **Step 1: Failing tests** (locale `pt`, render with `practiceCardCount={3}`, unmount after each):
  - texts contain `'Como jogar'`, `'Celular na testa, tela virada para os amigos.'`, `'Acertou? Abaixe a cabeça. Não sabe? Levante.'`;
  - button with label `'Treinar com 3 cartas'` calls `onPractice`; button `'Pular treino'` calls `onSkip`;
  - texts do not contain the old pt `stepHold` copy `'Coloque o celular na testa, com a tela virada para os amigos.'` nor `'Pular'`.
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** Replace the three step boxes with two centered `GameText` lines (`tone="muted"`), link label `t('app.game.firstRun.skipPractice')`; update the three locale files.
- [ ] **Step 4:** Test and gate pass.
- [ ] **Step 5:** Commit `feat(tutorial): tela Como jogar mais curta`.

### Task 3: No skip on the rotate screen

**Files:** Modify `components/RotatePhoneHint.tsx` (remove `skipLabel`/`onSkip` props and the link), `app/game.tsx` (render `<RotatePhoneHint />` with no props), `__tests__/rotate-phone-hint.test.tsx`.

- [ ] **Step 1:** Replace the "mostra o pular treino" test with one test: the source of `app/game.tsx` (read with `fs`) does not match `/<RotatePhoneHint[\s\S]*?onSkip/`, and the source of `components/RotatePhoneHint.tsx` does not contain `onSkip`. Run — Expected: FAIL (both still have it).
- [ ] **Step 2:** Remove the props, the link and the call-site props.
- [ ] **Step 3:** Tests and gate pass (tsc confirms no caller passes the removed props).
- [ ] **Step 4:** Commit `feat(game): tela de girar sem pular treino`.

### Task 4: "Pronto! Agora vale" and practice progress

**Files:** Create `components/PracticeDoneOverlay.tsx`; modify `app/game.tsx`, `locales/ui/{pt,en,es}.json`, `__tests__/theme.test.ts` (add the new component to the guard list); tests `__tests__/practice-done-overlay.test.tsx`, extend `__tests__/practice.test.ts` for the progress text.

**Interfaces:**
- `PracticeDoneOverlay(): JSX` — no props; absolute fill, `zIndex: 20`, background `accent`; centered: badge (`label`, `tone="accent"`, background `surface`, pill) `t('app.game.practiceDone.badge')`; title `variant="display"`, `tone="onAccent"`, `numberOfLines={1}`, `adjustsFontSizeToFit`; body `variant="heading"`, `tone="onAccent"`. Accessibility: container `accessibilityRole="alert"`, `accessibilityLabel` = title.
- Texts: `app.game.practiceProgress` pt "Treino · %{current} de %{total}" · en "Practice · %{current} of %{total}" · es "Práctica · %{current} de %{total}"; `app.game.practiceDone.badge` pt "Treino concluído" · en "Practice done" · es "Práctica terminada"; `.title` pt "Pronto! Agora vale" · en "Ready! Now it counts" · es "¡Listo! Ahora vale"; `.body` pt "A rodada começa em 3…" · en "The round starts in 3…" · es "La ronda empieza en 3…". Remove `app.game.practiceLabel`.
- `game.tsx`:
  - HUD left label: `isPracticeRound ? t('app.game.practiceProgress', { current: currentIndex + 1, total: items.length }) : formatTime(timeLeft)`.
  - State `isPracticeDoneVisible` (+ ref mirrored like `isFeedbackActiveRef`); `practiceCountsRef = useRef({ correct: 0, pass: 0 })`, reset in `startPracticeRound`, incremented in `handleCorrect`/`handlePass` when `isPracticeRound` (same place `setScore`/`setPasses` run).
  - `finishPractice()`: capture `tutorial_completed` with `card_count`, `correct_count`, `pass_count` from the ref; `gameFeedback.end()`; `setIsPracticeDoneVisible(true)`. It no longer calls `startRealRoundAfterTutorial` directly.
  - Effect on `[isPracticeDoneVisible, isAppActive]`: when visible and active, `setTimeout(PRACTICE_DONE_MS)` → `setIsPracticeDoneVisible(false); startRealRoundAfterTutorial();`; cleanup clears the timeout (covers background and unmount).
  - Input gate: `areControlsDisabled` includes `isPracticeDoneVisible`; `handleCorrect`/`handlePass` early-return list includes it; the tilt listener returns early when `isPracticeDoneRef.current`.
  - Render `{isPracticeDoneVisible ? <PracticeDoneOverlay /> : null}` above the stage.

- [ ] **Step 1: Failing tests:**
  - overlay (locale `pt`): texts contain `'Treino concluído'`, `'Pronto! Agora vale'`, `'A rodada começa em 3…'`; root has `accessibilityRole === 'alert'`.
  - `i18n.t('app.game.practiceProgress', { current: 1, total: 3, locale })` is `'Treino · 1 de 3'` (pt), `'Practice · 1 of 3'` (en), `'Práctica · 1 de 3'` (es); `app.game.practiceLabel` resolves to `[missing` in all three.
- [ ] **Step 2:** Run both — Expected: FAIL.
- [ ] **Step 3:** Implement the component, texts and the `game.tsx` changes; add the component to the theme guard.
- [ ] **Step 4:** Tests and gate pass.
- [ ] **Step 5:** Commit `feat(tutorial): Pronto! Agora vale entre o treino e a rodada`.

### Task 5: Simulator check

- [ ] **Step 1:** Reset first-run state in the simulator app container: delete `Documents/onboarding.json` and `Documents/monetization-state.json` (path from `xcrun simctl get_app_container <UDID> com.eduvvz.quemsoueu data`). Start Metro on 8082 from this worktree and open the app.
- [ ] **Step 2:** Tap "Jogar" on the deck of the day: "Como jogar" fits without scrolling, shows the two lines, "Treinar com 3 cartas" and "Pular treino".
- [ ] **Step 3:** With the temporary `const isLandscape = true; // TEMP-UX-CAPTURE` in `game.tsx`, tap "Treinar": HUD shows "Treino · 1 de 3"; tap Acertou/Passar three times; "Pronto! Agora vale" shows ~1.2 s, then the 3-2-1 and the real round with the clock.
- [ ] **Step 4:** Revert with `git checkout -- app/game.tsx`; any defect found gets a failing test first when testable, then `fix(...)` commit.
