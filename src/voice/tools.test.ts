import { describe, expect, it } from 'vitest';
import { compile } from '../engine/compile.ts';
import { describe as describeSelection, follow, selectionAt, selectionKey, selectionNote } from './selection.ts';
import { createVoiceTools, resolveRoom, roomsOf, type PlanRoom, type VoiceHost } from './tools.ts';

const PLAN = `plot 50ft 40ft
  floor "Ground" 30ft 20ft
    space "Living" 16ft 12ft
      door s 3ft entrance
    space "Bed" 14ft 12ft
      window n 4ft
      furniture
        nightstand against n at 1ft
    space "Room 1" fill fill
`;

interface Answer { ok: boolean; error?: string; done?: string; errors?: { line: number; text: string; message: string }[]; room?: { number: number; label: string }; rooms?: { number: number; label: string }[] }

function host(source = PLAN): VoiceHost & { focused: PlanRoom[]; current: () => string } {
  let text = source;
  const focused: PlanRoom[] = [];
  return { focused, source: () => text, commit: next => { text = next; }, focus: room => focused.push(room), current: () => text, selected: () => null };
}

const run = (answer: string): Answer => JSON.parse(answer) as Answer;

describe('rooms', () => {
  const rooms = roomsOf(compile(PLAN));

  it('numbers spaces in plan order with their size', () => {
    expect(rooms.map(room => `${room.number} ${room.label}`)).toEqual(['1 Living', '2 Bed', '3 Room 1']);
    expect(rooms[0]?.size).toMatch(/ft by .* ft/);
  });

  it('finds a room by number, by name and by part of its name', () => {
    expect(resolveRoom(rooms, 2)).toMatchObject({ room: { label: 'Bed' } });
    expect(resolveRoom(rooms, 'number 2')).toMatchObject({ room: { label: 'Bed' } });
    expect(resolveRoom(rooms, 'the living')).toMatchObject({ room: { label: 'Living' } });
    expect(resolveRoom(rooms, 'bedroom')).toMatchObject({ room: { label: 'Bed' } });
  });

  it('prefers a room called "Room 1" over the first room', () => {
    expect(resolveRoom(rooms, 'room 1')).toMatchObject({ room: { label: 'Room 1' } });
    expect(resolveRoom(rooms, '1')).toMatchObject({ room: { label: 'Room 1' } });
    expect(resolveRoom(rooms, 'room 3')).toMatchObject({ room: { label: 'Room 1', number: 3 } });
  });

  it('says which rooms exist when nothing matches', () => {
    const match = resolveRoom(rooms, 'garage');
    expect('error' in match && match.error).toContain('2 "Bed"');
  });
});

describe('voice tools', () => {
  it('get_plan lists rooms and numbered source', () => {
    const answer = JSON.parse(createVoiceTools(host()).get_plan({})) as { rooms: unknown[]; source: string; units: string };
    expect(answer.rooms).toHaveLength(3);
    expect(answer.units).toBe('ft');
    expect(answer.source.split('\n')[2]).toBe('3|     space "Living" 16ft 12ft');
  });

  it('focus_room resolves the room and moves the view', () => {
    const page = host();
    const answer = run(createVoiceTools(page).focus_room({ room: 'room number 2' }));
    expect(answer).toMatchObject({ ok: true, room: { number: 2, label: 'Bed' } });
    expect(page.focused.map(room => room.line)).toEqual([4]);
  });

  it('focus_room with an unknown room changes nothing', () => {
    const page = host();
    expect(run(createVoiceTools(page).focus_room({ room: 'attic' })).ok).toBe(false);
    expect(page.focused).toEqual([]);
  });

  it('inserts an item into the room\'s existing furniture group', () => {
    const page = host();
    const answer = run(createVoiceTools(page).apply_edit({ action: 'insert', room: 'Bed', lines: 'bed queen against n' }));
    expect(answer.ok).toBe(true);
    expect(page.current()).toContain('      furniture\n        nightstand against n at 1ft\n        bed queen against n\n');
  });

  it('creates the group when the room has none, and puts openings straight under the room', () => {
    const page = host();
    const tools = createVoiceTools(page);
    expect(run(tools.apply_edit({ action: 'insert', room: 'Living', lines: 'chair against e count 2\nwindow n 4ft' })).ok).toBe(true);
    const lines = page.current().split('\n');
    const living = lines.indexOf('    space "Living" 16ft 12ft');
    expect(lines.slice(living, living + 5)).toEqual(['    space "Living" 16ft 12ft', '      door s 3ft entrance', '      furniture', '        chair against e count 2', '      window n 4ft']);
    expect(compile(page.current()).diagnostics.filter(diagnostic => diagnostic.severity === 'error')).toEqual([]);
  });

  it('keeps attribute lines under the inserted item', () => {
    const page = host();
    expect(run(createVoiceTools(page).apply_edit({ action: 'insert', room: 'Bed', lines: 'wardrobe against s\n  . width 6ft' })).ok).toBe(true);
    expect(page.current()).toContain('        wardrobe against s\n          . width 6ft\n');
  });

  it('refuses an edit that adds errors and reports them with the line', () => {
    const page = host();
    const answer = run(createVoiceTools(page).apply_edit({ action: 'insert', room: 'Bed', lines: 'window up 4ft' }));
    expect(answer.ok).toBe(false);
    expect(answer.errors?.[0]?.text).toBe('window up 4ft');
    expect(page.current()).toBe(PLAN);
  });

  it('replaces and removes one line by its text', () => {
    const page = host();
    const tools = createVoiceTools(page);
    expect(run(tools.apply_edit({ action: 'replace_line', find: 'window n 4ft', replace: 'window n 6ft' })).ok).toBe(true);
    expect(page.current()).toContain('      window n 6ft\n');
    expect(run(tools.apply_edit({ action: 'remove', find: 'nightstand against n at 1ft' })).ok).toBe(true);
    expect(page.current()).not.toContain('nightstand');
  });

  it('asks for a room when a line is not unique', () => {
    const page = host(PLAN.replace('door s 3ft entrance', 'window n 4ft'));
    const tools = createVoiceTools(page);
    expect(run(tools.apply_edit({ action: 'remove', find: 'window n 4ft' })).error).toContain('2 lines');
    expect(run(tools.apply_edit({ action: 'remove', find: 'window n 4ft', room: 'Bed' })).ok).toBe(true);
    expect(page.current().match(/window n 4ft/g)).toHaveLength(1);
  });

  it('undo takes back the voice edits, newest first', () => {
    const page = host();
    const tools = createVoiceTools(page);
    tools.apply_edit({ action: 'insert', room: 'Bed', lines: 'bed queen against n' });
    const afterBed = page.current();
    tools.apply_edit({ action: 'insert', room: 'Bed', lines: 'desk against ws' });
    expect(run(tools.undo({})).ok).toBe(true);
    expect(page.current()).toBe(afterBed);
    expect(run(tools.undo({})).ok).toBe(true);
    expect(page.current()).toBe(PLAN);
    expect(run(tools.undo({})).ok).toBe(false);
  });

  it('answers a bad call with ok false instead of throwing', () => {
    const tools = createVoiceTools(host());
    expect(run(tools.apply_edit(null)).error).toContain('Unknown action');
    expect(run(tools.apply_edit({ action: 'insert', lines: 'bed' })).error).toContain('Pass room');
  });
});

describe('selection', () => {
  const compiled = compile(PLAN);

  it('describes a picked item with its room, and a picked wall as a side of its room', () => {
    const nightstand = selectionAt(compiled, 7);
    expect(nightstand && describeSelection(compiled, nightstand)).toMatchObject({ kind: 'thing', what: 'nightstand', line: 8, room: { number: 2, label: 'Bed' } });
    const wall = selectionAt(compiled, 4, 'n');
    expect(wall && describeSelection(compiled, wall)).toMatchObject({ kind: 'wall', what: 'the north wall of Bed' });
    expect(selectionNote(nightstand && describeSelection(compiled, nightstand))).toContain('nightstand in room 2 "Bed"');
    expect(selectionNote(null)).toContain('cleared');
  });

  it('follows the selected line when an edit moves it, and lets go when it is gone', () => {
    const picked = selectionAt(compiled, 5);
    if (!picked) throw new Error('line 6 is a statement');
    const moved = compile(PLAN.replace('door s 3ft entrance', 'door s 3ft entrance\n      window w 3ft'));
    expect(follow(picked, moved)?.line).toBe(6);
    expect(follow(picked, compile(PLAN.replace('      window n 4ft\n', '')))).toBeNull();
  });

  it('an edit above the selection moves its line but is not a new selection for the agent', () => {
    const picked = selectionAt(compiled, 7);
    if (!picked) throw new Error('line 8 is a statement');
    const page = host();
    createVoiceTools(page).apply_edit({ action: 'insert', room: 'Living', lines: 'window w 3ft' });
    const after = compile(page.current()), moved = follow(picked, after);
    expect(moved?.line).toBe(8);
    expect(selectionKey(moved && describeSelection(after, moved))).toBe(selectionKey(describeSelection(compiled, picked)));
  });

  it('get_plan tells the agent what is selected', () => {
    const page = { ...host(), selected: () => ({ kind: 'thing' as const, what: 'nightstand', text: 'nightstand against n at 1ft', line: 8, room: null }) };
    expect((JSON.parse(createVoiceTools(page).get_plan({})) as { selected: { what: string } }).selected.what).toBe('nightstand');
  });
});
