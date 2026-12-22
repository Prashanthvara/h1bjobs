export const MAX_VISIBLE_OPTIONS = 50;

export function getVisibleOptions<T extends { value: string; label: string }>(
	options: readonly T[],
	query: string,
	selectedValue?: string
): { visible: T[]; total: number } {
	const needle = query.trim().toLowerCase();
	const matches = needle
		? options.filter((option) => option.label.toLowerCase().includes(needle))
		: options;

	const visible = matches.slice(0, MAX_VISIBLE_OPTIONS);
	if (selectedValue && matches.length > visible.length) {
		const index = matches.findIndex((option) => option.value === selectedValue);
		if (index >= MAX_VISIBLE_OPTIONS) {
			visible.pop();
			visible.unshift(matches[index]);
		}
	}

	return { visible, total: matches.length };
}
