/* @vitest-environment jsdom */
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App, { deriveRoadmapSceneState } from './App';
import { LeadSubmissionError, submitLead } from './leadApi';

vi.mock('./leadApi', async () => {
  const actual = await vi.importActual<typeof import('./leadApi')>('./leadApi');
  return { ...actual, submitLead: vi.fn() };
});

const mockedSubmitLead = vi.mocked(submitLead);

describe('landing request flow', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    mockedSubmitLead.mockReset();
    vi.spyOn(HTMLInputElement.prototype, 'focus');
    flushSync(() => root.render(<App />));
  });

  afterEach(() => {
    flushSync(() => root.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  function input(id: string, value: string) {
    const element = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
    if (!element) throw new Error(`Missing #${id}`);
    flushSync(() => {
      const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
      valueSetter?.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return element;
  }

  function submit() {
    const form = container.querySelector('form');
    if (!form) throw new Error('Missing form');
    flushSync(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  }

  it('blocks an empty request with an actionable alert', () => {
    submit();
    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Napište prosím');
    expect(container.querySelector('#request')).not.toBeNull();
  });

  it('opens the public contact panel and returns focus after Escape', () => {
    const trigger = container.querySelector<HTMLButtonElement>('.contact-trigger');
    const panel = container.querySelector<HTMLElement>('#public-contact-panel');
    if (!trigger || !panel) throw new Error('Missing contact menu');

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector<HTMLAnchorElement>('.brand')?.getAttribute('href')).toBe('./');
    expect(panel.hidden).toBe(true);
    flushSync(() => trigger.click());
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('a[href="tel:+420725746767"]')).not.toBeNull();
    expect(panel.querySelector('a[href="mailto:l.hefner@mediamaker.cz"]')).not.toBeNull();
    expect(panel.querySelector('a[href="https://bucifalek.cz"]')).not.toBeNull();

    const footer = container.querySelector('footer');
    expect(footer?.querySelector('a[href="https://github.com/LucasHefi/JolandAI"]')?.textContent).toBe('GitHub');
    expect(footer?.querySelector('a[href="https://www.linkedin.com/in/lukas-hefner"]')?.textContent).toBe('LinkedIn');
    expect(footer?.querySelector('a[href="./ochrana-osobnich-udaju/"]')?.textContent).toBe('Ochrana údajů');

    flushSync(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('opens the contact step and deterministically focuses email for a valid request', () => {
    input('request', 'Automatizace poptávek');
    submit();
    expect(container.querySelector('#email')).not.toBeNull();
    expect(container.querySelector('label[for="email"]')?.textContent).toContain('napsat');
    expect(HTMLInputElement.prototype.focus).toHaveBeenCalled();
  });

  it('shows the exact privacy-notice acknowledgement and sends the allowlisted fields with the honeypot', async () => {
    mockedSubmitLead.mockResolvedValueOnce({ status: 'sent' });
    input('request', 'Automatizace poptávek');
    submit();
    input('email', 'a@b.cz');
    input('phone', '+420 123 456 789');
    input('details', 'Důležitý kontext');
    input('website', 'bot.example.test');
    const checkbox = container.querySelector<HTMLInputElement>('#privacy-notice-acknowledged');
    if (!checkbox) throw new Error('Missing privacy acknowledgement');
    expect(checkbox.required).toBe(true);
    expect(checkbox.parentElement?.textContent?.trim()).toBe('Seznámil/a jsem se s informacemi o zpracování osobních údajů.');
    expect(container.querySelector('label[for="privacy-notice-acknowledged"]')).toBe(checkbox.parentElement);
    expect(container.querySelector('a[href="./ochrana-osobnich-udaju/"]')?.textContent).toBe('Přečíst informace o zpracování osobních údajů');
    expect(container.querySelector('.privacy-notice-help')?.textContent?.trim()).toBe('Přečíst informace o zpracování osobních údajů.');
    expect(container.querySelector<HTMLInputElement>('#website')?.tabIndex).toBe(-1);
    expect(container.querySelector('.honeypot')?.getAttribute('aria-hidden')).toBe('true');
    flushSync(() => checkbox.click());
    submit();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(mockedSubmitLead).toHaveBeenCalledWith({
      request: 'Automatizace poptávek',
      email: 'a@b.cz',
      phone: '+420 123 456 789',
      details: 'Důležitý kontext',
      website: 'bot.example.test',
      privacy_notice_acknowledged: true,
    });
  });

  it('mirrors backend field limits in native controls', () => {
    const requestField = container.querySelector<HTMLTextAreaElement>('#request');
    expect(requestField?.maxLength).toBe(5000);
    input('request', 'Automatizace');
    submit();
    expect(container.querySelector<HTMLInputElement>('#email')?.maxLength).toBe(254);
    expect(container.querySelector<HTMLInputElement>('#phone')?.maxLength).toBe(50);
    expect(container.querySelector<HTMLTextAreaElement>('#details')?.maxLength).toBe(5000);
  });

  it('renders the interactive seven-stage AI narrative with current and future markers', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    expect(timeline?.querySelector('h2')?.textContent).toContain('Od asistence k Dark Factory');
    expect(timeline?.querySelectorAll('ol > li')).toHaveLength(7);
    expect([...timeline!.querySelectorAll('ol > li h3')].map((heading) => heading.textContent)).toEqual(['Asistence v prohlížeči', 'AI v IDE', 'Agenti v terminálu', 'Nasazení do kódu', 'Human in the loop', 'Řízená autonomie', 'Dark Factory']);
    expect(timeline?.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Human in the loop');
    expect(timeline?.textContent).toContain('DNES / SOUČASNÁ ÚROVEŇ');
    expect(timeline?.textContent).toContain('BUDOUCÍ SMĚR');
    expect(timeline?.textContent).toContain('limity, auditem, monitoringem a eskalací');
    expect(timeline?.querySelector('.timeline-story-readout')?.textContent).toContain('AKTUÁLNÍ KAPITOLA');
    expect(timeline?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(timeline?.querySelector('.timeline-progress-rail .timeline-progress')).not.toBeNull();
    expect(timeline?.querySelector('.timeline-spotlight')).not.toBeNull();
  });

  it('presents Jolanda as a practical showcase across the main work areas', () => {
    const showcase = container.querySelector<HTMLElement>('.capability-showcase');
    if (!showcase) throw new Error('Missing capability showcase');

    expect(showcase.classList.contains('capability-scroll-story')).toBe(true);
    expect(showcase.querySelector('h2')?.textContent).toContain('Celý pracovní tok');
    expect(showcase.querySelectorAll('.capability-card')).toHaveLength(8);
    expect(showcase.querySelectorAll('.capability-story-card.is-active')).toHaveLength(1);
    expect(showcase.querySelectorAll('.capability-graph-node')).toHaveLength(4);
    expect(showcase.textContent).toContain('Z videa celý obsahový balíček');
    expect(showcase.textContent).toContain('STT / TTS');
    expect(showcase.textContent).toContain('Z dokumentů vyhledatelná znalost');
    expect(showcase.textContent).toContain('Z nápadu funkční software');
    expect(showcase.textContent).toContain('Z otázky rozhodovací podklad');
    expect(showcase.textContent).toContain('KONTROLA');
    expect(showcase.querySelector('.capability-link')?.getAttribute('href')).toBe('#request');
  });

  it('keeps the lightweight triangle particle field decorative and stage-aligned', () => {
    const mesh = container.querySelector<SVGSVGElement>('.timeline-network');
    if (!mesh) throw new Error('Missing timeline mesh');

    expect(mesh.getAttribute('aria-hidden')).toBe('true');
    expect(mesh.getAttribute('focusable')).toBe('false');
    expect(mesh.getAttribute('data-active-stage')).toBe('4');
    expect(mesh.querySelector('.triangle-particles')).not.toBeNull();
    expect(mesh.querySelectorAll('.triangle-particle')).toHaveLength(16);
  });

  it('selects the stage nearest the viewport centre from all rendered rectangles on scroll', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    const stages = [...container.querySelectorAll<HTMLLIElement>('.timeline-stage')];
    if (!timeline || stages.length !== 7) throw new Error('Missing roadmap stages');

    const originalInnerHeight = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    const rectangle = (top: number): DOMRect => ({
      top, left: 0, width: 300, height: 100, right: 300, bottom: top + 100,
      x: 0, y: top, toJSON: () => ({}),
    } as DOMRect);
    const stageRects = [40, 140, 240, 250, 410, 580, 700].map(rectangle);
    stages.forEach((stage, index) => vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(stageRects[index]));

    const frameCallbacks: FrameRequestCallback[] = [];
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });

    window.dispatchEvent(new Event('scroll'));
    expect(requestFrame).toHaveBeenCalledTimes(1);
    flushSync(() => frameCallbacks.shift()?.(performance.now()));
    expect(timeline.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Human in the loop');
    expect(timeline.style.getPropertyValue('--story-stage')).toBe('4');
    expect(timeline.querySelectorAll('li[aria-current="step"]')).toHaveLength(1);

    stages[3].getBoundingClientRect = vi.fn(() => rectangle(330));
    stages[4].getBoundingClientRect = vi.fn(() => rectangle(500));
    window.dispatchEvent(new Event('scroll'));
    expect(requestFrame).toHaveBeenCalledTimes(2);
    flushSync(() => frameCallbacks.shift()?.(performance.now()));
    expect(timeline.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Nasazení do kódu');
    expect(timeline.style.getPropertyValue('--story-stage')).toBe('3');
    expect(timeline.querySelectorAll('li[aria-current="step"]')).toHaveLength(1);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
  });

  it('completes the roadmap monotonically at the actual document maximum without opening another frame stream', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    const stages = [...container.querySelectorAll<HTMLLIElement>('.timeline-stage')];
    if (!timeline || stages.length !== 7) throw new Error('Missing roadmap stages');

    const originalInnerHeight = window.innerHeight;
    const originalScrollY = window.scrollY;
    const originalScrollHeight = document.documentElement.scrollHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 1200 });
    vi.spyOn(timeline, 'getBoundingClientRect').mockReturnValue({
      top: 120, left: 0, width: 900, height: 1500, right: 900, bottom: 1620,
      x: 0, y: 120, toJSON: () => ({}),
    } as DOMRect);
    stages.forEach((stage, index) => vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      top: 80 + index * 180, left: 0, width: 420, height: 120, right: 420, bottom: 200 + index * 180,
      x: 0, y: 80 + index * 180, toJSON: () => ({}),
    } as DOMRect));

    const frameCallbacks: FrameRequestCallback[] = [];
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    const progress = () => Number.parseFloat(timeline.style.getPropertyValue('--timeline-progress'));
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const flushScroll = (scrollY: number) => {
      window.scrollY = scrollY;
      window.dispatchEvent(new Event('scroll'));
      expect(frameCallbacks).toHaveLength(1);
      flushSync(() => frameCallbacks.shift()?.(performance.now()));
      return progress();
    };

    const penultimate = flushScroll(maxScroll - 400);
    const nearTerminal = flushScroll(maxScroll - 200);
    const terminal = flushScroll(maxScroll);

    expect(penultimate).toBeLessThanOrEqual(nearTerminal);
    expect(nearTerminal).toBeLessThan(terminal);
    expect(terminal).toBe(100);
    expect(timeline.querySelectorAll('li[aria-current="step"]')).toHaveLength(1);
    expect(timeline.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Dark Factory');
    expect(timeline.querySelector('.timeline-active-count')?.textContent).toContain('07 / 07');
    expect(timeline.querySelector('.timeline-network')?.getAttribute('data-active-stage')).toBe('6');
    expect(requestFrame).toHaveBeenCalledTimes(3);

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: originalScrollY, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: originalScrollHeight });
  });

  it('keeps nearest-stage selection when the document has no reachable scroll', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    const stages = [...container.querySelectorAll<HTMLLIElement>('.timeline-stage')];
    if (!timeline || stages.length !== 7) throw new Error('Missing roadmap stages');

    const originalInnerHeight = window.innerHeight;
    const originalScrollY = window.scrollY;
    const originalScrollHeight = document.documentElement.scrollHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 800 });
    stages.forEach((stage, index) => vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      top: index === 3 ? 350 : 20 + index * 100, left: 0, width: 420, height: 100,
      right: 420, bottom: index === 3 ? 450 : 120 + index * 100,
      x: 0, y: index === 3 ? 350 : 20 + index * 100, toJSON: () => ({}),
    } as DOMRect));
    vi.spyOn(timeline, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, width: 900, height: 1500, right: 900, bottom: 1500,
      x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);

    const frameCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    window.dispatchEvent(new Event('scroll'));
    flushSync(() => frameCallbacks.shift()?.(performance.now()));

    expect(timeline.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Nasazení do kódu');
    expect(timeline.querySelector('li[aria-current="step"] h3')?.textContent).not.toBe('Dark Factory');

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: originalScrollY, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: originalScrollHeight });
  });

  it('anchors the rail and endpoint to the same selected milestone geometry', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    const stages = [...container.querySelectorAll<HTMLLIElement>('.timeline-stage')];
    const numbers = [...container.querySelectorAll<HTMLElement>('.timeline-number')];
    if (!timeline || stages.length !== 7 || numbers.length !== 7) throw new Error('Missing roadmap geometry');

    const originalInnerHeight = window.innerHeight;
    const originalScrollY = window.scrollY;
    const originalScrollHeight = document.documentElement.scrollHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2_000 });
    vi.spyOn(timeline, 'getBoundingClientRect').mockReturnValue({
      top: 100, left: 0, width: 900, height: 1_100, right: 900, bottom: 1_200,
      x: 0, y: 100, toJSON: () => ({}),
    } as DOMRect);
    stages.forEach((stage, index) => vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      top: 40 + index * 100, left: 0, width: 420, height: 100, right: 420,
      bottom: 140 + index * 100, x: 0, y: 40 + index * 100, toJSON: () => ({}),
    } as DOMRect));
    [150, 300, 450, 600, 750, 900, 1_050].forEach((center, index) => {
      vi.spyOn(numbers[index], 'getBoundingClientRect').mockReturnValue({
        top: center - 8, left: 0, width: 18, height: 16, right: 18, bottom: center + 8,
        x: 0, y: center - 8, toJSON: () => ({}),
      } as DOMRect);
    });

    const frameCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    window.scrollY = 300;
    window.dispatchEvent(new Event('scroll'));
    expect(frameCallbacks).toHaveLength(1);
    flushSync(() => frameCallbacks.shift()?.(performance.now()));

    expect(timeline.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Nasazení do kódu');
    expect(timeline.style.getPropertyValue('--timeline-rail-top')).toBe('50px');
    expect(timeline.style.getPropertyValue('--timeline-rail-height')).toBe('900px');
    expect(timeline.style.getPropertyValue('--timeline-progress')).toBe('50%');
    expect(timeline.style.getPropertyValue('--timeline-progress-px')).toBe('450px');

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: originalScrollY, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: originalScrollHeight });
  });

  it.each([0, 1, 2, 3, 4, 5, 6])('derives the active endpoint from milestone %s geometry', (index) => {
    const stageCenters = [100, 250, 400, 550, 700, 850, 1_000];
    const milestoneCenters = [80, 230, 380, 530, 680, 830, 980];
    const state = deriveRoadmapSceneState(stageCenters, milestoneCenters, stageCenters[index], 0, 1_000, 0);

    expect(state.activeStage).toBe(index);
    expect(state.progress).toBeCloseTo(index / 6);
  });

  it('promotes every remaining milestone in order across the terminal tail', () => {
    const stageCenters = [100, 200, 300, 400, 500, 600, 700];
    const milestoneCenters = [80, 180, 280, 380, 480, 580, 680];
    const maxScroll = 1_000;
    const terminalTail = 600;
    const tailSamples = [0, 399, 400, 500, 600, 700, 800, 900, 999, 1_000];
    const downStages = tailSamples.map((scrollPosition) => deriveRoadmapSceneState(
      stageCenters,
      milestoneCenters,
      400,
      scrollPosition,
      maxScroll,
      terminalTail,
    ).activeStage);

    expect(downStages).toEqual([3, 3, 3, 3, 3, 3, 4, 5, 6, 6]);
    expect(downStages).toEqual([...downStages].sort((a, b) => a - b));
    expect(new Set(downStages.slice(2))).toEqual(new Set([3, 4, 5, 6]));

    const shortMaxScroll = 120;
    const shortTail = 30;
    expect(deriveRoadmapSceneState(stageCenters, milestoneCenters, 400, shortMaxScroll, shortMaxScroll, shortTail).activeStage)
      .toBe(6);
    expect(deriveRoadmapSceneState(stageCenters, milestoneCenters, 300, 0, 0, 0).activeStage).toBe(2);
  });

  it('keeps the sixth stage reachable when the roadmap has a scroll runway', () => {
    const documentCenters = [868, 1_094, 1_321, 1_548, 1_774, 2_001, 2_227];
    const maxScroll = 1_778;
    const viewportCenter = 497.5;
    const terminalTail = 746;
    const scrollSamples = [1_000, 1_100, 1_200, 1_300, 1_400, 1_500, 1_600, 1_700];
    const activeStages = scrollSamples.map((scrollPosition) => deriveRoadmapSceneState(
      documentCenters.map((center) => center - scrollPosition),
      documentCenters.map((center) => center - scrollPosition),
      viewportCenter,
      scrollPosition,
      maxScroll,
      terminalTail,
    ).activeStage);

    expect(activeStages).toEqual([3, 3, 4, 4, 5, 5, 5, 6]);
    expect(activeStages).toContain(5);
    expect(activeStages).toEqual([...activeStages].sort((a, b) => a - b));
  });

  it('keeps terminal progress monotonic for short positive scroll and safe at maxScroll zero', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    const stages = [...container.querySelectorAll<HTMLLIElement>('.timeline-stage')];
    if (!timeline || stages.length !== 7) throw new Error('Missing roadmap stages');

    const originalInnerHeight = window.innerHeight;
    const originalScrollY = window.scrollY;
    const originalScrollHeight = document.documentElement.scrollHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 1_129 });
    vi.spyOn(timeline, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, width: 900, height: 1_500, right: 900, bottom: 1_500,
      x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    stages.forEach((stage, index) => vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      top: 40 + index * 180, left: 0, width: 420, height: 120, right: 420,
      bottom: 160 + index * 180, x: 0, y: 40 + index * 180, toJSON: () => ({}),
    } as DOMRect));

    const frameCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    const readProgress = () => Number.parseFloat(timeline.style.getPropertyValue('--timeline-progress'));
    const flushScroll = (scrollY: number) => {
      window.scrollY = scrollY;
      window.dispatchEvent(new Event('scroll'));
      flushSync(() => frameCallbacks.shift()?.(performance.now()));
      return readProgress();
    };

    const shortStart = flushScroll(0);
    const promotedBeforeMaximum = flushScroll(250);
    const shortEnd = flushScroll(329);
    expect(promotedBeforeMaximum).toBeGreaterThanOrEqual(shortStart);
    expect(promotedBeforeMaximum).toBeLessThan(100);
    expect(shortEnd).toBeGreaterThanOrEqual(promotedBeforeMaximum);
    expect(shortEnd).toBe(100);
    expect(timeline.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Dark Factory');

    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 800 });
    const zeroScrollProgress = flushScroll(0);
    expect(Number.isFinite(zeroScrollProgress)).toBe(true);

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: originalScrollY, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: originalScrollHeight });
  });

  it('renders the roadmap with a quiet ambient field behind the content', () => {
    const scene = container.querySelector<HTMLElement>('.roadmap-scene');
    if (!scene) throw new Error('Missing immersive roadmap scene');

    expect(scene.querySelector('.roadmap-foreground')).not.toBeNull();
    expect(scene.querySelector('.roadmap-ambient')).not.toBeNull();
    expect(scene.querySelector('.triangle-particle')).not.toBeNull();
    expect(container.querySelector('.ambient-backdrop')).not.toBeNull();
  });

  it('keeps product level, future direction and viewport activity distinct', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    if (!timeline) throw new Error('Missing timeline');

    expect(timeline.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(timeline.querySelector('.timeline-current-level')?.textContent).toContain('DNES / SOUČASNÁ ÚROVEŇ');
    expect(timeline.querySelector('.timeline-current-level')?.textContent).toContain('Human in the loop');
    expect(timeline.querySelector('.timeline-current-level')?.textContent).not.toContain('Human-governed');
    expect(timeline.querySelectorAll('.timeline-future-direction')).toHaveLength(2);
    expect(timeline.querySelectorAll('.timeline-stage-meta')).toHaveLength(7);
    expect(timeline.querySelectorAll('.timeline-stage-meta .timeline-marker')).toHaveLength(7);
    expect(timeline.querySelectorAll('.timeline-viewport-label')).toHaveLength(1);
    expect(timeline.querySelector('.timeline-viewport-label')?.textContent).toBe('2026');
    expect(timeline.textContent).not.toContain('VIEWPORT ACTIVE');
    const activeStage = timeline.querySelector('.timeline-stage.is-active');
    const activeLabel = activeStage?.querySelector('.timeline-viewport-label');
    const activeMarker = activeStage?.querySelector('.timeline-marker');
    expect(activeLabel).not.toBeNull();
    expect(activeLabel?.parentElement).toBe(activeMarker?.parentElement);
    expect(activeLabel).not.toBe(activeMarker);
  });

  it('updates decorative pointer variables once and resets them on leave', () => {
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: query === '(hover: hover) and (pointer: fine)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    flushSync(() => {
      root.unmount();
      root = createRoot(container);
      root.render(<App />);
    });
    const timeline = container.querySelector<HTMLElement>('.timeline');
    if (!timeline) throw new Error('Missing timeline');
    const frameCallbacks: FrameRequestCallback[] = [];
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    vi.spyOn(timeline, 'getBoundingClientRect').mockReturnValue({
      top: 100, left: 20, width: 800, height: 1200, right: 820, bottom: 1300,
      x: 20, y: 100, toJSON: () => ({}),
    });

    timeline.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 620, clientY: 700 }));
    timeline.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 720, clientY: 800 }));
    expect(requestFrame).toHaveBeenCalledTimes(1);
    frameCallbacks.shift()?.(performance.now());
    expect(timeline.style.getPropertyValue('--pointer-x')).toBe('0.875');
    expect(timeline.style.getPropertyValue('--pointer-y')).toBe('0.583');
    const nearbyParticle = timeline.querySelector<SVGPolygonElement>('.triangle-particle:nth-child(16)');
    expect(nearbyParticle?.style.getPropertyValue('--particle-focus')).not.toBe('0');
    expect(nearbyParticle?.style.getPropertyValue('--particle-dx')).not.toBe('0px');

    timeline.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }));
    expect(requestFrame).toHaveBeenCalledTimes(2);
    frameCallbacks.shift()?.(performance.now());
    expect(timeline.style.getPropertyValue('--pointer-x')).toBe('0.500');
    expect(timeline.style.getPropertyValue('--pointer-y')).toBe('0.500');
    expect(nearbyParticle?.style.getPropertyValue('--particle-focus')).toBe('0');
    expect(nearbyParticle?.style.getPropertyValue('--particle-dx')).toBe('0px');

    timeline.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 1000, clientY: -50 }));
    expect(requestFrame).toHaveBeenCalledTimes(3);
    frameCallbacks.shift()?.(performance.now());
    expect(timeline.style.getPropertyValue('--pointer-x')).toBe('1.000');
    expect(timeline.style.getPropertyValue('--pointer-y')).toBe('0.000');
    expect(matchMedia).toHaveBeenCalled();
  });

  it('blocks contact submission when email or privacy information acknowledgement is missing', () => {
    input('request', 'Automatizace');
    submit();
    input('email', 'a@b.cz');
    submit();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('informacemi o zpracování osobních údajů');
    expect(container.querySelector('[role="alert"]')?.textContent).not.toContain('souhlas');
    expect(mockedSubmitLead).not.toHaveBeenCalled();
  });

  it('blocks a non-empty invalid email before calling submitLead', () => {
    input('request', 'Automatizace');
    submit();
    input('email', 'not-an-email');
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!checkbox) throw new Error('Missing privacy acknowledgement');
    flushSync(() => checkbox.click());
    submit();
    expect(mockedSubmitLead).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('platný e-mail');
  });

  it.each([
    ['network failure', new LeadSubmissionError('unavailable')],
    ['malformed response', new LeadSubmissionError('malformed')],
  ])('preserves input and reports honest state after %s', async (_name, failure) => {
    mockedSubmitLead.mockRejectedValueOnce(failure);
    input('request', 'Důležitý požadavek');
    submit();
    input('email', 'a@b.cz');
    flushSync(() => {
      const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (!checkbox) throw new Error('Missing privacy acknowledgement');
      checkbox.click();
    });
    submit();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(container.querySelector('#request')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('#email')?.value).toBe('a@b.cz');
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/nepodařilo potvrdit|nelze potvrdit/);
    expect(container.textContent).not.toContain('Děkujeme za důvěru.');
  });

  it.each([
    ['rate_limited', 'deset minut'],
    ['invalid_request', 'příliš dlouhý nebo neplatný'],
    ['timeout', 'neodpověděl včas'],
    ['malformed', 'neplatnou odpověď'],
  ] as const)('shows an actionable message for %s', async (code, expectedMessage) => {
    mockedSubmitLead.mockRejectedValueOnce(new LeadSubmissionError(code));
    input('request', 'Důležitý požadavek');
    submit();
    input('email', 'a@b.cz');
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!checkbox) throw new Error('Missing privacy acknowledgement');
    flushSync(() => checkbox.click());
    submit();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(expectedMessage);
    expect(container.querySelector<HTMLInputElement>('#email')?.value).toBe('a@b.cz');
  });
});
