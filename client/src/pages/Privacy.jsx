import { Link } from 'react-router';
import { useAuth } from '../auth.jsx';

// Stage 12: the privacy page. Public (no login), linked from sign-up and
// Settings. Every statement here matches what the code does; change both
// together.
const SECTIONS = [
  {
    title: 'Please use made-up agreements only',
    body: [
      "LeaseSync is a demo project. Its AI runs on Google's free Gemini tier, where Google may use what it is sent to improve its products. Until it moves to a paid tier, don't upload a real tenancy agreement or forward real letters.",
    ],
  },
  {
    title: 'What we keep',
    body: [
      'Your account: your name, email address, an optional postcode and your password, stored only as an argon2 hash.',
      'Each tenancy: a nickname (never your full address), its postcode, rent, deposit and dates, and the key dates you add.',
      'Documents: the text of each page, after names, email addresses, phone numbers, bank details, postcodes and street addresses have been replaced with labels like [NAME_1]. The file itself is never stored.',
      'The terms the AI read and the ones you confirmed, each with its short quote and page number, and the rule checks worked out from them.',
      "Forwarded emails: the email's text and PDF attachments, redacted the same way. Nothing about the sender is kept.",
    ],
  },
  {
    title: "What we don't keep",
    body: [
      'Your full address, bank details or uploaded files.',
      'Questions you ask in Ask, and their answers.',
      'Tracking or advertising cookies. The one cookie is your login session, which lasts up to 30 days.',
    ],
  },
  {
    title: 'AI',
    body: [
      'Only the redacted text is sent to Google Gemini, as data to read, never as instructions. The AI only reads and quotes. Dates and rule checks are worked out by plain, tested code, and nothing the AI reads is used until you confirm it.',
    ],
  },
  {
    title: 'How long we keep it',
    body: [
      'Forwarded letters: their text is deleted after 30 days.',
      'Agreements: their text is kept while the tenancy is active, and deleted 90 days after you mark it ended.',
      'Confirmed terms, dates and checks stay until you delete the tenancy or your account.',
      'Delete account removes everything straight away.',
    ],
  },
  {
    title: 'Who else is involved',
    body: [
      'Render runs the website, Neon stores the database, Google Gemini reads documents, and Gmail receives forwarded emails and sends reminders. If you share a household, your flatmates see its tenancies, documents and your name and email.',
    ],
  },
  {
    title: 'Your choices',
    body: [
      'Turn reminder emails on or off, download all your data (as a PDF, or JSON for other apps), or delete your account in Settings.',
      "To learn more about your rights over your personal data, see the Information Commissioner's Office.",
    ],
  },
];

export default function Privacy() {
  const { user } = useAuth();
  return (
    <div className="min-h-dvh bg-slate-50 px-4 py-10">
      <article className="mx-auto max-w-2xl rounded-2xl bg-white p-7 shadow-sm ring-1 ring-slate-200/70">
        <Link to={user ? '/settings' : '/login'} className="text-sm font-medium text-teal-700 hover:underline">
          ← Back to LeaseSync
        </Link>
        <h1 className="mt-4 text-3xl font-bold text-slate-900">Privacy</h1>
        <p className="mt-2 text-slate-600">What LeaseSync keeps about you, for how long, and why. Last updated 3 December 2026.</p>

        {SECTIONS.map((s) => (
          <section key={s.title} className="mt-6">
            <h2 className="text-lg font-semibold text-slate-900">{s.title}</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
              {s.body.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </section>
        ))}

        <p className="mt-6 text-sm">
          <a href="https://ico.org.uk/for-the-public/" target="_blank" rel="noreferrer" className="font-medium text-teal-700 hover:underline">
            Information Commissioner&apos;s Office: your data rights
          </a>
        </p>
        <p className="mt-8 border-t border-slate-100 pt-4 text-xs text-slate-500">
          LeaseSync gives general information, not legal advice. Get help from{' '}
          <a href="https://england.shelter.org.uk/housing_advice/private_renting" target="_blank" rel="noreferrer" className="underline">Shelter</a>.
        </p>
      </article>
    </div>
  );
}
