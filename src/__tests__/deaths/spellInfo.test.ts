import { parseWowheadSpellInfo } from 'main/deaths/spellInfo';
describe('parseWowheadSpellInfo', () => {
  test('extracts the description without the tooltip header or metadata', () => {
    const info = parseWowheadSpellInfo(1308875, {
      name: 'Nullify',
      tooltip:
        '<table><tr><td><a class="whtt-name"><b>Nullify</b></a><br />Unlimited range<br />Instant</td></tr></table><table><tr><td><div class="q">Inflicts 83341 Shadow damage every 1 sec. This effect stacks.<br />Upon reaching 3 applications, affected players are instantly killed.</div></td></tr></table>',
    });
    expect(info).toEqual({
      id: 1308875,
      name: 'Nullify',
      description:
        'Inflicts 83341 Shadow damage every 1 sec. This effect stacks.\nUpon reaching 3 applications, affected players are instantly killed.',
      hasDuration: false,
    });
  });

  test('marks a timed aura as having a duration', () => {
    const info = parseWowheadSpellInfo(1308875, {
      name: 'Nullify',
      tooltip: '<div class="q">Inflicts 83341 Shadow damage every 1 sec.</div>',
      buff: '<table><tr><td>83341 Shadow damage inflicted every 1 sec.<br /><span class="q">1 minute remaining</span></td></tr></table>',
    });
    expect(info).toEqual({
      id: 1308875,
      name: 'Nullify',
      description: 'Inflicts 83341 Shadow damage every 1 sec.',
      hasDuration: true,
    });
  });
  test('marks an aura without a remaining-time line as having no duration', () => {
    const info = parseWowheadSpellInfo(1303165, {
      name: 'Suffocating Darkness',
      tooltip:
        '<div class="q">83341 Shadow damage inflicted every 1 sec.</div>',
      buff: '<table><tr><td>83341 Shadow damage inflicted every 1 sec.</td></tr></table>',
    });
    expect(info).toEqual({
      id: 1303165,
      name: 'Suffocating Darkness',
      description: '83341 Shadow damage inflicted every 1 sec.',
      hasDuration: false,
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
      hasDuration: true,
    });
  });

  test('extracts the Wowhead icon slug for defensive icons', () => {
    const info = parseWowheadSpellInfo(264735, {
      name: 'Survival of the Fittest',
      icon: 'spell_nature_spiritarmor',
      tooltip:
        '<div class="q">Reduces all damage you and your pet take by 30% for 6 sec.</div>',
    });
    expect(info).toEqual({
      id: 264735,
      name: 'Survival of the Fittest',
      description: 'Reduces all damage you and your pet take by 30% for 6 sec.',
      hasDuration: false,
      icon: 'spell_nature_spiritarmor',
    });
  });
  test('ignores an unsafe icon slug', () => {
    const info = parseWowheadSpellInfo(264735, {
      name: 'Survival of the Fittest',
      icon: 'https://evil.example/icon.jpg',
      tooltip: '<div class="q">Reduces damage taken.</div>',
    });
    expect(info).toEqual({
      id: 264735,
      name: 'Survival of the Fittest',
      description: 'Reduces damage taken.',
      hasDuration: false,
    });
  });

  test('returns undefined when Wowhead has neither a name nor a description', () => {
    expect(parseWowheadSpellInfo(1, null)).toBeUndefined();
    expect(parseWowheadSpellInfo(1, { tooltip: '', buff: '' })).toBeUndefined();
  });
});
