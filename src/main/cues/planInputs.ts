import type {
  PlanInputs,
  PlanReminder,
  PriorityEntry,
  Timeline,
} from './types';

export type PlanValidationResult = {
  valid: boolean;
  errors: string[];
  reminders: PlanReminder[];
  priority: PriorityEntry[];
};

function splitLines(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n');
}

function parsePositiveIntegerToken(token: string): number | undefined {
  if (!/^\d+$/.test(token)) {
    return undefined;
  }
  const n = Number(token);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/**
 * Parse raw NSRT reminder lines. Only lines for `characterTag` matter; phase
 * is accepted but ignored, and malformed/header/other-tag lines are skipped.
 */
export function parseNsrtReminders(
  rawText: string,
  characterTag?: string,
): PlanReminder[] {
  const desiredTag = characterTag?.trim().toLowerCase();
  const reminders: PlanReminder[] = [];

  for (const rawLine of splitLines(rawText)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const fields = new Map<string, string>();
    for (const token of line.split(';')) {
      const idx = token.indexOf(':');
      if (idx <= 0) {
        continue;
      }
      const key = token.slice(0, idx).trim().toLowerCase();
      const value = token.slice(idx + 1).trim();
      if (key && value) {
        fields.set(key, value);
      }
    }
    const timeRaw = fields.get('time');
    const tag = fields.get('tag');
    const spellRaw = fields.get('spellid');
    if (!timeRaw || !tag || !spellRaw) {
      continue;
    }
    if (desiredTag && tag.toLowerCase() !== desiredTag) {
      continue;
    }
    const timeSec = Number(timeRaw);
    if (!Number.isFinite(timeSec) || timeSec < 0) {
      continue;
    }
    const spellId = parsePositiveIntegerToken(spellRaw);
    if (spellId === undefined) {
      continue;
    }
    const phaseRaw = fields.get('ph');
    const phase =
      phaseRaw && /^\d+$/.test(phaseRaw) ? Number(phaseRaw) : undefined;
    reminders.push({
      timeSec,
      phase,
      tag,
      spellId,
      raw: line,
    });
  }
  return reminders;
}

export function parsePriorityInput(rawText: string): {
  entries: PriorityEntry[];
  errors: string[];
} {
  const errors: string[] = [];
  const lines = splitLines(rawText)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length > 2) {
    errors.push('Priority list accepts at most two abilities.');
  }

  const entries: PriorityEntry[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    let entry: PriorityEntry | undefined;
    // A token made only of number punctuation is a spell ID; otherwise it is
    // an exact ability name (case-insensitive match happens at evaluation).
    if (/^[+-]?\d+(?:\.\d+)?$/.test(line)) {
      const id = parsePositiveIntegerToken(line);
      if (id === undefined) {
        errors.push(`"${line}" is not a positive integer spell ID.`);
        continue;
      }
      entry = { raw: line, kind: 'id', value: id };
    } else {
      entry = { raw: line, kind: 'name', value: line };
    }
    const key =
      entry.kind === 'id' ? `id:${entry.value}` : `name:${line.toLowerCase()}`;
    if (seen.has(key)) {
      errors.push(`Duplicate priority entry "${line}".`);
      continue;
    }
    seen.add(key);
    entries.push(entry);
  }

  if (errors.length > 0) {
    return { entries: [], errors };
  }
  return { entries, errors: [] };
}

export function parsePlanInputs(
  nsrtText: string,
  priorityText: string,
  characterTag?: string,
): PlanInputs & { valid: boolean; errors: string[] } {
  const reminders = parseNsrtReminders(nsrtText, characterTag);
  const { entries, errors } = parsePriorityInput(priorityText);
  return {
    nsrtText: nsrtText.replace(/\r\n?/g, '\n'),
    priorityText: priorityText.replace(/\r\n?/g, '\n'),
    reminders,
    priority: entries,
    valid: errors.length === 0,
    errors,
  };
}

export type ResolvedPriority = {
  entry: PriorityEntry;
  matched: boolean;
  matchedSpellIds: number[];
  matchedNames: string[];
};

/** Resolve priority entries against exact log ability names or spell IDs. */
export function resolvePriorityEntries(
  entries: PriorityEntry[],
  timeline: Timeline,
): ResolvedPriority[] {
  const abilityIndex = new Map<
    string,
    { ids: Set<number>; names: Set<string> }
  >();
  const addAbility = (id: number, name: string) => {
    const lower = name.trim().toLowerCase();
    if (!lower && id <= 0) {
      return;
    }
    const bucket = abilityIndex.get(lower) ?? {
      ids: new Set<number>(),
      names: new Set<string>(),
    };
    if (id > 0) {
      bucket.ids.add(id);
    }
    if (name) {
      bucket.names.add(name);
    }
    abilityIndex.set(lower, bucket);
  };
  for (const hit of timeline.damage) {
    addAbility(hit.abilityId, hit.abilityName);
  }
  for (const occurrence of timeline.occurrences) {
    addAbility(occurrence.spellId, occurrence.abilityName);
  }

  return entries.map((entry) => {
    if (entry.kind === 'id') {
      const id = Number(entry.value);
      const names = new Set<string>();
      let matched = false;
      for (const hit of timeline.damage) {
        if (hit.abilityId === id) {
          matched = true;
          names.add(hit.abilityName);
        }
      }
      for (const occurrence of timeline.occurrences) {
        if (occurrence.spellId === id) {
          matched = true;
          names.add(occurrence.abilityName);
        }
      }
      return {
        entry,
        matched,
        matchedSpellIds: matched ? [id] : [],
        matchedNames: [...names],
      };
    }
    const lower = String(entry.value).trim().toLowerCase();
    const bucket = abilityIndex.get(lower);
    if (!bucket) {
      return { entry, matched: false, matchedSpellIds: [], matchedNames: [] };
    }
    return {
      entry,
      matched: true,
      matchedSpellIds: [...bucket.ids],
      matchedNames: [...bucket.names],
    };
  });
}

export function priorityMatchesAbility(
  entry: PriorityEntry,
  abilityId: number,
  abilityName: string,
): boolean {
  if (entry.kind === 'id') {
    return Number(entry.value) === abilityId;
  }
  return (
    String(entry.value).trim().toLowerCase() ===
    abilityName.trim().toLowerCase()
  );
}

export function getEntryOrderForAbility(
  priority: PriorityEntry[],
  abilityId: number,
  abilityName: string,
): number | undefined {
  const index = priority.findIndex((entry) =>
    priorityMatchesAbility(entry, abilityId, abilityName),
  );
  return index >= 0 ? index : undefined;
}
