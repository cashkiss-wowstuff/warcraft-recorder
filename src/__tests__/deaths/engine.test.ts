import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

describe('death engine debuff lookback', () => {
  test('includes debuffs active at death and removed within the last 3s', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-death-engine-'));
    const logFile = path.join(dir, 'WoWCombatLog-120826_203900.txt');
    const base = Date.UTC(2026, 11, 8, 20, 39, 0) + 5 * 3600_000;
    const stamp = (offsetMs: number) => {
      const d = new Date(base + offsetMs - 5 * 3600_000);
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const mm = String(d.getUTCMinutes()).padStart(2, '0');
      const ss = String(d.getUTCSeconds()).padStart(2, '0');
      const ms = String(d.getUTCMilliseconds()).padStart(3, '0');
      return `12/8/2026 ${hh}:${mm}:${ss}.${ms}-5`;
    };
    const aura = (
      offsetMs: number,
      event: string,
      id: number,
      name: string,
      srcGuid = 'Creature-1',
      srcName = 'Boss',
    ) =>
      `${stamp(offsetMs)}  ${event},${srcGuid},"${srcName}",0x10,0x0,Player-1,"Tester",0x511,0x0,${id},"${name}",0x20,DEBUFF`;
    const lines = [
      `${stamp(0)}  ENCOUNTER_START,1234,"Test Boss",16,20,3004`,
      aura(500, 'SPELL_AURA_APPLIED', 998, 'Too Early', 'Creature-1', 'Boss'),
      aura(
        5000,
        'SPELL_AURA_APPLIED',
        999,
        'Recent Debuff',
        'Creature-1',
        'Boss',
      ),
      aura(6000, 'SPELL_AURA_REMOVED', 998, 'Too Early', 'Creature-1', 'Boss'),
      aura(
        8000,
        'SPELL_AURA_APPLIED',
        997,
        'Active Debuff',
        'Creature-1',
        'Boss',
      ),
      aura(
        8500,
        'SPELL_AURA_APPLIED',
        996,
        'Self Debuff',
        'Player-9',
        'Tester',
      ),
      aura(
        8800,
        'SPELL_AURA_APPLIED',
        995,
        'Near Death Debuff',
        'Creature-1',
        'Boss',
      ),
      aura(
        9500,
        'SPELL_AURA_REMOVED',
        999,
        'Recent Debuff',
        'Creature-1',
        'Boss',
      ),
      aura(
        9960,
        'SPELL_AURA_REMOVED',
        995,
        'Near Death Debuff',
        'Creature-1',
        'Boss',
      ),
      `${stamp(10000)}  UNIT_DIED,0x0,0x0,0x0,0x0,Player-1,"Tester",0x511,0x0,0`,
    ];
    fs.writeFileSync(logFile, `${lines.join('\n')}\n`, 'utf8');

    try {
      const res = await analyzePull({
        logFile,
        pullStartMs: base,
        pullDurationSec: 15,
        encounterId: 1234,
        ownPlayerName: 'Tester',
        ownPlayerGuid: 'Player-1',
      });

      expect(res.deaths).toHaveLength(1);
      const death = res.deaths[0];
      expect(death.timestamp).toBeCloseTo(10, 2);
      expect(death.debuffs.map((d) => d.id)).toEqual([997, 995, 999]);

      const nearDeath = death.debuffs.find((d) => d.id === 995)!;
      expect(nearDeath.name).toBe('Near Death Debuff');
      expect(nearDeath.appliedAt).toBeCloseTo(8.8, 2);
      expect(nearDeath.removedAt).toBeUndefined();

      const recent = death.debuffs.find((d) => d.id === 999)!;
      expect(recent.name).toBe('Recent Debuff');
      expect(recent.sourceName).toBe('Boss');
      expect(recent.appliedAt).toBeCloseTo(5, 2);
      expect(recent.removedAt).toBeCloseTo(9.5, 2);

      const active = death.debuffs.find((d) => d.id === 997)!;
      expect(active.appliedAt).toBeCloseTo(8, 2);
      expect(active.removedAt).toBeUndefined();

      expect(death.debuffs.some((d) => d.id === 998)).toBe(false);
      expect(death.debuffs.some((d) => d.id === 996)).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('death engine self-resurrection evidence', () => {
  test('marks only shaman deaths followed by Reincarnation and marks Restitution', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-death-engine-'));
    const logFile = path.join(dir, 'WoWCombatLog-120826_203900.txt');
    const base = Date.UTC(2026, 11, 8, 20, 39, 0) + 5 * 3600_000;
    const stamp = (offsetMs: number) => {
      const d = new Date(base + offsetMs - 5 * 3600_000);
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const mm = String(d.getUTCMinutes()).padStart(2, '0');
      const ss = String(d.getUTCSeconds()).padStart(2, '0');
      const ms = String(d.getUTCMilliseconds()).padStart(3, '0');
      return `12/8/2026 ${hh}:${mm}:${ss}.${ms}-5`;
    };
    const cast = (
      offsetMs: number,
      guid: string,
      name: string,
      id: number,
      spell: string,
    ) =>
      `${stamp(offsetMs)}  SPELL_CAST_SUCCESS,${guid},"${name}",0x511,0x0,${guid},"${name}",0x511,0x0,${id},"${spell}",0x0,0x0`;
    const lines = [
      `${stamp(0)}  ENCOUNTER_START,1234,"Test Boss",16,20,3004`,
      `${stamp(10000)}  UNIT_DIED,0x0,0x0,0x0,0x0,Player-1,"Shaman",0x511,0x0,0`,
      cast(11000, 'Player-1', 'Shaman', 21169, 'Reincarnation'),
      `${stamp(20000)}  UNIT_DIED,0x0,0x0,0x0,0x0,Player-2,"Hero",0x511,0x0,0`,
      `${stamp(30000)}  SPELL_AURA_APPLIED,Player-3,"Priest",0x511,0x0,Player-3,"Priest",0x511,0x0,211319,"Restitution",0x20,BUFF`,
    ];
    fs.writeFileSync(logFile, `${lines.join('\n')}\n`, 'utf8');

    try {
      const res = await analyzePull({
        logFile,
        pullStartMs: base,
        pullDurationSec: 35,
        encounterId: 1234,
        ownPlayerName: 'Tester',
        ownPlayerGuid: 'Player-1',
      });
      const byGuid = Object.fromEntries(res.deaths.map((d) => [d.guid, d]));
      expect(byGuid['Player-1'].selfResurrection).toBe('reincarnation');
      expect(byGuid['Player-2'].selfResurrection).toBeUndefined();
      expect(byGuid['Player-3'].selfResurrection).toBe('restitution');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
