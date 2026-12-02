import '../styles.css';
import './voice.css';
import { undo, undoDepth } from '@codemirror/commands';
import type { Conversation } from '@elevenlabs/client';
import starter from '../../examples/01-first-house.pac?raw';
import { compass } from '../app/compass.ts';
import { compile, type Compiled } from '../engine/compile.ts';
import { removeBlock, statementAt } from '../engine/edits.ts';
import { SHEETS, type Layer } from '../engine/sheets.ts';
import { SourceEditor } from '../editor/setup.ts';
import type { Pick, PlanScene } from '../view3d/scene.ts';
import { ElevenLabsAgents } from './agent.ts';
import { describe, follow, selectionAt, selectionKey, selectionNote, type Selection } from './selection.ts';
import { createVoiceTools, roomsOf, type PlanRoom, type VoiceToolName } from './tools.ts';

/** The voice demo: a call with the visitor's own ElevenLabs agent edits the plan in the editor; the 3D view follows. */

const STORE = { source: 'floorscript.voice.source.v1', key: 'floorscript.voice.key.v1' } as const;

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id} in voice/index.html`);
  return found as T;
}
function readStore(storage: Storage, key: string): string | null { try { return storage.getItem(key); } catch { return null; } }
function writeStore(storage: Storage, key: string, value: string | null): void {
  try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); } catch { /* storage off: the value lives in memory only */ }
}

const keyInput = element<HTMLInputElement>('key'), callButton = element<HTMLButtonElement>('call'), muteButton = element<HTMLButtonElement>('mute');
const callState = element('call-state'), callStateText = callState.querySelector('.voice-state-text'), callError = element('call-error');
const roomList = element<HTMLOListElement>('rooms'), transcript = element<HTMLOListElement>('transcript'), transcriptEmpty = element('transcript-empty');
const problemCount = element('problem-count'), undoButton = element<HTMLButtonElement>('undo'), loading = element('loading');
if (!callStateText) throw new Error('#call-state needs .voice-state-text.');

const layers: ReadonlySet<Layer> = new Set(SHEETS.find(sheet => sheet.id === 'presentation')?.layers ?? []);
let compiled: Compiled = compile(readStore(localStorage, STORE.source) ?? starter);
let focused: PlanRoom | null = null;
let selection: Selection | null = null;
let scene: PlanScene | null = null;
const northArrow = compass(document.querySelector<SVGSVGElement>('#compass') ?? (() => { throw new Error('Missing svg#compass in voice/index.html'); })());

const editor = new SourceEditor(element('editor'), compiled.source, {
  diagnostics: source => (compiled.source === source ? compiled : compile(source)).diagnostics,
  onChange: source => {
    writeStore(localStorage, STORE.source, source);
    compiled = compile(source);
    // An edit moves the selected line or removes it; only a removal is news to the agent.
    if (selection) { selection = follow(selection, compiled); if (!selection) tellAgent({ gone: true }); }
    undoButton.disabled = undoDepth(editor.view.state) === 0;
    refresh();
  },
  onCaretLine: () => undefined,
  getCompiled: () => compiled,
});

function toast(message: string): void {
  const box = element('toast');
  box.textContent = message;
  box.classList.add('show');
  window.setTimeout(() => box.classList.remove('show'), 2600);
}

// ── The plan: room list, problems, 3D ──

function renderRooms(): void {
  const rooms = roomsOf(compiled);
  const floors = new Set(rooms.map(room => room.floorIndex)).size;
  roomList.replaceChildren(...rooms.map(room => {
    const item = document.createElement('li'), button = document.createElement('button');
    button.type = 'button';
    button.className = 'voice-room';
    button.title = `Look at ${room.label || 'this space'} from above`;
    if (focused?.line === room.line && focused.floorIndex === room.floorIndex) button.setAttribute('aria-current', 'true');
    const number = document.createElement('span'), name = document.createElement('span'), size = document.createElement('span');
    number.className = 'voice-room-number'; number.textContent = String(room.number);
    name.textContent = (room.label || `(${room.kind})`) + (floors > 1 ? ` · ${room.floor}` : '');
    size.className = 'voice-note'; size.textContent = room.size;
    button.append(number, name, size);
    button.addEventListener('click', () => { focusRoom(room); select(selectionAt(compiled, room.line)); });
    item.append(button);
    return item;
  }));
  if (!rooms.length) {
    const empty = document.createElement('li');
    empty.className = 'voice-empty';
    empty.textContent = 'No rooms yet: ask for one, or write a space in the plan source.';
    roomList.append(empty);
  }
}

function renderProblems(): void {
  const errors = compiled.diagnostics.filter(diagnostic => diagnostic.severity === 'error').length;
  const warnings = compiled.diagnostics.filter(diagnostic => diagnostic.severity === 'warn').length;
  problemCount.textContent = errors || warnings ? [errors && `${errors} error${errors > 1 ? 's' : ''}`, warnings && `${warnings} warning${warnings > 1 ? 's' : ''}`].filter(Boolean).join(' · ') : 'no problems';
  problemCount.dataset['errors'] = String(errors);
}

const levelOf = (floorIndex: number): number => compiled.floors[floorIndex]?.floor.level ?? 0;
const topLevel = (): number => Math.max(0, ...compiled.floors.map(layout => layout.floor.level));

async function drawScene(): Promise<PlanScene> {
  if (!scene) {
    const { PlanScene: SceneClass } = await import('../view3d/scene.ts');
    scene ??= new SceneClass(element('scene'));
    scene.onHeading = heading => northArrow.face(heading);
    scene.onPick = pick => select(pick && selectionOf(pick), { reveal: true });
    scene.resize();
  }
  // Focused on a room: its floor is the top one drawn and the roof is off, so the view from above sees in.
  scene.update(compiled, { layers, topLevel: focused ? levelOf(focused.floorIndex) : topLevel(), cutaway: true, evening: false, ceilings: false, roof: !focused, frame: false });
  scene.highlight(selection ? [selection.line] : []);
  loading.hidden = true;
  return scene;
}

let refreshQueued = false;
function refresh(): void {
  // The focused room may have moved or gone: find it again by its line, then its name.
  if (focused) {
    const rooms = roomsOf(compiled), was = focused;
    focused = rooms.find(room => room.line === was.line && room.floorIndex === was.floorIndex && room.label === was.label)
      ?? rooms.find(room => room.label === was.label && room.floorIndex === was.floorIndex) ?? null;
  }
  renderRooms();
  renderProblems();
  renderSelection();
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    drawScene().catch(showError);
  });
}

function focusRoom(room: PlanRoom): void {
  focused = room;
  renderRooms();
  void drawScene().then(drawn => drawn.focusSpace(room.floorIndex, room.line)).catch(showError);
}

// ── The selection: picked in 3D or in the room list; the agent hears about every change ──

const selectionCard = element('selection'), selectionText = element('selection-text'), selectionHint = element('selection-hint');
const removeButton = element<HTMLButtonElement>('selection-remove');

function selectionOf(pick: Pick): Selection | null {
  return selectionAt(compiled, pick.line, pick.kind === 'wall' ? pick.side : null);
}

function renderSelection(): void {
  const summary = selection && describe(compiled, selection);
  selectionCard.hidden = !summary;
  selectionHint.hidden = !!summary;
  selectionText.textContent = summary ? summary.what + (summary.kind === 'thing' && summary.room ? ` · ${summary.room.label || `room ${summary.room.number}`}` : '') : '';
  selectionText.title = summary?.text ?? '';
  removeButton.disabled = summary?.kind === 'wall';
  scene?.highlight(selection ? [selection.line] : []);
}

function select(next: Selection | null, options: { reveal?: boolean } = {}): void {
  selection = next;
  renderSelection();
  tellAgent();
  if (next && options.reveal) editor.revealLine(next.line);
}

function removeSelection(): void {
  const summary = selection && describe(compiled, selection), statement = selection && statementAt(compiled.tree.statements, selection.line);
  if (!summary || !statement || summary.kind === 'wall') return;
  editor.commit(removeBlock(editor.source, statement), null);
  select(null);
  toast(`Removed ${summary.what} · ↶ Undo brings it back`);
}

element('selection-clear').addEventListener('click', () => select(null));
removeButton.addEventListener('click', removeSelection);
element('selection-edit').addEventListener('click', () => { if (selection) { editor.revealLine(selection.line); editor.focus(); } });

element('scene-fit').addEventListener('click', () => {
  focused = null;
  renderRooms();
  void drawScene().then(drawn => drawn.frame()).catch(showError);
});
undoButton.addEventListener('click', () => { undo(editor.view); });

// ── Transcript ──

type LineKind = 'user' | 'agent' | 'tool' | 'tool-error' | 'system';
function addLine(kind: LineKind, text: string): void {
  const item = document.createElement('li');
  item.className = `voice-line voice-line-${kind}`;
  if (kind === 'user' || kind === 'agent') {
    const who = document.createElement('span');
    who.className = 'voice-who';
    who.textContent = kind === 'user' ? 'You' : 'Designer';
    item.append(who);
  }
  item.append(document.createTextNode(text));
  transcript.append(item);
  transcriptEmpty.hidden = true;
  item.scrollIntoView({ block: 'nearest' });
}

function summary(name: VoiceToolName, answer: string): { kind: LineKind; text: string } {
  const parsed = JSON.parse(answer) as { ok?: boolean; error?: string; done?: string; room?: { number: number; label: string } };
  if (!parsed.ok) return { kind: 'tool-error', text: `${name}: ${parsed.error ?? 'failed'}` };
  if (name === 'focus_room' && parsed.room) return { kind: 'tool', text: `⌖ Room ${parsed.room.number} · ${parsed.room.label}` };
  if (name === 'get_plan') return { kind: 'tool', text: 'Read the plan' };
  return { kind: 'tool', text: `✎ ${parsed.done ?? name}` };
}

// ── The call ──

const tools = createVoiceTools({
  source: () => editor.source,
  commit: next => editor.commit(next, null),
  focus: room => focusRoom(room),
  selected: () => selection && describe(compiled, selection),
});

/** What the agent last heard was selected, so it hears each change once; a short wait lets a double click settle. */
let toldAgent = '';
let tellTimer = 0;
function tellAgent(options: { gone?: boolean } = {}): void {
  window.clearTimeout(tellTimer);
  tellTimer = window.setTimeout(() => {
    if (!conversation) return;
    const summary = selection && describe(compiled, selection), key = selectionKey(summary);
    if (key === toldAgent) return;
    toldAgent = key;
    conversation.sendContextualUpdate(selectionNote(summary, options.gone));
  }, 300);
}

type CallState = 'idle' | 'connecting' | 'listening' | 'speaking' | 'ending';
let state: CallState = 'idle';
let conversation: Conversation | null = null;
let muted = false;

const STATE_TEXT: Readonly<Record<CallState, string>> = { idle: 'Not connected', connecting: 'Connecting…', listening: 'Listening', speaking: 'Designer speaking', ending: 'Ending the call…' };
function setState(next: CallState, detail?: string): void {
  state = next;
  callState.dataset['state'] = next;
  callStateText!.textContent = detail ?? STATE_TEXT[next];
  const live = next === 'listening' || next === 'speaking';
  callButton.textContent = next === 'idle' ? 'Start call' : next === 'connecting' ? 'Cancel' : 'End call';
  callButton.classList.toggle('voice-end', next !== 'idle');
  callButton.disabled = next === 'ending';
  muteButton.disabled = !live;
  if (!live) { muted = false; muteButton.setAttribute('aria-pressed', 'false'); muteButton.textContent = '🎙'; }
}

function showError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  callError.textContent = message;
  callError.hidden = false;
  console.error('[voice]', error);
}

async function checkMicrophone(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use a microphone here: open the page on localhost or https.');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    if (name === 'NotAllowedError') throw new Error('The microphone is blocked. Allow it for this page (the icon in the address bar), then start again.');
    if (name === 'NotFoundError') throw new Error('No microphone found. Plug one in, then start again.');
    throw error;
  }
}

/** Each start bumps this; a slower start that was cancelled ends its own session when it arrives. */
let attempt = 0;
async function startCall(): Promise<void> {
  const key = keyInput.value.trim();
  callError.hidden = true;
  if (!key) { showError(new Error('Paste your ElevenLabs API key first.')); keyInput.focus(); return; }
  const mine = ++attempt;
  setState('connecting', 'Checking the microphone…');
  try {
    await checkMicrophone();
    const agents = new ElevenLabsAgents(key);
    const agentId = await agents.prepare(step => { if (mine === attempt) setState('connecting', step); });
    if (mine !== attempt) return;
    setState('connecting', 'Opening the call…');
    const signedUrl = await agents.signedUrl(agentId);
    const { Conversation: Session } = await import('@elevenlabs/client');
    if (mine !== attempt) return;
    const clientTools = Object.fromEntries((Object.keys(tools) as VoiceToolName[]).map(name => [name, (parameters: unknown): string => {
      const answer = tools[name](parameters);
      const line = summary(name, answer);
      addLine(line.kind, line.text);
      return answer;
    }]));
    const session = await Session.startSession({
      signedUrl,
      connectionType: 'websocket',
      clientTools,
      onConnect: () => { if (mine === attempt) { setState('listening'); addLine('system', 'Call started.'); toldAgent = ''; } },
      onDisconnect: details => {
        if (mine !== attempt) return;
        conversation = null;
        setState('idle');
        if (details.reason === 'error') showError(new Error(`The call dropped: ${details.message}`));
        addLine('system', details.reason === 'agent' ? 'The designer ended the call.' : 'Call ended.');
      },
      onError: message => { if (mine === attempt) showError(new Error(message)); },
      onMessage: ({ message, role }) => addLine(role === 'user' ? 'user' : 'agent', message),
      onModeChange: ({ mode }) => { if (mine === attempt && (state === 'listening' || state === 'speaking')) setState(mode === 'speaking' ? 'speaking' : 'listening'); },
    });
    if (mine !== attempt) { await session.endSession(); return; }
    conversation = session;
    tellAgent();
  } catch (error) {
    if (mine !== attempt) return;
    setState('idle');
    showError(error);
  }
}

async function endCall(): Promise<void> {
  attempt++;
  const current = conversation;
  conversation = null;
  if (!current) { setState('idle'); return; }
  setState('ending');
  try { await current.endSession(); } finally { setState('idle'); }
}

callButton.addEventListener('click', () => { void (state === 'idle' ? startCall() : endCall()); });

function toggleMute(): void {
  if (!conversation || muteButton.disabled) return;
  muted = !muted;
  conversation.setMicMuted(muted);
  muteButton.setAttribute('aria-pressed', String(muted));
  muteButton.textContent = muted ? '🔇' : '🎙';
  muteButton.setAttribute('aria-label', muted ? 'Unmute the microphone' : 'Mute the microphone');
}
muteButton.addEventListener('click', toggleMute);

// ── The key: this tab only ──

keyInput.value = readStore(sessionStorage, STORE.key) ?? '';
keyInput.addEventListener('input', () => writeStore(sessionStorage, STORE.key, keyInput.value.trim() || null));
element('key-form').addEventListener('submit', event => { event.preventDefault(); if (state === 'idle') void startCall(); });
element('forget').addEventListener('click', () => {
  void endCall();
  keyInput.value = '';
  writeStore(sessionStorage, STORE.key, null);
  callError.hidden = true;
  toast('Key forgotten.');
  keyInput.focus();
});

const typingIn = (target: EventTarget | null): boolean => target instanceof HTMLInputElement || (target instanceof HTMLElement && !!target.closest('.cm-editor'));
window.addEventListener('keydown', event => {
  if (typingIn(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'm' || event.key === 'M') { event.preventDefault(); toggleMute(); }
  else if (event.key === 'f' || event.key === 'F') { event.preventDefault(); element('scene-fit').click(); }
  else if (event.key === 'Escape' && selection) { event.preventDefault(); select(null); }
  // The keyboard removes things only; a room goes with the 🗑 button.
  else if ((event.key === 'Delete' || event.key === 'Backspace') && selection && describe(compiled, selection)?.kind === 'thing') { event.preventDefault(); removeSelection(); }
});
window.addEventListener('pagehide', () => { void endCall(); });

refresh();
