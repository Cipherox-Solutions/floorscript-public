import { FIRST_MESSAGE, systemPrompt } from './prompt.ts';
import type { VoiceToolName } from './tools.ts';

/**
 * Sets up the visitor's own ElevenLabs agent with their key, straight from the browser (the API allows any origin),
 * and hands back a signed URL for one call. The key goes only to api.elevenlabs.io.
 */

const API = 'https://api.elevenlabs.io';
/** The version is part of the name: a change to the tools' parameters needs a new agent, since existing tools are reused as they are. */
export const AGENT_NAME = 'FloorScript voice designer v1';
export const AGENT_LLM = 'claude-sonnet-5-5';

interface JsonSchema {
  readonly type: 'object' | 'string';
  readonly description?: string;
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
}

export interface ClientToolConfig {
  readonly type: 'client';
  readonly name: VoiceToolName;
  readonly description: string;
  readonly parameters: JsonSchema;
  /** Without it the agent never sees what the page answers. */
  readonly expects_response: true;
  readonly response_timeout_secs: number;
}

const text = (description: string): JsonSchema => ({ type: 'string', description });

export const TOOL_CONFIGS: readonly ClientToolConfig[] = [
  {
    type: 'client', name: 'get_plan', expects_response: true, response_timeout_secs: 10,
    description: 'The current plan: units, numbered rooms with floor and size, problems, and the FloorScript source with line numbers.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'client', name: 'apply_edit', expects_response: true, response_timeout_secs: 20,
    description: 'Changes the FloorScript plan, recompiles it and redraws the 3D view. An edit that adds errors is not applied; the reply lists them.',
    parameters: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['insert', 'replace_line', 'remove', 'replace_source'], description: 'insert: add lines under a room. replace_line: change one line. remove: delete one line and what is nested under it. replace_source: the whole plan.' },
        room: text('insert: the room to add to (name or number from get_plan). replace_line and remove: optional, narrows the search to that room.'),
        lines: text('insert: FloorScript lines without the room or group line, e.g. "bed queen against n". Indent attribute lines two spaces under their item.'),
        find: text('replace_line and remove: the exact text of one line, without its line number.'),
        replace: text('replace_line: the new text of that line.'),
        source: text('replace_source: the whole new plan.'),
      },
    },
  },
  {
    type: 'client', name: 'focus_room', expects_response: true, response_timeout_secs: 10,
    description: 'Flies the 3D view to one room and looks at it from above.',
    parameters: { type: 'object', required: ['room'], properties: { room: text('The room as the person said it: its name ("kitchen") or its number ("1", "room 1").') } },
  },
  {
    type: 'client', name: 'undo', expects_response: true, response_timeout_secs: 10,
    description: 'Takes back your last edit, newest first.',
    parameters: { type: 'object', properties: {} },
  },
];

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export class ElevenLabsError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function stringAt(value: unknown, path: readonly string[], what: string): string {
  let current = value;
  for (const key of path) current = isRecord(current) ? current[key] : undefined;
  if (typeof current !== 'string' || !current) throw new Error(`ElevenLabs answered without ${what} (${path.join('.')}).`);
  return current;
}

/** The API's own reason, as it gave it: `detail.message`, `detail` or the body. */
function reasonOf(body: string): string {
  try {
    const parsed: unknown = JSON.parse(body);
    const detail = isRecord(parsed) ? parsed['detail'] : undefined;
    if (isRecord(detail) && typeof detail['message'] === 'string') return detail['message'];
    if (typeof detail === 'string') return detail;
    if (detail !== undefined) return JSON.stringify(detail).slice(0, 400);
  } catch { /* not JSON: the text is the reason */ }
  return body.slice(0, 400) || 'no reason given';
}

export class ElevenLabsAgents {
  private readonly key: string;
  private readonly fetcher: Fetch;

  constructor(key: string, fetcher: Fetch = (input, init) => fetch(input, init)) {
    if (!key.trim()) throw new Error('Paste your ElevenLabs API key first.');
    this.key = key.trim();
    this.fetcher = fetcher;
  }

  private async call(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<unknown> {
    const response = await this.fetcher(API + path, {
      method,
      headers: { 'xi-api-key': this.key, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const textBody = await response.text();
    if (!response.ok) {
      const hint = response.status === 401 ? ' Check the key, and that it may use ElevenLabs Agents (convai).' : '';
      throw new ElevenLabsError(response.status, `ElevenLabs ${method} ${path.split('?')[0]}: ${response.status} ${reasonOf(textBody)}.${hint}`);
    }
    return textBody ? JSON.parse(textBody) as unknown : {};
  }

  private agentConfig(toolIds: readonly string[]): Record<string, unknown> {
    return { agent: { first_message: FIRST_MESSAGE, language: 'en', prompt: { prompt: systemPrompt(), llm: AGENT_LLM, tool_ids: toolIds } } };
  }

  async findAgent(): Promise<string | null> {
    const listed = await this.call('GET', `/v1/convai/agents?search=${encodeURIComponent(AGENT_NAME)}&page_size=100`);
    const agents = isRecord(listed) && Array.isArray(listed['agents']) ? listed['agents'] : null;
    if (!agents) throw new Error('ElevenLabs listed agents without an "agents" array.');
    const found = agents.find(agent => isRecord(agent) && agent['name'] === AGENT_NAME);
    return found === undefined ? null : stringAt(found, ['agent_id'], 'the agent id');
  }

  /** Brings the agent up to this page's prompt, creating it and its tools the first time. Returns the agent id. */
  async prepare(progress: (step: string) => void): Promise<string> {
    progress('Looking for your FloorScript agent…');
    const existing = await this.findAgent();
    if (existing) {
      const agent = await this.call('GET', `/v1/convai/agents/${encodeURIComponent(existing)}`);
      const prompt = isRecord(agent) && isRecord(agent['conversation_config']) && isRecord(agent['conversation_config']['agent']) ? agent['conversation_config']['agent']['prompt'] : null;
      const toolIds = isRecord(prompt) && Array.isArray(prompt['tool_ids']) ? prompt['tool_ids'].filter((id): id is string => typeof id === 'string') : [];
      if (toolIds.length < TOOL_CONFIGS.length) throw new Error(`Your agent "${AGENT_NAME}" has ${toolIds.length} of its ${TOOL_CONFIGS.length} tools. Delete it in ElevenLabs and start again; it is recreated.`);
      progress('Updating its instructions…');
      // The whole prompt object is sent: whether PATCH merges nested fields is not documented.
      await this.call('PATCH', `/v1/convai/agents/${encodeURIComponent(existing)}`, { conversation_config: this.agentConfig(toolIds) });
      return existing;
    }
    progress('Creating its tools…');
    const toolIds: string[] = [];
    for (const config of TOOL_CONFIGS) toolIds.push(stringAt(await this.call('POST', '/v1/convai/tools', { tool_config: config }), ['id'], `the id of tool ${config.name}`));
    progress('Creating your FloorScript agent…');
    const created = await this.call('POST', '/v1/convai/agents/create', { name: AGENT_NAME, tags: ['floorscript'], conversation_config: this.agentConfig(toolIds) });
    return stringAt(created, ['agent_id'], 'the new agent id');
  }

  /** A websocket URL for one call; it must be used within 15 minutes. */
  async signedUrl(agentId: string): Promise<string> {
    return stringAt(await this.call('GET', `/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`), ['signed_url'], 'a signed URL');
  }
}
