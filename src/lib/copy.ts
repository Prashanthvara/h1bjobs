export const SITE_NAME = "H1B Cap Exempt Jobs";
export const TAGLINE = "Your Alternative Path to H-1B Sponsorship";
export const HOOK = "Your H-1B plan B.";

export const TERMS = {
	employers: "Employers",
	employer: { placeholder: "Employer", noun: "employer" },
	field: { placeholder: "Field", noun: "field" },
};

export const nameList = new Intl.ListFormat("en-GB");

export function countLabel(count: number, singular: string, plural: string): string {
	return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}
