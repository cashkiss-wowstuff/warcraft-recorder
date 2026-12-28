import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzePull } from 'main/deaths/engine';
import { findLogFileForPull, findOffsetAtOrAfter } from 'main/deaths/logFile';

type Stamp = (offsetMs: number) => string;

const PULL_START_MS = Date.UTC(2026, 11, 8, 20, 39, 0) + 5 * 3600_000;
const KITH_PULL_START_MS = 1797388288000;
const LOG_NAME = 'WoWCombatLog-120826_203900.txt';
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const stampFor =
  (startMs: number): Stamp =>
  (offsetMs) => {
    const d = new Date(startMs + offsetMs - 5 * 3600_000);
    const date = `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
    return `${date} ${d.toISOString().slice(11, 23)}-5`;
  };

const event = (stamp: Stamp, offsetMs: number, payload: string) =>
  `${stamp(offsetMs)}  ${payload}`;

function logName(startMs: number): string {
  const d = new Date(startMs);
  const p = (n: number) => String(n).padStart(2, '0');
  return `WoWCombatLog-${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getFullYear() % 100)}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.txt`;
}

function writeLog(lines: string[], pullStartMs?: number): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-death-engine-'));
  tempDirs.push(dir);
  const name =
    pullStartMs !== undefined ? logName(pullStartMs - 60_000) : LOG_NAME;
  const logFile = path.join(dir, name);
  fs.writeFileSync(logFile, `${lines.join('\n')}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, 'notes.txt'), '', 'utf8');
  if (pullStartMs !== undefined) {
    fs.writeFileSync(path.join(dir, logName(pullStartMs + 60_000)), '');
  }
  return logFile;
}

const aura = (s: Stamp, t: number, ev: string, id: number, n: string) =>
  event(
    s,
    t,
    `${ev},Creature-1,"Boss",0x10,0x0,Player-1,"Tester",0x511,0x0,${id},"${n}",0x20,DEBUFF`,
  );

const cast = (s: Stamp, t: number, g: string, n: string, sp: string) =>
  event(
    s,
    t,
    `SPELL_CAST_SUCCESS,${g},"${n}",0x511,0x0,${g},"${n}",0x511,0x0,${sp},0x0,0x0`,
  );

const died = (s: Stamp, t: number, g: string, n: string) =>
  event(s, t, `UNIT_DIED,0x0,0x0,0x0,0x0,${g},"${n}",0x511,0x0,0`);

function dmg(s: Stamp, t: number, g: string, n: string, h: unknown[]) {
  const [id, spell, hp, maxHp, amount, overkill] = h as (string | number)[];
  const p: (string | number)[] = [];
  p[0] = 'SPELL_DAMAGE';
  p[1] = 'Creature-1';
  p[2] = '"Boss"';
  p[5] = g;
  p[6] = `"${n}"`;
  p[9] = id;
  p[10] = `"${spell}"`;
  p[14] = hp;
  p[15] = maxHp;
  p[31] = amount;
  p[33] = overkill;
  return event(s, t, p.join(','));
}

describe('death engine on local combat logs', () => {
  test("Nek'zali Mythic kill: own death", async () => {
    const stamp = stampFor(PULL_START_MS);
    const ownGuid = 'Player-162-0C22CD6D';
    const hit = [100, 'Coiling Swipe', 400000, 1052172, 652172, 0];
    const kill = [101, 'Uncoiling', 0, 1052172, 400000, 1234];
    const lines = [
      event(
        stamp,
        0,
        'ENCOUNTER_START,3470,"Nek\'zali the Soulcoiler",16,20,3004',
      ),
      ...[100000, 110000, 120000, 130000].map((ms, i) =>
        died(stamp, ms, `Player-2${i}`, `Early${i}`),
      ),
      died(stamp, 153500, 'Player-30', 'Nearby0'),
      died(stamp, 154500, 'Player-31', 'Nearby1'),
      died(stamp, 155500, 'Player-32', 'Nearby2'),
      dmg(stamp, 156000, ownGuid, 'Normpabo', hit),
      dmg(stamp, 156120, ownGuid, 'Normpabo', kill),
      died(stamp, 156120, ownGuid, 'Normpabo'),
      died(stamp, 156500, 'Player-33', 'Nearby3'),
      died(stamp, 158000, 'Player-34', 'Nearby4'),
    ];
    const logFile = writeLog(lines, PULL_START_MS);
    const selected = findLogFileForPull(path.dirname(logFile), PULL_START_MS);
    expect(selected).toBe(logFile);

    const res = await analyzePull({
      logFile: selected!,
      pullStartMs: PULL_START_MS,
      pullDurationSec: 325,
      encounterId: 3470,
      ownPlayerName: 'Normpabo',
      ownPlayerGuid: ownGuid,
      specByGuid: { [ownGuid]: 254 },
    });

    expect(res.encounterId).toBe(3470);
    expect(res.encounterName).toBe("Nek'zali the Soulcoiler");
    expect(res.deaths).toHaveLength(10);

    const own = res.deaths.find((d) => d.isOwn);
    expect(own).toBeTruthy();
    expect(own!.timestamp).toBeCloseTo(156.12, 1);
    expect(own!.killingBlow?.abilityName).toBe('Uncoiling');
    expect(own!.killingBlow?.hpAfter).toBe(0);
    expect(own!.hpBefore).toBe(400000);
    expect(own!.maxHp).toBe(1052172);
    expect(own!.nearbyDeaths).toHaveLength(5);
    expect(own!.defensiveOptions.length).toBeGreaterThan(0);
    expect(
      own!.defensiveOptions.some((o) => o.name === 'Aspect of the Turtle'),
    ).toBe(true);
  });

  test("Kith'ix Mythic wipe: own death", async () => {
    const stamp = stampFor(KITH_PULL_START_MS);
    const ownGuid = 'Player-162-0C0B93A9';
    const hit = [200, 'Void Rend', 250000, 900000, 100000, 0];
    const kill = [201, 'Void Rend', 0, 900000, 250000, 5000];
    const lines = [
      event(stamp, 0, 'ENCOUNTER_START,3513,"Kith\'ix",16,20,3004'),
      ...Array.from({ length: 14 }, (_, i) =>
        died(stamp, 100000 + i * 5000, `Player-4${i}`, `Ally${i}`),
      ),
      cast(stamp, 220000, ownGuid, 'Normw', '108416,"Dark Pact"'),
      dmg(stamp, 236000, ownGuid, 'Normw', hit),
      dmg(stamp, 238000, ownGuid, 'Normw', kill),
      died(stamp, 238000, ownGuid, 'Normw'),
    ];
    const logFile = writeLog(lines, KITH_PULL_START_MS);
    const selected = findLogFileForPull(
      path.dirname(logFile),
      KITH_PULL_START_MS,
    );
    expect(selected).toBe(logFile);

    const res = await analyzePull({
      logFile: selected!,
      pullStartMs: KITH_PULL_START_MS,
      pullDurationSec: 254,
      encounterId: 3513,
      ownPlayerName: 'Normw',
      ownPlayerGuid: ownGuid,
      specByGuid: { [ownGuid]: 266 },
    });

    expect(res.encounterId).toBe(3513);
    expect(res.encounterName).toBe("Kith'ix");
    expect(res.deaths).toHaveLength(15);

    const own = res.deaths.find((d) => d.isOwn);
    expect(own).toBeTruthy();
    expect(own!.timestamp).toBe(238);
    expect(own!.killingBlow).toBeTruthy();
    expect(own!.defensiveOptions.length).toBeGreaterThan(0);
    const darkPact = own!.defensiveOptions.find((o) => o.name === 'Dark Pact');
    expect(darkPact).toBeTruthy();
    expect(darkPact!.state).toBe('cooldown');
    expect(darkPact!.remainingSec).toBe(42);
  });
});

describe('death engine debuff lookback', () => {
  test('includes debuffs active at death and removed within the last 3s', async () => {
    const stamp = stampFor(PULL_START_MS);
    const lines = [
      event(stamp, 0, 'ENCOUNTER_START,1234,"Test Boss",16,20,3004'),
      aura(stamp, 500, 'SPELL_AURA_APPLIED', 998, 'Too Early'),
      aura(stamp, 5000, 'SPELL_AURA_APPLIED', 999, 'Recent Debuff'),
      aura(stamp, 6000, 'SPELL_AURA_REMOVED', 998, 'Too Early'),
      aura(stamp, 8000, 'SPELL_AURA_APPLIED', 997, 'Active Debuff'),
      event(
        stamp,
        8500,
        'SPELL_AURA_APPLIED,Player-9,"Tester",0x10,0x0,Player-1,"Tester",0x511,0x0,996,"Self Debuff",0x20,DEBUFF',
      ),
      aura(stamp, 8800, 'SPELL_AURA_APPLIED', 995, 'Near Death Debuff'),
      aura(stamp, 9500, 'SPELL_AURA_REMOVED', 999, 'Recent Debuff'),
      aura(stamp, 9960, 'SPELL_AURA_REMOVED', 995, 'Near Death Debuff'),
      died(stamp, 10000, 'Player-1', 'Tester'),
    ];
    const logFile = writeLog(lines);

    const res = await analyzePull({
      logFile,
      pullStartMs: PULL_START_MS,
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
  });
});

describe('death engine self-resurrection evidence', () => {
  test('marks only shaman deaths followed by Reincarnation and marks Restitution', async () => {
    const stamp = stampFor(PULL_START_MS);
    const lines = [
      event(stamp, 0, 'ENCOUNTER_START,1234,"Test Boss",16,20,3004'),
      died(stamp, 10000, 'Player-1', 'Shaman'),
      cast(stamp, 11000, 'Player-1', 'Shaman', '21169,"Reincarnation"'),
      died(stamp, 20000, 'Player-2', 'Hero'),
      event(
        stamp,
        30000,
        'SPELL_AURA_APPLIED,Player-3,"Priest",0x511,0x0,Player-3,"Priest",0x511,0x0,211319,"Restitution",0x20,BUFF',
      ),
    ];
    const logFile = writeLog(lines);

    const res = await analyzePull({
      logFile,
      pullStartMs: PULL_START_MS,
      pullDurationSec: 35,
      encounterId: 1234,
      ownPlayerName: 'Tester',
      ownPlayerGuid: 'Player-1',
    });
    expect(res.deaths).toHaveLength(3);
    const byGuid = Object.fromEntries(res.deaths.map((d) => [d.guid, d]));
    expect(byGuid['Player-1'].selfResurrection).toBe('reincarnation');
    expect(byGuid['Player-2'].selfResurrection).toBeUndefined();
    expect(byGuid['Player-3'].selfResurrection).toBe('restitution');
  });
});

describe('death engine event branches', () => {
  test('tracks damage, auras, casts, boss health and encounter boundaries', async () => {
    const stamp = stampFor(PULL_START_MS);
    const ownGuid = 'Player-1';
    const ownName = 'Tester-Realm';
    const defSpell = '264735,"Survival of the Fittest"';
    const swing: (string | number)[] = [];
    swing[0] = 'SWING_DAMAGE';
    swing[1] = 'Creature-1';
    swing[2] = '"Boss"';
    swing[5] = ownGuid;
    swing[6] = `"${ownName}"`;
    swing[11] = 950000;
    swing[12] = 1000000;
    swing[28] = 50000;
    swing[30] = 0;

    const lines = [
      cast(stamp, -5000, ownGuid, ownName, defSpell),
      event(stamp, 2000, 'ENCOUNTER_START,1234,"Test Boss",16,20,3004'),
      cast(stamp, 7000, ownGuid, ownName, defSpell),
      dmg(stamp, 10000, 'Creature-99', 'Boss', [
        10,
        'Boss Hit',
        900000,
        1000000,
        100000,
        0,
      ]),
      dmg(stamp, 11000, 'Creature-99', 'Boss', [
        11,
        'Boss Hit',
        700000,
        900000,
        100000,
        0,
      ]),
      dmg(stamp, 12000, 'Creature-100', 'Add', [
        12,
        'Add Hit',
        400000,
        500000,
        100000,
        0,
      ]),
      dmg(stamp, 13000, 'Creature-101', 'Big Boss', [
        13,
        'Big Hit',
        1800000,
        2000000,
        200000,
        0,
      ]),
      dmg(stamp, 13500, 'Creature-102', 'Zero', [14, 'Zero Hit', 0, 0, 0, 0]),
      event(stamp, 14000, swing.join(',')),
      cast(stamp, 37000, ownGuid, ownName, defSpell),
      aura(stamp, 50000, 'SPELL_AURA_APPLIED', 555, 'Boss Debuff'),
      aura(stamp, 51000, 'SPELL_AURA_APPLIED', 555, 'Boss Debuff Updated'),
      aura(stamp, 52000, 'SPELL_AURA_REFRESH', 555, 'Boss Debuff Updated'),
      event(
        stamp,
        53000,
        'SPELL_AURA_APPLIED,Creature-1,"Boss",0x10,0x0,Creature-1,"Boss",0x511,0x0,777,"Enemy Aura",0x20,DEBUFF',
      ),
      ...Array.from({ length: 85 }, (_, i) =>
        cast(stamp, 70000 + i * 100, ownGuid, ownName, '999,"Filler"'),
      ),
      ...Array.from({ length: 17 }, (_, i) =>
        dmg(stamp, 90000 + i * 200, ownGuid, ownName, [
          200 + i,
          'Tick',
          1000000 - i * 1000,
          1000000,
          1000,
          0,
        ]),
      ),
      cast(stamp, 112000, ownGuid, ownName, defSpell),
      event(
        stamp,
        115000,
        'SPELL_CAST_SUCCESS,Creature-1,"Boss",0x511,0x0,Creature-1,"Boss",0x511,0x0,888,"Boss Cast",0x0,0x0',
      ),
      died(stamp, 116000, 'Creature-1', 'Boss'),
      dmg(stamp, 123000, ownGuid, ownName, [
        300,
        'Final Blow',
        0,
        1000000,
        1000000,
        500,
      ]),
      died(stamp, 123000, ownGuid, ownName),
      died(stamp, 123500, ownGuid, ownName),
      event(stamp, 200000, 'ENCOUNTER_END,1234,"Test Boss",16,20,3004'),
      event(stamp, 201000, 'UNKNOWN_EVENT,1'),
      died(stamp, 204000, 'Player-99', 'Too Late'),
    ];
    const logFile = writeLog(lines, PULL_START_MS);

    const res = await analyzePull({
      logFile,
      pullStartMs: PULL_START_MS,
      pullDurationSec: 250,
      encounterId: 1234,
      ownPlayerName: 'Tester',
      ownPlayerGuid: ownGuid,
      specByGuid: { [ownGuid]: 254 },
    });

    expect(res.encounterStartMs).toBe(PULL_START_MS + 2000);
    expect(res.encounterEndMs).toBe(PULL_START_MS + 200000);
    expect(res.deaths).toHaveLength(1);
    const own = res.deaths[0];
    expect(own.name).toBe('Tester');
    expect(own.guid).toBe(ownGuid);
    expect(own.killingBlow?.abilityName).toBe('Final Blow');
    expect(own.bossPercent).toBe(90);
    expect(own.debuffs.find((d) => d.id === 555)?.name).toBe(
      'Boss Debuff Updated',
    );
    expect(own.lastDefensiveCast?.name).toBe('Survival of the Fittest');
    expect(own.lastDefensiveCast?.beforeDeath).toBe(11);
    expect(
      own.castsLast15s.some((c) => c.name === 'Survival of the Fittest'),
    ).toBe(true);
    const survival = own.defensiveOptions.find(
      (o) => o.name === 'Survival of the Fittest',
    );
    expect(survival?.state).toBe('cooldown');
    expect(survival?.remainingSec).toBe(64);
  });
});

describe('log file helpers', () => {
  test('binary search skips earlier lines and starts from a line boundary', () => {
    const stamp = stampFor(PULL_START_MS);
    const payload = 'UNIT_DIED,0x0,0x0,0x0,0x0,Player-1,"Tester",0x511,0x0,0';
    const first = `${stamp(0)}  ${payload}`;
    const second = `${stamp(5000)}  ${payload}`;
    const logFile = writeLog([first, second]);
    const size = fs.statSync(logFile).size;
    expect(size).toBe(2 * (first.length + 1));

    expect(findOffsetAtOrAfter(logFile, PULL_START_MS + 10000)).toBe(size);
  });
});
