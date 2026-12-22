import fs from 'node:fs';
import { analyzePull } from 'main/deaths/engine';
import { findLogFileForPull } from 'main/deaths/logFile';

const LOGS_DIR = 'D:\\World of Warcraft\\_retail_\\Logs';

const hasLogs = fs.existsSync(LOGS_DIR);

const describeIfLogs = hasLogs ? describe : describe.skip;

describeIfLogs('death engine on local combat logs', () => {
  jest.setTimeout(60_000);

  test("Nek'zali Mythic kill: own death", async () => {
    // 2026-12-08 20-39-01 - Normpabo - Nek'zali the Soulcoiler [M] (Kill)
    const pullStartMs = 1796780340000;
    const logFile = findLogFileForPull(LOGS_DIR, pullStartMs);
    expect(logFile).toBeTruthy();

    const res = await analyzePull({
      logFile: logFile!,
      pullStartMs,
      pullDurationSec: 325,
      encounterId: 3470,
      ownPlayerName: 'Normpabo',
      ownPlayerGuid: 'Player-162-0C22CD6D',
      specByGuid: { 'Player-162-0C22CD6D': 254 },
    });

    console.log(
      JSON.stringify(
        {
          summary: res.deaths.map((d) => ({
            name: d.name,
            timestamp: d.timestamp,
            isOwn: d.isOwn,
            kb: d.killingBlow?.abilityName,
          })),
          own: res.deaths.find((d) => d.isOwn),
        },
        null,
        2,
      ),
    );

    expect(res.encounterId).toBe(3470);
    expect(res.encounterName).toBe("Nek'zali the Soulcoiler");
    expect(res.deaths.length).toBeGreaterThanOrEqual(10);

    const own = res.deaths.find((d) => d.isOwn);
    expect(own).toBeTruthy();
    expect(own!.timestamp).toBeCloseTo(156.12, 1);
    expect(own!.killingBlow?.abilityName).toBe('Uncoiling');
    expect(own!.killingBlow?.hpAfter).toBe(0);
    expect(own!.hpBefore).toBeGreaterThan(0);
    expect(own!.maxHp).toBe(1052172);
    expect(own!.nearbyDeaths.length).toBeGreaterThanOrEqual(5);
    expect(own!.defensiveOptions.length).toBeGreaterThan(0);
    expect(
      own!.defensiveOptions.some((o) => o.name === 'Aspect of the Turtle'),
    ).toBe(true);
  });

  test("Kith'ix Mythic wipe: own death", async () => {
    // 2026-12-15 21-31-29 - Normw - Kith'ix [M] (Wipe)
    const pullStartMs = 1797388288000;
    const logFile = findLogFileForPull(LOGS_DIR, pullStartMs);
    expect(logFile).toBeTruthy();

    const res = await analyzePull({
      logFile: logFile!,
      pullStartMs,
      pullDurationSec: 254,
      encounterId: 3513,
      ownPlayerName: 'Normw',
      ownPlayerGuid: 'Player-162-0C0B93A9',
      specByGuid: { 'Player-162-0C0B93A9': 266 },
    });

    console.log(
      JSON.stringify(
        {
          logFile,
          deaths: res.deaths.length,
          own: res.deaths.find((d) => d.isOwn),
        },
        null,
        2,
      ),
    );

    expect(res.encounterId).toBe(3513);
    expect(res.encounterName).toBe("Kith'ix");
    expect(res.deaths.length).toBeGreaterThanOrEqual(15);

    const own = res.deaths.find((d) => d.isOwn);
    expect(own).toBeTruthy();
    expect(own!.timestamp).toBeGreaterThan(235);
    expect(own!.timestamp).toBeLessThan(241);
    expect(own!.killingBlow).toBeTruthy();
    expect(own!.defensiveOptions.length).toBeGreaterThan(0);
    const darkPact = own!.defensiveOptions.find((o) => o.name === 'Dark Pact');
    expect(darkPact).toBeTruthy();
    expect(darkPact!.state).toBe('cooldown');
    expect(darkPact!.remainingSec).toBeGreaterThan(0);
  });
});
