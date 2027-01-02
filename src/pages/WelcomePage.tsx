import { ArrowRight, CalendarDays, CheckCircle2, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BrandMark } from '@/components/BrandMark';

export function WelcomePage({ displayName, onContinue }: { displayName?: string; onContinue: (name?: string) => void }) {
  const [nameDraft, setNameDraft] = useState('');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  return (
    <main className="welcome-screen">
      <div className="welcome-ambient welcome-ambient-one" />
      <div className="welcome-ambient welcome-ambient-two" />
      <section className="welcome-content" aria-labelledby="welcome-title">
        <div className="welcome-brand-lockup">
          <div className="welcome-brand-icon"><BrandMark size={38} /></div>
          <span>MOMENTUM</span>
        </div>
        <div className="welcome-date"><CalendarDays size={14} /> {date}</div>
        <p className="welcome-eyebrow"><Sparkles size={14} /> A fresh page. A clear direction.</p>
        {displayName ? (
          <h1 id="welcome-title">Welcome,<br /><span>{displayName}</span></h1>
        ) : (
          <div className="welcome-name-entry">
            <h1 id="welcome-title">How should we<br /><span>greet you?</span></h1>
            <label className="sr-only" htmlFor="momentum-welcome-name">Your name</label>
            <input id="momentum-welcome-name" className="input" autoComplete="name" placeholder="Enter your name" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} />
          </div>
        )}
        <p className="welcome-copy">Choose the name you’d like MOMENTUM to use. It will appear in your home screen greeting and can be changed later in your profile settings.</p>
        <div className="welcome-principles">
          <div><CheckCircle2 size={17} /><span>Focus on today's priorities</span></div>
          <div><CheckCircle2 size={17} /><span>Turn big goals into clear milestones</span></div>
          <div><CheckCircle2 size={17} /><span>Track progress without chasing perfection</span></div>
        </div>
        <button type="button" className="welcome-cta" onClick={() => onContinue(displayName ?? nameDraft.trim())} disabled={!displayName && nameDraft.trim().length < 2}>Start today <ArrowRight size={18} /></button>
        <p className="welcome-footnote">Every meaningful result begins with one deliberate step.</p>
      </section>
      <div className="welcome-orbit" aria-hidden="true"><div /><div /><div /></div>
    </main>
  );
}
