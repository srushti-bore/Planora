import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSceneAnimations } from '@/components/ui/use-scene-animations';
import type { TimePeriod } from '@/lib/dates';

const pauseMock = vi.fn();
const resumeMock = vi.fn();
const fromToMock = vi.fn(() => ({ pause: pauseMock, resume: resumeMock }));
const toMock = vi.fn(() => ({ pause: pauseMock, resume: resumeMock }));
const setMock = vi.fn();
const revertMock = vi.fn();
const toArrayMock = vi.fn((selector: string) => {
  if (selector === '[data-cloud]') {
    return [{ id: 'c1' }, { id: 'c2' }];
  }
  if (selector === '[data-star]') {
    return [{ id: 's1' }, { id: 's2' }];
  }
  return [];
});

vi.mock('gsap', () => ({
  default: {
    context: vi.fn((fn: () => void) => {
      fn();
      return { revert: revertMock };
    }),
    fromTo: (...args: unknown[]) => fromToMock(...(args as [])),
    to: (...args: unknown[]) => toMock(...(args as [])),
    set: (...args: unknown[]) => setMock(...(args as [])),
    utils: {
      toArray: (selector: string) => toArrayMock(selector),
    },
  },
}));

function SceneHarness({ period, attachRef = true }: { period: TimePeriod; attachRef?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useSceneAnimations(ref, period);
  return <div ref={attachRef ? ref : undefined} data-testid="scene-root" />;
}

describe('useSceneAnimations hook', () => {
  let intersectionCb: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
  const disconnectMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    intersectionCb = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
          intersectionCb = cb;
        }
        observe = vi.fn();
        disconnect = disconnectMock;
      },
    );
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('skips initialization when container ref is null', () => {
    render(<SceneHarness period="morning" attachRef={false} />);
    expect(fromToMock).not.toHaveBeenCalled();
  });

  it('runs morning, afternoon, evening, and night timelines and pauses/resumes on visibility', () => {
    const periods: TimePeriod[] = ['morning', 'afternoon', 'evening', 'night'];
    for (const period of periods) {
      const { unmount } = render(<SceneHarness period={period} />);
      expect(fromToMock).toHaveBeenCalled();
      unmount();
      expect(disconnectMock).toHaveBeenCalled();
      expect(revertMock).toHaveBeenCalled();
    }

    render(<SceneHarness period="afternoon" />);
    expect(toMock).toHaveBeenCalled();

    // Pause when scrolled out of viewport, resume when back in view
    intersectionCb?.([{ isIntersecting: false }]);
    expect(pauseMock).toHaveBeenCalled();

    intersectionCb?.([{ isIntersecting: true }]);
    expect(resumeMock).toHaveBeenCalled();
  });

  it('honors prefers-reduced-motion without starting looping timelines', () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(<SceneHarness period="night" />);
    expect(setMock).toHaveBeenCalledWith('[data-celestial]', { clearProps: 'transform,opacity' });
    expect(setMock).toHaveBeenCalledWith('[data-star]', { opacity: 0.9 });
    expect(fromToMock).not.toHaveBeenCalled();
  });
});
