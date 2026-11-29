// The front page's moving parts, all running the real engine: a live editor, the placement story and a wall you can move.
import { compile, type Compiled } from '../../src/engine/compile.ts';
import { applyEdits, moveWallEdits, wallLineAt } from '../../src/engine/edits.ts';
import { SourceEditor } from '../../src/editor/setup.ts';
import { encodeSource, SHARE_PREFIX } from '../../src/engine/share.ts';
import type { PlanScene } from '../../src/view3d/scene.ts';
import { HERO_PLAN, WALL_PLAN } from '../demoPlans.ts';
import { BLUEPRINT_PALETTE, draftDrawing, renderedElevations } from '../drawings.ts';
import { codeBlock, PLAYGROUND_PATH } from '../html.ts';
import './landing.css';

function element<T extends Element>(parent: ParentNode, selector: string): T {
  const found = parent.querySelector<T>(selector);
  if (!found) throw new Error(`The front page is missing ${selector}`);
  return found;
}

type View = 'plan' | 'elevation' | 'model';

function liveBoard(board: HTMLElement): void {
  const codeHost = element<HTMLElement>(board, '[data-code]'), drawing = element<HTMLElement>(board, '[data-drawing]'),
    model = element<HTMLElement>(board, '[data-model]'), status = element<HTMLElement>(board, '[data-status]'),
    openLink = element<HTMLAnchorElement>(board, '[data-open]'), buttons = [...board.querySelectorAll<HTMLButtonElement>('[data-view]')];
  let compiled: Compiled = compile(HERO_PLAN);
  let view: View = 'plan';
  let scene: PlanScene | null = null;
  let sceneHost: HTMLElement | null = null;

  const draw = (): void => {
    const started = performance.now();
    if (view === 'model') { showModel(); }
    else drawing.innerHTML = view === 'plan' ? draftDrawing(compiled, BLUEPRINT_PALETTE) : renderedElevations(compiled);
    drawing.classList.toggle('paper', view === 'elevation');
    const errors = compiled.diagnostics.filter(each => each.severity === 'error');
    const rooms = compiled.floors.reduce((total, floor) => total + floor.spaces.length, 0);
    status.classList.toggle('bad', errors.length > 0);
    status.textContent = errors[0]
      ? `Line ${errors[0].line + 1}: ${errors[0].message}`
      : `${rooms} rooms · no errors · drawn in ${Math.max(1, Math.round(performance.now() - started))} ms`;
    openLink.href = `${PLAYGROUND_PATH}${SHARE_PREFIX}${encodeSource(compiled.source)}`;
  };

  function showModel(): void {
    const update = (current: PlanScene): void => {
      current.update(compiled, { layers: new Set(['site', 'structure', 'openings', 'finishes', 'furniture', 'fixtures', 'electrical']), topLevel: Math.max(0, ...compiled.floors.map(each => each.floor.level)), cutaway: true, evening: false, ceilings: false, roof: false, frame: false });
    };
    if (scene) { update(scene); return; }
    if (sceneHost) return; // still loading
    sceneHost = document.createElement('div');
    sceneHost.style.height = '100%';
    sceneHost.innerHTML = '<p class="board-loading">Building the 3D model…</p>';
    model.append(sceneHost);
    // The wheel scrolls the page, not the model.
    sceneHost.addEventListener('wheel', event => event.stopPropagation(), { capture: true });
    const fail = (message: string, error: unknown): void => {
      status.classList.add('bad');
      status.textContent = message;
      console.error(error);
    };
    import('../../src/view3d/scene.ts').then(({ PlanScene: SceneClass }) => {
      const host = sceneHost as HTMLElement;
      host.innerHTML = '';
      try {
        scene = new SceneClass(host);
      } catch (error) {
        fail('The 3D view could not start in this browser (it needs WebGL).', error);
        return;
      }
      update(scene);
      scene.resize();
      scene.frame();
      const note = document.createElement('p');
      note.className = 'board-note';
      note.textContent = 'Drag to turn. Walk through it in the playground.';
      model.append(note);
    }, (error: unknown) => {
      // A page left open across a release asks for a script that is no longer there.
      sceneHost?.remove();
      sceneHost = null;
      fail('The 3D view did not load. Reload the page and try again.', error);
    });
  }

  codeHost.innerHTML = '';
  new SourceEditor(codeHost, HERO_PLAN, {
    getCompiled: () => compiled,
    onChange: source => { compiled = compile(source); draw(); },
    onCaretLine: () => undefined,
  });

  for (const button of buttons) {
    button.addEventListener('click', () => {
      view = button.dataset['view'] as View;
      for (const each of buttons) each.setAttribute('aria-pressed', String(each === button));
      model.hidden = view !== 'model';
      drawing.hidden = view === 'model';
      draw();
    });
  }
  draw();
}

/** On a wide screen the drawing stays put and follows the step being read. */
function placementStory(story: HTMLElement): void {
  const steps = [...story.querySelectorAll<HTMLElement>('[data-step]')];
  const figures = [...story.querySelectorAll<HTMLElement>('.story-stage [data-figure]')];
  const activate = (index: number): void => {
    steps.forEach((step, each) => step.classList.toggle('is-active', each === index));
    figures.forEach((figure, each) => figure.classList.toggle('is-active', each === index));
  };
  story.classList.add('scrolling');
  activate(0);
  // A step is current while it crosses the middle of the window.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) activate(Number((entry.target as HTMLElement).dataset['step']));
  }, { rootMargin: '-50% 0px -50% 0px' });
  steps.forEach(step => observer.observe(step));
}

function wallSlider(host: HTMLElement): void {
  const code = element<HTMLElement>(host, '[data-code]'), drawing = element<HTMLElement>(host, '[data-drawing]'),
    slider = element<HTMLInputElement>(host, '[data-slider]'), output = element<HTMLOutputElement>(host, '[data-width]');
  const base = compile(WALL_PLAN);
  const floor = base.floors[0];
  if (!floor) throw new Error('The wall demo needs a floor');
  const start = Number(slider.value);
  const wall = wallLineAt(floor, 'x', start, 1);
  if (!wall) throw new Error(`The wall demo needs a wall at ${start}ft`);
  const original = WALL_PLAN.split('\n');

  const show = (): void => {
    const width = Number(slider.value);
    const edits = moveWallEdits(floor, wall, width - start, base.document.units, true);
    const source = edits ? applyEdits(WALL_PLAN, edits) : WALL_PLAN;
    drawing.innerHTML = draftDrawing(compile(source), BLUEPRINT_PALETTE);
    code.innerHTML = codeBlock(source, { night: true });
    const lines = source.split('\n');
    code.querySelectorAll('.line').forEach((line, index) => line.classList.toggle('changed', lines[index] !== original[index]));
    output.textContent = `${width}ft`;
  };
  slider.disabled = false;
  slider.addEventListener('input', show);
  show();
}

liveBoard(element<HTMLElement>(document, '[data-demo]'));
placementStory(element<HTMLElement>(document, '[data-story]'));
wallSlider(element<HTMLElement>(document, '[data-two-way]'));
