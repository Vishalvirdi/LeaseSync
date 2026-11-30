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
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listTenancies()
      .then(({ tenancies }) => {
        if (tenancies[0]) {
          setTenancyId(tenancies[0].id);
          setForm(fromServer(tenancies[0]));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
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
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-slate-600">Loading…</p>;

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
        <div className="grid gap-4 sm:grid-cols-2">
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
        </div>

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
