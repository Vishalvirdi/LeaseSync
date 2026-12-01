import { addMonths, longDate } from './dates.js';
import { RULES_LABEL, SOURCES } from './sources.js';

// Landlords must have gas appliances and fittings safety-checked every
// 12 months by a Gas Safe registered engineer.

/** The next yearly gas safety check after `lastCheck`. */
export function nextGasSafetyCheck(lastCheck) {
  const date = addMonths(lastCheck, 12);
  return {
    date,
    explanation:
      `Gas safety checks are needed every 12 months. After the check on ${longDate(lastCheck)}, ` +
      `the next is due by ${longDate(date)}. Your landlord arranges it and should give you a copy of the record.`,
    source: SOURCES.gasSafety,
    rules: RULES_LABEL,
  };
}
