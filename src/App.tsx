import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { LeadPayload, LeadSubmissionError, submitLead } from './leadApi';

type Step = 'idle' | 'details' | 'submitting' | 'sent' | 'unavailable' | 'error';

type NarrativeStage = {
  title: string;
  marker?: string;
  description: string;
  tone: 'current' | 'future' | 'technology';
};

const narrativeStages: NarrativeStage[] = [
  { title: 'Asistence v prohlížeči', description: 'AI pomáhá s textem, otázkami a prvními nápady přímo v prohlížeči.', tone: 'technology' },
  { title: 'AI v IDE', description: 'AI dostává kontext repozitáře, souborů a pracovních nástrojů přímo v editoru.', tone: 'technology' },
  { title: 'Agenti v terminálu', description: 'Agent umí plánovat kroky, volat nástroje a ověřovat výsledek v ohraničeném prostředí.', tone: 'technology' },
  { title: 'Nasazení do kódu', marker: 'INTEGRACE DO SYSTÉMU', description: 'Z návrhu se stává opakovatelná akce napojená na repozitář, API a konkrétní workflow.', tone: 'technology' },
  { title: 'Human in the loop', marker: 'DNES / SOUČASNÁ ÚROVEŇ', description: 'Člověk zůstává ve smyčce: schvaluje rizikové kroky, řeší výjimky a nese odpovědnost.', tone: 'current' },
  { title: 'Řízená autonomie', marker: 'BUDOUCÍ SMĚR', description: 'Opakovatelná workflow běží sama s limity, auditem, monitoringem a eskalací k člověku.', tone: 'future' },
  { title: 'Dark Factory', marker: 'CÍLOVÝ STAV', description: 'Systém přijímá práci, plánuje, vykonává a kontroluje výstupy; lidé řídí pravidla a zasahují jen při výjimkách.', tone: 'future' },
];

const narrativeYears = ['2022', '2023', '2024', '2025', '2026', '2027+', '2030+'] as const;

const triangleParticlePositions = [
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
] as const;

type Capability = {
  number: string;
  title: string;
  situation: string;
  solution: string;
  output: string;
  review: string;
  outputs: readonly string[];
  tone: 'coral' | 'warm' | 'teal';
};

const capabilityCards: readonly Capability[] = [
  {
    number: '01',
    title: 'Z poptávky použitelný brief',
    situation: 'Poptávky chodí různými cestami a důležité údaje se při ručním přepisování ztrácejí.',
    solution: 'Z podkladů vytáhne klíčové informace, označí mezery a připraví jednotnou strukturu.',
    output: 'Brief pro další práci, nabídku nebo předání týmu.',
    review: 'Člověk potvrdí interpretaci a další krok.',
    outputs: ['briefy', 'reporty', 'tabulky'],
    tone: 'warm',
  },
  {
    number: '02',
    title: 'Ze schůzky jasné úkoly',
    situation: 'Po schůzce zůstane dlouhý zápis, ale není jasné, kdo co udělá a do kdy.',
    solution: 'Z poznámek nebo záznamu oddělí rozhodnutí, úkoly, termíny a otevřené otázky.',
    output: 'Zápis, follow-up zpráva a přehled odpovědností.',
    review: 'Člověk schválí rozhodnutí a přiřazení úkolů.',
    outputs: ['zápis', 'úkoly', 'follow-up'],
    tone: 'coral',
  },
  {
    number: '03',
    title: 'Z videa celý obsahový balíček',
    situation: 'Firma má webinář nebo rozhovor, ale ručně hledá nejlepší části a přepisuje je.',
    solution: 'Záznam přepíše, zpřístupní vyhledávání v obsahu a připraví titulky, klipy i textové varianty.',
    output: 'Přepis, krátká videa, podcastový výřez, článek a social copy.',
    review: 'Člověk vybere finální scény a schválí publikaci.',
    outputs: ['STT / TTS', 'titulky', 'postprodukce'],
    tone: 'teal',
  },
  {
    number: '04',
    title: 'Z dokumentů vyhledatelná znalost',
    situation: 'Informace jsou roztroušené v PDF, dokumentech, rozhovorech a videích.',
    solution: 'Zdroje sjednotí, označí tématy a připraví vyhledávání s odpověďmi a odkazy na původní materiál.',
    output: 'Interní knowledge base pro onboarding, podporu a každodenní práci.',
    review: 'Člověk spravuje zdroje a rozhoduje, co je důvěryhodné.',
    outputs: ['vyhledávání', 'zdroje', 'odpovědi'],
    tone: 'warm',
  },
  {
    number: '05',
    title: 'Z tabulek srozumitelný přehled',
    situation: 'Data existují, ale vedení dostává jen nepřehledné tabulky a ručně skládané reporty.',
    solution: 'Data vyčistí, sjednotí a převede na grafy, dashboard nebo pravidelný report.',
    output: 'Přehled trendů, anomálií a změn důležitých pro rozhodování.',
    review: 'Člověk nastaví význam metrik a ověří závěry.',
    outputs: ['grafy', 'dashboardy', 'kontroly'],
    tone: 'teal',
  },
  {
    number: '06',
    title: 'Z tabulek jednotná databáze',
    situation: 'Tým kopíruje informace mezi tabulkami a různé verze dat se postupně rozcházejí.',
    solution: 'Navrhne strukturu, import, validační pravidla a jednoduché rozhraní pro správu.',
    output: 'Jeden spolehlivý zdroj dat místo několika ručních evidencí.',
    review: 'Člověk schválí datový model a pravidla přístupu.',
    outputs: ['datový model', 'import', 'administrace'],
    tone: 'warm',
  },
  {
    number: '07',
    title: 'Z otázky rozhodovací podklad',
    situation: 'Před rozhodnutím je potřeba projít desítky webů, dokumentů nebo konkurenčních nabídek.',
    solution: 'Najde relevantní zdroje, porovná je, označí nejistoty a uspořádá argumenty.',
    output: 'Rešerše s odkazy, srovnáním a doporučením dalšího kroku.',
    review: 'Člověk posoudí zdroje a přijme vlastní rozhodnutí.',
    outputs: ['rešerše', 'zdroje', 'doporučení'],
    tone: 'coral',
  },
  {
    number: '08',
    title: 'Z nápadu funkční software',
    situation: 'Je jasné, co má nástroj dělat, ale požadavek zůstává v poznámkách nebo prezentaci.',
    solution: 'Z nápadu připraví specifikaci, prototyp, implementaci, testy a dokumentaci.',
    output: 'Web, aplikace, databáze nebo API připravené k ověření v praxi.',
    review: 'Člověk určuje priority a schvaluje nasazení.',
    outputs: ['web', 'databáze', 'testy'],
    tone: 'teal',
  },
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
  const capabilityRef = useRef<HTMLElement>(null);
  const particleRefs = useRef<(SVGPolygonElement | null)[]>([]);
  const pageShellRef = useRef<HTMLElement>(null);
  const [activeStage, setActiveStage] = useState(4);
  const [activeCapability, setActiveCapability] = useState(0);

  function selectRoadmapStage(index: number) {
    const boundedIndex = Math.max(0, Math.min(index, narrativeStages.length - 1));
    setActiveStage(boundedIndex);
    const stage = stageRefs.current[boundedIndex];
    stage?.focus({ preventScroll: true });
    stage?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function handleRoadmapStageKeyDown(event: KeyboardEvent<Element>, index: number) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    selectRoadmapStage(index);
  }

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
    const capabilityScene = capabilityRef.current;
    if (!capabilityScene) return;

    const updateCapabilityScene = () => {
      const bounds = capabilityScene.getBoundingClientRect();
      const scrollRange = Math.max(capabilityScene.offsetHeight - window.innerHeight, 1);
      const progress = Math.max(0, Math.min(1, (-bounds.top) / scrollRange));
      const nextCapability = Math.min(capabilityCards.length - 1, Math.floor(progress * capabilityCards.length));
      capabilityScene.style.setProperty('--capability-progress', progress.toFixed(3));
      setActiveCapability((current) => current === nextCapability ? current : nextCapability);
    };
    window.addEventListener('scroll', updateCapabilityScene, { passive: true });
    window.addEventListener('resize', updateCapabilityScene);
    updateCapabilityScene();
    return () => {
      window.removeEventListener('scroll', updateCapabilityScene);
      window.removeEventListener('resize', updateCapabilityScene);
    };
  }, []);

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
    const stageWrap = timeline.querySelector<HTMLElement>('.timeline-stage-wrap');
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
        const origin = triangleParticlePositions[index];
        if (!origin) return;
        const deltaX = cursorX - origin.x;
        const deltaY = cursorY - origin.y;
        const distance = Math.hypot(deltaX, deltaY);
        const influence = Math.max(0, 1 - distance / 220);
        const safeDistance = Math.max(distance, 1);
        const attraction = influence * 12;
        const offsetX = (deltaX / safeDistance) * attraction;
        const offsetY = (deltaY / safeDistance) * attraction;
        particle.style.setProperty('--particle-dx', `${offsetX.toFixed(2)}px`);
        particle.style.setProperty('--particle-dy', `${offsetY.toFixed(2)}px`);
        particle.style.setProperty('--particle-scale', (1 + influence * 0.35).toFixed(3));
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
       <section ref={capabilityRef} className="capability-showcase capability-scroll-story" aria-labelledby="capability-title">
         <div className="capability-story-sticky">
           <div className="capability-header">
             <div className="capability-intro">
               <p className="eyebrow">CO JOLANDA UMÍ</p>
               <h2 id="capability-title">Jeden systém.<br /><em>Celý pracovní tok.</em></h2>
               <p>Jolanda je praktická ukázka AI systému, který spojuje práci s dokumenty, videem, daty, znalostmi i kódem. Nejde o seznam funkcí — jde o výstup, který má v práci skutečně pokračovat.</p>
             </div>
             <div className="capability-signal" aria-label="Princip fungování Jolandy">
               <span className="capability-signal-dot" aria-hidden="true" />
               <div><strong>JOLANDA / UKÁZKA V PROVOZU</strong><span>zadání · zpracování · ověření</span></div>
               <span className="capability-signal-index">01—08</span>
             </div>
           </div>
           <div className="capability-story-layout">
             <div className="capability-story-lead">
               <p className="eyebrow">KONKRÉTNÍ USE CASE</p>
               <p className="capability-story-count" aria-live="polite">{capabilityCards[activeCapability].number} / 08</p>
               <p>Posuňte stránku. Každý krok ukáže jinou situaci, ve které se dá opakující práce proměnit v ověřitelný výstup.</p>
               <div className="capability-story-flow" aria-label="Průběh práce Jolandy">
                 <span>ZADÁNÍ</span><i aria-hidden="true" /> <span>ZPRACOVÁNÍ</span><i aria-hidden="true" /> <span>OVĚŘENÍ</span><i aria-hidden="true" /> <span>VÝSTUP</span>
               </div>
             </div>
             <div className="capability-story-stage">
               <svg className="capability-graph" aria-hidden="true" focusable="false" viewBox="0 0 640 120" preserveAspectRatio="xMidYMid meet">
                 <path className="capability-graph-line" d="M42 60 H598" />
                 {[{ x: 42, label: 'ZADÁNÍ' }, { x: 228, label: 'ZPRACOVÁNÍ' }, { x: 412, label: 'OVĚŘENÍ' }, { x: 598, label: 'VÝSTUP' }].map((node, index) => <g className={`capability-graph-node${index === activeCapability % 4 ? ' is-active' : ''}`} key={node.label}><circle cx={node.x} cy="60" r="9" /><text x={node.x} y="94" textAnchor="middle">{node.label}</text></g>)}
               </svg>
               <div className="capability-keyword-viewport" aria-hidden="true">
                 <div className="capability-keyword-rail" style={{ transform: `translate3d(-${activeCapability * 12}%, 0, 0)` }}>
                   {capabilityCards.map((capability, index) => <div className={`capability-keyword-group${index === activeCapability ? ' is-active' : ''}`} key={capability.number}>{capability.outputs.map((output) => <span key={output}>{output}</span>)}</div>)}
                 </div>
               </div>
               <div className="capability-story-cases" aria-label="Příklady použití">
                 {capabilityCards.map((capability, index) => <article className={`capability-card capability-story-card capability-card-${capability.tone}${index === activeCapability ? ' is-active' : index < activeCapability ? ' is-past' : ' is-next'}`} key={capability.number}>
                   <div className="capability-card-top"><span>{capability.number}</span><span>JOLANDA</span></div>
                   <h3>{capability.title}</h3>
                   <div className="capability-card-copy"><p><span>SITUACE</span>{capability.situation}</p><p><span>ŘEŠENÍ</span>{capability.solution}</p><p><span>VÝSTUP</span>{capability.output}</p></div>
                   <ul aria-label={`Příklady výstupů: ${capability.title}`}>{capability.outputs.map((output) => <li key={output}>{output}</li>)}</ul>
                   <p className="capability-card-review"><span>KONTROLA</span>{capability.review}</p>
                 </article>)}
               </div>
             </div>
           </div>
           <div className="capability-footer"><p>Každé zadání může začít jednou větou. Zbytek se dá rozdělit na kroky, ověřit a přizpůsobit vašemu způsobu práce.</p><a className="capability-link" href="#request">Najít vlastní use case <span aria-hidden="true">↗</span></a></div>
         </div>
       </section>
       <section ref={timelineRef} className="timeline roadmap-scene" data-story-stage={Math.max(0, activeStage)} aria-labelledby="timeline-title">
           <div className="roadmap-ambient" aria-hidden="true" />
           <div className="timeline-heading timeline-spotlight roadmap-foreground"><p className="eyebrow">VÝVOJ ZPŮSOBU PRÁCE</p><h2 id="timeline-title">Od asistence k Dark Factory.</h2><p>AI postupně přechází od asistence přes práci v kódu k autonomním workflow. Člověk zůstává ve smyčce, dokud systém neprokáže, že může bezpečně běžet sám.</p><p className="timeline-current-level"><span className="timeline-current-level-label">DNES / SOUČASNÁ ÚROVEŇ</span>Human in the loop: člověk schvaluje rizikové kroky, řeší výjimky a nese odpovědnost.</p><p className="timeline-active-count" aria-live="polite">AKTIVNÍ STUPEŇ {String(activeStage + 1).padStart(2, '0')} / 07</p><p className="timeline-story-readout" aria-live="polite"><span>AKTUÁLNÍ KAPITOLA · {storyStage.marker || 'TECHNOLOGIE'}</span><strong>{storyStage.title}</strong><em>{storyStage.description}</em></p></div>
           <div className="timeline-stage-wrap roadmap-foreground">
             <div className="timeline-progress-rail" aria-hidden="true"><span className="timeline-progress" /></div>
             <svg className="timeline-network" aria-hidden="true" focusable="false" data-active-stage={activeStage} viewBox="0 0 420 560" preserveAspectRatio="none">
              <g className="triangle-particles">
                {triangleParticlePositions.map((particle, index) => { const size = particle.r * 2.4; return <polygon key={`particle-${index}`} ref={(element) => { particleRefs.current[index] = element; }} className="triangle-particle" points={`${particle.x},${particle.y - size} ${particle.x + size},${particle.y + size} ${particle.x - size},${particle.y + size}`} />; })}
              </g>
            </svg>
             <ol className="timeline-list">
                {narrativeStages.map((stage, index) => <li key={stage.title} ref={(element) => { stageRefs.current[index] = element; }} className={`timeline-stage timeline-${stage.tone}${index === activeStage ? ' is-active' : ''}`} data-viewport-active={index === activeStage ? 'true' : undefined} aria-current={index === activeStage ? 'step' : undefined} role="button" tabIndex={0} aria-label={`Přejít na: ${stage.title}`} onClick={() => selectRoadmapStage(index)} onKeyDown={(event) => handleRoadmapStageKeyDown(event, index)}><span ref={(element) => { milestoneRefs.current[index] = element; }} className="timeline-number">{String(index + 1).padStart(2, '0')}</span><div><div className="timeline-stage-meta">{index === activeStage && <span className="timeline-viewport-label">{narrativeYears[index]}</span>}<span className={`timeline-marker${stage.tone === 'future' ? ' timeline-future-direction' : ''}${stage.tone === 'current' && stage.marker ? ' timeline-current-level-marker' : ''}`}>{stage.marker || 'TECHNOLOGIE'}</span></div><h3>{stage.title}</h3><p>{stage.description}</p></div></li>)}
             </ol>
          </div>
        </section>
       <footer><span>© JolandAI</span><span>Technologie pod kontrolou lidí.</span><nav className="footer-links" aria-label="Užitečné odkazy"><a href="https://github.com/LucasHefi/JolandAI" target="_blank" rel="noreferrer">GitHub</a><a href="https://www.linkedin.com/in/lukas-hefner" target="_blank" rel="noreferrer">LinkedIn</a><a href="./ochrana-osobnich-udaju/">Ochrana údajů</a></nav></footer>
    </main>
  );
}
