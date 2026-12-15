"use client"

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { parseJobUrlFilters, type JobUrlFilterValues } from "@/lib/jobUrlFilters";

interface JobUrlFiltersProps {
	/** Must be stable: it is an effect dependency. */
	onFilters: (values: JobUrlFilterValues) => void;
}

/**
 * A separate component because useSearchParams disables static rendering for everything around it.
 * Applied in an effect so the first render matches the server's HTML.
 */
export function JobUrlFilters({ onFilters }: JobUrlFiltersProps) {
	const searchParams = useSearchParams();

	useEffect(() => {
		onFilters(parseJobUrlFilters(new URLSearchParams(searchParams.toString())));
	}, [searchParams, onFilters]);

	return null;
}
