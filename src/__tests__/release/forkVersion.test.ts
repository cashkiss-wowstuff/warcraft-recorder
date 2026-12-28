const { validateForkVersion } = require('../../../.erb/scripts/forkVersion');
const {
  getPackageSteps,
  getUnsignedBuildConfig,
} = require('../../../.erb/scripts/packageFork');
const base = '7.16.2';
const invalidMessage = (version: unknown) =>
  `Invalid fork version "${version ?? ''}". Expected <major>.<minor>.<patch>-fork.<positive integer>.`;

describe('fork version validation', () => {
  test.each(['7.16.3-fork.1', '7.16.2-fork.12', '8.0.0-fork.3'])(
    'accepts %s for base 7.16.2',
    (version) => {
      expect(validateForkVersion(version, base)).toBe(version);
    },
  );
  test.each([
    undefined,
    '',
    '7.16.2',
    '7.16.2-beta.1',
    '7.16.2-fork',
    '7.16.2-fork.0',
    '7.16.2-fork.01',
    '7.16.2-fork.abc',
    'v7.16.3-fork.1',
    '7.16.3-fork.1+build',
  ])('rejects %s for base 7.16.2', (version) => {
    expect(() => validateForkVersion(version, base)).toThrow(
      invalidMessage(version),
    );
  });
  test('rejects a fork whose core is below the committed base', () => {
    expect(() => validateForkVersion('7.16.1-fork.1', base)).toThrow(
      'Fork version 7.16.1-fork.1 has core 7.16.1, below committed upstream version 7.16.2.',
    );
  });
});

describe('fork package steps', () => {
  test('stamps the version on the builder and keeps publishing disabled', () => {
    const version = '7.16.3-fork.1';
    const args = getPackageSteps(version).at(-1).args;
    expect(args.slice(1)).toEqual([
      'build',
      '--publish',
      'never',
      `--config.extraMetadata.version=${version}`,
    ]);
    expect(args).not.toContain('--config');
  });
  test('uses a signing-free config only for an unsigned build', () => {
    const configPath = 'C:\\temp\\electron-builder.json';
    const builderStep = getPackageSteps('7.16.3-fork.1', {
      unsignedConfigPath: configPath,
    }).at(-1);
    expect(builderStep.args).toEqual(
      expect.arrayContaining(['--config', configPath]),
    );
    const buildConfig = {
      appId: 'org.WarcraftRecorder',
      win: {
        icon: 'assets/icon.png',
        signtoolOptions: { certificateSubjectName: 'Warcraft Recorder LTD' },
      },
    };
    const unsignedConfig = getUnsignedBuildConfig(buildConfig);
    expect(unsignedConfig.win.signtoolOptions).toBeUndefined();
    expect(unsignedConfig.win.icon).toBe('assets/icon.png');
    expect(buildConfig.win.signtoolOptions).toBeDefined();
  });
});
