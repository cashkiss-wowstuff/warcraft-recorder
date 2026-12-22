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

function makeReport(): WclReport {
  return {
    code: CODE,
    title: 'Mythic raid night',
    startTime: REPORT_START,
    endTime: REPORT_START + 3_000_000,
    fights: [
      {
        id: 1,
        name: "Kith'ix",
        encounterID: 3513,
        startTime: 1_000_000,
        endTime: 1_254_000,
        kill: false,
      },
      {
        id: 2,
        name: "Kith'ix",
        encounterID: 3513,
        startTime: 2_000_000,
        endTime: 2_115_000,
        kill: true,
      },
      {
        id: 3,
        name: 'Trash',
        encounterID: 0,
        startTime: 2_000_000,
        endTime: 2_115_000,
      },
      {
        id: 4,
        name: 'Other boss',
        encounterID: 9999,
        startTime: 0,
        endTime: 500_000,
      },
    ],
    actors: [
      { id: 5, name: 'Normpabo-TarrenMill' },
      { id: 9, name: 'Other' },
    ],
  };
}

describe('Warcraft Logs report parsing and matching', () => {
  test('parses report URLs and bare codes', () => {
    expect(
      parseWclReportCode(
        `https://www.warcraftlogs.com/reports/${CODE}#fight=3&type=deaths`,
      ),
    ).toBe(CODE);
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
    const report = makeReport();
    const fight = matchFight(report, {
      pullStartMs: REPORT_START + 2_000_800,
      pullDurationSec: 114,
      encounterId: 3513,
      encounterName: "Kith'ix",
    });
    expect(fight?.id).toBe(2);
  });

  test('falls back to encounter name when encounter IDs differ', () => {
    const report = makeReport();
    const fight = matchFight(report, {
      pullStartMs: REPORT_START + 1_001_000,
      pullDurationSec: 253,
      encounterId: 123456,
      encounterName: "Kith'ix",
    });
    expect(fight?.id).toBe(1);
  });

  test('returns undefined when no fight is close in time', () => {
    const report = makeReport();
    const fight = matchFight(report, {
      pullStartMs: REPORT_START + 500_000,
      pullDurationSec: 100,
      encounterId: 3513,
      encounterName: "Kith'ix",
    });
    expect(fight).toBeUndefined();
  });

  test('picks overlapping reports closest to the pull first and dedupes', () => {
    const pullStart = REPORT_START + 2_000_000;
    const summaries: WclReportSummary[] = [
      {
        code: 'EARLIER',
        title: 'Earlier night',
        startTime: pullStart - 4 * 60 * 60_000,
        endTime: pullStart - 3 * 60 * 60_000,
      },
      {
        code: 'SAME_NIGHT',
        title: 'Raid night',
        startTime: pullStart - 60 * 60_000,
        endTime: pullStart + 2 * 60 * 60_000,
      },
      {
        code: 'ALSO_NEAR',
        title: 'Later report same night',
        startTime: pullStart - 30 * 60_000,
        endTime: pullStart + 90 * 60_000,
      },
      {
        code: 'NEXT_NIGHT',
        title: 'Far future',
        startTime: pullStart + 3 * 60 * 60_000,
        endTime: pullStart + 5 * 60 * 60_000,
      },
      {
        code: 'SAME_NIGHT',
        title: 'Duplicate code',
        startTime: pullStart - 50 * 60_000,
        endTime: pullStart + 2 * 60 * 60_000,
      },
    ];

    const candidates = selectReportCandidates(summaries, pullStart, 300);
    expect(candidates.map((c) => c.code)).toEqual(['ALSO_NEAR', 'SAME_NIGHT']);
  });

  test('builds links with WCL death order and actor source IDs', () => {
    const report = makeReport();
    const fight = report.fights[0];
    const deaths = [
      { guid: 'Player-1', name: 'Other', timestamp: 10.0 },
      { guid: 'Player-5', name: 'Normpabo', timestamp: 156.12 },
    ];
    // Deliberately out of order and with sourceID as the victim.
    const events = [
      { timestamp: fight.startTime + 156_130, sourceID: 5 },
      { timestamp: fight.startTime + 10_000, targetID: 9, sourceID: 0 },
    ];

    const links = buildWclDeathLinks({
      code: CODE,
      report,
      fight,
      deaths,
      events,
    });

    expect(links[wclDeathKey(deaths[0])]).toBe(
      `https://www.warcraftlogs.com/reports/${CODE}#fight=1&type=deaths&source=9&death=1`,
    );
    expect(links[wclDeathKey(deaths[1])]).toBe(
      `https://www.warcraftlogs.com/reports/${CODE}#fight=1&type=deaths&source=5&death=2`,
    );
  });

  test('falls back to local chronological order when events are missing', () => {
    const report = makeReport();
    const fight = report.fights[0];
    const deaths = [
      { guid: 'Player-5', name: 'Normpabo', timestamp: 20.0 },
      { guid: 'Player-9', name: 'Other', timestamp: 5.0 },
    ];

    const links = buildWclDeathLinks({
      code: CODE,
      report,
      fight,
      deaths,
      events: [],
    });

    expect(links[wclDeathKey(deaths[1])]).toContain(
      '#fight=1&type=deaths&source=9&death=1',
    );
    expect(links[wclDeathKey(deaths[0])]).toContain(
      '#fight=1&type=deaths&source=5&death=2',
    );
  });

  test('omits a local-only death instead of reusing another real death link', () => {
    const report = makeReport();
    const fight = report.fights[0];
    const deaths = [
      // Extra local death shortly before the real one (like a priest
      // Restitution) that is within tolerance of the real death event.
      { guid: 'Player-9a', name: 'Other', timestamp: 160.5 },
      { guid: 'Player-9b', name: 'Other', timestamp: 162.0 },
      { guid: 'Player-5', name: 'Normpabo', timestamp: 170.0 },
    ];
    const events = [
      { timestamp: fight.startTime + 162_000, targetID: 9 },
      { timestamp: fight.startTime + 170_000, targetID: 5 },
    ];

    const links = buildWclDeathLinks({
      code: CODE,
      report,
      fight,
      deaths,
      events,
    });

    // The closest real death keeps its event even though the extra death is
    // within tolerance of it too; the extra death gets no link.
    expect(links[wclDeathKey(deaths[0])]).toBeUndefined();
    expect(links[wclDeathKey(deaths[1])]).toBe(
      `https://www.warcraftlogs.com/reports/${CODE}#fight=1&type=deaths&source=9&death=1`,
    );
    expect(links[wclDeathKey(deaths[2])]).toBe(
      `https://www.warcraftlogs.com/reports/${CODE}#fight=1&type=deaths&source=5&death=2`,
    );
  });
});
