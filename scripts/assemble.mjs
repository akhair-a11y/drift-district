// node scripts/assemble.mjs [out]  ->  writes the whole game as one file (default: src/.assembled.jsx), for linting / tests
import fs from "fs";
import path from "path";
import { inlineIncludes } from "./includes.mjs";
const src = path.resolve("src/DriftDistrict.jsx");
const out = process.argv[2] || "src/.assembled.jsx";
fs.writeFileSync(out, inlineIncludes(fs.readFileSync(src, "utf8"), path.dirname(src)));
console.log("assembled ->", out);
