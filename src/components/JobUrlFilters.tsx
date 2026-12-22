"use client"

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { parseJobUrlFilters, type JobUrlFilterValues } from "@/lib/jobUrlFilters";

interface JobUrlFiltersProps {
	onFilters: (values: JobUrlFilterValues) => void;
}

export function JobUrlFilters({ onFilters }: JobUrlFiltersProps) {
	const searchParams = useSearchParams();

	useEffect(() => {
		onFilters(parseJobUrlFilters(new URLSearchParams(searchParams.toString())));
	}, [searchParams, onFilters]);

	return null;
}
