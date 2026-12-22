const fs = require('fs');
const path = require('path');
const semver = require('semver');

const repoRoot = path.join(__dirname, '../..');
const appPackagePath = path.join(repoRoot, 'release/app/package.json');
const forkVersionPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-fork\.([1-9]\d*)$/;

function readBaseVersion(packagePath = appPackagePath) {
  const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));

  if (!semver.valid(packageJson.version)) {
    throw new Error(
      `Committed app version "${packageJson.version}" is not valid semver.`,
    );
  }

  return packageJson.version;
}

function validateForkVersion(version, baseVersion) {
  if (!semver.valid(baseVersion)) {
    throw new Error(`Base version "${baseVersion}" is not valid semver.`);
  }

  const match =
    typeof version === 'string' ? forkVersionPattern.exec(version) : null;

  if (!match || !semver.valid(version)) {
    throw new Error(
      `Invalid fork version "${version ?? ''}". Expected <major>.<minor>.<patch>-fork.<positive integer>.`,
    );
  }

  const coreVersion = `${match[1]}.${match[2]}.${match[3]}`;

  if (semver.lt(coreVersion, baseVersion)) {
    throw new Error(
      `Fork version ${version} has core ${coreVersion}, below committed upstream version ${baseVersion}.`,
    );
  }

  return version;
}

module.exports = {
  readBaseVersion,
  validateForkVersion,
};
