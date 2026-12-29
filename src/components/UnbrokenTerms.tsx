export function UnbrokenTerms({ children }: { children: string }) {
	return children.split(/(cap-exempt|H-1Bs?|E-Verify)/i).map((part, index) =>
		index % 2 ? <span key={index} className="whitespace-nowrap">{part}</span> : part
	);
}
