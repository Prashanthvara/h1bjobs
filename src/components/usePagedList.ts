"use client"

import { useMemo, useState } from "react";

const PAGE_SIZE = 25;

/** One page of `list`, which must keep its identity until its contents change. */
export function usePagedList<T>(list: T[]) {
	const [page, setPage] = useState(1);

	// Back to page 1 whenever the list changes. Done during render so the old page never shows.
	const [pagedList, setPagedList] = useState(list);
	if (pagedList !== list) {
		setPagedList(list);
		setPage(1);
	}

	const items = useMemo(() => list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [list, page]);

	return {
		page,
		pageCount: Math.ceil(list.length / PAGE_SIZE),
		items,
		goToPage: (next: number) => {
			setPage(next);
			// Off the pressed button, which may be about to be disabled, and up to where the view is going.
			document.getElementById("jobs-heading")?.focus({ preventScroll: true });
			document.getElementById("jobs")?.scrollIntoView({ behavior: "smooth" });
		},
	};
}
