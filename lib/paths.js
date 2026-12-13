// Where Nailr keeps its files. New names first; an install from before the rename keeps working,
// because a folder or config file with the old name is used when only the old one exists. Nothing is moved.
const fs = require('fs'), path = require('path'), os = require('os');
const pick = (dir, now, old) => { const n = path.join(dir, now), o = path.join(dir, old); return !fs.existsSync(n) && fs.existsSync(o) ? o : n; };
const homeDir = (home = os.homedir()) => pick(home, '.nailr', '.pin-quiver');           // skins, macros, prefs, config, chrome profile
const storeDir = base => pick(base, '.nailr', '.pins');                                  // rounds, drafts, bridge files, review files
const configFile = dir => pick(dir, 'nailr.config.json', 'pin.config.json');             // repo config
module.exports = { homeDir, storeDir, configFile };
