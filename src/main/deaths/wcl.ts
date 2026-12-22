/**
 * Warcraft Logs API v2 client, report URL parsing and fight/death matching.
 *
 * No Electron imports here so the pure matching logic can be unit tested.
 * Requires a Warcraft Logs API client (client credentials grant) created at
 * https://www.warcraftlogs.com/api/clients/.
 */

export const WCL_SITE = 'https://www.warcraftlogs.com';
export const WCL_API_URL = `${WCL_SITE}/api/v2/client`;
export const WCL_TOKEN_URL = `${WCL_SITE}/oauth/token`;
export const WCL_API_CLIENTS_URL = `${WCL_SITE}/api/clients/`;

const WCL_USER_AGENT =
  'WarcraftRecorder-DeathsPanel/0.1 (+https://github.com/aza547/wow-recorder)';

/** How far WCL's fight start may be from WCR's pull start. */
const FIGHT_TIME_TOLERANCE_MS = 60_000;
/** How far WCL's fight duration may be from WCR's video duration. */
const FIGHT_DURATION_TOLERANCE_SEC = 30;
/** How far a matched WCL death event may be from our computed death time. */
const DEATH_TIME_TOLERANCE_MS = 4_000;

const REPORT_CACHE_TTL_MS = 5 * 60_000;

export type WclCredentials = { clientId: string; clientSecret: string };

export type WclFight = {
  id: number;
  name: string;
  encounterID: number;
  /** Milliseconds from the start of the report. */
  startTime: number;
  /** Milliseconds from the start of the report. */
  endTime: number;
  kill?: boolean;
  difficulty?: number;
  size?: number;
  bossPercentage?: number;
};

export type WclActor = { id: number; name: string };
export type WclNamedRef = { id: number; name: string };

export type WclReport = {
  code: string;
  title: string;
  /** UNIX timestamp in milliseconds of the first event. */
  startTime: number;
  /** UNIX timestamp in milliseconds of the last event. */
  endTime: number;
  fights: WclFight[];
  actors: WclActor[];
  owner?: WclNamedRef;
  guild?: WclNamedRef;
};

export type WclReportSummary = {
  code: string;
  title: string;
  startTime: number;
  endTime: number;
};

export type WclReportScope = { guildId?: number; userId?: number };

export type WclDeathEvent = {
  timestamp: number;
  type?: string;
  sourceID?: number;
  targetID?: number;
  killingAbilityGameID?: number;
};

export type WclPullInfo = {
  pullStartMs: number;
  pullDurationSec: number;
  encounterId?: number;
  encounterName?: string;
};

export type WclDeathInput = {
  guid: string;
  name: string;
  timestamp: number;
};

export class WclCredentialsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WclCredentialsError';
  }
}

/** Extract a report code from a Warcraft Logs URL or a bare report code. */
export function parseWclReportCode(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) {
    return undefined;
  }
  const fromUrl = trimmed.match(/reports\/(?:a:)?([A-Za-z0-9]{6,40})/i);
  if (fromUrl) {
    return fromUrl[1];
  }
  if (/^[A-Za-z0-9]{6,40}$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function reportUrlForCode(code: string): string {
  return `${WCL_SITE}/reports/${code}`;
}

/** Stable key for a death inside a pull, shared with the renderer. */
export function wclDeathKey(death: {
  guid: string;
  timestamp: number;
}): string {
  return `${death.guid}|${death.timestamp}`;
}

/** Local calendar date for a pull start, used as the raid-night key. */
export function raidNightForStart(startMs: number): string {
  const d = new Date(startMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeName(name: string): string {
  const base = name.split('-')[0] ?? name;
  return base.trim().toLowerCase();
}

/**
 * Find the WCL fight in a report that corresponds to a WCR pull.
 * Matches encounter first when possible, then picks the closest start time
 * and duration; returns undefined when no fight is plausibly the same pull.
 */
export function matchFight(
  report: WclReport,
  pull: WclPullInfo,
): WclFight | undefined {
  const fights = report.fights.filter(
    (f) => f.encounterID !== 0 && f.endTime > f.startTime,
  );
  const wantName = pull.encounterName
    ? normalizeName(pull.encounterName)
    : undefined;
  const encounterMatch = (f: WclFight): boolean => {
    if (pull.encounterId && f.encounterID === pull.encounterId) {
      return true;
    }
    return !!wantName && normalizeName(f.name) === wantName;
  };

  const matched = fights.filter(encounterMatch);
  const candidates = matched.length > 0 ? matched : fights;

  let best: { fight: WclFight; score: number } | undefined;
  for (const fight of candidates) {
    const absStart = report.startTime + fight.startTime;
    const timeDiff = Math.abs(absStart - pull.pullStartMs);
    const durationSec = (fight.endTime - fight.startTime) / 1000;
    const durationDiff = Math.abs(durationSec - pull.pullDurationSec);
    if (timeDiff > FIGHT_TIME_TOLERANCE_MS) {
      continue;
    }
    if (durationDiff > FIGHT_DURATION_TOLERANCE_SEC) {
      continue;
    }
    const namePenalty = encounterMatch(fight)
      ? 0
      : FIGHT_TIME_TOLERANCE_MS * 10;
    const score = timeDiff + durationDiff * 1000 + namePenalty;
    if (!best || score < best.score) {
      best = { fight, score };
    }
  }
  return best?.fight;
}

/**
 * Pick reports whose time span could contain a pull, closest report start
 * first. The caller still verifies each report with matchFight.
 */
export function selectReportCandidates(
  summaries: WclReportSummary[],
  pullStartMs: number,
  pullDurationSec: number,
): WclReportSummary[] {
  const pullEndMs = pullStartMs + Math.max(0, pullDurationSec) * 1000;
  const marginMs = 10 * 60_000;
  const seen = new Set<string>();
  return summaries
    .filter((summary) => {
      if (!summary?.code || seen.has(summary.code)) {
        return false;
      }
      seen.add(summary.code);
      return (
        summary.startTime <= pullEndMs + marginMs &&
        summary.endTime >= pullStartMs - marginMs
      );
    })
    .sort(
      (a, b) =>
        Math.abs(a.startTime - pullStartMs) -
        Math.abs(b.startTime - pullStartMs),
    );
}

/**
 * Build a per-death Warcraft Logs URL for every death in the pull.
 * WCL death IDs are the chronological death number within the fight; the
 * returned events are used to match each local death precisely. When events
 * are unavailable, local chronological order is used as a fallback.
 */
export function buildWclDeathLinks(args: {
  code: string;
  report: WclReport;
  fight: WclFight;
  deaths: WclDeathInput[];
  events: WclDeathEvent[];
}): Record<string, string> {
  const { code, report, fight, deaths, events } = args;
  const sortedEvents = events
    .filter((e) => typeof e.timestamp === 'number')
    .sort((a, b) => a.timestamp - b.timestamp);
  const ordinalByEvent = new Map<WclDeathEvent, number>();
  sortedEvents.forEach((event, index) => ordinalByEvent.set(event, index + 1));

  const sortedDeaths = [...deaths].sort((a, b) => a.timestamp - b.timestamp);
  const actorFor = (name: string): WclActor | undefined => {
    const wantName = normalizeName(name);
    return (
      report.actors.find(
        (a) => a.name.trim().toLowerCase() === name.trim().toLowerCase(),
      ) ?? report.actors.find((a) => normalizeName(a.name) === wantName)
    );
  };

  // Pair deaths to WCL death events by closest timestamp first so an extra
  // local death (e.g. a priest's Restitution) cannot take a real death's event.
  const candidates: {
    deathIndex: number;
    event: WclDeathEvent;
    diff: number;
  }[] = [];
  sortedDeaths.forEach((death, deathIndex) => {
    const actor = actorFor(death.name);
    const expectedTs = fight.startTime + death.timestamp * 1000;
    for (const event of sortedEvents) {
      const ids = [event.targetID, event.sourceID].filter(
        (id): id is number => typeof id === 'number',
      );
      const isActor = actor ? ids.includes(actor.id) : ids.length > 0;
      if (!isActor) {
        continue;
      }
      const diff = Math.abs(event.timestamp - expectedTs);
      if (diff <= DEATH_TIME_TOLERANCE_MS) {
        candidates.push({ deathIndex, event, diff });
      }
    }
  });
  candidates.sort((a, b) => a.diff - b.diff);

  const matchedEventByDeath = new Map<number, WclDeathEvent>();
  const usedDeaths = new Set<number>();
  const usedEvents = new Set<WclDeathEvent>();
  for (const candidate of candidates) {
    if (
      usedDeaths.has(candidate.deathIndex) ||
      usedEvents.has(candidate.event)
    ) {
      continue;
    }
    usedDeaths.add(candidate.deathIndex);
    usedEvents.add(candidate.event);
    matchedEventByDeath.set(candidate.deathIndex, candidate.event);
  }

  const links: Record<string, string> = {};
  sortedDeaths.forEach((death, index) => {
    const actor = actorFor(death.name);
    const matched = matchedEventByDeath.get(index);
    if (!matched && sortedEvents.length > 0) {
      // This local death has no matching WCL death event; omit the link
      // rather than pointing at the wrong death.
      return;
    }

    const deathOrdinal = matched ? ordinalByEvent.get(matched) : index + 1;
    const parts = [`fight=${fight.id}`, 'type=deaths'];
    if (actor) {
      parts.push(`source=${actor.id}`);
    }
    if (deathOrdinal) {
      parts.push(`death=${deathOrdinal}`);
    }
    links[wclDeathKey(death)] = `${reportUrlForCode(code)}#${parts.join('&')}`;
  });

  return links;
}

type TokenCache = { key: string; token: string; expiresAt: number };
let tokenCache: TokenCache | undefined;

const reportCache = new Map<string, { at: number; value: WclReport }>();
const reportListCache = new Map<
  string,
  { at: number; value: WclReportSummary[] }
>();
const deathEventCache = new Map<
  string,
  { at: number; value: WclDeathEvent[] }
>();

async function getAccessToken(creds: WclCredentials): Promise<string> {
  const key = `${creds.clientId}:${creds.clientSecret}`;
  if (
    tokenCache &&
    tokenCache.key === key &&
    tokenCache.expiresAt > Date.now()
  ) {
    return tokenCache.token;
  }

  const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString(
    'base64',
  );
  const body = new URLSearchParams({ grant_type: 'client_credentials' });

  let res: Response;
  try {
    res = await fetch(WCL_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': WCL_USER_AGENT,
      },
      body: body.toString(),
    });
  } catch (err) {
    throw new Error(
      `Could not reach Warcraft Logs: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new WclCredentialsError(
      'Warcraft Logs rejected the API client ID or secret.',
    );
  }
  if (!res.ok) {
    throw new Error(`Warcraft Logs sign-in failed (HTTP ${res.status}).`);
  }

  const payload = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!payload.access_token) {
    throw new WclCredentialsError('Warcraft Logs returned no access token.');
  }

  const ttlSec = Math.max(60, (payload.expires_in ?? 3600) - 60);
  tokenCache = {
    key,
    token: payload.access_token,
    expiresAt: Date.now() + ttlSec * 1000,
  };
  return payload.access_token;
}

async function gqlRequest<T>(
  creds: WclCredentials,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const token = await getAccessToken(creds);

  let res: Response;
  try {
    res = await fetch(WCL_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': WCL_USER_AGENT,
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch (err) {
    throw new Error(
      `Could not reach Warcraft Logs: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  if (res.status === 401 || res.status === 403) {
    tokenCache = undefined;
    throw new WclCredentialsError('Warcraft Logs API token was rejected.');
  }
  if (!res.ok) {
    throw new Error(`Warcraft Logs API request failed (HTTP ${res.status}).`);
  }

  const payload = (await res.json()) as {
    data?: T;
    errors?: { message?: string }[];
  };
  if (payload.errors && payload.errors.length > 0) {
    const message = payload.errors
      .map((e) => e.message)
      .filter(Boolean)
      .join('; ');
    throw new Error(`Warcraft Logs API: ${message || 'request failed'}`);
  }
  if (!payload.data) {
    throw new Error('Warcraft Logs API returned no data.');
  }
  return payload.data;
}

const REPORT_QUERY = `
query DeathsReport($code: String!) {
  reportData {
    report(code: $code) {
      code
      title
      startTime
      endTime
      owner {
        id
        name
      }
      guild {
        id
        name
      }
      fights {
        id
        name
        encounterID
        startTime
        endTime
        kill
        difficulty
        size
        bossPercentage
      }
      masterData(translate: true) {
        actors(type: "Player") {
          id
          name
        }
      }
    }
  }
}`;

type ReportQueryData = {
  reportData?: {
    report?: {
      code?: string;
      title?: string;
      startTime?: number;
      endTime?: number;
      owner?: { id?: number; name?: string } | null;
      guild?: { id?: number; name?: string } | null;
      fights?: WclFight[];
      masterData?: { actors?: WclActor[] };
    } | null;
  };
};

/** Fetch report fights and player actors, cached briefly in memory. */
export async function fetchWclReport(
  code: string,
  creds: WclCredentials,
  opts?: { noCache?: boolean },
): Promise<WclReport> {
  const cached = reportCache.get(code);
  if (
    !opts?.noCache &&
    cached &&
    Date.now() - cached.at < REPORT_CACHE_TTL_MS
  ) {
    return cached.value;
  }

  const data = await gqlRequest<ReportQueryData>(creds, REPORT_QUERY, {
    code,
  });
  const raw = data.reportData?.report;
  if (!raw) {
    throw new Error(
      `Warcraft Logs report ${code} was not found (it may be private or deleted).`,
    );
  }

  const owner =
    raw.owner && typeof raw.owner.id === 'number'
      ? { id: raw.owner.id, name: raw.owner.name ?? '' }
      : undefined;
  const guild =
    raw.guild && typeof raw.guild.id === 'number'
      ? { id: raw.guild.id, name: raw.guild.name ?? '' }
      : undefined;

  const report: WclReport = {
    code: raw.code ?? code,
    title: raw.title ?? '',
    startTime: Number(raw.startTime ?? 0),
    endTime: Number(raw.endTime ?? 0),
    fights: (raw.fights ?? []).filter((f) => typeof f?.id === 'number'),
    actors: (raw.masterData?.actors ?? []).filter(
      (a) => typeof a?.id === 'number',
    ),
    owner,
    guild,
  };
  reportCache.set(code, { at: Date.now(), value: report });
  return report;
}

const REPORTS_QUERY = `
query DeathsReportList(
  $guildID: Int
  $userID: Int
  $startTime: Float
  $endTime: Float
  $limit: Int
) {
  reportData {
    reports(
      guildID: $guildID
      userID: $userID
      startTime: $startTime
      endTime: $endTime
      limit: $limit
    ) {
      data {
        code
        title
        startTime
        endTime
      }
    }
  }
}`;

type ReportsQueryData = {
  reportData?: {
    reports?: {
      data?: {
        code?: string;
        title?: string;
        startTime?: number;
        endTime?: number;
      }[];
    } | null;
  };
};

const HALF_DAY_MS = 12 * 60 * 60 * 1000;

/**
 * Fetch report summaries for a guild and/or user around the pull's time
 * bucket. Results are cached for five minutes per scope and bucket.
 */
export async function fetchWclReportsForScope(
  scope: WclReportScope,
  pullStartMs: number,
  creds: WclCredentials,
): Promise<WclReportSummary[]> {
  if (!scope.guildId && !scope.userId) {
    return [];
  }
  const bucket = Math.floor(pullStartMs / HALF_DAY_MS);
  const startTime = bucket * HALF_DAY_MS - HALF_DAY_MS;
  const endTime = (bucket + 1) * HALF_DAY_MS + HALF_DAY_MS;
  const scopeKey = `${scope.guildId ?? ''}:${scope.userId ?? ''}`;
  const cacheKey = `${scopeKey}|${bucket}`;
  const cached = reportListCache.get(cacheKey);
  if (cached && Date.now() - cached.at < REPORT_CACHE_TTL_MS) {
    return cached.value;
  }

  const data = await gqlRequest<ReportsQueryData>(creds, REPORTS_QUERY, {
    guildID: scope.guildId,
    userID: scope.userId,
    startTime,
    endTime,
    limit: 100,
  });
  const summaries: WclReportSummary[] = (data.reportData?.reports?.data ?? [])
    .filter(
      (r): r is Required<typeof r> =>
        typeof r?.code === 'string' &&
        typeof r.startTime === 'number' &&
        typeof r.endTime === 'number',
    )
    .map((r) => ({
      code: r.code,
      title: r.title ?? '',
      startTime: Number(r.startTime),
      endTime: Number(r.endTime),
    }));
  reportListCache.set(cacheKey, { at: Date.now(), value: summaries });
  return summaries;
}

const DEATHS_QUERY = `
query DeathsInFight($code: String!, $fightId: Int!) {
  reportData {
    report(code: $code) {
      events(fightIDs: [$fightId], dataType: Deaths) {
        data
      }
    }
  }
}`;

type DeathsQueryData = {
  reportData?: {
    report?: { events?: { data?: unknown } } | null;
  };
};

/** Fetch the raw death events for one fight, in chronological order. */
export async function fetchFightDeathEvents(
  code: string,
  fightId: number,
  creds: WclCredentials,
): Promise<WclDeathEvent[]> {
  const key = `${code}|${fightId}`;
  const cached = deathEventCache.get(key);
  if (cached && Date.now() - cached.at < REPORT_CACHE_TTL_MS) {
    return cached.value;
  }

  const data = await gqlRequest<DeathsQueryData>(creds, DEATHS_QUERY, {
    code,
    fightId,
  });
  const raw = data.reportData?.report?.events?.data;

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = [];
    }
  }
  if (
    parsed &&
    !Array.isArray(parsed) &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { data?: unknown }).data)
  ) {
    parsed = (parsed as { data: unknown[] }).data;
  }

  const events = Array.isArray(parsed)
    ? (parsed as WclDeathEvent[]).filter(
        (e) => e && typeof e.timestamp === 'number',
      )
    : [];
  deathEventCache.set(key, { at: Date.now(), value: events });
  return events;
}
