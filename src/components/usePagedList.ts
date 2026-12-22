"use client"

import { useMemo, useState } from "react";

const PAGE_SIZE = 25;

export function usePagedList<T>(list: T[]) {
	const [page, setPage] = useState(1);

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
			document.getElementById("jobs-heading")?.focus({ preventScroll: true });
			document.getElementById("jobs")?.scrollIntoView({ behavior: "smooth" });
		},
	};
}
