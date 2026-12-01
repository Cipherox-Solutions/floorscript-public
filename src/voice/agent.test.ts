import { describe, expect, it } from 'vitest';
import { AGENT_NAME, ElevenLabsAgents, TOOL_CONFIGS, type Fetch } from './agent.ts';
import { createVoiceTools } from './tools.ts';

interface Sent { method: string; url: string; key: string | null; body: unknown }

/** A fake API: each request gets the next answer in order. */
function fakeApi(answers: readonly { status?: number; body: unknown }[]): { fetcher: Fetch; sent: Sent[] } {
  const sent: Sent[] = [];
  let next = 0;
  const fetcher: Fetch = (url, init) => {
    const headers = new Headers(init.headers);
    sent.push({ method: init.method ?? 'GET', url, key: headers.get('xi-api-key'), body: typeof init.body === 'string' ? JSON.parse(init.body) as unknown : undefined });
    const answer = answers[next++];
    if (!answer) throw new Error(`Unexpected request ${init.method ?? 'GET'} ${url}`);
    return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 }));
  };
  return { fetcher, sent };
}

describe('ElevenLabs agent setup', () => {
  it('declares one client tool per handler, each waiting for the page\'s answer', () => {
    const handlers = Object.keys(createVoiceTools({ source: () => '', commit: () => undefined, focus: () => undefined, selected: () => null })).sort();
    expect(TOOL_CONFIGS.map(config => config.name).sort()).toEqual(handlers);
    for (const config of TOOL_CONFIGS) expect(config).toMatchObject({ type: 'client', expects_response: true });
  });

  it('creates the tools and the agent the first time, sending the key only as xi-api-key', async () => {
    const api = fakeApi([
      { body: { agents: [], has_more: false } },
      ...TOOL_CONFIGS.map((_, index) => ({ body: { id: `tool_${index}` } })),
      { body: { agent_id: 'agent_new' } },
      { body: { signed_url: 'wss://api.elevenlabs.io/v1/convai/conversation?agent_id=agent_new&conversation_signature=x' } },
    ]);
    const agents = new ElevenLabsAgents(' sk_test ', api.fetcher);
    const steps: string[] = [];
    expect(await agents.prepare(step => steps.push(step))).toBe('agent_new');
    expect(await agents.signedUrl('agent_new')).toMatch(/^wss:/);
    expect(api.sent.every(request => request.key === 'sk_test' && request.url.startsWith('https://api.elevenlabs.io/'))).toBe(true);
    expect(api.sent.filter(request => request.url.endsWith('/v1/convai/tools')).map(request => request.body)).toEqual(TOOL_CONFIGS.map(config => ({ tool_config: config })));
    const created = api.sent.find(request => request.url.endsWith('/v1/convai/agents/create'));
    expect(created?.body).toMatchObject({ name: AGENT_NAME, conversation_config: { agent: { prompt: { tool_ids: ['tool_0', 'tool_1', 'tool_2', 'tool_3'] } } } });
    expect(JSON.stringify(created?.body)).toContain('chair against e count 2');
    expect(steps.length).toBeGreaterThan(1);
  });

  it('updates an existing agent\'s prompt and keeps its tools', async () => {
    const api = fakeApi([
      { body: { agents: [{ agent_id: 'other', name: 'Something else' }, { agent_id: 'agent_old', name: AGENT_NAME }] } },
      { body: { agent_id: 'agent_old', conversation_config: { agent: { prompt: { tool_ids: ['a', 'b', 'c', 'd'] } } } } },
      { body: { agent_id: 'agent_old' } },
    ]);
    expect(await new ElevenLabsAgents('sk_test', api.fetcher).prepare(() => undefined)).toBe('agent_old');
    const patch = api.sent[2];
    expect(patch?.method).toBe('PATCH');
    expect(patch?.url).toContain('/v1/convai/agents/agent_old');
    expect(patch?.body).toMatchObject({ conversation_config: { agent: { prompt: { tool_ids: ['a', 'b', 'c', 'd'] } } } });
  });

  it('reports a refused key with the API\'s own reason', async () => {
    const api = fakeApi([{ status: 401, body: { detail: { status: 'invalid_api_key', message: 'Invalid API key' } } }]);
    await expect(new ElevenLabsAgents('sk_bad', api.fetcher).prepare(() => undefined)).rejects.toThrow(/401 Invalid API key/);
  });

  it('refuses to start without a key', () => {
    expect(() => new ElevenLabsAgents('  ')).toThrow(/API key/);
  });
});
