const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { readBaseVersion, validateForkVersion } = require('./forkVersion');

const repoRoot = path.join(__dirname, '../..');

function getUnsignedBuildConfig(buildConfig) {
  const config = JSON.parse(JSON.stringify(buildConfig));

  if (config.win != null) {
    delete config.win.signtoolOptions;
  }

  return config;
}

function createUnsignedConfigFile() {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
  );
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'warcraft-recorder-fork-'),
  );
  const configPath = path.join(tempDir, 'electron-builder.json');

  fs.writeFileSync(
    configPath,
    JSON.stringify(getUnsignedBuildConfig(packageJson.build), null, 2),
  );

  return {
    configPath,
    cleanup: () => fs.rmSync(tempDir, { recursive: true, force: true }),
  };
}

function getPackageSteps(version, { unsignedConfigPath } = {}) {
  const node = process.execPath;
  const builderArgs = [
    path.join(repoRoot, 'node_modules/electron-builder/cli.js'),
    'build',
    '--publish',
    'never',
    `--config.extraMetadata.version=${version}`,
  ];

  if (unsignedConfigPath) {
    builderArgs.push('--config', unsignedConfigPath);
  }

  return [
    {
      name: 'clean',
      command: node,
      args: [
        path.join(repoRoot, 'node_modules/ts-node/dist/bin.js'),
        path.join(repoRoot, '.erb/scripts/clean.js'),
      ],
    },
    {
      name: 'build',
      command: node,
      args: [
        path.join(repoRoot, 'node_modules/electron-vite/bin/electron-vite.js'),
        'build',
      ],
    },
    {
      name: 'package',
      command: node,
      args: builderArgs,
    },
  ];
}

function packageFork(argv) {
  const [versionArg, ...options] = argv;
  const unsigned = options.includes('--unsigned');
  const unknownOptions = options.filter((option) => option !== '--unsigned');

  if (!versionArg || unknownOptions.length > 0) {
    throw new Error(
      'Usage: npm run package:fork -- <major>.<minor>.<patch>-fork.<positive integer> [--unsigned]',
    );
  }

  const baseVersion = readBaseVersion();
  const version = validateForkVersion(versionArg, baseVersion);
  const unsignedConfig = unsigned ? createUnsignedConfigFile() : null;

  console.info(
    `Packaging fork version ${version} from committed upstream base ${baseVersion}${unsigned ? ' (unsigned)' : ''}.`,
  );

  try {
    const steps = getPackageSteps(version, {
      unsignedConfigPath: unsignedConfig?.configPath,
    });

    for (const step of steps) {
      console.info(`[package:fork] ${step.name}`);
      const result = spawnSync(step.command, step.args, {
        cwd: repoRoot,
        stdio: 'inherit',
      });

      if (result.error) {
        throw result.error;
      }

      if (result.status !== 0) {
        return result.status ?? 1;
      }
    }
  } finally {
    unsignedConfig?.cleanup();
  }

  return 0;
}

function main() {
  try {
    process.exitCode = packageFork(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  getPackageSteps,
  getUnsignedBuildConfig,
};
