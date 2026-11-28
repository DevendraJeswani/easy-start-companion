// node scripts/truth.mjs "<path to Attendee Dataset.xlsx>"   → prints ground-truth metrics as JSON
import { loadWorkbook } from "./lib/load-xlsx.mjs";
import { computeTruth } from "./lib/truth.mjs";
const path = process.argv[2];
if (!path) { console.error("Usage: node scripts/truth.mjs <xlsx>"); process.exit(1); }
const { rows, problems } = loadWorkbook(path);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(JSON.stringify(computeTruth(rows), null, 2));
