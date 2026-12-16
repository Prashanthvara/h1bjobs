import type { CompanySummary } from "@/lib/companyTypes";

/** Exact name first, then the first company whose name contains, or is contained in, the job's. */
export function findLogo(companies: CompanySummary[], org: string | null): string | null {
    if (!org) return null;
    const key = org.toLowerCase();
    const named = companies.filter((company) => company.logo_url).map((c) => ({ name: c.name.toLowerCase(), logo: c.logo_url }));
    const match = named.find(({ name }) => name === key) ?? named.find(({ name }) => key.includes(name) || name.includes(key));
    return match?.logo ?? null;
}
