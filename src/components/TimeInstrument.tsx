import { useEffect, useState } from 'react';
import { Clock3, Sparkles } from 'lucide-react';

function getTimeState(now: Date) {
  const yearStart = new Date(now.getFullYear(), 0, 1).getTime();
  const yearEnd = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const remaining = Math.max(0, yearEnd - now.getTime());
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const elapsed = Math.min(1, Math.max(0, (now.getTime() - yearStart) / (yearEnd - yearStart)));
  return { days, hours, minutes, seconds, elapsed, year: now.getFullYear() };
}

export function TimeInstrument() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const time = getTimeState(now);
  const clock = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';

  return (
    <section className="time-instrument" aria-label={`Year ${time.year} countdown and local clock`}>
      <div className="time-instrument-copy">
        <span className="time-instrument-kicker"><Sparkles size={13} /> THE YEAR IN MOTION</span>
        <h2>Every second is an opportunity.</h2>
        <p>Make space for what matters. One focused day at a time.</p>
        <div className="time-instrument-clock"><Clock3 size={14} /><strong>{clock}</strong><span>{zone}</span></div>
      </div>
      <div className="time-instrument-countdown">
        <div className="time-instrument-label">TIME LEFT IN {time.year}</div>
        <div className="time-instrument-digits" aria-live="off">
          {[
            ['Days', time.days.toString().padStart(3, '0')],
            ['Hours', time.hours.toString().padStart(2, '0')],
            ['Minutes', time.minutes.toString().padStart(2, '0')],
            ['Seconds', time.seconds.toString().padStart(2, '0')],
          ].map(([label, value]) => (
            <div className="time-unit" key={label}><strong>{value}</strong><span>{label}</span></div>
          ))}
        </div>
        <div className="time-year-progress"><span style={{ width: `${(time.elapsed * 100).toFixed(3)}%` }} /></div>
        <div className="time-year-caption"><span>{(time.elapsed * 100).toFixed(1)}% of the year elapsed</span><span>Resets at local midnight · Jan 1</span></div>
      </div>
    </section>
  );
}
