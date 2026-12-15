"use client"

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Job } from "@/lib/jobTypes";
import { buildAffinityFn, readAffinityProfile, type AffinityProfile } from "@/lib/jobAffinity";

/** useLayoutEffect warns on the server. */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Read before the first paint, so returning visitors don't see the list reorder. */
export function useAffinityProfile(): ((job: Job) => number) | null {
	const [profile, setProfile] = useState<AffinityProfile | null>(null);

	useIsomorphicLayoutEffect(() => {
		const stored = readAffinityProfile();
		if (stored) setProfile(stored);
	}, []);

	return useMemo(() => (profile ? buildAffinityFn(profile) : null), [profile]);
}
