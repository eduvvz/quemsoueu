# Fase 1 de UX — teste no aparelho

O simulador não tem sensor de movimento nem alto-falante que dê para julgar. Estes itens precisam de um iPhone e de um Android reais, com um build de desenvolvimento novo (`expo-audio` e `expo-haptics` são módulos nativos novos).

## Gesto (lib/tilt.ts)

Celular na testa, em paisagem, tela virada para os amigos.

- [ ] iPhone: abaixar a cabeça marca **Acertou**.
- [ ] iPhone: levantar a cabeça marca **Passar**.
- [ ] Android: abaixar a cabeça marca **Acertou**.
- [ ] Android: levantar a cabeça marca **Passar**.
- [ ] Celular parado na testa por 10 s não dispara nada.
- [ ] Falar e rir com o celular na testa (balanço leve) não dispara nada.
- [ ] Funciona com a paisagem para os dois lados (girar o celular 180°).
- [ ] Depois de um acerto, não dispara outro sem voltar a cabeça ao meio.
- [ ] Passar logo no início da rodada (sem acertar antes).
- [ ] Dois passes seguidos.
- [ ] Passar logo depois de um acerto.
- [ ] Segurar o celular pelas bordas durante a rodada não fecha o jogo.

Se o gesto sair invertido numa plataforma (abaixar passa, levantar acerta), troque o sinal dessa plataforma em `DOWN_SIGN` (`lib/tilt.ts`) e rode `npm test` (o teste `android usa sinal invertido` precisa acompanhar).

Se os passes falharem num aparelho (levantar a cabeça não marca, ou só às vezes), a alternativa é armar o gesto em relação a uma posição de repouso medida no fim do 3-2-1, em vez do zero absoluto. Isso muda a spec; não ajuste os limites sem combinar.

## Som e vibração (lib/game-feedback.ts)

- [ ] Som no acerto, no passe, no tique dos últimos 10 s (mais agudo nos últimos 5 s), no 3-2-1 e no fim.
- [ ] Som toca com a chave de silencioso ligada (iPhone).
- [ ] Música de outro app continua tocando junto (não é pausada).
- [ ] Vibração em acerto, passe, tique, 3-2-1 e fim.
- [ ] Todos os 10 tiques dos últimos 10 s soam.
- [ ] O primeiro bipe do 3-2-1 da primeira rodada depois de abrir o app soa.
- [ ] Sair pelo "×" no meio do 3-2-1 ou com o jogo pausado (celular em pé): nenhum som toca depois.
- [ ] O "×" some enquanto as cartas estão na tela e volta no 3-2-1, na pausa e no resultado.
- [ ] Os sons agradam de ouvido. Se não, ajuste `SOUND_SPECS` em `scripts/sound-synth.ts` e rode `npm run generate:sounds`.

## Jogador que já tinha o app

- [ ] Instalar a versão da loja, jogar 3 rodadas, atualizar para este build: a dica "Abaixe a cabeça / Levante a cabeça" aparece na próxima rodada, uma vez só.

## Rastreamento (iOS)

- [ ] Instalação nova abre direto na Home, sem pedido de rastreamento.
- [ ] Depois da 1ª rodada completa, a pré-tela "Antes de continuar" aparece; "Continuar" abre o pedido do sistema, com o texto no idioma do aparelho.
- [ ] A pré-tela não aparece de novo depois de respondido.

## Android: permissões

- [ ] Android: manifest final sem RECORD_AUDIO (`npx expo prebuild -p android` e conferir android/app/src/main/AndroidManifest.xml, ou o AAB). Também sem `FOREGROUND_SERVICE_MEDIA_PLAYBACK`. `FOREGROUND_SERVICE` continua (vem do `androidx.work`, dependência do Google Mobile Ads).

## Notas para a revisão da App Store

O pedido de rastreamento (ATT) aparece depois da primeira rodada completa de 90 segundos: Jogar agora → Pular → jogar até o tempo acabar → tela 'Antes de continuar' → Continuar.

## Observações da verificação no simulador

Verificado em 16/12/2026 num iPhone 16 Pro (iOS 26.5) em pt-BR, com a paisagem forçada no código só durante a captura:

- Abertura sem pedido de rastreamento: ok.
- Tutorial com a animação e os textos do aceno, "×" no canto: ok.
- Carta com a dica nova; botão "Acertou" soma ponto: ok.
- Fim da rodada → pré-tela → pedido do sistema → resultado sem HUD com "Próximo jogador" e "Trocar deck": ok.
- "Próximo jogador" → 3-2-1; "×" durante o 3-2-1 → Home: ok.
- Categorias → deck → jogo começa direto, sem "Escolha o ritmo": ok.
- Paywall: Pass 24h primeiro, "Para sempre" com "Melhor valor", grátis como link no rodapé: ok.

Pontos visuais vistos no simulador:

- Em paisagem, o botão "Continuar" da pré-tela ficava à esquerda: corrigido (centralizado).
- A dica de gesto (duas linhas) ficava parcialmente atrás do painel do 3-2-1: corrigido (fica por cima, presa à borda de baixo, e continua 1,5 s depois do 3-2-1). Conferir no aparelho que ela não encosta no painel.
- O canto da carta passa por trás da Dynamic Island em paisagem (já acontecia antes; fica para a Fase 2).
