type Onboarding = typeof import('@/lib/onboarding');

let mockDisk: string | null;

jest.mock('expo-file-system', () => ({
  Paths: { document: 'doc' },
  File: class {
    get exists() {
      return mockDisk !== null;
    }
    textSync() {
      return mockDisk ?? '';
    }
    write(content: string) {
      mockDisk = content;
    }
  },
}));

function load(): Onboarding {
  let mod!: Onboarding;
  jest.isolateModules(() => {
    mod = require('@/lib/onboarding');
  });
  return mod;
}

beforeEach(() => {
  mockDisk = null;
});

describe('needsGestureRefresher', () => {
  it('is true for a saved state without gestureVersion, until the gesture is learned', () => {
    mockDisk = JSON.stringify({ tutorialDone: true });
    const onboarding = load();

    expect(onboarding.needsGestureRefresher()).toBe(true);

    onboarding.markGestureLearned();

    expect(onboarding.needsGestureRefresher()).toBe(false);
    expect(mockDisk).toContain('"gestureVersion":2');
  });

  it('is false when the saved gestureVersion is current', () => {
    mockDisk = JSON.stringify({ tutorialDone: true, gestureVersion: 2 });

    expect(load().needsGestureRefresher()).toBe(false);
  });

  it('is true when there is no file', () => {
    expect(load().needsGestureRefresher()).toBe(true);
  });

  it('is true even when the tutorial was never done (veteran players)', () => {
    mockDisk = JSON.stringify({ tutorialDone: false });

    expect(load().needsGestureRefresher()).toBe(true);
  });
});

describe('markTutorialDone', () => {
  it('saves the current gestureVersion', () => {
    const onboarding = load();

    onboarding.markTutorialDone();

    expect(mockDisk).toContain('"gestureVersion":2');
    expect(mockDisk).toContain('"tutorialDone":true');
    expect(onboarding.needsGestureRefresher()).toBe(false);
  });
});
