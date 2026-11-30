import { useEffect, useState } from 'react';
import { createTenancy, listTenancies, updateTenancy } from '../api.js';
import Field, { buttonClass, inputClass } from '../components/Field.jsx';

const EMPTY = {
  nickname: '',
  postcode: '',
  startDate: '',
  rent: '',
  rentFrequency: 'MONTHLY',
  rentDueDay: '1',
  deposit: '',
  depositScheme: '',
};

// "1,150.50" → 115050. Empty → null.
const toPence = (pounds) => {
  const n = Number(String(pounds).replace(/[£,\s]/g, ''));
  return pounds === '' || Number.isNaN(n) ? null : Math.round(n * 100);
};
const toPounds = (pence) => (pence == null ? '' : (pence / 100).toFixed(2));

function fromServer(t) {
  return {
    nickname: t.nickname,
    postcode: t.postcode,
    startDate: t.startDate,
    rent: toPounds(t.rentPence),
    rentFrequency: t.rentFrequency,
    rentDueDay: String(t.rentDueDay),
    deposit: toPounds(t.depositPence),
    depositScheme: t.depositScheme ?? '',
  };
}

export default function MyTenancy() {
  const [tenancyId, setTenancyId] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  // 'loading' → 'ready', or 'failed'. The form only shows once 'ready', so we
  // always know whether to update the existing tenancy or create a new one.
  const [loadState, setLoadState] = useState('loading');
  const [busy, setBusy] = useState(false);

  function load() {
    setLoadState('loading');
    listTenancies()
      .then(({ tenancies }) => {
        if (tenancies[0]) {
          setTenancyId(tenancies[0].id);
          setForm(fromServer(tenancies[0]));
        }
        setLoadState('ready');
      })
      .catch(() => setLoadState('failed'));
  }

  useEffect(load, []);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    // A deposit that isn't a number would otherwise be sent as "no deposit".
    if (form.deposit.trim() !== '' && toPence(form.deposit) === null) {
      setErrors({ depositPence: ['Enter an amount, e.g. 1326.00'] });
      return;
    }
    setBusy(true);
    const body = {
      nickname: form.nickname,
      postcode: form.postcode,
      startDate: form.startDate,
      rentPence: toPence(form.rent),
      rentFrequency: form.rentFrequency,
      rentDueDay: Number(form.rentDueDay),
      depositPence: toPence(form.deposit),
      depositScheme: form.depositScheme || null,
    };
    try {
      const { tenancy } = tenancyId
        ? await updateTenancy(tenancyId, body)
        : await createTenancy(body);
      setTenancyId(tenancy.id);
      setForm(fromServer(tenancy));
      setMessage('Saved');
    } catch (err) {
      // A create with no clear answer (network drop or server error) may still
      // have saved. Ask the server before allowing another create, so a retry
      // updates that tenancy instead of making a duplicate.
      const uncertainCreate = !tenancyId && !(err.status >= 400 && err.status < 500);
      if (uncertainCreate) {
        try {
          const { tenancies } = await listTenancies();
          if (tenancies[0]) setTenancyId(tenancies[0].id);
          setMessage("Couldn't confirm your tenancy was saved. Please save again.");
        } catch {
          setLoadState('failed'); // can't tell: show the retry screen
        }
        return;
      }
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loadState === 'loading') return <p className="text-slate-600">Loading…</p>;
  if (loadState === 'failed') {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-red-700">Couldn't load your tenancy.</p>
        <button onClick={load} className={buttonClass}>Try again</button>
      </div>
    );
  }

  const weekly = form.rentFrequency === 'WEEKLY';
  const err = (k) => errors[k]?.[0];

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">My tenancy</h1>
        <p className="text-sm text-slate-600">
          The basics of your agreement. Use a nickname, not your address.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        {/* Fields are locked while saving, so the reply can't overwrite newer edits. */}
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
          <Field label="Nickname" error={err('nickname')}>
            <input className={inputClass} required placeholder="e.g. Flat 2"
              value={form.nickname} onChange={set('nickname')} />
          </Field>
          <Field label="Postcode" error={err('postcode')}>
            <input className={inputClass} required autoComplete="postal-code"
              value={form.postcode} onChange={set('postcode')} />
          </Field>
          <Field label="Start date" error={err('startDate')}>
            <input type="date" className={inputClass} required
              value={form.startDate} onChange={set('startDate')} />
          </Field>
          <Field label="Rent (£)" error={err('rentPence')}>
            <input inputMode="decimal" className={inputClass} required placeholder="1150"
              value={form.rent} onChange={set('rent')} />
          </Field>
          <Field label="Paid" error={err('rentFrequency')}>
            <select className={inputClass} value={form.rentFrequency}
              onChange={(e) => setForm({ ...form, rentFrequency: e.target.value, rentDueDay: '1' })}>
              <option value="MONTHLY">Monthly</option>
              <option value="WEEKLY">Weekly</option>
            </select>
          </Field>
          <Field label={weekly ? 'Due on (day of week)' : 'Due on (day of month)'} error={err('rentDueDay')}>
            {weekly ? (
              <select className={inputClass} value={form.rentDueDay} onChange={set('rentDueDay')}>
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                  (d, i) => <option key={d} value={i + 1}>{d}</option>
                )}
              </select>
            ) : (
              <input type="number" min="1" max="31" className={inputClass} required
                value={form.rentDueDay} onChange={set('rentDueDay')} />
            )}
          </Field>
          <Field label="Deposit (£, optional)" error={err('depositPence')}>
            <input inputMode="decimal" className={inputClass}
              value={form.deposit} onChange={set('deposit')} />
          </Field>
          <Field label="Deposit scheme (optional)" error={err('depositScheme')}>
            <input className={inputClass} placeholder="e.g. DPS, TDS, mydeposits"
              value={form.depositScheme} onChange={set('depositScheme')} />
          </Field>
        </fieldset>

        <div className="flex items-center gap-3">
          <button type="submit" disabled={busy} className={buttonClass}>
            Save tenancy
          </button>
          {message && (
            <p role="status" className={message === 'Saved' ? 'text-emerald-700' : 'text-red-700'}>
              {message}
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
