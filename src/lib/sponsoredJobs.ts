// NOTE: constructed referral URLs matching the redirect pattern of the
// activated short link t.mercor.com/Ie5Nv. When per-listing short links are
// activated in the Mercor dashboard (work.mercor.com -> Referrals), swap the
// `url` values here — one-line edits, no component changes.
const MERCOR_REFERRAL_CODE = "6bea186e-1c4c-4d10-b36b-02687e8ceb1d";

function mercorUrl(listingId: string): string {
    return `https://work.mercor.com/jobs/${listingId}?referralCode=${MERCOR_REFERRAL_CODE}&utm_source=referral&utm_medium=direct&utm_campaign=job&utm_content=${listingId}`;
}

// Pool refreshed 2026-08-01: four of the original six listings had closed
// (`disableApplications: true` in the listing payload — note that `status`
// stays "active" on closed listings, so it is not a usable signal). Run
// `npm run check:sponsored` to catch the next expiry before visitors do.
//
// Entries marked "evergreen" are Mercor Talent Network listings, which stay
// open indefinitely; the rest are campaign listings tied to a client
// engagement and close when it fills. The mix is deliberate: evergreen
// entries keep the pool alive, campaign entries pay better.
//
// None of these carry a location restriction. Per Mercor's referral policy,
// unrestricted listings default to US / Canada / UK / EU applicants.
const LISTINGS = [
    { id: "list_AAABnJzK0z1CNefOyERAAb9m", title: "Physician Talent Network", pay: "$110–$250 / hr", field: "Medicine" }, // evergreen
    { id: "list_AAABnJzIt-SOsdwOeF5Ebarf", title: "Machine Learning Engineer", pay: "$70–$250 / hr", field: "Machine Learning" }, // evergreen
    { id: "list_AAABn02PonKDTUdSiy5GwoHg", title: "Data Science Expert", pay: "$120–$170 / hr", field: "Data Science" },
    { id: "list_AAABnkZ4wiDh3d6MuLhH-LCo", title: "Research Physics Expert", pay: "$80–$135 / hr", field: "Physics" },
    { id: "list_AAABnonIKKQ9b5g5FzJHvZMH", title: "CUDA Engineering Expert", pay: "$80–$100 / hr", field: "GPU Engineering" },
    { id: "list_AAABnJ0CrCN6LLqupi9Bf6jc", title: "Biologist Talent Network", pay: "$60–$80 / hr", field: "Biology" }, // evergreen
];

export const SPONSORED_JOBS = LISTINGS.map(({ id, title, pay, field }) => ({
    id,
    org: "Mercor",
    title,
    pay,
    tags: ["Contract", "AI Evaluation", field, "US · CA · UK · EU"],
    url: mercorUrl(id),
    logoUrl: "/logos/mercor.png",
}));

export type SponsoredJob = (typeof SPONSORED_JOBS)[number];

// Client-side only (Math.random would cause an SSR hydration mismatch).
export function pickTwoSponsoredJobs(): [SponsoredJob, SponsoredJob] {
    const first = Math.floor(Math.random() * SPONSORED_JOBS.length);
    let second = Math.floor(Math.random() * (SPONSORED_JOBS.length - 1));
    if (second >= first) second += 1;
    return [SPONSORED_JOBS[first], SPONSORED_JOBS[second]];
}
