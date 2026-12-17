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

Se o gesto sair invertido numa plataforma (abaixar passa, levantar acerta), troque o sinal dessa plataforma em `DOWN_SIGN` (`lib/tilt.ts`) e rode `npm test` (o teste `android usa sinal invertido` precisa acompanhar).

## Som e vibração (lib/game-feedback.ts)

- [ ] Som no acerto, no passe, no tique dos últimos 10 s (mais agudo nos últimos 5 s), no 3-2-1 e no fim.
- [ ] Som toca com a chave de silencioso ligada (iPhone).
- [ ] Música de outro app continua tocando junto (não é pausada).
- [ ] Vibração em acerto, passe, tique, 3-2-1 e fim.
- [ ] Sair pelo "×" no meio do 3-2-1 ou logo depois de um acerto: nenhum som toca depois.
- [ ] Os sons agradam de ouvido. Se não, ajuste `SOUND_SPECS` em `scripts/sound-synth.ts` e rode `npm run generate:sounds`.

## Jogador que já tinha o app

- [ ] Instalar a versão da loja, jogar 3 rodadas, atualizar para este build: a dica "Abaixe a cabeça / Levante a cabeça" aparece na próxima rodada, uma vez só.

## Rastreamento (iOS)

- [ ] Instalação nova abre direto na Home, sem pedido de rastreamento.
- [ ] Depois da 1ª rodada completa, a pré-tela "Antes de continuar" aparece; "Continuar" abre o pedido do sistema, com o texto no idioma do aparelho.
- [ ] A pré-tela não aparece de novo depois de respondido.

## Observações da verificação no simulador

Verificado em 16/12/2026 num iPhone 16 Pro (iOS 26.5) em pt-BR, com a paisagem forçada no código só durante a captura:

- Abertura sem pedido de rastreamento: ok.
- Tutorial com a animação e os textos do aceno, "×" no canto: ok.
- Carta com a dica nova; botão "Acertou" soma ponto: ok.
- Fim da rodada → pré-tela → pedido do sistema → resultado sem HUD com "Próximo jogador" e "Trocar deck": ok.
- "Próximo jogador" → 3-2-1; "×" durante o 3-2-1 → Home: ok.
- Categorias → deck → jogo começa direto, sem "Escolha o ritmo": ok.
- Paywall: Pass 24h primeiro, "Para sempre" com "Melhor valor", grátis como link no rodapé: ok.

Pontos visuais vistos no simulador, para a Fase 2:

- Em paisagem, o botão "Continuar" da pré-tela fica à esquerda, não centralizado.
- A dica de gesto (duas linhas) fica parcialmente atrás do painel do 3-2-1.
- O canto da carta passa por trás da Dynamic Island em paisagem (já acontecia antes).
