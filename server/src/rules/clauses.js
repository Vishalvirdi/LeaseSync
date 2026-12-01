import { RULES_LABEL, SOURCES } from './sources.js';

// Clauses that MAY no longer apply under the rules from 1 May 2026. These are
// plain checks on terms the user confirmed in Review; they flag, they don't
// conclude. Every flag says "may", links to Shelter and shows the rules date.

const CLAUSE_RULES = {
  fixedTerm: {
    kind: 'FIXED_TERM',
    title: 'Fixed-term clause may no longer apply',
    explanation:
      'From 1 May 2026, tenancies in England became rolling (periodic) instead of fixed term. ' +
      'You can usually leave by giving 2 months\' notice, even if the agreement mentions a fixed term.',
  },
  breakClause: {
    kind: 'BREAK_CLAUSE',
    title: 'Break clause may no longer apply',
    explanation:
      'Break clauses in agreements signed before 1 May 2026 can\'t be used. With a rolling tenancy ' +
      'you leave by giving notice instead.',
  },
  rentReview: {
    kind: 'RENT_REVIEW',
    title: 'Rent review clause may no longer apply',
    explanation:
      'Rent review clauses can\'t be used to raise the rent. Increases must follow the once-a-year ' +
      'process, with 2 months\' notice on the official form.',
  },
};

/**
 * @param {{ key: string, value: unknown, quote: string, page: number, documentId?: string }[]} terms
 *   confirmed terms (value = the confirmed or edited value)
 * @returns flags for clauses the agreement mentions (value true)
 */
export function outdatedClauseFlags(terms) {
  const flags = [];
  for (const [key, rule] of Object.entries(CLAUSE_RULES)) {
    const term = terms.find((t) => t.key === key && t.value === true);
    if (!term) continue;
    flags.push({
      kind: rule.kind,
      title: rule.title,
      explanation: rule.explanation,
      quote: term.quote,
      page: term.page,
      documentId: term.documentId ?? null,
      source: SOURCES.privateRenting,
      rules: RULES_LABEL,
    });
  }
  return flags;
}
