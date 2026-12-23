import {
  getEntryOrderForAbility,
  parseNsrtReminders,
  parsePlanInputs,
  parsePriorityInput,
  priorityMatchesAbility,
  resolvePriorityEntries,
} from 'main/cues/planInputs';
import {
  parseLogTimestamp,
  spellDamage,
  timelineFromLines,
} from 'testFixtures/cueFixtures';
import { castLine } from 'testFixtures/cueFixtures';

describe('NSRT reminder input', () => {
  it('parses only the current character tag and ignores headers, other tags, and malformed lines', () => {
    const raw = [
      '# NSRT reminder list',
      'time:1;tag:Other;spellID:900001',
      'time:2;tag:norm;spellID:900002;ph:2',
      'time:3;tag:NORM;spellID:900003;phase:abc',
      'time:4;tag:Norm;spellID:0',
      'time:5;tag:Norm;spellID:900004.5',
      'time:-1;tag:Norm;spellID:900005',
      'time:6;tag:Norm',
      'time:7;spellID:900006',
      'time:0;TAG:Norm;SPELLID:900007',
      '   ',
    ].join('\r\n');
    const reminders = parseNsrtReminders(raw, ' NoRm ');
    expect(reminders).toEqual([
      {
        timeSec: 2,
        phase: 2,
        tag: 'norm',
        spellId: 900002,
        raw: 'time:2;tag:norm;spellID:900002;ph:2',
      },
      {
        timeSec: 3,
        phase: undefined,
        tag: 'NORM',
        spellId: 900003,
        raw: 'time:3;tag:NORM;spellID:900003;phase:abc',
      },
      {
        timeSec: 0,
        phase: undefined,
        tag: 'Norm',
        spellId: 900007,
        raw: 'time:0;TAG:Norm;SPELLID:900007',
      },
    ]);
  });

  it('accepts lines from all tags when no character tag is supplied', () => {
    const reminders = parseNsrtReminders(
      'time:1;tag:A;spellID:900001\ntime:2;tag:B;spellID:900002',
    );
    expect(reminders.map((r) => r.tag)).toEqual(['A', 'B']);
    expect(reminders.map((r) => r.timeSec)).toEqual([1, 2]);
  });
});

describe('priority ability input', () => {
  it('accepts up to two ability names or positive integer spell IDs', () => {
    expect(parsePriorityInput('900001\nIce Block')).toEqual({
      entries: [
        { raw: '900001', kind: 'id', value: 900001 },
        { raw: 'Ice Block', kind: 'name', value: 'Ice Block' },
      ],
      errors: [],
    });
    expect(parsePriorityInput('  \r\n  \r\n')).toEqual({
      entries: [],
      errors: [],
    });
  });

  it('rejects a third line, duplicates, zero, negative, non-integer, and signed IDs', () => {
    expect(
      parsePriorityInput('Ice Block\nBarrier\nAlter Time').errors,
    ).toContain('Priority list accepts at most two abilities.');
    expect(parsePriorityInput('Ice Block\nice block').errors).toContain(
      'Duplicate priority entry "ice block".',
    );
    expect(parsePriorityInput('900001\n900001').errors).toContain(
      'Duplicate priority entry "900001".',
    );
    for (const bad of ['0', '-5', '5.5', '+5']) {
      const result = parsePriorityInput(bad);
      expect(result.entries).toEqual([]);
      expect(result.errors).toContain(
        `"${bad}" is not a positive integer spell ID.`,
      );
    }
    expect(parsePriorityInput('Ice Block\n0').entries).toEqual([]);
  });

  it('normalizes CRLF text and reports validation errors through parsePlanInputs', () => {
    const valid = parsePlanInputs(
      'time:2;tag:Norm;spellID:900001\r\n',
      '900001\r\n',
      'Norm',
    );
    expect(valid.valid).toBe(true);
    expect(valid.errors).toEqual([]);
    expect(valid.nsrtText).toBe('time:2;tag:Norm;spellID:900001\n');
    expect(valid.priorityText).toBe('900001\n');
    expect(valid.reminders).toHaveLength(1);
    expect(valid.priority).toEqual([
      { raw: '900001', kind: 'id', value: 900001 },
    ]);

    const blank = parsePlanInputs('', '', 'Norm');
    expect(blank).toMatchObject({
      nsrtText: '',
      priorityText: '',
      reminders: [],
      priority: [],
      valid: true,
      errors: [],
    });

    const invalid = parsePlanInputs('', '900001\nBarrier\n0', 'Norm');
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThan(0);
    expect(invalid.priority).toEqual([]);
  });
});

describe('priority resolution', () => {
  const timeline = timelineFromLines([
    castLine(4, 'Creature-1-99999999', 900001, 'Big Hit'),
    spellDamage(5, 'Creature-1-99999999', 900001, 'Big Hit', 60, 40, 100),
    spellDamage(5.5, 'Creature-1-99999999', 900002, 'Raid Pulse', 10, 30, 100),
  ]);

  it('resolves names case-insensitively and numeric IDs against damage and occurrences', () => {
    const entries = parsePriorityInput('big hit\n900002').entries;
    const resolved = resolvePriorityEntries(entries, timeline);
    expect(resolved[0]).toMatchObject({
      matched: true,
      matchedSpellIds: [900001],
      matchedNames: ['Big Hit'],
    });
    expect(resolved[1]).toMatchObject({
      matched: true,
      matchedSpellIds: [900002],
      matchedNames: ['Raid Pulse'],
    });

    const missing = resolvePriorityEntries(
      parsePriorityInput('Unknown Ability\n999999').entries,
      timeline,
    );
    expect(missing[0]).toMatchObject({
      matched: false,
      matchedSpellIds: [],
      matchedNames: [],
    });
    expect(missing[1]).toMatchObject({
      matched: false,
      matchedSpellIds: [],
      matchedNames: [],
    });
  });

  it('matches priority entries to abilities and returns their precedence order', () => {
    const priority = parsePriorityInput('big hit\n900002').entries;
    expect(priorityMatchesAbility(priority[0], 900001, 'BIG HIT')).toBe(true);
    expect(priorityMatchesAbility(priority[0], 900001, 'Other')).toBe(false);
    expect(priorityMatchesAbility(priority[1], 900002, 'Anything')).toBe(true);
    expect(getEntryOrderForAbility(priority, 900002, 'Raid Pulse')).toBe(1);
    expect(getEntryOrderForAbility(priority, 123, 'Other')).toBeUndefined();
    expect(parseLogTimestamp('12/22/2026 20:00:00.000+0  x')).toBeDefined();
  });
});
