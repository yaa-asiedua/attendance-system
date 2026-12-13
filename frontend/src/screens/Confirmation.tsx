import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { ClockResult } from '../api';
import { DarkButton, Screen } from '../components/ui';
import { StatusPill } from '../components/StatusPill';
import { firstName, mediumDate, to12h } from '../format';

/**
 * "You're clocked in / out" page. The server has already logged the person out;
 * after the countdown (5 seconds) this returns to the login page for the next person.
 */
export function Confirmation({ result, onFinish }: { result: ClockResult; onFinish: () => void }) {
  const [left, setLeft] = useState(result.autoLogoutSeconds);
  const finished = useRef(false);
  const isIn = result.action === 'CLOCKED_IN';
  const name = firstName(result.person.fullName);

  useEffect(() => {
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (left <= 0 && !finished.current) {
      finished.current = true;
      onFinish();
    }
  }, [left, onFinish]);

  const shown = Math.max(left, 0);

  return (
    <Screen>
      <main className={`flex flex-1 flex-col gap-7 px-6 pb-8 ${isIn ? 'pt-[72px]' : 'pt-16'}`}>
        <div className="flex flex-col items-center gap-[18px] text-center">
          <div className={`flex size-[104px] items-center justify-center rounded-full ${isIn ? 'bg-green-100' : 'bg-blue-100'}`}>
            <Check className={`size-14 ${isIn ? 'text-green-700' : 'text-blue-700'}`} strokeWidth={2.4} aria-hidden="true" />
          </div>
          <h1 className="text-[26px] font-bold" aria-live="polite">
            {isIn ? "You're clocked in" : "You're clocked out"}
          </h1>
          <p className="text-base leading-normal text-stone-700">
            {isIn ? `Thank you, ${name}. Your arrival has been recorded.` : `Goodbye, ${name}. Today's attendance is complete.`}
          </p>
        </div>

        <dl className="flex flex-col gap-3.5 rounded-2xl border border-stone-200 bg-white p-5">
          {isIn ? (
            <>
              <Row label="Clock-in time">
                <span className="tabular text-xl font-bold">{to12h(result.time)}</span>
              </Row>
              <Divider />
              <Row label="Status">
                <StatusPill kind={result.status} dot size="md" />
              </Row>
              <Divider />
              <Row label="Date">
                <span className="text-[15px] font-semibold">{mediumDate(result.date)}</span>
              </Row>
            </>
          ) : (
            <>
              <Row label="Clock in">
                <span className="tabular text-[17px] font-semibold">{to12h(result.clockIn)}</span>
              </Row>
              <Divider />
              <Row label="Clock out">
                <span className="tabular text-xl font-bold">{to12h(result.time)}</span>
              </Row>
              <Divider />
              <Row label="Time at work">
                <span className="text-[17px] font-semibold">{result.workedLabel}</span>
              </Row>
              <Divider />
              <Row label="Status">
                <span className="flex gap-1.5">
                  <StatusPill kind={result.status} />
                  <StatusPill kind="CLOCKED_OUT" />
                </span>
              </Row>
            </>
          )}
        </dl>

        <div className="flex items-center gap-3.5 rounded-[14px] border border-amber-200 bg-amber-100 px-[18px] py-4">
          <div
            className="tabular flex size-11 shrink-0 items-center justify-center rounded-full border-[3px] border-amber-500 text-[17px] font-bold text-amber-900"
            aria-hidden="true"
          >
            {shown}
          </div>
          <p className="text-sm leading-relaxed text-amber-900">
            <strong>
              Logging you out in {shown} second{shown === 1 ? '' : 's'}
            </strong>{' '}
            so the next person can use this phone safely.
          </p>
        </div>

        <div className="flex-1" />
        <DarkButton type="button" onClick={onFinish}>
          Log out now
        </DarkButton>
      </main>
    </Screen>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-sm text-stone-600">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const Divider = () => <div className="h-px bg-stone-100" aria-hidden="true" />;
