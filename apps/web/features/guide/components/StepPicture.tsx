const teal = '#39ACB6';
const deep = '#155E65';
const line = '#C9D3D6';

function ConnectPicture() {
  return (
    <>
      <path d="M55 50v14M42 66h26" stroke={deep} strokeWidth="2" strokeLinecap="round" />
      <path d="M42 30h36a2 2 0 0 1 1.9 2.7l-6.4 18a2 2 0 0 1-1.9 1.3H35.6a2 2 0 0 1-1.9-2.7l6.4-18A2 2 0 0 1 42 30Z" fill="#fff" stroke={deep} strokeWidth="2" strokeLinejoin="round" />
      <path d="M49 21a16 16 0 0 1 22 0M43 14a25 25 0 0 1 34 0" stroke={teal} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M76 60h12" stroke={line} strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" />
      <rect x="92" y="50" width="34" height="14" rx="4" fill="#fff" stroke={deep} strokeWidth="2" />
      <circle cx="100" cy="57" r="1.8" fill={teal} />
      <path d="M99 42a14 14 0 0 1 20 0M103.5 46a8 8 0 0 1 11 0" stroke={teal} strokeWidth="2.2" strokeLinecap="round" />
    </>
  );
}

function StartPicture({ label }: { label: string }) {
  return (
    <>
      <path d="M57.4 70.600a32 32 0 1 1 45.2 0" stroke={line} strokeWidth="5" strokeLinecap="round" />
      <circle cx="80" cy="48" r="20" fill={teal} />
      <text x="80" y="53" textAnchor="middle" className="fill-ink font-display text-[14px] font-medium">
        {label}
      </text>
    </>
  );
}

function WaitPicture() {
  return (
    <>
      <rect x="38" y="18" width="84" height="56" rx="6" fill="#fff" stroke={deep} strokeWidth="2" />
      <path d="M38 30h84" stroke={deep} strokeWidth="2" />
      <circle cx="46" cy="24" r="1.8" fill={teal} />
      <circle cx="53" cy="24" r="1.8" fill={line} />
      <path d="M48 62c7 0 7-14 14-14s7 6 14 6 7-13 14-13" stroke={teal} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M96 41h16" stroke={line} strokeWidth="2.5" strokeDasharray="1 6" strokeLinecap="round" />
    </>
  );
}

function ResultPicture() {
  return (
    <>
      <rect x="46" y="14" width="68" height="64" rx="6" fill="#fff" stroke={deep} strokeWidth="2" />
      <path d="M62 26v14m0 0-5-5m5 5 5-5" stroke={teal} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M76 33h26" stroke={deep} strokeWidth="4" strokeLinecap="round" />
      <path d="M62 66V52m0 0-5 5m5-5 5 5" stroke={teal} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M76 59h16" stroke={deep} strokeWidth="4" strokeLinecap="round" />
    </>
  );
}

export function StepPicture({ step, startLabel }: { step: 1 | 2 | 3 | 4; startLabel: string }) {
  return (
    <svg viewBox="0 0 160 92" fill="none" aria-hidden="true" className="h-auto w-[104px] shrink-0 rounded-xl bg-panel sm:w-full">
      {step === 1 ? <ConnectPicture /> : step === 2 ? <StartPicture label={startLabel} /> : step === 3 ? <WaitPicture /> : <ResultPicture />}
    </svg>
  );
}
