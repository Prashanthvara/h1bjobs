/**
 * Most options a flat combobox mounts at once.
 *
 * Every mounted row is a cmdk item with its own effects and store
 * subscription, so cost scales with rows rendered, not rows visible in the
 * 300px list. The Skills filter has ~2,250 options; mounting all of them took
 * ~500ms on a 4x-throttled CPU, against ~40ms for 50.
 */
export const MAX_VISIBLE_OPTIONS = 50;

/**
 * The options to mount for a search query, and how many matched in total.
 *
 * The cap applies after the search, so every option stays reachable by typing.
 * A selected option the cap would have cut is moved to the top, so reopening
 * the dropdown still shows what is selected.
 */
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
