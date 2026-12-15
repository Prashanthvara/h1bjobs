import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Variables already in the environment win over both files, and .dev.vars wins over .env.local.
for (const file of ["../.dev.vars", "../.env.local"]) {
    const path = fileURLToPath(new URL(file, import.meta.url));
    if (existsSync(path)) process.loadEnvFile(path);
}

export function fail(message) {
    console.error(message);
    process.exit(1);
}

export function required(name) {
    return process.env[name] || fail(`${name} is not set. Export it, or add it to .dev.vars.`);
}
