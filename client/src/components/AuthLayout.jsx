// Split-screen layout for the Sign up and Log in pages:
// a teal brand panel on the left (hidden on small screens) and the form on the right.

const LOGO = '/leasesync-logo/leasesync-logo.svg'; // dark text, for light backgrounds
const LOGO_WHITE = '/leasesync-logo/leasesync-logo-white.svg'; // for the teal panel

const FEATURES = [
  {
    icon: CheckIcon,
    title: 'Plain-English breakdown',
    text: 'Key terms from your agreement, each with the clause it came from and its page number.',
  },
  {
    icon: CalendarIcon,
    title: 'Automatic calendar & alerts',
    text: 'Rent days, notice deadlines, rent increase dates and the yearly gas safety check, worked out for you.',
  },
  {
    icon: LockIcon,
    title: 'Privacy first',
    text: 'Names, contact details and bank details are removed before AI reads anything. We never store your full address.',
  },
];

// On large screens the page is exactly one screen tall (h-dvh) and never
// scrolls as a whole; if the form is ever taller than the screen, only the
// right-hand side scrolls. Text in the teal panel that isn't essential hides
// on short screens ([@media(max-height:…)]) so nothing is pushed off-screen.
const SHORT = '[@media(max-height:780px)]:hidden';
const VERY_SHORT = '[@media(max-height:620px)]:hidden';

export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-dvh lg:h-dvh lg:grid-cols-2 lg:overflow-hidden">
      <BrandPanel />
      <div className="flex flex-col items-center bg-[#EEF3FB] px-4 py-8 sm:px-8 lg:overflow-y-auto">
        {/* my-auto centres the card, but lets it scroll instead of being cut off. */}
        <div className="my-auto flex w-full flex-col items-center">
          {/* Small screens: the brand panel is hidden, so show the logo here. */}
          <img src={LOGO} alt="LeaseSync" className="mb-5 h-10 w-auto lg:hidden" />
          {children}
        </div>
      </div>
    </div>
  );
}

function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-teal-700 text-white lg:flex lg:flex-col lg:px-10 lg:py-7 xl:px-14">
      {/* Soft light in the lower-right corner. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -right-32 h-[36rem] w-[36rem] rounded-full bg-teal-300/20 blur-3xl"
      />

      <img src={LOGO_WHITE} alt="LeaseSync" className="relative -ml-3 h-11 w-auto shrink-0 self-start" />

      <div className="relative my-auto max-w-lg space-y-4 py-6">
        <span className="inline-flex items-center gap-2 rounded-full bg-teal-900/40 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-teal-100">
          <ShieldIcon className="h-4 w-4" />
          Renters in England · Rules from 1 May 2026
        </span>

        <h1 className="text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
          Know your tenancy. Never miss a date.
        </h1>
        <p className={`leading-relaxed text-teal-100 ${VERY_SHORT}`}>
          Turn pages of legal wording into a clear, trustworthy calendar of rent, deadlines and
          rights, for private renters in England.
        </p>

        <ul className="space-y-2.5 pt-1">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3 rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/10">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-300/25">
                <Icon className="h-4 w-4 text-teal-50" />
              </span>
              <div>
                <p className="font-semibold leading-7">{title}</p>
                <p className={`text-sm text-teal-100/90 ${SHORT}`}>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <p className={`relative flex shrink-0 items-center gap-2 text-sm text-teal-100/80 ${VERY_SHORT}`}>
        <HouseIcon className="h-4 w-4" />
        Built for private renters in England.
      </p>
    </aside>
  );
}

// ---- Small inline icons (no icon library needed) ----

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

function CheckIcon(props) {
  return <svg {...iconProps} {...props}><path d="M20 6 9 17l-5-5" /></svg>;
}
function CalendarIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}
function LockIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
function ShieldIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}
function HouseIcon(props) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" />
      <path d="M9 21v-6h6v6" />
    </svg>
  );
}
