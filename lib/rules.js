// Which rules the reviewer saved through Nailr. Only these count toward the agent's room (FREEDOM in lib/format.js).
// The rules file sits in the project, where the agent can write, so a line in it does not prove who wrote it. The record
// of saved rules is in the user's home folder (~/.nailr/saved-rules.json), outside the folder a started agent may edit.
// It holds a hash of each rule, by rules file. A rule changed outside Nailr no longer matches its hash, so it stops counting.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const keyOf = rule => crypto.createHash('sha256').update(String(rule).replace(/ · \d{4}-\d\d-\d\d\]/, ']').trim()).digest('hex').slice(0, 16);   // the date is not part of the rule (as in appendDesignRule)
const read = file => { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; } };
const keysOf = (all, rulesFile) => new Set(Array.isArray(all[rulesFile]) ? all[rulesFile] : []);
// list: the rules now in the file. Counts each saved rule once, however often the file repeats it.
function savedCount(file, rulesFile, list) {
  const keys = keysOf(read(file), rulesFile);
  return new Set(list.map(keyOf).filter(k => keys.has(k))).size;
}
// add, drop: rule texts without the "- ". Returns false when the record could not be written; the rule itself is still saved.
function markRules(file, rulesFile, { add, drop }) {
  const all = read(file), keys = keysOf(all, rulesFile);
  if (drop !== undefined) keys.delete(keyOf(drop));
  if (add !== undefined) keys.add(keyOf(add));
  all[rulesFile] = [...keys];
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all, null, 2)); return true; } catch { return false; }
}
module.exports = { savedCount, markRules };
