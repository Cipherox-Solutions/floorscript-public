"""Template composer: a room grid and the links between rooms -> a Floorscript plan, then a check of the
owner's house rules (2+ floors, en-suite per bedroom, a common bath, laundry, study, patio, entry into an
open space, a hanging balcony, glass, an open kitchen). Upstairs walls with no wall below get columns.

    python tools/templates/compose.py tools/templates/compact.py   # writes compact.pac next to it and checks it

The .pac it writes (tidied by tidy.ts, which clears spacing tips) is pasted into src/templates.ts.
"""
import json, subprocess, sys

WET = {'ensuite', 'shower', 'powder', 'laundry'}
KIND_LINE = {'ensuite': 'bath', 'shower': 'bath', 'powder': 'bath', 'foyer': 'hall', 'landing': 'hall', 'lounge': 'living',
             'family': 'living', 'guest': 'bedroom', 'master': 'bedroom', 'pantry': 'store'}


def ft(v):
    v = round(v * 12) / 12
    whole = int(v)
    inches = round((v - whole) * 12)
    if inches == 0:
        return f'{whole}ft'
    return f'{whole}ft{inches}in' if whole else f'{inches}in'


class Room:
    def __init__(self, label, kind, x, y, w, h, **extra):
        self.label, self.kind, self.x, self.y, self.w, self.h = label, kind, x, y, w, h
        self.extra = extra
        self.lines = []          # openings
        self.used = set()        # sides with openings
        self.exterior = set()

    def side_toward(self, other):
        if abs(self.x + self.w - other.x) < 1e-6: return 'e', max(self.y, other.y), min(self.y + self.h, other.y + other.h), self.y
        if abs(other.x + other.w - self.x) < 1e-6: return 'w', max(self.y, other.y), min(self.y + self.h, other.y + other.h), self.y
        if abs(self.y + self.h - other.y) < 1e-6: return 's', max(self.x, other.x), min(self.x + self.w, other.x + other.w), self.x
        if abs(other.y + other.h - self.y) < 1e-6: return 'n', max(self.x, other.x), min(self.x + self.w, other.x + other.w), self.x
        raise ValueError(f'{self.label} and {other.label} do not touch')

    def length(self, side):
        return self.w if side in 'ns' else self.h


def furnish(room, floor_index):
    k, w, h = room.kind, room.w, room.h
    free = [s for s in ('n', 'w', 'e', 's') if s not in room.used]
    inner = [s for s in free if s not in room.exterior] or free
    out = []
    def side(prefer, avoid=()):
        for s in prefer:
            if s not in avoid:
                return s
        return None
    if k in ('bedroom', 'master', 'guest'):
        bed = 'king' if min(w, h) >= 15 else 'queen' if min(w, h) >= 12 else 'full'
        s = side(inner) or side(free)
        if s:
            out.append(('furniture', f'bed {bed} against {s}'))
            if min(w, h) >= 12:
                o = side([x for x in free if x != s])
                if o and o not in room.exterior:
                    out.append(('furniture', f'wardrobe fill against {o}'))
                elif o:
                    out.append(('furniture', f'desk against {o}'))
    elif k in ('living', 'lounge', 'family'):
        s = side(inner) or side(free)
        if s:
            out.append(('furniture', f'sofa {"sectional" if min(w, h) >= 14 else "3seater"} against {s}'))
            opp = {'n': 's', 's': 'n', 'e': 'w', 'w': 'e'}[s]
            if opp in free:
                out.append(('furniture', f'tv against {opp}'))
        if min(w, h) >= 12:
            out.append(('furniture', 'rug 8ft 6ft center'))
    elif k == 'kitchen':
        s = side([x for x in free if x in room.exterior] + free)
        if s:
            out += [('fixtures', f'counter fill against {s}'), ('fixtures', f'uppercabinet fill against {s}'), ('fixtures', f'stove against {s}'), ('fixtures', f'hood against {s}')]
            o = side([x for x in free if x != s])
            if o:
                out.append(('fixtures', f'fridge against {o} at 1ft'))
                out.append(('fixtures', f'sink against {o} at 5ft'))
        if min(w, h) >= 12:
            out.append(('fixtures', 'island 6ft 3ft center'))
    elif k == 'dining':
        out.append(('furniture', f'table {"6seater" if min(w, h) >= 10 else "4seater"} center'))
    elif k == 'office':
        s = side(free)
        if s:
            out.append(('furniture', f'desk against {s}'))
            o = side([x for x in free if x != s])
            if o:
                out.append(('furniture', f'bookshelf against {o}'))
    elif k == 'ensuite':
        s = side(free)
        if s:
            out.append(('fixtures', f'vanity against {s}'))
            o = side([x for x in free if x != s])
            if o:
                out.append(('fixtures', f'toilet against {o}'))
    elif k == 'shower':
        s = side(free)
        if s:
            out.append(('fixtures', f'shower fill against {s}'))
    elif k == 'powder':
        s = side(free)
        if s:
            out.append(('fixtures', f'toilet against {s}'))
            o = side([x for x in free if x != s])
            if o:
                out.append(('fixtures', f'vanity against {o}'))
    elif k == 'laundry':
        s = side(free)
        if s:
            out.append(('fixtures', f'washer against {s} at 1ft'))
            out.append(('fixtures', f'washer against {s} at 4ft'))
            o = side([x for x in free if x != s])
            if o:
                out.append(('fixtures', f'sink against {o}'))
    elif k == 'pantry':
        s = side(free)
        if s:
            out.append(('furniture', f'shelving fill against {s}'))
    elif k in ('foyer', 'landing'):
        s = side(free)
        if s:
            out.append(('furniture', f'plant against {s}'))
    elif k == 'garage':
        out.append(('fixtures', 'car center'))
    if k in ('living', 'lounge', 'family', 'kitchen', 'dining', 'bedroom', 'master', 'guest', 'office'):
        out.append(('electrical', 'light'))
    return out


FINISH = {'bedroom': 'use "Bedroom"', 'master': 'use "Bedroom"', 'guest': 'use "Bedroom"', 'ensuite': 'use "Ensuite"', 'shower': 'use "Shower"',
          'powder': 'use "Ensuite"', 'kitchen': 'finish porcelain', 'living': 'finish oak', 'lounge': 'finish oak', 'family': 'finish oak',
          'dining': 'finish oak', 'office': 'finish oak', 'foyer': 'finish stone', 'landing': 'finish oak', 'laundry': 'finish tile',
          'pantry': 'finish tile', 'garage': 'finish concrete', 'terrace': 'finish deck'}


def compose(spec):
    lines = []
    for c in spec['comment']:
        lines.append(f'// {c}')
    lines += ['preset "Bedroom"', '  finish oak', f'    wall all paint color {spec.get("bedpaint", "white")}', '    ceiling gypsum',
              '', 'preset "Ensuite"', '  finish porcelain', '    wall all tile color white height 7ft', '  electrical', '    light',
              '', 'preset "Shower"', '  finish tile', f'    wall all tile color {spec.get("tile", "greige")}', '']
    pw, pd = spec['plot']
    lines.append(f'plot {pw}ft {pd}ft')
    lines.append(f'  setback {spec["setback"]}')
    lines.append(f'  ground {spec.get("ground", "chips")}')
    lines += [f'  {l}' for l in spec.get('boundary', [])]
    lines.append('')
    b = spec['building']
    lines.append(f'  building "{b["name"]}"')
    lines.append(f'    construction {b.get("construction", "masonry")}')
    lines.append(f'    cladding {b.get("cladding", "plaster white")}')
    lines.append(f'    roof {b.get("roof", "flat parapet 3ft")}')
    lines += [f'      {extra}' for extra in b.get('roof_extras', [])]
    lines.append(f'    at {ft(b["at"][0])} {ft(b["at"][1])}')
    for extra in b.get('extra', []):
        lines.append(f'    {extra}')
    # Support: an upstairs wall with no wall under it gets a column at each end (a beam between them).
    bx, by0 = b['at']
    def edges(f):
        ox, oy = f.get('at', (0, 0))
        out = []
        for r in f['rooms']:
            if r[1] == 'terrace' and r[6:] and r[6].get('outside'):
                continue
            x, y, w, h = r[2] + ox, r[3] + oy, r[4], r[5]
            out += [('h', y, x, x + w), ('h', y + h, x, x + w), ('v', x, y, y + h), ('v', x + w, y, y + h)]
        return out
    columns = set()
    floors_above = list(b['floors'])
    for lower, upper in zip(floors_above, floors_above[1:]):
        below = edges(lower)
        for axis, line, a, z in edges(upper):
            covered = any(ax == axis and abs(l - line) < 1e-6 and la <= a + 1e-6 and lz >= z - 1e-6 for ax, l, la, lz in below)
            if covered:
                continue
            fw0, fd0 = lower.get('footprint', b['footprint'])
            for t in (a, z):
                px, py = (t, line) if axis == 'h' else (line, t)
                # Past an engineered (cantilever) floor's edge no column stands under it.
                if upper.get('cantilever') and not (-1e-6 <= px <= fw0 + 1e-6 and -1e-6 <= py <= fd0 + 1e-6):
                    continue
                px = min(max(px, 0.4), fw0 - 0.4) if 0 <= px <= fw0 else px
                py = min(max(py, 0.4), fd0 - 0.4) if 0 <= py <= fd0 else py
                columns.add((round(bx + px, 2), round(by0 + py, 2)))
    for cx, cy in sorted(columns):
        lines.append(f'    column {ft(cx)} {ft(cy)}')
    for fi, f in enumerate(b['floors']):
        fw, fd = f.get('footprint', b['footprint'])
        rooms = [Room(*r[:6], **(r[6] if len(r) > 6 else {})) for r in f['rooms']]
        by = {r.label: r for r in rooms}
        for r in rooms:
            if r.extra.get('outside'): continue
            if r.y == 0: r.exterior.add('n')
            if r.x == 0: r.exterior.add('w')
            if abs(r.x + r.w - fw) < 1e-6: r.exterior.add('e')
            if abs(r.y + r.h - fd) < 1e-6: r.exterior.add('s')
        for a, bname, how in f['links']:
            ra, rb = by[a], by[bname]
            s, lo, hi, start = ra.side_toward(rb)
            overlap = hi - lo
            if overlap < 2.5:
                raise ValueError(f'{a} and {bname} share only {overlap}ft of wall')
            offset = lo - start
            wet = ra.kind in WET or rb.kind in WET
            if how == 'door':
                width = 2.5 if wet else 3
                at = offset + max(0.75, (overlap - width) / 2) if overlap < 8 else offset + 1
                ra.lines.append(f'door {s} {ft(width)} at {ft(at)}')
            elif how == 'slide':
                width = min(6, overlap - 2)
                ra.lines.append(f'door {s} {ft(width)} at {ft(offset + 1)} style sliding material glass')
            elif how == 'open':
                ra.lines.append(f'open {s} {ft(overlap - 1.75)} at {ft(offset + 0.5)}')
            elif how == 'glass':
                ra.lines.append(f'glass {s} {ft(overlap - 4.25)} at {ft(offset + 0.5)}')
                ra.lines.append(f'open {s} 2ft6in at {ft(offset + overlap - 3.75)}')
            elif how == 'glasswall':
                ra.lines.append(f'glass {s} {ft(overlap - 1.75)} at {ft(offset + 0.5)}')
            ra.used.add(s)
            rb.used.add({'n': 's', 's': 'n', 'e': 'w', 'w': 'e'}[s])
        ent = f.get('entrance')
        if ent:
            r = by[ent[0]]
            s = ent[1]
            L = r.length(s)
            r.lines.append(f'door {s} 4ft at {ft((L - 4) / 2 - 0.4)} entrance style pivot material walnut canopy 3ft')
            r.used.add(s)
            r.extra.setdefault('electrical', []).extend([f'sconce {s} at 0.5ft outside', f'sconce {s} at {ft(L - 1.5)} outside'])
        balcony_side = f.get('balcony_side')
        lines.append('')
        lines.append(f'    {"basement" if f.get("basement") else "floor"} "{f["name"]}" {fw}ft {fd}ft')
        if f.get('at'):
            lines.append(f'      at {ft(f["at"][0])} {ft(f["at"][1])}')
        if f.get('height'):
            lines.append(f'      height {f["height"]}')
        if f.get('cladding'):
            lines.append(f'      cladding {f["cladding"]}')
        if f.get('cantilever'):
            lines.append('      cantilever')
        for r in rooms:
            kw = {'stair': 'stair', 'void': 'void', 'terrace': 'balcony'}.get(r.kind, 'space')
            lines.append(f'      {kw} "{r.label}" {ft(r.w)} {ft(r.h)}')
            if r.extra.get('outside'):
                side, offset = r.extra['outside']
                lines.append(f'        outside {side} {ft(offset)}')
                if r.extra.get('covered'):
                    lines.append('        covered')
                if r.extra.get('posts'):
                    lines.append(f'        posts {r.extra["posts"]}')
            else:
                lines.append(f'        at {ft(r.x)} {ft(r.y)}')
            if r.kind == 'stair':
                lines.append(f'        type {"u" if r.w >= 8 else "straight"}')
                lines.append(f'        up {r.extra.get("up", "n")}')
            if r.kind in KIND_LINE and r.kind not in ('master', 'guest'):
                lines.append(f'        kind {KIND_LINE[r.kind]}')
            own = any(l.startswith(('finish', 'use')) for l in r.extra.get('lines', []))
            if r.kind in FINISH and r.kind not in ('stair', 'void') and not own:
                lines.append(f'        {FINISH[r.kind]}')
            for extra in r.extra.get('lines', []):
                lines.append(f'        {extra}')
            # Windows on outside walls, sliding doors onto the balcony side.
            for s in ('n', 'e', 's', 'w'):
                if r.extra.get('outside') or s not in r.exterior or s in r.used or r.kind in ('stair', 'void', 'terrace', 'landing', 'garage'):
                    continue
                L = r.length(s)
                if balcony_side == s and r.kind not in WET:
                    r.lines.append(f'door {s} {ft(min(8, L - 4))} at 1ft style sliding material glass')
                elif r.kind in WET:
                    r.lines.append(f'window {s} 3ft sill 4ft height 2ft6in frame black')
                else:
                    r.lines.append(f'window {s} {ft(min(8, max(3, round(L * 0.45))))} frame black')
                r.used.add(s)
            for l in r.lines:
                lines.append(f'        {l}')
            groups = {}
            for g, item in furnish(r, fi) + [(g, i) for g in ('furniture', 'fixtures', 'electrical') for i in r.extra.get(g, [])]:
                groups.setdefault(g, []).append(item)
            for g in ('furniture', 'fixtures', 'electrical'):
                if groups.get(g):
                    lines.append(f'        {g}')
                    for item in groups[g]:
                        lines.append(f'          {item}')
        for extra in f.get('extra', []):
            lines.append(f'      {extra}')
    lines.append('')
    lines += [f'  {l}' for l in spec.get('site', [])]
    return '\n'.join(lines) + '\n'


RULES_SCRIPT = r'''
import { readFileSync } from 'node:fs';
import { compile } from '../../src/engine/compile.ts';
const c = compile(readFileSync(process.argv[2], 'utf-8'));
const out = { diagnostics: c.diagnostics.map(d => `${d.severity} L${d.line + 1}: ${d.message}`), floors: c.floors.map(l => ({ level: l.floor.level, spaces: l.spaces.map(p => ({ label: p.space.label, kind: p.space.roomKind, type: p.space.kind, outside: !!p.space.outside, x: p.x, y: p.y, w: p.width, h: p.height, openings: p.space.openings.map(o => ({ type: o.type, side: o.side, entrance: o.entrance, style: o.style })), items: p.space.items.map(i => i.entry.keyword) })) })), site: c.site.map(s => s.item.feature.keyword) };
console.log(JSON.stringify(out));
'''


def check(path):
    path = __import__('os').path.abspath(path)
    with open(path.replace('.pac', '_rules.ts'), 'w') as fh:
        fh.write(RULES_SCRIPT)
    raw = subprocess.run(['node', path.replace('.pac', '_rules.ts'), path], capture_output=True, text=True, cwd=__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
    if raw.returncode:
        print(raw.stderr)
        return
    data = json.loads(raw.stdout)
    problems = list(data['diagnostics'])
    floors = data['floors']
    rooms = [s for f in floors for s in f['spaces']]
    def touches(a, b):
        return (abs(a['x'] + a['w'] - b['x']) < 1e-6 or abs(b['x'] + b['w'] - a['x']) < 1e-6) and min(a['y'] + a['h'], b['y'] + b['h']) - max(a['y'], b['y']) > 2 or \
               (abs(a['y'] + a['h'] - b['y']) < 1e-6 or abs(b['y'] + b['h'] - a['y']) < 1e-6) and min(a['x'] + a['w'], b['x'] + b['w']) - max(a['x'], b['x']) > 2
    if len([f for f in floors if f['level'] >= 0]) < 2: problems.append('RULE: fewer than 2 floors')
    for f in floors:
        sp = f['spaces']
        beds = [s for s in sp if s['kind'] == 'bedroom']
        baths = [s for s in sp if s['kind'] == 'bath']
        attached = set()
        for bed in beds:
            mine = [b for b in baths if touches(bed, b) and any(o['type'] == 'door' for o in b['openings'] + bed['openings'])]
            if not mine: problems.append(f'RULE: bedroom "{bed["label"]}" has no attached bath')
            attached.update(b['label'] for b in mine)
    allbaths = [s for s in rooms if s['kind'] == 'bath']
    if not any(b['label'] for b in allbaths if 'Powder' in b['label'] or 'Common' in b['label'] or 'Guest bath' in b['label']): problems.append('RULE: no common bath')
    if not any(s['kind'] == 'laundry' for s in rooms): problems.append('RULE: no laundry')
    if not any(s['kind'] == 'office' or 'desk' in s['items'] for s in rooms): problems.append('RULE: no study / workstation')
    if 'patio' not in data['site'] and not any(s['type'] == 'balcony' and not s['outside'] and f['level'] == 0 for f in floors for s in f['spaces']): problems.append('RULE: no patio')
    if not any(s['outside'] for f in floors if f['level'] > 0 for s in f['spaces']): problems.append('RULE: no hanging balcony upstairs')
    if not any(o['type'] == 'glass' for s in rooms for o in s['openings']): problems.append('RULE: no glass separation')
    if not any(s['kind'] == 'kitchen' and any(o['type'] == 'open' for o in s['openings']) for s in rooms) and not any(any(o['type'] == 'open' for o in s['openings']) and touches(s, k) for k in rooms if k['kind'] == 'kitchen' for s in rooms): problems.append('RULE: kitchen is not open')
    ent = [s for s in rooms if any(o['entrance'] for o in s['openings'])]
    for e in ent:
        if e['kind'] not in ('hall', 'living', 'dining'): problems.append(f'RULE: entrance into {e["kind"]}')
        if max(e['w'], e['h']) > 3 * min(e['w'], e['h']): problems.append('RULE: entrance into a corridor')
    if not ent: problems.append('RULE: no entrance')
    for p in problems:
        print('  ', p)
    print('  ok' if not problems else f'  {len(problems)} problems')


if __name__ == '__main__':
    import importlib.util
    path = sys.argv[1]
    spec_mod = importlib.util.spec_from_file_location('spec', path)
    mod = importlib.util.module_from_spec(spec_mod)
    spec_mod.loader.exec_module(mod)
    out = path.replace('.py', '.pac')
    open(out, 'w', encoding='utf-8', newline='\n').write(compose(mod.SPEC))
    # Move items out of doors and give them room where the plan allows it.
    tools = __import__('os').path.dirname(__import__('os').path.abspath(__file__))
    subprocess.run(['node', __import__('os').path.join(tools, 'tidy.ts'), __import__('os').path.abspath(out)], check=True)
    print(out)
    check(out)
