// server/scripts/find-bad-routes.js
// Run: node scripts/find-bad-routes.js
// Scans all .js files under server/ (excluding node_modules) and attempts to compile literal route strings
// with path-to-regexp. Reports any that would throw (so you can fix them).

const fs = require("fs");
const path = require("path");
const { pathToRegexp } = require("path-to-regexp");

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      files.push(full);
    }
  }
  return files;
}

const root = path.resolve(__dirname, "..");
const files = walk(root);
const problems = [];

const routeRegex =
  /(?:app|router)\.(get|post|put|delete|patch|use)\s*\(\s*([`'"])([\s\S]*?)\2/gi;

for (const file of files) {
  const txt = fs.readFileSync(file, "utf8");
  let m;
  while ((m = routeRegex.exec(txt)) !== null) {
    const method = m[1];
    const routeStr = m[3];
    const line = txt.slice(0, m.index).split(/\r?\n/).length;
    try {
      // try compile
      pathToRegexp(routeStr);
    } catch (err) {
      problems.push({
        file: path.relative(root, file),
        line,
        route: routeStr,
        error: err.message,
      });
    }
  }
  // also flag any literal http/https occurrences (likely accidental)
  if (/https?:\/\//.test(txt)) {
    problems.push({
      file: path.relative(root, file),
      line: 1,
      route: "(literal http/https found)",
      error: "literal URL detected in source",
    });
  }
}

if (!problems.length) {
  console.log("✅ No problematic route patterns found.");
  process.exit(0);
}

console.log("⚠️  Problematic routes:\n");
for (const p of problems) {
  console.log(`- ${p.file}:${p.line}`);
  console.log(`    route: ${JSON.stringify(p.route)}`);
  console.log(`    error: ${p.error}\n`);
}
process.exit(0);
