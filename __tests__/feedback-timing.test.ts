import { FEEDBACK_CONTENT_MS, FEEDBACK_FLASH_MS } from '../lib/feedback-timing';

describe('tempo do flash de acerto/passe', () => {
  test('o flash fica opaco por um tempo legível', () => {
    expect(FEEDBACK_FLASH_MS.hold).toBeGreaterThanOrEqual(100);
  });

  test('o flash dura exatamente o mesmo que a animação da carta (ritmo do jogo igual)', () => {
    const flash = FEEDBACK_FLASH_MS.fadeIn + FEEDBACK_FLASH_MS.hold + FEEDBACK_FLASH_MS.fadeOut;
    const content = FEEDBACK_CONTENT_MS.pop + FEEDBACK_CONTENT_MS.settle;

    expect(flash).toBe(content);
    expect(content).toBe(320);
  });
});
