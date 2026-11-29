/** The plans the product pages draw. Used at build time and in the browser, so no file access here. */

export interface StoryStep {
  readonly title: string;
  readonly text: string;
  /** How many of the hero plan's rooms are written so far; null: the whole plan. */
  readonly rooms: number | null;
}

/** The hero house built line by line: what the placement rules do with each new line. */
export const STORY_STEPS: readonly StoryStep[] = [
  { rooms: 0, title: 'A floor is open space', text: 'The plot is the only thing with a position. A new floor is one open area, waiting for rooms.' },
  { rooms: 1, title: 'A room takes the first spot it fits', text: 'No coordinates. A sized room goes top to bottom, then left to right, to the first place it fits.' },
  { rooms: 2, title: 'fill takes what is there', text: 'The kitchen asks for 14ft of depth and whatever width is left. Neighbours share one wall.' },
  { rooms: 3, title: 'The next row starts by itself', text: 'The bedroom does not fit beside them, so it lands below and fills the rest of the depth.' },
  { rooms: 5, title: 'Nothing gets lost', text: 'Two more rooms close the floor. Whatever you leave out stays visible as open area.' },
  { rooms: null, title: 'Openings and furniture belong to rooms', text: 'A window sits on a side of its room, a sofa against a wall. Resize the room and they come along.' },
];

/** The finished house of the story, with its doors, windows and furniture. */
export const HERO_PLAN = `plot 46ft 34ft
  . setback 4ft

  floor "Home" 36ft 24ft
    space "Living" 20ft 14ft
      window n 8ft
      door w 3ft entrance
      furniture
        sofa against s
        coffeetable at 8ft 8.5ft
        tv against n at 1ft
    space "Kitchen" fill 14ft
      window e 5ft
      open w 8ft
      fixtures
        counter 10ft 2ft against n
        stove against e
        fridge against e at 1ft
    space "Bedroom" 14ft fill
      door n 3ft at 10ft
      window s 5ft
      furniture
        bed queen against nw
    space "Bath" 8ft fill
      door n 2ft6in
      window s 2ft
      fixtures
        toilet against s at 1ft
        basin against w at 1ft
    space "Study" fill fill
      door n 3ft
      window s 5ft
      furniture
        desk against e
        bookshelf against s at 1ft
`;

/** A plan with honest mistakes, to show what the compiler says about them. */
export const FAULTY_PLAN = `plot 40ft 32ft
  floor "Ground" 30ft 24ft
    space "Living room" 22ft 18ft
      windw n 6ft
      door s 3ft
    space "Bedroom" 12ft 12ft
      fixtures
        stove against w
    stair "Up" 2ft6in 8ft
`;

/** Two rooms sharing a wall, for showing that a drag rewrites both. */
export const WALL_PLAN = `plot 40ft 26ft
  . setback 3ft

  floor "Ground" 32ft 15ft
    space "Living" 18ft 15ft
      window n 8ft
      door s 3ft entrance
      furniture
        sofa against w
    space "Kitchen" 14ft 15ft
      window e 5ft
      fixtures
        counter 8ft 2ft against n
`;

/** The hero plan as it stood at one step of the story. */
export function storySource(step: StoryStep): string {
  if (step.rooms === null) return HERO_PLAN;
  let rooms = 0;
  // Up to the rooms: the plot, the floor and the room lines themselves (indented four spaces at most).
  const lines = HERO_PLAN.split('\n').filter(line => {
    if (/^ {4}space /.test(line)) return ++rooms <= (step.rooms ?? 0);
    return line.trim() !== '' && !line.startsWith('      ');
  });
  return `${lines.join('\n')}\n`;
}
