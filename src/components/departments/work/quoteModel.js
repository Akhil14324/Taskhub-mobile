// Quotes and decisions as the Departments screen shows them. Pure.
export const QUOTE_STATUS = {
  awaited: ['Awaited', 'grey'], received: ['Received', 'blue'], shortlisted: ['Shortlisted', 'purple'],
  selected: ['Selected', 'green'], rejected: ['Rejected', 'red'], expired: ['Expired', 'amber'],
};

export const rupees = (n) => (n === null || n === undefined || n === '' ? '' : `Rs ${Number(n).toLocaleString('en-IN')}`);

/** The amount as the file says it; the number is only for sorting and never replaces the words. */
export const amountOf = (q) => q.amount_text || (q.amount_rupees ? rupees(q.amount_rupees) : '');

/** Cheapest first by the number when there is one; quotes with no number last; the selected quote on top. */
export function sortQuotes(quotes) {
  return [...quotes].sort((a, b) => {
    if ((a.status === 'selected') !== (b.status === 'selected')) return a.status === 'selected' ? -1 : 1;
    const x = a.amount_rupees === null || a.amount_rupees === undefined ? Infinity : Number(a.amount_rupees);
    const y = b.amount_rupees === null || b.amount_rupees === undefined ? Infinity : Number(b.amount_rupees);
    return x === y ? a.id - b.id : x - y;
  });
}

/** Valid until is in the past. */
export const lapsed = (q, today) => !!q.valid_until && q.valid_until < today && q.status !== 'selected';
