/** Keeps "cap-exempt" and "H-1B" from splitting at their hyphens. The words themselves don't change. */
export function UnbrokenTerms({ children }: { children: string }) {
	// The brackets make split() keep the terms, at the odd positions.
	return children.split(/(cap-exempt|H-1Bs?)/i).map((part, index) =>
		index % 2 ? <span key={index} className="whitespace-nowrap">{part}</span> : part
	);
}
