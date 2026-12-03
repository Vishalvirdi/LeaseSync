import { useEffect, useRef, useState } from 'react';
import { createTenancy, deleteTenancy, listTenancies, setTenancyStatus, updateTenancy } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import PageLoader from '../components/PageLoader.jsx';
import Field, { buttonClass, inputClass } from '../components/Field.jsx';
import { CalendarIcon, HouseIcon, PencilIcon, PoundIcon, ShieldIcon } from '../components/icons.jsx';
import { longDate, money } from '../keyDates.js';
import { useTenancy } from '../tenancy.jsx';
import { useAuth } from '../auth.jsx';

const EMPTY = {
  nickname: '',
  postcode: '',
  startDate: '',
  rent: '',
  rentFrequency: 'MONTHLY',
  rentDueDay: '1',
  deposit: '',
  depositScheme: '',
  lastRentIncrease: '',
};

// "1,150.50" → 115050. Empty → null.
const toPence = (pounds) => {
  const n = Number(String(pounds).replace(/[£,\s]/g, ''));
  return pounds === '' || Number.isNaN(n) ? null : Math.round(n * 100);
};
const toPounds = (pence) => (pence == null ? '' : (pence / 100).toFixed(2));

const fromServer = (t) => ({
  nickname: t.nickname,
  postcode: t.postcode,
  startDate: t.startDate,
  rent: toPounds(t.rentPence),
  rentFrequency: t.rentFrequency,
  rentDueDay: String(t.rentDueDay),
  deposit: toPounds(t.depositPence),
  depositScheme: t.depositScheme ?? '',
  lastRentIncrease: t.lastRentIncrease ?? '',
});

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
const rentRule = (t) =>
  t.rentFrequency === 'WEEKLY' ? `Every ${WEEKDAYS[t.rentDueDay - 1]}` : `On the ${ordinal(t.rentDueDay)} of each month`;

export default function MyTenancy() {
  const { tenancies, current, setCurrentId, refresh, failed } = useTenancy();
  // Only the household owner can delete a tenancy (flatmates are MEMBERs).
  const canDelete = useAuth().user?.role !== 'MEMBER';
  // Which form is open: a tenancy's id (editing it), 'new', or null.
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);
  const newFormRef = useRef(null);
  // The tenancy waiting for "Delete" to be confirmed in the dialog.
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  // Stage 12: the tenancy waiting for "Mark as ended / active" in its dialog.
  // (All hooks stay above the early returns below.)
  const [pendingStatus, setPendingStatus] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState(null);

  // No tenancies yet: open the "add" form straight away.
  useEffect(() => {
    if (tenancies && tenancies.length === 0) setEditing('new');
  }, [tenancies]);

  useEffect(() => {
    if (editing === 'new') newFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [editing]);

  if (failed && !tenancies) {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-red-700">Couldn't load your tenancies.</p>
        <button onClick={refresh} className={buttonClass}>Try again</button>
      </div>
    );
  }
  if (!tenancies) return <PageLoader label="Loading your tenancies" />;

  // Called while the form's "Saving" loader is still up: load the new list
  // first, so the form closes straight onto the saved tile.
  async function onSaved(tenancy, wasNew) {
    await refresh();
    if (wasNew && tenancies.length === 0) setCurrentId(tenancy.id);
    setEditing(null);
    setNotice('Saved');
    setTimeout(() => {
      document.getElementById(`tenancy-${tenancy.id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }, 50);
  }

  // Stage 12: mark a tenancy ended (its documents' text goes 90 days later),
  // or active again.
  async function confirmStatus() {
    const t = pendingStatus;
    const status = t.status === 'ACTIVE' ? 'ENDED' : 'ACTIVE';
    setStatusBusy(true);
    setStatusError(null);
    try {
      await setTenancyStatus(t.id, status);
      setPendingStatus(null);
      await refresh();
      setNotice(status === 'ENDED' ? `Marked ${t.nickname} as ended` : `Marked ${t.nickname} as active`);
    } catch (err) {
      setStatusError(err.message || "Couldn't change it. Try again.");
    } finally {
      setStatusBusy(false);
    }
  }

  function askDelete(t) {
    setNotice(null);
    setDeleteError(null);
    setPendingDelete(t);
  }

  // Runs only after "Delete" is pressed in the dialog.
  async function confirmDelete() {
    const t = pendingDelete;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteTenancy(t.id);
      if (editing === t.id) setEditing(null);
      setPendingDelete(null);
      await refresh();
      setNotice(`Deleted ${t.nickname}`);
    } catch (err) {
      // Keep the dialog open so they can try again or cancel.
      setDeleteError(err.message || "Couldn't delete that tenancy. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* ---- Header ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            {tenancies.length} {tenancies.length === 1 ? 'tenancy' : 'tenancies'}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">My tenancies</h1>
          <p className="mt-1 text-slate-600">
            The basics of each agreement. Use a nickname, never your full address.
          </p>
        </div>
        {editing !== 'new' && (
          <button onClick={() => { setNotice(null); setEditing('new'); }} className={`${buttonClass} inline-flex items-center gap-2`}>
            <span aria-hidden="true" className="text-lg leading-none">+</span> Add a tenancy
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium text-teal-800 ring-1 ring-teal-100">
          {notice}
        </p>
      )}

      {/* ---- Tiles ---- */}
      {tenancies.length > 0 && (
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tenancies.map((t) =>
            editing === t.id ? (
              <li key={t.id} className="md:col-span-2 xl:col-span-3">
                <TenancyForm
                  title={`Edit ${t.nickname}`}
                  initial={t}
                  knownIds={tenancies.map((x) => x.id)}
                  onSaved={(saved) => onSaved(saved, false)}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <li key={t.id}>
                <TenancyTile
                  t={t}
                  isCurrent={current?.id === t.id}
                  showCurrent={tenancies.length > 1}
                  onEdit={() => { setNotice(null); setEditing(t.id); }}
                  onDelete={canDelete ? () => askDelete(t) : null}
                  onStatus={canDelete ? () => { setNotice(null); setStatusError(null); setPendingStatus(t); } : null}
                  onMakeCurrent={() => setCurrentId(t.id)}
                />
              </li>
            )
          )}
        </ul>
      )}

      {/* ---- New tenancy: always added at the bottom ---- */}
      {editing === 'new' && (
        <div ref={newFormRef}>
          <TenancyForm
            title={tenancies.length === 0 ? 'Add your tenancy' : 'Add a tenancy'}
            initial={null}
            knownIds={tenancies.map((x) => x.id)}
            onSaved={(saved) => onSaved(saved, true)}
            onCancel={tenancies.length > 0 ? () => setEditing(null) : null}
          />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingStatus)}
        tone={pendingStatus?.status === 'ACTIVE' ? 'danger' : 'primary'}
        title={pendingStatus?.status === 'ACTIVE' ? 'Mark this tenancy as ended?' : 'Mark this tenancy as active again?'}
        message={pendingStatus?.status === 'ACTIVE'
          ? "Reminder emails stop. 90 days from now, the text of its agreement and letters is deleted. Confirmed terms and dates stay until you delete the tenancy. You can undo this before then."
          : 'Reminder emails start again, and its documents are kept while it is active.'}
        confirmLabel={pendingStatus?.status === 'ACTIVE' ? 'Mark as ended' : 'Mark as active'}
        busy={statusBusy}
        error={statusError}
        onConfirm={confirmStatus}
        onCancel={() => setPendingStatus(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this tenancy?"
        message={
          pendingDelete && (
            <>
              <strong className="font-semibold text-slate-800">{pendingDelete.nickname}</strong> ({pendingDelete.postcode})
              will be deleted, together with its key dates and uploaded documents. This can't be undone.
            </>
          )
        }
        confirmLabel="Delete tenancy"
        busy={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

function TenancyTile({ t, isCurrent, showCurrent, onEdit, onDelete, onStatus, onMakeCurrent }) {
  return (
    <article
      id={`tenancy-${t.id}`}
      aria-label={t.nickname}
      className={`flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ${
        isCurrent && showCurrent ? 'ring-2 ring-teal-600' : 'ring-slate-200/70'
      }`}
    >
      <div className="relative bg-linear-to-br from-teal-700 to-teal-600 px-5 py-4 text-white">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
            <HouseIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold">{t.nickname}</h2>
            <p className="text-sm text-teal-100">{t.postcode}</p>
          </div>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
            t.status === 'ACTIVE' ? 'bg-white/20 text-white' : 'bg-slate-900/30 text-teal-50'
          }`}>
            {t.status === 'ACTIVE' ? 'Active' : 'Ended'}
          </span>
        </div>
        {isCurrent && showCurrent && (
          <span className="mt-3 inline-block rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-teal-800">
            Showing on Home
          </span>
        )}
      </div>

      <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 text-sm">
        <div className="col-span-2">
          <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            <PoundIcon className="h-3.5 w-3.5" /> Rent
          </dt>
          <dd className="mt-0.5 text-2xl font-bold text-slate-900">
            {money(t.rentPence)}
            <span className="ml-1 text-sm font-medium text-slate-500">/{t.rentFrequency === 'WEEKLY' ? 'week' : 'month'}</span>
          </dd>
          <dd className="text-slate-600">{rentRule(t)}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            <CalendarIcon className="h-3.5 w-3.5" /> Started
          </dt>
          <dd className="mt-0.5 font-medium text-slate-800">{longDate(t.startDate)}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
            <ShieldIcon className="h-3.5 w-3.5" /> Deposit
          </dt>
          <dd className="mt-0.5 font-medium text-slate-800">
            {t.depositPence != null ? money(t.depositPence) : 'Not added'}
          </dd>
          {t.depositScheme && <dd className="text-xs text-slate-500">{t.depositScheme}</dd>}
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
        <button onClick={onEdit} aria-label={`Edit ${t.nickname}`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50">
          <PencilIcon className="h-4 w-4" /> Edit
        </button>
        {showCurrent && !isCurrent && (
          <button onClick={onMakeCurrent} className="rounded-lg px-3 py-1.5 text-sm font-medium text-teal-700 hover:bg-teal-50">
            Show on Home
          </button>
        )}
        {onStatus && (
          <button onClick={onStatus} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
            {t.status === 'ACTIVE' ? 'Mark as ended' : 'Mark as active'}
          </button>
        )}
        {onDelete && <button onClick={onDelete} aria-label={`Delete ${t.nickname}`}
          className="ml-auto rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-red-50 hover:text-red-700">
          Delete
        </button>}
      </div>
    </article>
  );
}

// Add or edit one tenancy. `initial` null = add.
function TenancyForm({ title, initial, knownIds, onSaved, onCancel }) {
  const [tenancyId, setTenancyId] = useState(initial?.id ?? null);
  const [form, setForm] = useState(initial ? fromServer(initial) : EMPTY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false); // couldn't confirm a create, and couldn't check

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
      lastRentIncrease: form.lastRentIncrease || null,
    };
    try {
      const { tenancy } = tenancyId ? await updateTenancy(tenancyId, body) : await createTenancy(body);
      await onSaved(tenancy); // keeps the loader up until the list shows it
    } catch (err) {
      // A create with no clear answer (network drop or server error) may still
      // have saved. Ask the server before allowing another create: if a
      // tenancy we didn't know about now exists, the retry updates it instead
      // of making a duplicate.
      const uncertainCreate = !tenancyId && !(err.status >= 400 && err.status < 500);
      if (uncertainCreate) {
        try {
          const { tenancies } = await listTenancies();
          const made = tenancies.find((t) => !knownIds.includes(t.id));
          if (made) setTenancyId(made.id);
          setMessage("Couldn't confirm your tenancy was saved. Please save again.");
        } catch {
          setLost(true);
        }
        return;
      }
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (lost) {
    return (
      <div role="alert" className="space-y-3 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200/70">
        <p className="text-red-700">We couldn't check whether your tenancy was saved. Reload the page to see.</p>
        <button onClick={() => window.location.reload()} className={buttonClass}>Reload</button>
      </div>
    );
  }

  const weekly = form.rentFrequency === 'WEEKLY';
  const err = (k) => errors[k]?.[0];

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-teal-200">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <HouseIcon className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500">Use a nickname like "Flat 2", not your address.</p>
        </div>
      </div>

      {/* While saving (the free server can take a few seconds), a loader
          covers the page until the saved tenancy is shown. */}
      {busy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/85 backdrop-blur-sm">
          <PageLoader label="Saving your tenancy" />
        </div>
      )}
      {/* Fields are locked while saving, so the reply can't overwrite newer edits. */}
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
              {WEEKDAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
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
        <Field label="Last rent increase (optional)" error={err('lastRentIncrease')}>
          <input type="date" className={inputClass}
            value={form.lastRentIncrease} onChange={set('lastRentIncrease')} />
        </Field>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={`${buttonClass} inline-flex items-center gap-2`}>
          {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />}
          {busy ? 'Saving…' : 'Save tenancy'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy}
            className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
            Cancel
          </button>
        )}
        {message && (
          <p role="status" className="text-sm text-red-700">{message}</p>
        )}
      </div>
    </form>
  );
}
