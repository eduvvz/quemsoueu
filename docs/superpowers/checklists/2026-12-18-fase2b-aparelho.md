# Fase 2B: conferir no aparelho

O simulador não tem sensor de movimento, loja nem anúncio. Estes pontos só podem ser conferidos num iPhone e num Android de verdade, com um build de desenvolvimento ou TestFlight.

## Celular deitado e trava de rotação (o mais importante)

- [ ] **iPhone, trava de rotação LIGADA:** no "Jogar", o aviso "Vire o celular de lado" aparece. Ao deitar o celular, a tela gira sozinha, a contagem 3-2-1 começa e a palavra fica de pé para quem está na frente.
- [ ] **iPhone, trava de rotação DESLIGADA:** o mesmo comportamento.
- [ ] **iPhone, lado da tela:** deitar com o topo para a esquerda e depois para a direita. Nos dois casos a palavra deve aparecer de pé para os amigos, não de cabeça para baixo.
- [ ] **iPhone, aceno na testa:** inclinar para baixo (acertou) e para cima (passou) não pode pausar a rodada nem mostrar o aviso.
- [ ] **iPhone, fim da rodada:** baixar o celular em pé mostra o resultado em retrato.
- [ ] **Android, rotação automática ligada e desligada:** a rodada começa ao deitar o celular, como antes.

## Home e prévia

- [ ] O deck do dia, a grade, o chip de duração (60/90/120 s) e o "Misturar tudo" funcionam.
- [ ] Numa rodada de 60 s ou de 120 s, o relógio começa com o tempo escolhido.
- [ ] Deck bloqueado: "Ver 1 anúncio e jogar 5 rodadas" mostra o anúncio e começa a rodada com aquele deck.
- [ ] Depois de liberar um deck por anúncio, o "Misturar tudo" não gasta as rodadas dele.

## Paywall

- [ ] O paywall abre inteiro, sem rolar, num iPhone pequeno (SE ou mini) e num Android médio.
- [ ] Os preços aparecem no formato da loja (R$ 9,90), e não "BRL 9.90".
- [ ] Comprar o Pass 24h a partir da prévia de um deck reabre a prévia com o deck liberado.
- [ ] "Restaurar compras" funciona.
