interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

interface McpToolExport {
  tools: McpToolDefinition[];
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  meter?: { credits: number };
  cost?: Record<string, unknown>;
  provider?: string;
}

/**
 * Nager.Date Public Holidays MCP.
 *
 * Worldwide public-holiday calendar from the Nager.Date API (date.nager.at v3).
 * Public holidays, upcoming holidays, long weekends, and supported countries
 * for 100+ countries by ISO-3166-1 alpha-2 code. Keyless.
 */


const BASE = 'https://date.nager.at/api/v3';
const UA = 'pipeworx/1.0 (+https://pipeworx.io)';

interface RawHoliday {
  date: string;
  localName: string;
  name: string;
  countryCode: string;
  fixed: boolean;
  global: boolean;
  counties: string[] | null;
  launchYear: number | null;
  types: string[];
}

function mapHoliday(raw: RawHoliday) {
  return {
    date: raw.date,
    local_name: raw.localName,
    name: raw.name,
    global: raw.global,
    counties: raw.counties,
    types: raw.types,
  };
}

const tools: McpToolExport['tools'] = [
  {
    name: 'public_holidays',
    description:
      'List all public holidays for a given year and country from Nager.Date. Returns each holiday with its date, local + English name, whether it is nationwide (global), the subdivisions (counties) it applies to, and holiday types. Keyless.',
    inputSchema: {
      type: 'object',
      properties: {
        year: {
          type: 'number',
          description: '4-digit year, e.g. 2026 (1900–2100).',
        },
        country_code: {
          type: 'string',
          description: 'ISO-3166-1 alpha-2 country code, e.g. "US", "GB", "DE". Use available_countries to list valid codes.',
        },
      },
      required: ['year', 'country_code'],
    },
  },
  {
    name: 'next_holidays',
    description:
      'List the upcoming public holidays for a country over the next 365 days, from Nager.Date. Returns each holiday with date, local + English name, nationwide flag, subdivisions, and types. Keyless.',
    inputSchema: {
      type: 'object',
      properties: {
        country_code: {
          type: 'string',
          description: 'ISO-3166-1 alpha-2 country code, e.g. "US", "GB", "DE". Use available_countries to list valid codes.',
        },
      },
      required: ['country_code'],
    },
  },
  {
    name: 'available_countries',
    description:
      'List every country supported by Nager.Date, with its ISO-3166-1 alpha-2 code and English name. Use these codes for public_holidays, next_holidays, and long_weekends. Keyless.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'long_weekends',
    description:
      'List the long weekends for a given year and country from Nager.Date — multi-day stretches of weekends + public holidays, including whether a bridge day off is needed to connect them. Keyless.',
    inputSchema: {
      type: 'object',
      properties: {
        year: {
          type: 'number',
          description: '4-digit year, e.g. 2026 (1900–2100).',
        },
        country_code: {
          type: 'string',
          description: 'ISO-3166-1 alpha-2 country code, e.g. "US", "GB", "DE". Use available_countries to list valid codes.',
        },
      },
      required: ['year', 'country_code'],
    },
  },
];

async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  try {
    switch (name) {
      case 'public_holidays':
        return publicHolidays(args);
      case 'next_holidays':
        return nextHolidays(args);
      case 'available_countries':
        return availableCountries();
      case 'long_weekends':
        return longWeekends(args);
      default:
        return { error: `Unknown tool: ${name}` };
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

function parseYear(args: Record<string, unknown>): number | { error: string } {
  const year = typeof args.year === 'number' ? args.year : Number(args.year);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    return { error: `invalid year: ${args.year ?? 'null'} — provide a 4-digit year between 1900 and 2100` };
  }
  return year;
}

function parseCountry(args: Record<string, unknown>): string | { error: string } {
  const raw = typeof args.country_code === 'string' ? args.country_code.trim() : '';
  if (!/^[A-Za-z]{2}$/.test(raw)) {
    return { error: `invalid country_code: ${args.country_code ?? 'null'} — provide a 2-letter ISO-3166-1 alpha-2 code, e.g. "US"` };
  }
  return raw.toUpperCase();
}

async function publicHolidays(args: Record<string, unknown>): Promise<unknown> {
  const year = parseYear(args);
  if (typeof year !== 'number') return year;
  const country = parseCountry(args);
  if (typeof country !== 'string') return country;

  const res = await fetch(`${BASE}/PublicHolidays/${year}/${country}`, {
    headers: { Accept: 'application/json', 'User-Agent': UA },
  });
  if (res.status === 404) {
    return { error: `unknown country code: ${country} — use available_countries to list valid codes` };
  }
  if (!res.ok) return { error: `nager.date: ${res.status} ${(await res.text()).slice(0, 200)}` };

  const arr = (await res.json()) as RawHoliday[];
  const list = Array.isArray(arr) ? arr : [];
  return {
    year,
    country_code: country,
    count: list.length,
    holidays: list.map(mapHoliday),
  };
}

async function nextHolidays(args: Record<string, unknown>): Promise<unknown> {
  const country = parseCountry(args);
  if (typeof country !== 'string') return country;

  const res = await fetch(`${BASE}/NextPublicHolidays/${country}`, {
    headers: { Accept: 'application/json', 'User-Agent': UA },
  });
  if (res.status === 404) {
    return { error: `unknown country code: ${country} — use available_countries to list valid codes` };
  }
  if (!res.ok) return { error: `nager.date: ${res.status} ${(await res.text()).slice(0, 200)}` };

  const arr = (await res.json()) as RawHoliday[];
  const list = Array.isArray(arr) ? arr : [];
  return {
    country_code: country,
    count: list.length,
    holidays: list.map(mapHoliday),
  };
}

async function availableCountries(): Promise<unknown> {
  const res = await fetch(`${BASE}/AvailableCountries`, {
    headers: { Accept: 'application/json', 'User-Agent': UA },
  });
  if (!res.ok) return { error: `nager.date: ${res.status} ${(await res.text()).slice(0, 200)}` };

  const arr = (await res.json()) as Array<{ countryCode: string; name: string }>;
  const list = Array.isArray(arr) ? arr : [];
  return {
    count: list.length,
    countries: list.map((c) => ({ code: c.countryCode, name: c.name })),
  };
}

async function longWeekends(args: Record<string, unknown>): Promise<unknown> {
  const year = parseYear(args);
  if (typeof year !== 'number') return year;
  const country = parseCountry(args);
  if (typeof country !== 'string') return country;

  const res = await fetch(`${BASE}/LongWeekend/${year}/${country}`, {
    headers: { Accept: 'application/json', 'User-Agent': UA },
  });
  if (res.status === 404) {
    return { error: `unknown country code: ${country} — use available_countries to list valid codes` };
  }
  if (!res.ok) return { error: `nager.date: ${res.status} ${(await res.text()).slice(0, 200)}` };

  const arr = (await res.json()) as Array<{
    startDate: string;
    endDate: string;
    dayCount: number;
    needBridgeDay: boolean;
  }>;
  const list = Array.isArray(arr) ? arr : [];
  return {
    year,
    country_code: country,
    count: list.length,
    long_weekends: list.map((w) => ({
      start_date: w.startDate,
      end_date: w.endDate,
      day_count: w.dayCount,
      need_bridge_day: w.needBridgeDay,
    })),
  };
}

export default { tools, callTool, meter: { credits: 1 } } satisfies McpToolExport;
