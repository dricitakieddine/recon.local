const fs = require("fs");
let s = fs.readFileSync("FIXES.md", "utf8");
const map = {
  "\u00e2\u20ac\u201d": "\u2014",
  "\u00e2\u20ac\u201c": "\u2013",
  "\u00e2\u20ac\u00a6": "\u2026",
  "\u00e2\u20ac\u02dc": "\u2018",
  "\u00e2\u20ac\u2122": "\u2019",
  "\u00e2\u20ac\u0153": "\u201c",
  "\u00e2\u20ac\u009d": "\u201d",
  "\u00e2\u2020\u2019": "\u2192",
  "\u00c3\u00a9": "\u00e9",
};
for (const [from, to] of Object.entries(map)) s = s.split(from).join(to);
fs.writeFileSync("FIXES.md", s, "utf8");
console.log(JSON.stringify(s.slice(0, 70)));
console.log("remaining suspicious:", (s.match(/\u00e2\u20ac|\u00c3/g) || []).length);
