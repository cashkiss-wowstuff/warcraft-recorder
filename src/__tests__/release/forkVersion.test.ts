const { validateForkVersion } = require('../../../.erb/scripts/forkVersion');
const {
  getPackageSteps,
  getUnsignedBuildConfig,
} = require('../../../.erb/scripts/packageFork');

describe('fork version validation', () => {
  test.each(['7.16.3-fork.1', '7.16.2-fork.12', '8.0.0-fork.3'])(
    'accepts %s for base 7.16.2',
    (version) => {
      expect(validateForkVersion(version, '7.16.2')).toBe(version);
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
    '7.16.1-fork.1',
    'v7.16.3-fork.1',
    '7.16.3-fork.1+build',
  ])('rejects %s for base 7.16.2', (version) => {
    expect(() => validateForkVersion(version, '7.16.2')).toThrow();
  });
});

describe('fork package steps', () => {
  test('stamps the version on the builder and keeps publishing disabled', () => {
    const version = '7.16.3-fork.1';
    const steps = getPackageSteps(version);
    const builderStep = steps[steps.length - 1];

    expect(builderStep.args).toEqual(
      expect.arrayContaining([
        'build',
        '--publish',
        'never',
        `--config.extraMetadata.version=${version}`,
      ]),
    );
    expect(builderStep.args).not.toContain('--config');
  });

  test('uses a signing-free config only for an unsigned build', () => {
    const configPath = 'C:\\temp\\electron-builder.json';
    const steps = getPackageSteps('7.16.3-fork.1', {
      unsignedConfigPath: configPath,
    });
    const builderStep = steps[steps.length - 1];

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
