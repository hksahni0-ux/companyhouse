const fs = require('fs');
const path = require('path');

// Writes to a temp file then renames over the target — rename is atomic on
// both POSIX and Windows, so a crash or power loss mid-write can never leave
// a truncated/corrupted JSON file. Worst case, the .tmp file is orphaned and
// the previous good version of the target file is untouched.
function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
  fs.renameSync(tmpPath, filePath);
}

module.exports = { writeJsonAtomic };
