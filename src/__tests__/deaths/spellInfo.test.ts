import { parseWowheadSpellInfo } from 'main/deaths/spellInfo';

describe('parseWowheadSpellInfo', () => {
  test('extracts the description without the tooltip header or metadata', () => {
    const info = parseWowheadSpellInfo(1308875, {
      name: 'Nullify',
      tooltip:
        '<table><tr><td><a class="whtt-name"><b>Nullify</b></a><br />Unlimited range<br />Instant</td></tr></table>' +
        '<table><tr><td><div class="q">Inflicts 83341 Shadow damage every 1 sec. ' +
        'This effect stacks.<br />Upon reaching 3 applications, affected players are instantly killed.</div></td></tr></table>',
    });

    expect(info).toEqual({
      id: 1308875,
      name: 'Nullify',
      description:
        'Inflicts 83341 Shadow damage every 1 sec. This effect stacks.\nUpon reaching 3 applications, affected players are instantly killed.',
    });
  });

  test('strips HTML entities and falls back to the buff text without duration', () => {
    const info = parseWowheadSpellInfo(55078, {
      name: 'Blood Plague',
      tooltip: '',
      buff: '<table><tr><td><b>Blood Plague</b> Disease</td></tr></table><table><tr><td>Draining &amp; harming the target.<br />24 seconds remaining</td></tr></table>',
    });

    expect(info).toEqual({
      id: 55078,
      name: 'Blood Plague',
      description: 'Draining & harming the target.',
    });
  });

  test('returns undefined when Wowhead has neither a name nor a description', () => {
    expect(parseWowheadSpellInfo(1, null)).toBeUndefined();
    expect(parseWowheadSpellInfo(1, { tooltip: '', buff: '' })).toBeUndefined();
  });
});
