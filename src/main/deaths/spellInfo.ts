/**
 * Plain-text spell tooltip data from Wowhead's public tooltip endpoint.
 *
 * Kept free of Electron imports so the HTML parsing can be unit-tested.
 */

import type { SpellInfo } from './types';

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

export function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, code: string) => {
      if (code.startsWith('#')) {
        const n =
          code[1]?.toLowerCase() === 'x'
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : match;
      }
      return NAMED_ENTITIES[code.toLowerCase()] ?? match;
    },
  );
}

function htmlBlockToText(html: string): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n');
  const withoutTags = withBreaks.replace(/<[^>]*>/g, '');
  return decodeHtmlEntities(withoutTags)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

const GENERIC_TOOLTIP_META =
  /^(?:Instant|Unlimited range|\d+(?:\.\d+)?\s*(?:yd|yards?) range|\d+(?:\.\d+)?\s*(?:sec|min|hour)s?\s+cast|Requires .*|Requires level .*)$/i;
const REMAINING_DURATION =
  /^\d+\s*(?:sec|secs|second|seconds|min|mins|minute|minutes|hour|hours)\s+remaining$/i;

function tooltipHasDuration(html: string): boolean {
  return htmlBlockToText(html)
    .split('\n')
    .some((line) => REMAINING_DURATION.test(line));
}

export function descriptionFromWowheadTooltip(
  html: string,
  spellName: string,
): string {
  const blocks = [
    ...html.matchAll(
      /<div[^>]*class\s*=\s*["'][^"']*\bq\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi,
    ),
  ]
    .map((match) => htmlBlockToText(match[1]))
    .filter(Boolean);

  if (blocks.length > 0) {
    return blocks.join('\n');
  }

  const name = spellName.trim().toLowerCase();
  const lines = htmlBlockToText(html).split('\n');
  if (name && lines[0] && lines[0].toLowerCase().startsWith(name)) {
    lines.shift();
  }
  return lines.filter((line) => !GENERIC_TOOLTIP_META.test(line)).join('\n');
}

export function parseWowheadSpellInfo(
  id: number,
  json: unknown,
): SpellInfo | undefined {
  if (!json || typeof json !== 'object') {
    return undefined;
  }
  const rec = json as Record<string, unknown>;
  const name = typeof rec.name === 'string' ? rec.name.trim() : '';
  const tooltip = typeof rec.tooltip === 'string' ? rec.tooltip : '';
  const buff = typeof rec.buff === 'string' ? rec.buff : '';
  const rawIcon = typeof rec.icon === 'string' ? rec.icon.trim() : '';
  const icon = /^[a-z0-9_-]+$/i.test(rawIcon) ? rawIcon : undefined;
  let description = '';

  if (tooltip) {
    description = descriptionFromWowheadTooltip(tooltip, name);
  }
  if (!description && buff) {
    description = descriptionFromWowheadTooltip(buff, name)
      .split('\n')
      .filter((line) => !REMAINING_DURATION.test(line))
      .join('\n');
  }

  if (!name && !description) {
    return undefined;
  }
  return {
    id,
    name: name || `Spell ${id}`,
    description: description.trim(),
    hasDuration: tooltipHasDuration(buff) || tooltipHasDuration(tooltip),
    ...(icon ? { icon } : {}),
  };
}
