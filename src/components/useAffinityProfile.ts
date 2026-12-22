"use client"

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Job } from "@/lib/jobTypes";
import { buildAffinityFn, readAffinityProfile, type AffinityProfile } from "@/lib/jobAffinity";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useAffinityProfile(): ((job: Job) => number) | null {
	const [profile, setProfile] = useState<AffinityProfile | null>(null);

	useIsomorphicLayoutEffect(() => {
		const stored = readAffinityProfile();
		if (stored) setProfile(stored);
	}, []);

	return useMemo(() => (profile ? buildAffinityFn(profile) : null), [profile]);
}
