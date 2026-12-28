import {
  buildWclDeathLinks,
  matchFight,
  parseWclReportCode,
  raidNightForStart,
  selectReportCandidates,
  wclDeathKey,
  type WclReport,
  type WclReportSummary,
} from 'main/deaths/wcl';

const CODE = 'abcdEFGH12345678';
const REPORT_START = 1_000_000_000_000;
const REPORT_URL = `https://www.warcraftlogs.com/reports/${CODE}`;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const makeFight = (
  id: number,
  name: string,
  encounterID: number,
  startTime: number,
  endTime: number,
  kill?: boolean,
) => ({ id, name, encounterID, startTime, endTime, kill });

function makeReport(): WclReport {
  return {
    code: CODE,
    title: 'Mythic raid night',
    startTime: REPORT_START,
    endTime: REPORT_START + 3_000_000,
    fights: [
      makeFight(1, "Kith'ix", 3513, 1_000_000, 1_254_000, false),
      makeFight(2, "Kith'ix", 3513, 2_000_000, 2_115_000, true),
      makeFight(3, 'Trash', 0, 2_000_000, 2_115_000),
      makeFight(4, 'Other boss', 9999, 0, 500_000),
    ],
    actors: [
      { id: 5, name: 'Normpabo-TarrenMill' },
      { id: 9, name: 'Other' },
    ],
  };
}

const summary = (
  code: string,
  title: string,
  startTime: number,
  endTime: number,
): WclReportSummary => ({ code, title, startTime, endTime });

const deathLink = (fightId: number, source: number, death: number) =>
  `${REPORT_URL}#fight=${fightId}&type=deaths&source=${source}&death=${death}`;

describe('Warcraft Logs report parsing and matching', () => {
  test('parses report URLs and bare codes', () => {
    expect(parseWclReportCode(`${REPORT_URL}#fight=3&type=deaths`)).toBe(CODE);
    expect(
      parseWclReportCode(
        `https://fresh.warcraftlogs.com/reports/a:${CODE}?fight=1`,
      ),
    ).toBe(CODE);
    expect(parseWclReportCode(CODE)).toBe(CODE);
    expect(parseWclReportCode('  https://example.com/nope  ')).toBeUndefined();
    expect(parseWclReportCode('')).toBeUndefined();
  });

  test('uses the local calendar date as the raid-night key', () => {
    const start = new Date(2026, 11, 15, 21, 31).getTime();
    expect(raidNightForStart(start)).toBe('2026-12-15');
  });

  test('matches the right fight among multiple pulls of the encounter', () => {
    const matched = matchFight(makeReport(), {
      pullStartMs: REPORT_START + 2_000_800,
      pullDurationSec: 114,
      encounterId: 3513,
      encounterName: "Kith'ix",
    });
    expect(matched?.id).toBe(2);
  });

  test('falls back to encounter name when encounter IDs differ', () => {
    const matched = matchFight(makeReport(), {
      pullStartMs: REPORT_START + 1_001_000,
      pullDurationSec: 253,
      encounterId: 123456,
      encounterName: "Kith'ix",
    });
    expect(matched?.id).toBe(1);
  });

  test('returns undefined when no fight is close in time', () => {
    const matched = matchFight(makeReport(), {
      pullStartMs: REPORT_START + 500_000,
      pullDurationSec: 100,
      encounterId: 3513,
      encounterName: "Kith'ix",
    });
    expect(matched).toBeUndefined();
  });

  test('picks overlapping reports closest-first and keeps first duplicate code', () => {
    const pullStart = REPORT_START + 2_000_000;
    const summaries = [
      summary(
        'EARLIER',
        'Earlier night',
        pullStart - 4 * HOUR,
        pullStart - 3 * HOUR,
      ),
      summary(
        'SAME_NIGHT',
        'Raid night',
        pullStart - HOUR,
        pullStart + 2 * HOUR,
      ),
      summary(
        'ALSO_NEAR',
        'Later report same night',
        pullStart - 30 * MINUTE,
        pullStart + 90 * MINUTE,
      ),
      summary(
        'NEXT_NIGHT',
        'Far future',
        pullStart + 3 * HOUR,
        pullStart + 5 * HOUR,
      ),
      summary(
        'SAME_NIGHT',
        'Duplicate code',
        pullStart - 50 * MINUTE,
        pullStart + 2 * HOUR,
      ),
    ];

    const candidates = selectReportCandidates(summaries, pullStart, 300);
    expect(candidates.map((c) => [c.code, c.title])).toEqual([
      ['ALSO_NEAR', 'Later report same night'],
      ['SAME_NIGHT', 'Raid night'],
    ]);
  });

  test('builds links with WCL death order and actor source IDs', () => {
    const report = makeReport();
    const firstFight = report.fights[0];
    const deaths = [
      { guid: 'Player-1', name: 'Other', timestamp: 10.0 },
      { guid: 'Player-5', name: 'Normpabo', timestamp: 156.12 },
    ];
    // Deliberately out of order and with sourceID as the victim.
    const events = [
      { timestamp: firstFight.startTime + 156_130, sourceID: 5 },
      { timestamp: firstFight.startTime + 10_000, targetID: 9, sourceID: 0 },
    ];

    const links = buildWclDeathLinks({
      code: CODE,
      report,
      fight: firstFight,
      deaths,
      events,
    });

    expect(links[wclDeathKey(deaths[0])]).toBe(deathLink(1, 9, 1));
    expect(links[wclDeathKey(deaths[1])]).toBe(deathLink(1, 5, 2));
  });

  test('falls back to local chronological order when events are missing', () => {
    const report = makeReport();
    const firstFight = report.fights[0];
    const deaths = [
      { guid: 'Player-5', name: 'Normpabo', timestamp: 20.0 },
      { guid: 'Player-9', name: 'Other', timestamp: 5.0 },
    ];

    const links = buildWclDeathLinks({
      code: CODE,
      report,
      fight: firstFight,
      deaths,
      events: [],
    });

    expect(links[wclDeathKey(deaths[1])]).toBe(deathLink(1, 9, 1));
    expect(links[wclDeathKey(deaths[0])]).toBe(deathLink(1, 5, 2));
  });

  test('omits a local-only death instead of reusing another real death link', () => {
    const report = makeReport();
    const firstFight = report.fights[0];
    const deaths = [
      // Extra local death shortly before the real one (like a priest
      // Restitution) that is within tolerance of the real death event.
      { guid: 'Player-9a', name: 'Other', timestamp: 160.5 },
      { guid: 'Player-9b', name: 'Other', timestamp: 162.0 },
      { guid: 'Player-5', name: 'Normpabo', timestamp: 170.0 },
    ];
    const events = [
      { timestamp: firstFight.startTime + 162_000, targetID: 9 },
      { timestamp: firstFight.startTime + 170_000, targetID: 5 },
    ];

    const links = buildWclDeathLinks({
      code: CODE,
      report,
      fight: firstFight,
      deaths,
      events,
    });

    // The closest real death keeps its event even though the extra death is
    // within tolerance of it too; the extra death gets no link.
    expect(links[wclDeathKey(deaths[0])]).toBeUndefined();
    expect(links[wclDeathKey(deaths[1])]).toBe(deathLink(1, 9, 1));
    expect(links[wclDeathKey(deaths[2])]).toBe(deathLink(1, 5, 2));
  });
});
