/** Words the site repeats, so every page says them the same way. */
export const SITE_NAME = "H1B Cap Exempt Jobs";
export const TAGLINE = "Your Alternative Path to H-1B Sponsorship";
/** The promise on every link preview picture. */
export const HOOK = "Your H-1B plan B.";

export const TERMS = {
	/** The menu links and the tab that lead to /companies. */
	employers: "Employers",
	/** Spread into a Combobox. */
	employer: { placeholder: "Employer", noun: "employer" },
	field: { placeholder: "Field", noun: "field" },
};

/** "1 job", "1,758 jobs". */
export function countLabel(count: number, singular: string, plural: string): string {
	// Fixed locale: the server and browser must format this the same way.
	return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}
