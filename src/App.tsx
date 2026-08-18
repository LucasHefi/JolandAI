import { FormEvent, useEffect, useRef, useState } from 'react';
import { LeadPayload, submitLead } from './leadApi';

type Step = 'idle' | 'details' | 'submitting' | 'sent' | 'unavailable' | 'error';

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export default function App() {
  const [step, setStep] = useState<Step>('idle');
  const [request, setRequest] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [details, setDetails] = useState('');
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const contactTriggerRef = useRef<HTMLButtonElement>(null);
  const contactPanelRef = useRef<HTMLElement>(null);
  const contactWasOpenRef = useRef(false);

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
      setMessage('Doplňte e-mail a potvrďte souhlas s přípravou odpovědi.');
      return;
    }
    if (!isValidEmail(email)) {
      setMessage('Zadejte prosím platný e-mail, například vas@email.cz.');
      return;
    }
    if (!consent) {
      setMessage('Doplňte e-mail a potvrďte souhlas s přípravou odpovědi.');
      return;
    }
    const payload: LeadPayload = { request, email, consent: true };
    if (phone.trim()) payload.phone = phone;
    if (details.trim()) payload.details = details;
    setStep('submitting');
    setMessage('');
    try {
      await submitLead(payload);
      setStep('sent');
    } catch (error) {
      setStep(error instanceof Error && error.message === 'malformed' ? 'error' : 'unavailable');
      setMessage('Odeslání se nepodařilo potvrdit. Zkontrolujte připojení a zkuste to znovu. Vaše údaje zůstaly ve formuláři.');
    }
  }

  const contactStep = step !== 'idle' && step !== 'sent';

  return (
    <main className="page-shell">
      <div className="orb orb-blue" aria-hidden="true" />
      <div className="orb orb-coral" aria-hidden="true" />
      <nav className="topbar" aria-label="Hlavní navigace"><a className="brand" href="/">Joland<span>AI</span></a><span className="nav-note">AI pracuje. Lidé vedou.</span><div className="contact-menu"><button ref={contactTriggerRef} className="contact-trigger" type="button" aria-expanded={contactOpen} aria-controls="public-contact-panel" onClick={() => setContactOpen((open) => !open)}>Kontakt</button><section ref={contactPanelRef} className="contact-panel" id="public-contact-panel" aria-labelledby="contact-panel-title" hidden={!contactOpen}><p className="eyebrow">KONTAKT</p><h2 id="contact-panel-title">Promluvme si o dalším kroku.</h2><p>Bucifálek.cz s.r.o.</p><address>Cihelní 668/1, Nové Město<br />735 06 Karviná</address><div className="contact-links"><a href="tel:+420725746767">+420 725 746 767</a><a href="mailto:l.hefner@mediamaker.cz">l.hefner@mediamaker.cz</a><a href="https://bucifalek.cz">bucifalek.cz</a></div><p className="company-id">IČO 08771677 · DIČ CZ08771677</p></section></div></nav>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy"><p className="eyebrow">AUTOMATIZACE S DOHLEDEM</p><h1 id="hero-title"><span>JolandAI.</span><br />Lidé rozhodují.<br /><em>AI zrychluje.</em></h1><p className="intro">Proměníme opakující se práci v chytrý systém. Umělá inteligence zpracovává požadavky, zatímco vaši lidé drží směr, schvalují rozhodnutí a nesou odpovědnost.</p><div className="signals"><span>01 / Jasnější procesy</span><span>02 / Lidská kontrola</span></div></div>
        <div className="form-card"><div className="card-top"><span className="status-dot" /> <span>ZAČNĚME KONKRÉTNĚ</span><span className="step-label">{contactStep ? '02 / 02' : '01 / 02'}</span></div>
          {step === 'sent' ? <div className="result"><p className="eyebrow">PŘIJATO</p><h2>Děkujeme za důvěru.</h2><p>Požadavek jsme přijali. Ozveme se, jakmile bude odpověď potvrzena.</p></div> : <form onSubmit={step === 'idle' ? continueToContact : sendLead} noValidate>
             {step === 'idle' ? <><label htmlFor="request">Co potřebujete posunout?</label><textarea id="request" value={request} onChange={(event) => setRequest(event.target.value)} placeholder="Například: Chci automatizovat zpracování poptávek…" aria-describedby="request-help request-error" aria-invalid={Boolean(message)} /><span id="request-help" className="help">Stačí pár vět. Společně najdeme první krok.</span><button type="submit" disabled={!request.trim()} aria-disabled={!request.trim()}>Pokračovat <span aria-hidden="true">↗</span></button></> : <><label htmlFor="email">Kam vám můžeme napsat?</label><input ref={emailInputRef} id="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="vas@email.cz" aria-describedby="contact-help contact-error" /><label htmlFor="phone">Telefon <small>VOLITELNÉ</small></label><input id="phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+420 000 000 000" /><label htmlFor="details">Ještě něco důležitého? <small>VOLITELNÉ</small></label><textarea id="details" value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Kontext, termín nebo otázka…" /><label className="consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> <span>Souhlasím s použitím těchto údajů pro přípravu odpovědi na můj požadavek.</span></label><span id="contact-help" className="help">Toto je přípravný text k souhlasu, finální znění doplníme před spuštěním služby.</span><button type="submit" disabled={step === 'submitting'}>{step === 'submitting' ? 'Odesíláme…' : 'Odeslat požadavek'} <span aria-hidden="true">↗</span></button></>}
            {message && <p id={step === 'idle' ? 'request-error' : 'contact-error'} className="form-message" role="alert">{message}</p>}
          </form>}
          {contactStep && <button className="back-button" type="button" onClick={() => { setStep('idle'); setMessage(''); }}>← Zpět k popisu</button>}
       </div>
       </section>
       <section className="timeline" aria-labelledby="timeline-title">
         <div className="timeline-heading"><p className="eyebrow">VÝVOJ ZPŮSOBU PRÁCE</p><h2 id="timeline-title">Od pravidel k agentům.</h2><p>Technologie postupně přidává kontext, nástroje a schopnost jednat. Směr zůstává pod kontrolou lidí.</p></div>
         <ol className="timeline-list">
           <li><span className="timeline-number">01</span><div><h3>Pravidla</h3><p>Pevně napsané kroky a deterministická workflow.</p></div></li>
           <li><span className="timeline-number">02</span><div><h3>Modely</h3><p>Práce s jazykem, kontextem a variantami.</p></div></li>
           <li><span className="timeline-number">03</span><div><h3>Nástroje</h3><p>AI získává přístup k datům a nástrojům; odpověď se mění v akci.</p></div></li>
           <li><span className="timeline-number">04</span><div><h3>Agenti</h3><p>Agent umí rozdělit úkol, plánovat další krok a reagovat na výsledek.</p></div></li>
           <li><span className="timeline-number">05</span><div><h3>Orchestrace</h3><p>Více agentů pracuje v rolích, lidé nastavují hranice a schvalují výjimky.</p></div></li>
           <li aria-current="step"><span className="timeline-number">06</span><div><span className="timeline-marker">DNES</span><h3>Dnes</h3><p>Lidé si drží hranice, schválení i odpovědnost za rozhodnutí.</p></div></li>
           <li className="timeline-future"><span className="timeline-number">07</span><div><span className="timeline-marker">BUDOUCÍ SMĚR</span><h3>Směr: dark factory</h3><p>Tichá automatizace na pozadí s řízením, koordinací agentů a eskalací k člověku tam, kde na rozhodnutí záleží.</p></div></li>
         </ol>
       </section>
       <footer><span>© JolandAI</span><span>Technologie pod kontrolou lidí.</span></footer>
    </main>
  );
}
