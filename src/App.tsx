import { FormEvent, useEffect, useRef, useState } from 'react';
import { LeadPayload, LeadSubmissionError, submitLead } from './leadApi';

type Step = 'idle' | 'details' | 'submitting' | 'sent' | 'unavailable' | 'error';

type NarrativeStage = {
  title: string;
  marker?: string;
  description: string;
  tone: 'current' | 'future' | 'technology';
};

const narrativeStages: NarrativeStage[] = [
  { title: 'ChatGPT v prohlížeči', description: 'AI pomáhá s textem, otázkami a prvními nápady přímo v prohlížeči.', tone: 'technology' },
  { title: 'Nástroje v IDE', description: 'VS Code a pluginy přinášejí AI blíž ke kódu, souborům a každodenní práci.', tone: 'technology' },
  { title: 'CLI agenti', description: 'Agenti v příkazové řádce umí plánovat kroky a pracovat s nástroji v jasně daném kontextu.', tone: 'technology' },
  { title: 'Ovládání přes mobil', marker: 'DNES / SOUČASNÁ ÚROVEŇ', description: 'Lidé agenty sledují, řídí a schvalují jejich kroky — i když nejsou u počítače.', tone: 'current' },
  { title: 'Orchestrace pod dohledem', description: 'Více agentů spolupracuje v rolích; člověk nastavuje hranice a potvrzuje důležité výjimky.', tone: 'current' },
  { title: 'Řízená autonomie', marker: 'BUDOUCÍ SMĚR', description: 'Ohraničené smyčky běží na pozadí s oprávněními, auditem a eskalací k člověku.', tone: 'future' },
  { title: 'Směr: dark factory / Plná autonomie', marker: 'BUDOUCÍ SMĚR', description: 'Vzdálený směr pro bezpečně řízené systémy; nejde o tvrzení, že je dnes JolandAI v produkci.', tone: 'future' },
];

const meshNodePositions = [
  { x: 66, y: 38 },
  { x: 288, y: 120 },
  { x: 108, y: 198 },
  { x: 324, y: 280 },
  { x: 164, y: 358 },
  { x: 290, y: 438 },
  { x: 220, y: 520 },
] as const;

const meshParticlePositions = [
  { x: 30, y: 62, r: 1.4 },
  { x: 94, y: 52, r: 1.1 },
  { x: 174, y: 76, r: 1.7 },
  { x: 266, y: 62, r: 1.2 },
  { x: 366, y: 74, r: 1.5 },
  { x: 52, y: 142, r: 1.1 },
  { x: 154, y: 164, r: 1.5 },
  { x: 246, y: 176, r: 1.2 },
  { x: 344, y: 154, r: 1.8 },
  { x: 42, y: 242, r: 1.6 },
  { x: 176, y: 250, r: 1.1 },
  { x: 286, y: 238, r: 1.4 },
  { x: 378, y: 264, r: 1.1 },
  { x: 58, y: 330, r: 1.3 },
  { x: 236, y: 326, r: 1.7 },
  { x: 352, y: 346, r: 1.2 },
  { x: 40, y: 420, r: 1.1 },
  { x: 126, y: 402, r: 1.6 },
  { x: 222, y: 414, r: 1.2 },
  { x: 344, y: 432, r: 1.5 },
  { x: 84, y: 492, r: 1.3 },
  { x: 188, y: 478, r: 1.1 },
  { x: 306, y: 500, r: 1.6 },
] as const;

const meshCellPolygons = [
  '18,24 66,38 150,18 128,96 52,88',
  '150,18 238,42 288,120 180,134 128,96',
  '238,42 406,24 350,104 288,120',
  '52,88 128,96 108,198 20,176',
  '128,96 180,134 108,198 216,228 258,150',
  '288,120 350,104 392,194 324,280 216,228',
  '20,176 108,198 96,300 8,270',
  '108,198 216,228 164,358 96,300',
] as const;

const meshSignalPaths = [
  'M66 38C142 66 222 92 288 120',
  'M108 198C174 232 258 248 324 280',
  'M164 358C214 382 268 414 290 438',
] as const;

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

type RoadmapSceneState = {
  activeStage: number;
  progress: number;
};

function isFiniteCenter(center: number | null): center is number {
  return center !== null && Number.isFinite(center);
}

export function deriveRoadmapSceneState(
  stageCenters: readonly (number | null)[],
  milestoneCenters: readonly (number | null)[],
  viewportCenter: number,
  scrollPosition: number,
  maxScroll: number,
  terminalPromotionTail: number,
): RoadmapSceneState {
  let activeStage = -1;
  let closestDistance = Number.POSITIVE_INFINITY;
  stageCenters.forEach((center, index) => {
    if (center === null || !Number.isFinite(center)) return;
    const distance = Math.abs(center - viewportCenter);
    if (distance < closestDistance) {
      closestDistance = distance;
      activeStage = index;
    }
  });

  const terminalStage = stageCenters.length - 1;
  const boundedTail = Math.max(0, Math.min(terminalPromotionTail, maxScroll));
  const promotionStart = Math.max(0, maxScroll - boundedTail);
  if (activeStage >= 0 && terminalStage >= 0 && maxScroll > 0 && boundedTail > 0
    && scrollPosition >= promotionStart
    && stageCenters[terminalStage] !== null && Number.isFinite(stageCenters[terminalStage])) {
    const terminalFraction = Math.max(0, Math.min(1, (scrollPosition - promotionStart) / boundedTail));
    const promotedIndex = Math.min(terminalStage, Math.floor(terminalFraction * (terminalStage + 1)));
    activeStage = Math.max(activeStage, promotedIndex);
  }
  if (activeStage < 0) return { activeStage: -1, progress: 0 };

  const firstMilestone = milestoneCenters.find(isFiniteCenter);
  const lastMilestone = [...milestoneCenters].reverse().find(isFiniteCenter);
  const selectedMilestone = milestoneCenters[activeStage];
  const milestoneRange = firstMilestone !== undefined && lastMilestone !== undefined
    ? lastMilestone - firstMilestone
    : 0;
  const progress = selectedMilestone !== null && selectedMilestone !== undefined && Number.isFinite(selectedMilestone)
    && milestoneRange > 0
    ? (selectedMilestone - (firstMilestone ?? selectedMilestone)) / milestoneRange
    : activeStage / Math.max(stageCenters.length - 1, 1);

  return { activeStage, progress: Math.max(0, Math.min(1, progress)) };
}

export default function App() {
  const [step, setStep] = useState<Step>('idle');
  const [request, setRequest] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [details, setDetails] = useState('');
  const [website, setWebsite] = useState('');
  const [privacyNoticeAcknowledged, setPrivacyNoticeAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const contactTriggerRef = useRef<HTMLButtonElement>(null);
  const contactPanelRef = useRef<HTMLElement>(null);
  const contactWasOpenRef = useRef(false);
  const stageRefs = useRef<(HTMLLIElement | null)[]>([]);
  const milestoneRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const timelineRef = useRef<HTMLElement>(null);
  const networkRef = useRef<SVGSVGElement>(null);
  const particleRefs = useRef<(SVGCircleElement | null)[]>([]);
  const pageShellRef = useRef<HTMLElement>(null);
  const [activeStage, setActiveStage] = useState(3);

  useEffect(() => {
    const pageShell = pageShellRef.current;
    if (!pageShell || typeof window.matchMedia !== 'function') return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (reducedMotion.matches || !fineHover.matches) return;

    let frame: number | undefined;
    let pointerX = 0.5;
    let pointerY = 0.28;
    let pointerActive = false;
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    const paint = () => {
      pageShell.style.setProperty('--page-pointer-x', pointerX.toFixed(3));
      pageShell.style.setProperty('--page-pointer-y', pointerY.toFixed(3));
      pageShell.style.setProperty('--page-pointer-active', pointerActive ? '1' : '0');
    };
    const schedulePaint = () => {
      if (frame !== undefined || typeof window.requestAnimationFrame === 'undefined') {
        if (typeof window.requestAnimationFrame === 'undefined') paint();
        return;
      }
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        paint();
      });
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      if (event.target instanceof Element && event.target.closest('.timeline')) return;
      const bounds = pageShell.getBoundingClientRect();
      pointerX = clamp((event.clientX - bounds.left) / Math.max(bounds.width, 1));
      pointerY = clamp((event.clientY - bounds.top) / Math.max(bounds.height, 1));
      pointerActive = true;
      schedulePaint();
    };
    const onPointerLeave = (event: PointerEvent) => {
      if (event.target !== pageShell) return;
      pointerX = 0.5;
      pointerY = 0.28;
      pointerActive = false;
      schedulePaint();
    };

    pageShell.addEventListener('pointermove', onPointerMove, { passive: true });
    pageShell.addEventListener('pointerleave', onPointerLeave, { passive: true });
    paint();
    return () => {
      pageShell.removeEventListener('pointermove', onPointerMove);
      pageShell.removeEventListener('pointerleave', onPointerLeave);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (step === 'details') emailInputRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (contactOpen) {
      contactWasOpenRef.current = true;
      contactPanelRef.current?.querySelector<HTMLElement>('a')?.focus();
    } else if (contactWasOpenRef.current) {
      contactWasOpenRef.current = false;
      contactTriggerRef.current?.focus();
    }
  }, [contactOpen]);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline) return;
    const network = networkRef.current;
    const stageWrap = timeline.querySelector<HTMLElement>('.timeline-stage-wrap');
    const motionQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    const updateScene = () => {
      const bounds = timeline.getBoundingClientRect();
      const stageWrapBounds = stageWrap?.getBoundingClientRect();
      const railBounds = stageWrapBounds && stageWrapBounds.width > 0 && stageWrapBounds.height > 0
        ? stageWrapBounds
        : bounds;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const scrollPosition = Math.max(0, Math.min(maxScroll, window.scrollY));
      const terminalPromotionTail = maxScroll > 0
        ? Math.min(Math.max(window.innerHeight * 0.75, 1), maxScroll * 0.75)
        : 0;

      const stageCenters: (number | null)[] = [];
      const milestoneCenters: (number | null)[] = [];
      stageRefs.current.forEach((stage, index) => {
        if (!stage) {
          stageCenters[index] = null;
          milestoneCenters[index] = null;
          return;
        }
        const stageBounds = stage.getBoundingClientRect();
        if (stageBounds.width <= 0 || stageBounds.height <= 0) {
          stageCenters[index] = null;
          milestoneCenters[index] = null;
          return;
        }
        const stageCenter = stageBounds.top + stageBounds.height * 0.5;
        stageCenters[index] = stageCenter;
        const milestoneBounds = milestoneRefs.current[index]?.getBoundingClientRect();
        milestoneCenters[index] = milestoneBounds && milestoneBounds.width > 0 && milestoneBounds.height > 0
          ? milestoneBounds.top + milestoneBounds.height * 0.5
          : stageCenter;
      });

      const sceneState = deriveRoadmapSceneState(
        stageCenters,
        milestoneCenters,
        window.innerHeight * 0.5,
        scrollPosition,
        maxScroll,
        terminalPromotionTail,
      );
      const firstMilestone = milestoneCenters.find(isFiniteCenter);
      const lastMilestone = [...milestoneCenters].reverse().find(isFiniteCenter);
      const railHeight = firstMilestone !== undefined && lastMilestone !== undefined
        ? Math.max(0, lastMilestone - firstMilestone)
        : 0;
      const railTop = firstMilestone !== undefined ? firstMilestone - railBounds.top : 0;
      const firstMilestoneIndex = milestoneCenters.findIndex(isFiniteCenter);
      const firstMilestoneElement = firstMilestoneIndex >= 0 ? milestoneRefs.current[firstMilestoneIndex] : null;
      const firstMilestoneBounds = firstMilestoneElement?.getBoundingClientRect();
      const railLeft = firstMilestoneBounds && firstMilestoneBounds.width > 0
        ? firstMilestoneBounds.left + firstMilestoneBounds.width * 0.5 - railBounds.left
        : 0;
      timeline.style.setProperty('--timeline-rail-top', `${Math.max(0, railTop)}px`);
      timeline.style.setProperty('--timeline-rail-height', `${railHeight}px`);
      timeline.style.setProperty('--timeline-rail-left', `${Math.max(0, railLeft)}px`);
      timeline.style.setProperty('--timeline-progress', `${sceneState.progress * 100}%`);
      timeline.style.setProperty('--timeline-progress-px', `${railHeight * sceneState.progress}px`);
      timeline.style.setProperty('--story-progress', sceneState.progress.toFixed(3));
      timeline.style.setProperty('--story-stage', String(Math.max(0, sceneState.activeStage)));
      if (network && !motionQuery?.matches) {
        const distanceFromCenter = (window.innerHeight * 0.5) - (bounds.top + bounds.height * 0.5);
        const shift = Math.max(-18, Math.min(18, distanceFromCenter * 0.06));
        network.style.setProperty('--network-shift', `${shift}px`);
      }
      if (sceneState.activeStage >= 0) {
        setActiveStage((currentStage) => currentStage === sceneState.activeStage ? currentStage : sceneState.activeStage);
      }
    };
    let frame: number | undefined;
    const scheduleScene = () => {
      if (frame !== undefined || typeof window.requestAnimationFrame === 'undefined') {
        if (typeof window.requestAnimationFrame === 'undefined') updateScene();
        return;
      }
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        updateScene();
      });
    };
    window.addEventListener('scroll', scheduleScene, { passive: true });
    window.addEventListener('resize', scheduleScene);
    updateScene();
    return () => {
      window.removeEventListener('scroll', scheduleScene);
      window.removeEventListener('resize', scheduleScene);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline || typeof window.matchMedia !== 'function') return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (reducedMotion.matches || !fineHover.matches) return;

    let frame: number | undefined;
    let pointerX = 0.5;
    let pointerY = 0.5;
    let pointerActive = false;
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    const paintParticles = () => {
      const cursorX = pointerX * 420;
      const cursorY = pointerY * 560;
      particleRefs.current.forEach((particle, index) => {
        if (!particle) return;
        if (!pointerActive) {
          particle.style.setProperty('--particle-dx', '0px');
          particle.style.setProperty('--particle-dy', '0px');
          particle.style.setProperty('--particle-scale', '1');
          particle.style.setProperty('--particle-focus', '0');
          return;
        }
        const origin = meshParticlePositions[index];
        if (!origin) return;
        const deltaX = cursorX - origin.x;
        const deltaY = cursorY - origin.y;
        const distance = Math.hypot(deltaX, deltaY);
        const influence = Math.max(0, 1 - distance / 190);
        const safeDistance = Math.max(distance, 1);
        const attraction = influence * 24;
        const orbit = influence * 8;
        const offsetX = (deltaX / safeDistance) * attraction - (deltaY / safeDistance) * orbit;
        const offsetY = (deltaY / safeDistance) * attraction + (deltaX / safeDistance) * orbit;
        particle.style.setProperty('--particle-dx', `${offsetX.toFixed(2)}px`);
        particle.style.setProperty('--particle-dy', `${offsetY.toFixed(2)}px`);
        particle.style.setProperty('--particle-scale', (1 + influence * 0.9).toFixed(3));
        particle.style.setProperty('--particle-focus', influence.toFixed(3));
      });
    };
    const schedulePointerPaint = () => {
      if (frame !== undefined || typeof window.requestAnimationFrame === 'undefined') {
        if (typeof window.requestAnimationFrame === 'undefined') {
          timeline.style.setProperty('--pointer-x', pointerX.toFixed(3));
          timeline.style.setProperty('--pointer-y', pointerY.toFixed(3));
          paintParticles();
        }
        return;
      }
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        timeline.style.setProperty('--pointer-x', pointerX.toFixed(3));
        timeline.style.setProperty('--pointer-y', pointerY.toFixed(3));
        paintParticles();
      });
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      const bounds = timeline.getBoundingClientRect();
      pointerX = clamp((event.clientX - bounds.left) / Math.max(bounds.width, 1));
      pointerY = clamp((event.clientY - bounds.top) / Math.max(bounds.height, 1));
      pointerActive = true;
      schedulePointerPaint();
    };
    const onPointerLeave = () => {
      pointerX = 0.5;
      pointerY = 0.5;
      pointerActive = false;
      schedulePointerPaint();
    };

    timeline.addEventListener('pointermove', onPointerMove, { passive: true });
    timeline.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return () => {
      timeline.removeEventListener('pointermove', onPointerMove);
      timeline.removeEventListener('pointerleave', onPointerLeave);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && contactOpen) {
        event.preventDefault();
        setContactOpen(false);
      }
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [contactOpen]);

  function continueToContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request.trim()) {
      setMessage('Napište prosím, s čím vám můžeme pomoci.');
      return;
    }
    setMessage('');
    setStep('details');
  }

  async function sendLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim()) {
      setMessage('Doplňte e-mail a potvrďte seznámení s informacemi o zpracování osobních údajů.');
      return;
    }
    if (!isValidEmail(email)) {
      setMessage('Zadejte prosím platný e-mail, například vas@email.cz.');
      return;
    }
    if (!privacyNoticeAcknowledged) {
      setMessage('Doplňte e-mail a potvrďte seznámení s informacemi o zpracování osobních údajů.');
      return;
    }
    const payload: LeadPayload = { request, email: email.trim(), privacy_notice_acknowledged: true };
    if (phone.trim()) payload.phone = phone.trim();
    if (details.trim()) payload.details = details.trim();
    if (website.trim()) payload.website = website;
    setStep('submitting');
    setMessage('');
    try {
      await submitLead(payload);
      setStep('sent');
    } catch (error) {
      const code = error instanceof LeadSubmissionError ? error.code : 'unavailable';
      setStep(code === 'invalid_request' || code === 'malformed' ? 'error' : 'unavailable');
      if (code === 'rate_limited') {
        setMessage('Odeslali jste více požadavků v krátkém čase. Počkejte prosím deset minut a zkuste to znovu. Vaše údaje zůstaly ve formuláři.');
      } else if (code === 'invalid_request') {
        setMessage('Některý údaj je příliš dlouhý nebo neplatný. Zkontrolujte formulář a zkuste to znovu.');
      } else if (code === 'timeout') {
        setMessage('Server neodpověděl včas. Odeslání nelze potvrdit; před dalším pokusem prosím chvíli počkejte. Vaše údaje zůstaly ve formuláři.');
      } else if (code === 'malformed') {
        setMessage('Server vrátil neplatnou odpověď. Odeslání nelze potvrdit a vaše údaje zůstaly ve formuláři.');
      } else {
        setMessage('Odeslání se nepodařilo potvrdit. Zkontrolujte připojení a zkuste to znovu. Vaše údaje zůstaly ve formuláři.');
      }
    }
  }

  const contactStep = step !== 'idle' && step !== 'sent';
  const storyStage = narrativeStages[Math.max(0, Math.min(activeStage, narrativeStages.length - 1))];

  return (
    <main ref={pageShellRef} className="page-shell">
      <div className="ambient-backdrop" aria-hidden="true"><span className="ambient-ribbon ambient-ribbon-one" /><span className="ambient-ribbon ambient-ribbon-two" /><span className="ambient-ribbon ambient-ribbon-three" /><span className="ambient-spark ambient-spark-one" /><span className="ambient-spark ambient-spark-two" /><span className="ambient-spark ambient-spark-three" /></div>
      <nav className="topbar" aria-label="Hlavní navigace"><a className="brand" href="./">Joland<span>AI</span></a><span className="nav-note">AI pracuje. Lidé vedou.</span><div className="contact-menu"><button ref={contactTriggerRef} className="contact-trigger" type="button" aria-expanded={contactOpen} aria-controls="public-contact-panel" onClick={() => setContactOpen((open) => !open)}>Kontakt</button><section ref={contactPanelRef} className="contact-panel" id="public-contact-panel" aria-labelledby="contact-panel-title" hidden={!contactOpen}><p className="eyebrow">KONTAKT</p><h2 id="contact-panel-title">Promluvme si o dalším kroku.</h2><p>Bucifálek.cz s.r.o.</p><address>Cihelní 668/1, Nové Město<br />735 06 Karviná</address><div className="contact-links"><a href="tel:+420725746767">+420 725 746 767</a><a href="mailto:l.hefner@mediamaker.cz">l.hefner@mediamaker.cz</a><a href="https://bucifalek.cz">bucifalek.cz</a></div><p className="company-id">IČO 08771677 · DIČ CZ08771677</p></section></div></nav>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy"><p className="eyebrow">AUTOMATIZACE S DOHLEDEM</p><h1 id="hero-title"><span>JolandAI.</span><br />Lidé rozhodují.<br /><em>AI zrychluje.</em></h1><p className="intro">Proměníme opakující se práci v chytrý systém. Umělá inteligence zpracovává požadavky, zatímco vaši lidé drží směr, schvalují rozhodnutí a nesou odpovědnost.</p><div className="signals"><span>01 / Jasnější procesy</span><span>02 / Lidská kontrola</span></div></div>
        <div className="form-card"><div className="card-top"><span className="status-dot" /> <span>ZAČNĚME KONKRÉTNĚ</span><span className="step-label">{contactStep ? '02 / 02' : '01 / 02'}</span></div>
          {step === 'sent' ? <div className="result"><p className="eyebrow">PŘIJATO</p><h2>Děkujeme za důvěru.</h2><p>Požadavek jsme přijali. Ozveme se, jakmile bude odpověď potvrzena.</p></div> : <form onSubmit={step === 'idle' ? continueToContact : sendLead} noValidate>
             {step === 'idle' ? <><label htmlFor="request">Co potřebujete posunout?</label><textarea id="request" maxLength={5000} value={request} onChange={(event) => setRequest(event.target.value)} placeholder="Například: Chci automatizovat zpracování poptávek…" aria-describedby="request-help request-error" aria-invalid={Boolean(message)} /><span id="request-help" className="help">Stačí pár vět. Společně najdeme první krok.</span><button type="submit" disabled={!request.trim()} aria-disabled={!request.trim()}>Pokračovat <span aria-hidden="true">↗</span></button></> : <><label htmlFor="email">Kam vám můžeme napsat?</label><input ref={emailInputRef} id="email" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="vas@email.cz" aria-describedby="contact-help contact-error" aria-invalid={Boolean(message)} /><label htmlFor="phone">Telefon <small>VOLITELNÉ</small></label><input id="phone" type="tel" maxLength={50} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+420 000 000 000" /><label htmlFor="details">Ještě něco důležitého? <small>VOLITELNÉ</small></label><textarea id="details" maxLength={5000} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Kontext, termín nebo otázka…" /><div className="honeypot" aria-hidden="true"><label htmlFor="website">Webová stránka</label><input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></div><label className="privacy-notice" htmlFor="privacy-notice-acknowledged"><input id="privacy-notice-acknowledged" type="checkbox" required checked={privacyNoticeAcknowledged} onChange={(event) => setPrivacyNoticeAcknowledged(event.target.checked)} /> <span>Seznámil/a jsem se s informacemi o zpracování osobních údajů.</span></label><span id="contact-help" className="help privacy-notice-help"><a href="./ochrana-osobnich-udaju/">Přečíst informace o zpracování osobních údajů</a>.</span><button type="submit" disabled={step === 'submitting'}>{step === 'submitting' ? 'Odesíláme…' : 'Odeslat požadavek'} <span aria-hidden="true">↗</span></button></>}
            {message && <p id={step === 'idle' ? 'request-error' : 'contact-error'} className="form-message" role="alert">{message}</p>}
          </form>}
          {contactStep && <button className="back-button" type="button" onClick={() => { setStep('idle'); setMessage(''); }}>← Zpět k popisu</button>}
       </div>
       </section>
         <section ref={timelineRef} className="timeline roadmap-scene" data-story-stage={Math.max(0, activeStage)} aria-labelledby="timeline-title">
           <div className="roadmap-ambient" aria-hidden="true"><span className="story-aura story-aura-one" /><span className="story-aura story-aura-two" /><span className="ambient-orbit ambient-orbit-wide" /><span className="ambient-orbit ambient-orbit-tight" /><span className="ambient-grain" /></div>
           <div className="timeline-heading timeline-spotlight roadmap-foreground"><span className="story-stage-halo" aria-hidden="true" /><p className="eyebrow">VÝVOJ ZPŮSOBU PRÁCE</p><h2 id="timeline-title">Od asistence k řízené autonomii.</h2><p>Technologie rozšiřuje prostor pro práci agentů. Lidé stále určují pravidla, odpovědnost a směr.</p><p className="timeline-current-level"><span className="timeline-current-level-label">DNES / SOUČASNÁ ÚROVEŇ</span>Orchestrace pod lidským dohledem: lidé nastavují hranice, schvalují výjimky a nesou odpovědnost.</p><p className="timeline-active-count" aria-live="polite">AKTIVNÍ STUPEŇ {String(activeStage + 1).padStart(2, '0')} / 07</p><p className="timeline-story-readout" aria-live="polite"><span>AKTUÁLNÍ KAPITOLA · {storyStage.marker || 'TECHNOLOGIE'}</span><strong>{storyStage.title}</strong><em>{storyStage.description}</em></p></div>
           <div className="timeline-stage-wrap roadmap-foreground">
             <span className="story-scanline" aria-hidden="true" />
             <div className="roadmap-readability-veil" aria-hidden="true" />
             <div className="roadmap-agent-core" aria-hidden="true"><span className="agent-core-ring agent-core-ring-outer" /><span className="agent-core-ring agent-core-ring-inner" /><span className="agent-core-pulse" /></div>
             <div className="timeline-progress-rail" aria-hidden="true"><span className="timeline-progress" /></div>
             <svg ref={networkRef} className="timeline-network" aria-hidden="true" focusable="false" data-active-stage={activeStage} viewBox="0 0 420 560" preserveAspectRatio="none">
              <g className="mesh-layer mesh-cells">
                {meshCellPolygons.map((points, index) => <polygon key={`cell-${index}`} className="mesh-cell" points={points} />)}
              </g>
              <g className="mesh-layer mesh-edges">
                <path className="mesh-edge" d="M66 38L288 120L108 198L324 280L164 358L290 438L220 520" />
                <path className="mesh-edge" d="M18 24L128 96L180 134L216 228L258 150L350 104L392 194L324 280" />
                <path className="mesh-edge" d="M20 176L96 300L164 358L220 520" />
                <path className="mesh-edge" d="M238 42L288 120L392 194L290 438" />
              </g>
              <g className="mesh-layer mesh-signals">
                {meshSignalPaths.map((path, index) => <path key={`signal-${index}`} className={`mesh-signal mesh-signal-${index + 1}`} data-stage={activeStage} data-active={index === 0 ? 'true' : 'false'} d={path} />)}
              </g>
              <g className="mesh-layer mesh-nodes">
                {meshNodePositions.map((position, index) => <g key={`node-${index}`} className="mesh-node" data-stage={index} data-active={index === activeStage ? 'true' : 'false'}><circle className="mesh-node-halo" cx={position.x} cy={position.y} r="13" /><circle className="mesh-node-core" cx={position.x} cy={position.y} r="4.5" /></g>)}
              </g>
              <g className="mesh-layer mesh-particles">
                {meshParticlePositions.map((particle, index) => <circle key={`particle-${index}`} ref={(element) => { particleRefs.current[index] = element; }} className="mesh-particle" cx={particle.x} cy={particle.y} r={particle.r} />)}
              </g>
            </svg>
             <ol className="timeline-list">
                {narrativeStages.map((stage, index) => <li key={stage.title} ref={(element) => { stageRefs.current[index] = element; }} className={`timeline-stage timeline-${stage.tone}${index === activeStage ? ' is-active' : ''}`} data-viewport-active={index === activeStage ? 'true' : undefined} aria-current={index === activeStage ? 'step' : undefined}><span ref={(element) => { milestoneRefs.current[index] = element; }} className="timeline-number">{String(index + 1).padStart(2, '0')}</span><div><div className="timeline-stage-meta">{index === activeStage && <span className="timeline-viewport-label">AKTIVNÍ VÝŘEZ</span>}<span className={`timeline-marker${stage.tone === 'future' ? ' timeline-future-direction' : ''}${stage.tone === 'current' && stage.marker ? ' timeline-current-level-marker' : ''}`}>{stage.marker || 'TECHNOLOGIE'}</span></div><h3>{stage.title}</h3><p>{stage.description}</p></div></li>)}
             </ol>
          </div>
        </section>
       <footer><span>© JolandAI</span><span>Technologie pod kontrolou lidí.</span><nav className="footer-links" aria-label="Užitečné odkazy"><a href="https://github.com/LucasHefi/JolandAI" target="_blank" rel="noreferrer">GitHub</a><a href="https://www.linkedin.com/in/lukas-hefner" target="_blank" rel="noreferrer">LinkedIn</a><a href="./ochrana-osobnich-udaju/">Ochrana údajů</a></nav></footer>
    </main>
  );
}
