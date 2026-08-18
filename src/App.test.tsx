/* @vitest-environment jsdom */
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { submitLead } from './leadApi';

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
    expect(panel.hidden).toBe(true);
    flushSync(() => trigger.click());
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('a[href="tel:+420725746767"]')).not.toBeNull();
    expect(panel.querySelector('a[href="mailto:l.hefner@mediamaker.cz"]')).not.toBeNull();
    expect(panel.querySelector('a[href="https://bucifalek.cz"]')).not.toBeNull();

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

  it('renders the interactive seven-stage AI narrative with current and future markers', () => {
    const timeline = container.querySelector<HTMLElement>('.timeline');
    expect(timeline?.querySelector('h2')?.textContent).toContain('Od asistence k řízené autonomii');
    expect(timeline?.querySelectorAll('ol > li')).toHaveLength(7);
    expect([...timeline!.querySelectorAll('ol > li h3')].map((heading) => heading.textContent)).toEqual(['ChatGPT v prohlížeči', 'Nástroje v IDE', 'CLI agenti', 'Ovládání přes mobil', 'Orchestrace pod dohledem', 'Řízená autonomie', 'Směr: dark factory / Plná autonomie']);
    expect(timeline?.querySelector('li[aria-current="step"] h3')?.textContent).toBe('Ovládání přes mobil');
    expect(timeline?.textContent).toContain('DNES / SOUČASNÁ ÚROVEŇ');
    expect(timeline?.textContent).toContain('BUDOUCÍ SMĚR');
    expect(timeline?.textContent).toContain('oprávněními, auditem a eskalací');
    expect(timeline?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(timeline?.querySelector('.timeline-progress-rail .timeline-progress')).not.toBeNull();
    expect(timeline?.querySelector('.timeline-spotlight')).not.toBeNull();
  });

  it('keeps the polygonal agent mesh decorative and stage-aligned', () => {
    const mesh = container.querySelector<SVGSVGElement>('.timeline-network');
    if (!mesh) throw new Error('Missing timeline mesh');

    expect(mesh.getAttribute('aria-hidden')).toBe('true');
    expect(mesh.getAttribute('focusable')).toBe('false');
    expect(mesh.getAttribute('data-active-stage')).toBe('3');
    expect(mesh.querySelector('.mesh-cells')).not.toBeNull();
    expect(mesh.querySelectorAll('.mesh-cell')).toHaveLength(8);
    expect(mesh.querySelectorAll('.mesh-signal')).toHaveLength(3);
    expect(mesh.querySelectorAll('.mesh-node')).toHaveLength(7);
    expect(mesh.querySelector('.mesh-node[data-active="true"]')?.getAttribute('data-stage')).toBe('3');
    expect(mesh.querySelector('.mesh-node[data-stage="3"]')).not.toBeNull();
  });

  it('blocks contact submission when email or consent is missing', () => {
    input('request', 'Automatizace');
    submit();
    input('email', 'a@b.cz');
    submit();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('souhlas');
    expect(mockedSubmitLead).not.toHaveBeenCalled();
  });

  it('blocks a non-empty invalid email before calling submitLead', () => {
    input('request', 'Automatizace');
    submit();
    input('email', 'not-an-email');
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!checkbox) throw new Error('Missing consent');
    flushSync(() => checkbox.click());
    submit();
    expect(mockedSubmitLead).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('platný e-mail');
  });

  it.each([
    ['network failure', new Error('unavailable')],
    ['malformed response', new Error('malformed')],
  ])('preserves input and reports honest state after %s', async (_name, failure) => {
    mockedSubmitLead.mockRejectedValueOnce(failure);
    input('request', 'Důležitý požadavek');
    submit();
    input('email', 'a@b.cz');
    flushSync(() => {
      const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (!checkbox) throw new Error('Missing consent');
      checkbox.click();
    });
    submit();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(container.querySelector('#request')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('#email')?.value).toBe('a@b.cz');
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('nepodařilo potvrdit');
    expect(container.textContent).not.toContain('Děkujeme za důvěru.');
  });
});
