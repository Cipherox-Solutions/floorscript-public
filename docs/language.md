# The language

A plan is plain text: one statement per line, indentation nests. A line under another is either a thing inside it (a `door` in a room, a `stove` in a counter) or, starting with `.`, an attribute of it (`. width 14ft`). The text is the single source of truth: every plan edit in the playground (dragging a wall, a door, a sofa, a pool) rewrites the text.

```
plot 70ft 84ft
  . setback 8ft 8ft 26ft 8ft          # n e s w, like CSS margin
  boundary 6ft
  gate s 12ft at 50ft main sliding

  building "Home"
    . construction concrete
    columns 12in span 15ft
    floor "Ground" 54ft 40ft
      . cladding stone
      space "Living" 24ft 18ft
        finish marble
          wall e walnut 10ft at 4ft height 9ft
        window n 10ft
        furniture
          sofa sectional against w
      stair "Stair" 8ft 14ft
        . type u
      space "Entry" fill fill
        door s 4ft entrance style double

  driveway 12ft 36ft at 8ft 48ft
    car against s
  pool 16ft 10ft
```

## Statements

`keyword "label" values… options…`

- **keyword** first, then a quoted **label** where it takes one (buildings, floors, spaces).
- **values** in order (`space "Bed" 12ft 10ft` = width, depth).
- **options** by name, inline (`door s 3ft at 2ft hinge r`) or on their own indented line (`  at 2ft`).
- `//` and `#` start comments, and `/* … */` spans lines. Leading `*` / `-` bullets are allowed; a bullet counts as indentation.

## The tree

```
plot                         the lot: size or sides + angles, setback, boundary, gates
  building                   construction, columns; or floors straight under plot = one building
    columns / column         the building's column grid, shared by its floors
    basement / floor         storeys below / at and above ground
      space / stair / void / balcony
        finish               floor material, flooring zones, wall finishes, ceiling
        window / door / open / glass
        furniture / fixtures / electrical     items, grouped by the layer they draw on
  lawn / pool / driveway / patio / porch / deck / garden / path / steps / tree / shrub / hedge / parking
    car                      on a driveway, parking bay, porch or patio
```

## Placing spaces: no grid

- Spaces fill the floor **in the order written**. A **sized** space goes to the first spot, top to bottom then left to right, where it fits. A **fill** side takes the whole first open area it fits in. `at X Y` pins a space (pinned ones go first).
- What is left shows as **open area**, largest rectangle first: a 5×5 room in a 10×10 floor leaves 5×5 beside it and 10×5 below. Click one to make it a room.
- Neighbours share a wall. Moving a wall moves every room side on that wall line; open areas follow; the floor's far edge resizes the floor.
- `floor … shape plot` follows the plot outline (each edge inset by the setback it faces): angled exterior walls, rooms packed inside, slivers left as open floor.

## Presets

```
preset "Bedroom"                 # at the top of the file
  finish carpet
    wall all paint color greige
  electrical
    light

space "Bed 2" 12ft 11ft
  . use "Bedroom"                # its lines come first; this room's own lines add to them
  finish oak                     # and a material written here wins
```

Dragging an item that comes from a preset moves it in every room that uses the preset.

## Typical floors

Any floor is a preset for the floors of its building: write it once, then `use` it.

```
floor "L2" 150ft 150ft
  . height 13ft
  space "Office" 100ft fill
  stair "Core" 10ft 24ft
floor "L3"
  . use "L2"             # L2's size, settings, rooms and stairs
  . repeat 20            # and 19 more above it: L3 … L22
floor "L23"
  . use "L2"
  . height 16ft          # its own settings win
  space "Office"         # same name, no size: keeps L2's room, its lines win
    . kind store
  space "Core" 12ft 24ft # same name with a size: replaces it
  remove "Core"          # or leaves it out
```

Copies keep the lines they came from, so dragging a wall on any of them moves it on all.

## Room kinds

`kind kitchen | bath | bedroom | living | dining | garage | laundry | office | closet | hall | store | retail | food | plant | lift | other`, or read from the name (the last word that names a kind wins, plurals count: "Master bath" is a bath, "Shop 3" retail, "Food court" food, "Car park" a garage). Catalog items say where they belong: a stove outside a kitchen warns, a car outside a garage is an error, and the plan will not drag an item into a room it does not belong in.

A kind may be narrower, one of those families: `toilet` (a bath: "Powder room", "WC", "Toilets"), `lounge` and `media` (living: "Family room", "Den", "Cinema"), `study` (office: "Library"), `nursery` (bedroom), `dressing` (closet), `utility` (laundry), `kitchenette` (kitchen), `foyer`, `corridor` and `lobby` (hall: "Entry"). The catalog treats it as its family (a lounge takes a sofa); a design rule about the family covers it, and a rule about the narrower kind wins over the family's.

## Buildings and construction

- `construction wood | masonry | concrete | steel` sets the defaults: exterior wall 6in / 9in / 9in / 8in, partitions 4.5in, typical span 14 / 16 / 18 / 30ft. `wall`, `inner` and `columns … maxspan` override. A concrete or steel frame without `columns` is flagged.
- `cladding MATERIAL [COLOR]` on a building reaches all its floors (a floor's own wins). Without one, 3D shows the construction's usual finish: wood siding, plaster, concrete, metal.
- `basement` stacks below ground; the 3D ground opens over it.
- An upper floor may be larger than the floor below. Columns under its edge (`column X Y`, plot coordinates) carry it: one near each end, no further apart than the span. They stand as posts on the ground floor's sheet and in 3D, beams between columns carry the walls above, and the ground under the overhang stays free for parking.
- `cantilever` on the upper floor instead of columns: what reaches past the floor below hangs on an engineered frame (steel, or a truss in its walls), up to about 12ft.
- `balcony "B" W D outside SIDE [OFFSET]` hangs off the floor on that side, railed on its three free sides. More than about 6ft out without posts is flagged.
- Buildings may not overlap; each sits inside the setbacks.

## Roofs

```
building "House"
  roof gable pitch 6/12 material shingle color charcoal   # covers the top floor
floor "Garage" 22ft 20ft
  roof shed pitch 2/12 slope n material metal              # a floor's own roof
```

`gable | hip | shed | flat`; `pitch` as rise per 12 (`6/12`) or degrees (`30deg`); `ridge n-s | e-w` (default: along the longer side); `slope SIDE` for a shed; `overhang` (default 1ft6in); `parapet` for a flat roof (default 3ft); `material shingle | clay | slate | metal | concrete | grass`; `color`. Roofs show in 3D when walls are not cut, and in the elevations.

## The facade

```
space "Living" 18ft 16ft
  . raise 3ft                            # a taller volume: its walls and flat roof go 3ft higher
  finish oak
    facade s stone 4ft at 1ft            # feature cladding on the outside face
  window s 8ft surround concrete         # a band framing the window outside
  door s 4ft canopy 3ft                  # a slab over the door
  electrical
    sconce s at 14ft outside             # a wall light on the facade, lit in the evening
balcony "Verandah" 20ft 8ft outside s 5ft
  . covered                              # a roof with downlights over it
  . posts round                          # columns at its outer edge (square or round)
roof flat parapet 1ft rail glass         # a roof terrace behind a glass rail
lawn 20ft 10ft
  bollard at 1ft 1ft                     # garden lights
```

## Elevations and the frame

The Elevation view (and `floorscript export plan.pac --sheet elevation`) draws, as a line drawing or **Rendered** (sky, lawn, soft shadows, glass; **Evening** lights the windows, wall lights and downlights), the south, east, north and west elevations from the model: each storey in its cladding, doors and windows (frames, mullions, grills, garage panels), hanging balconies, posts and the roof, with floor levels marked. In 3D, **Frame** shows only the structure: columns, posts, beams on every wall line, see-through slabs and footings.

## Openings

- `window`, `door`, `open` (no wall), `glass` (a glass partition) sit on a side `n s e w` of their room; `at` is the offset from the room's inside corner, default centred.
- Doors: `hinge l|r`, `swing in|out`, `style hinged | double | french | sliding | pocket | barn | bifold | pivot | garage | glass`, `entrance` (drawn with an entry arrow), `material wood | oak | walnut | white | black | metal | glass`, `color`.
- Windows: `sill`, `height`, `frame white | black | wood | aluminium | bronze`, `grill [bars | grid]`.

## Percentages

A room or block side can be a share of what holds it: the floor, or the block it is in.

```
floor "Ground" 40ft 36ft
  space "Living" 50% 14ft          # 20ft: half the floor
  block 50% 14ft flow down
    space "Bed" 100% 50%           # all of the block's width, half its depth
    space "Bath" 50% fill
```

Dragging a wall rewrites the percentage, so the room stays relative.

## Raised buildings, ramps and slopes

```
boundary 6ft
  gate s 12ft ramp 5ft          # a slope from the street up to the gate
  apron n 3ft drop 9in          # a sloped strip outside the north side (or: all)
building "Home"
  . level 2ft                   # same as plinth 2ft
  floor "Ground" 30ft 24ft
    space "Hall" fill fill
      door s 3ft entrance access ramp   # or access steps (default)
```

## Steps up and down

`level 6in` puts a room's floor one step up; `level -6in` sinks it. Furniture stands on it and the walk follows it. (`raise` is different: it makes the room taller.)

## Kitchens and cabinets

```
fixtures
  counter against w fill style shaker color navy fronts door drawers drawers doors
    stove at 4ft              # set into the counter, on its wall; at = how far along it
    sink at 8ft
  uppercabinet fill against w fronts doors vent doors open   # vent: the stove exhaust in the cupboard
```

`fronts` lists the bays left to right as you face them: `door`, `doors`, `drawers`, `open`, `glass`, `oven`, `microwave`, `vent`, `blank`. `style` is `flat`, `shaker` or `slatted`; `color` paints them. `counter`, `island`, `uppercabinet` and `pantry` take fronts; stoves, sinks, hoods and the like may be written under them. In the side panel, pick each bay, or press **Cupboards above** on a counter and **Exhaust above** on a stove.

## Wardrobes

```
wardrobe fill against e loft 2ft fronts hanging doors mirror shoes carousel
```

A cabinet or wardrobe on a wall with a door is cut around it, and around a window where their heights meet (a counter runs under a window; upper cabinets stop either side). Over the door the top cupboards carry on. `loft H` adds cupboards to the top; `style` is `hinged`, `sliding`, `open`, `shaker` or `slatted`; bays are `door`, `doors`, `glass`, `mirror`, `hanging`, `drawers`, `open`, `shoes`, `carousel` or `blank`.

## Attribute lines

A line starting with `.` sets attributes of the line above; a line without one is a thing of its own. Several attributes may share one line.

```
wardrobe against s at 0ft
  . width 14ft
  . loft 2ft             # or both on one line:  . width 14ft loft 2ft
counter against n
  stove at 4ft           # a thing set into the counter, so no dot
space "Court" 10ft fill
  . open top             # an attribute: no ceiling
  open e                 # a thing: an opening in the east wall
```

A name may be an attribute line too: `space` then `. name "Bath"` (give it once, there or on the line). Quotes are only for names: `. kind bath`, not `"bath"`.

Beautify and every edit in the playground write the `.`. A line without it that can only be an attribute still works, with a warning.

Everything on a main line can also be an attribute line under it, in any order:

```
stair "Back stair"
  . width 5ft
  . length 14ft    # or depth / height
  . type l
door
  . side s
  . width 3ft
```

An option with several values works the same way: in order on one line, or a line each under it, by name, each with its own `.`.

```
floor "Ground" 40ft 30ft
  . wall all 9in 12ft    # sides, thickness, height

floor "First" 40ft 30ft
  . wall
    . sides all
    . thickness 4.5in
    . height 11ft
```

A floor's `wall` is its outside walls: `sides` (`all`, the default, or one of `n e s w`), `thickness` (default 9in) and `height`, which is the storey height. Any of them may be left out.

## Curved stairs

A straight stair can turn 90° on wedge steps at the bottom (`curve start`), the top (`curve end`) or both (`curve both`, or the two lines). `winders 2|3|4` sets the steps in each turn: 2 splits the corner on its diagonal into two triangles.

## Positions from a corner

`at X Y` counts from the top-left (nw) of what holds the thing: the floor, its group, its room, the plot or the feature it stands on. `from` names another corner, and x y count in from that side:

```
pool 12ft 19ft at 3ft 3ft from se      # 3ft in from the bottom-right of the plot
chair at 1ft 1ft from ne               # by the room's top-right corner
```

Dragging keeps the corner, and **Measured from** in the side panel changes it without moving the thing.

## Staying inside

Furniture, cars and what stands on a deck or lawn stay inside what they belong to: written past the edge, they are drawn at it (with a warning). `against SIDE at ALONG OUT` slides along that side, and a second value sets it out from the side.

## Opening the boundary

Under `boundary`, `open SIDE` leaves that whole side without a wall; `open n 10ft at 5ft` leaves a stretch (centred without `at`). Gates are separate.

## Blocks

On the drawing a block is a **group**: a dashed outline with a name tab. **＋ Add → Group** adds one; Ctrl-click rooms and press **Group** to wrap them; click the tab to rename, size, move or ungroup it, and **Room inside** adds rooms that share it.

Rooms place themselves (top to bottom, left to right), which is enough for most plans. When it is not, `block` groups rooms in an area of their own; it draws no walls.

```
block "Right wing" fill fill flow down
  block fill 10ft flow across     # bedroom and its bath side by side
    space "Bed" 12ft fill
    space "Bath" fill fill
  space "Kitchen" fill fill
```

`block [WIDTH DEPTH]` takes a size, `fill`, or nothing (with `flow`, the sum of its rooms). `flow across` puts rooms side by side, `flow down` one under another; fill sides share what is left. Without `flow` its rooms are packed as on a floor. `at x y` pins it, and blocks nest.

## Walls, double height, open tops

- `wall SIDE [WIDTH at OFFSET]` straight under a space is a solid wall there, even where the room next door is open to it (`open n` on the neighbour). With a material (`wall s paint color sage`) it also finishes the inside face.
- `halfwall SIDE HEIGHT [WIDTH at OFFSET]` is a low wall (a bar counter, a stair side, a balcony between rooms); `above grill | glass` fills the rest up to the ceiling.
- `open top` (or `double`) removes a room's ceiling: it rises into the floor above, one storey, and that floor leaves a void over it by itself. `double 2` rises through two floors. With no floor above, `open top` is open to the sky.
- `top grill | glass | none` chooses what closes the upper end instead of the slab or roof: an iron grating (air and light, like a wash area), glass (a skylight) or nothing.
- `ledge [SIDE] WIDTH` in a double-height room: the floor above reaches that far into the opening (all four sides with no side), with a `rail glass | metal | grill | none` on its edge. A 13′ room with `ledge 1ft` shows an 11′ opening upstairs.

```
space "Living" 15ft 14ft
  . double
  ledge 1ft
  ledge n 3ft rail metal
space "Wash" 8ft 10ft
  . open top
  . top grill
  halfwall e 3ft above grill
```

## Shops, escalators, ramps, lifts and parking

- `stair "E" 6ft 50ft . type escalator . up n`: a 30° escalator with a level run at each end, a truss under it and glass balustrades on both sides. Its incline is the climb × 1.73; extra length is level floor, too little warns with the length it needs; under 4ft wide warns. Write `open n`, `open s` (and a side) so it stands in the concourse, and a `void` of its size on the floor above.
- `stair "Car ramp" 12ft 90ft . type ramp . for cars . up s`: a sloped concrete slab up one storey, with a level end at each end (5ft, or less on a short ramp) and metal rails on its sides. `for cars` (default `for people`) sets the rules:

  | for | steepest | min width | also |
  |---|---|---|---|
  | `people` | 1:12 | 3ft | a level rest after every 2ft6in of rise |
  | `cars` | 1:6 | 10ft | steeper than 1:8: an 8ft run at half the slope at each end |

  Too steep warns with the length it needs; too narrow warns. A ramp has no `steps`. Headroom under it follows the slope.
- A lift is a room named or kinded `lift`: the same-named lift on the next floor must stand on the same spot, or it warns (a shaft runs straight up). A floor that `use`s another keeps it there.
- Fit-out: `checkout`, `gondola` (double-sided shelving), `rack` (clothes rail), `display` (glass counter) belong in `retail` (and `food`) rooms.
- Parking: in a `garage` room (a basement "Car park"), `bay against n align start count 12` paints a row of 9 × 18ft bays wanting a 22ft aisle in front; `car against n at 1ft3in gap 2ft6in count 12` with `. overlap ok` parks on them.

## Stairs

`stair "S" W D` with `type straight | l | u | spiral`, `up n|s|e|w`, `steps N`, `turn start | end` (where an L turns), `hand right | left` (which way an L or U turns), `landings N` (rest landings on a straight flight), `curve start | end | both` (a straight stair whose ends turn 90° on three wedge steps, within its own width; `hand` picks the side), `risers open` (floating treads) and `rail glass | metal | grill` (a balustrade on every flight edge not against the stair's wall: between flights, and on sides opened with `open SIDE`). Risers come from the storey height (at most 7¾″ each), treads need 10″; a stair that cannot fit its climb, a flight under 3ft wide, or a spiral under 5ft across is flagged with the numbers.

## Items

- `furniture`, `fixtures` (also `appliances`), `electrical` groups inside a space. Place with `against SIDE` (back to that wall, `at` along it), `at X Y`, or `center`; `rotate 0|90|180|270`.
- Sizes: lengths, presets (`bed queen`, `sofa 3seater`, `sofa sectional`, `table 6seater`, `table round`) or `fill` (the length of the wall it stands against: `wardrobe fill against e` is a full-wall closet). Upper cabinets and hoods hang at their height in 3D.

### Lining items up

```
furniture
  wardrobe 6ft 2ft against ne              # back to the north wall, in the east corner
  chair against e align start gap 6ft      # 6ft from the north corner of the east wall
  chair against e align start gap 1ft      # 1ft after the chair before it
  chair against w align start gap 1ft count 3
  bench against s align center             # centred, with any other centred item on that wall
```

`against` takes a side or a corner (`ne nw se sw en es wn ws`: the wall at its back, then the end it goes to); `at` then counts from that corner. Items against the same wall with `align start | center | end` line up in the order written; `gap` is the space before each one (from the corner for the first); `count N` repeats it. A gap or count alone means `align start`; `at` always wins.

### Styles, colours and walls

`style` picks an item's look (`tv style wall`, `wardrobe style sliding`, `desk style lshape`, `painting style gallery`); `color` paints it. Wall things (lights, sockets, a hung TV or mirror, cabinets, hoods, paintings) always sit on a wall: written or dragged out into the room, they go to the nearest one.

### Walls from the panel

Click a wall (in plan or 3D) for its finish, paint, panel height, slats, half wall (with a grill or glass above), and to put a painting, light, TV or shelves on it.

### Spacing tips

Furniture and doors need free floor: about 2′6″ round a dining table, 3′ in front of a fridge or sink, 3′6″ in front of a stove, one side of a bed, inside every door. When something is closer, a **spacing tip** says how much is left and on which side, and the strip is tinted orange (layer *Spacing tips*). Tips are advice, not errors. `clear 1ft` on an item changes what it wants; `clear 0` turns its tips off.

## Roof dormers, cross gables, screens and plinths

```
building "Home"
  . plinth 2ft               # the house stands on a 2′ base with steps to its entrances
  roof gable pitch 8/12 ridge e-w
    dormer s 5ft at 4ft      # a window standing on the south slope
    crossgable s 12ft at 20ft  # a gable breaking out over the south wall
```

`dormer` and `crossgable` go under a pitched roof, on a side that has a slope. `slats` on a facade line (`facade s wood 8ft slats`) makes a screen of vertical battens.

## Columns and beams

```
building "Home"
  . at 10ft 20ft
  column "A" 0ft 0ft from building    # its corner
  column "B" 30ft 0ft from building
  column "C" 30ft 18ft from building
  beam "A" "B"
```

`column ["NAME"] X Y` places a pillar on every floor, from the plot corner or the building's (`from building`). `beam "A" "B"` joins two named ones under each floor and the roof, and carries upper walls above it. With three or more columns, the **Structure checks** layer shows roughly how many tonnes each holds and warns when that is more than its size takes: upper slabs, the roof and the walls standing on upper floors go to the nearest support. In masonry and wood the outside walls are supports too; in a concrete or steel frame everything comes down the columns. A rule of thumb, not structural design.

`columns 24in grid 30ft 25ft` is a regular frame for a mall or an office: a column at every crossing, 30ft apart east–west and 25ft north–south (one value: both), evened out so the end ones stand on the outside walls. Beams run on the grid lines, so a slab may span the grid and walls stand on the frame without walls below them. A crossing in a stair, escalator, ramp or lift on any floor is left out, and the plan says which. On a floor with `cladding glass` (a curtain wall) a column behind a window is not warned about.

Grid lines are numbered `1, 2, 3…` west to east and lettered `A, B, C…` north to south (no I or O); a crossing is `B3`. The **Structure checks** layer draws them with their names. Size chosen columns by name, later lines winning:

```
columns 24in grid 30ft 25ft
column "C" size 30in        # every column on line C
column "3" size 30in        # every column on line 3
column "C3" size 36in       # one crossing
column "X1" 75ft 45ft size 12in   # a written column, its own size (default: the grid's)
```

Each column's load is checked against its own size. A name not on the grid, a size half a bay or more, or a grid name without a regular grid is an error; sizing a left-out crossing warns.

## Walking through

**Walk** in 3D: click to look around (the *Look* slider sets the speed), W A S D or arrows to move. A minimap shows where you are and which way you face. At a stair, **Enter** takes you up (or down; **Backspace** for down when both are offered).

## Under the stairs

`under solid | open | enclosed` on a stair: filled to the floor (default), floating treads on a central steel stringer, or walls with a door under the high part. What goes there is written in the stair itself, and checked for headroom (a toilet needs 5′, a basin 6′); `stairshelves` follow the slope.

```
stair "Stair" 3ft6in 16ft
  . under enclosed
  fixtures
    toilet against n
    basin against e at 1ft
```

**A real room under it:** write a `space` inside the stair (the stair's panel has **+ Room under it**). It fills the high part with walls that follow the steps, and takes everything a room takes: `kind`, finishes, doors and windows, fixtures, electrical. Where it reaches the stair's sides it shares those walls, so its door opens through them.

```
stair "Stair" 5ft 15ft
  space "Powder room" kind bath
    finish tile
      wall all paint color sage
    door w 2ft6in at 2ft
    fixtures
      toilet against n
```

## Starting a project

**＋ New** (and the first visit): a template, or a blank project that asks for the lot, then the building and its floors, then adds rooms by type (windows come with them, a stair opens the floor above), with a front door button.

## Porches, columns and planters

A `balcony` inside the floor with `covered` and `posts square | round | classical` is a porch with its columns on the open edge. `planterbox` (furniture) and `planterwall` (on the plot) add planting by doors and paths. A `raise`d room under a pitched roof gets its own roof, higher up.

## A roof on one wing

`roof` written inside a room (`roof shed pitch 3/12 slope e`) roofs just that room: a lean-to on a single-storey wing next to a taller house. It needs nothing above it.

## Ceiling plan

The **Ceiling plan** sheet shows each room's ceiling finish and height (`ceiling gypsum height 9ft` under `finish`), cove light lines, what is open above, and the lights.

## Comments and tidying

`//` or `#` to the end of a line, and `/* … */` over several lines. **✨ Beautify** (on the code, or Shift+Alt+F) sets two spaces a level, one between words and one blank line at most; comments stay on their lines, and a block comment keeps its shape. It adds the `.` to attribute lines and changes nothing the plan says.

## Suggestions follow the room

Inside a room, code suggestions, the panel's item list and **＋ Add** offer what suits its `kind` (or what its name says): a bathroom gets toilets, basins and showers, not cars or stoves. A room of no known kind is offered everything but a car. Anything can still be typed.

## Editing on the drawing

**Selecting and moving:** double-click selects; a single click elsewhere lets go. Only the selection moves when dragged (a drag elsewhere pans), and the arrow keys move it (in 3D, the way they point on screen); with nothing selected they move the view. Shift-drag slides a thing along its wall, or keeps a free one to one direction.

**Things stay with what holds them** (drag, arrows, 3D): a sink or anything set into a counter slides along that counter; a microwave on a worktop stays on worktops; paintings, mirrors, wall TVs, upper cabinets, hoods and switches stay on walls.

**Moving rooms:** drag a room to any free place (it snaps to wall lines; Alt turns that off) and it is pinned there with `at`. Dragged onto another room, the two swap.

**Pictures:** arrow or point through the code suggestions, or point at something in the add panel, and a card shows a 3D picture of it, its size and what it is.

**Walking:** **Walk** puts you inside with the mouse turning your head and a dot in the middle that names what you look at; click selects it. **E** frees the mouse to click things and change them in the side panel, **E** looks again. Esc frees the mouse, then stops the walk.

**Panel width:** drag the bar beside the code (or the builder); arrow keys work on it too and double-click resets.

**The side panel:** double-click anything (in 2D, 3D or the outline) and the panel shows its settings; **All options** lists every option its line takes, and things without quick settings (a gate, the boundary, a roof) show them all.

**Several at once:** Ctrl-click (or Cmd) rooms, or furniture, on one floor. The bar above aligns them, spaces them (equal gaps, or evenly across the room or floor), packs them in a row or column, centres them, or gives them all the first one's width or depth. Esc clears.

**🧲 Snap** (on by default, in the top bar): while you resize a wall or draw a room, it settles when the room matches another room's width or depth, or lines up with another wall, and a green line says which. Hold **Alt** to skip it once.

The code is hidden by default (**‹/› Code** shows it). The panel on the left has the plan's parts as an outline; click one to set its options in the panel on the right.

In plan: drag walls, doors, windows, furniture and site features; **＋ Add** adds a room of a kind in a floor's free space; **✏ Draw room** drags one out. In 3D, click a wall, then drag it. In 3D: the floor picker shows all floors, one floor alone (**Only …**) or the building up to a floor; drag a piece of furniture across the floor (into another room it belongs in); drag empty space to turn. Every change is written back into the text.

## Finishes

```
finish oak                                  # the whole floor
  flooring marble 8ft fill at 0ft 0ft       # a zone: lengths, % of the room, or fill
  wall e walnut 6ft at 2ft height 8ft       # part of a wall's inside face
  wall all paint color sage                 # every wall
  ceiling cove height 9ft color ivory
```

Colours: a name (white, ivory, cream, beige, greige, grey, charcoal, black, sage, olive, teal, navy, sky, blush, terracotta, mustard) or hex, quoted when it starts with # (`"#8fa89b"`) or bare (`8fa89b`).

One material catalog says which surface each fits (floor, wall, ceiling, cladding); a material on the wrong surface is an error listing the right ones. `cladding` on a floor finishes its exterior walls.

## The plot

- `setback` takes 1–4 values in CSS order: all; n-s and e-w; n, e-w, s; n e s w.
- `ground chips | gravel | pavers | stone | concrete | soil | grass` covers whatever the buildings and features leave (grass by default).
- `boundary HEIGHT [THICKNESS]` walls the plot. Under it:
  ```
  boundary 6ft
    . material plaster          # the whole wall; color sets its paint
    . color white
    wall s stone                # one side (or all) in another finish
    lamp s every 10ft           # lamps on top, lit in the evening view
    fence e 2ft                 # a railing on top
    gate s 12ft at 50ft main sliding
  ```
  `gate SIDE WIDTH [at OFFSET] main|back|service [style swing|sliding]` cuts the wall on the edge facing that side (offsets run clockwise, so the south side starts at its east end). A gate written straight under the plot works too.
- Outdoor features flow into the plot around the ground floors, or sit `at X Y`; a fill one takes the largest free area. Nothing goes inside a building.
- A lawn, garden, patio, porch or deck holds what stands on it, placed from its corner (or the first free spot on it) and kept on it when dragged: `tree`, `shrub`, `hedge`, `pot`, `lounger`, `seat`, `patiotable`, `umbrella`, `shade`, `pergola`, `firepit`. Pots and the rest may also stand anywhere on the plot.

## Design rules

A plan is checked against design rules: a stair arrives in a space, not at a wall; no bedroom is entered only through another; a kitchen does not open into a bathroom. Rules come in sets. `core` checks every plan, and `residential` checks it unless the plan picks others:

```
rules commercial feng-shui
```

A set is a list of subjects, each with its rules under it. A rule describes a situation, and its last word says what that situation is: `error`, a warning when no word is given, `preferred` (wanted: the plan scores it, and a miss is a hint, not a problem), `ok` (allowed: other rules let it be) or `off` (turns a built-in rule off). The level applies when the situation holds: "a window must look outside" is `- front not faces outdoors error`.

```
rules "residential"              # the same name as a built-in set: these rules override its rules
  space kind bedroom
    - next-to bath off            # turn one off
  space kind kitchen
    - open-in room warn           # or change its level

rules "this house"                # a set of your own
  space kind living
    - not has sofa warn "A living room needs somewhere to sit"
  space named "Study"             # one space, by the name the plan gives it
    - has desk preferred
  fixture kind fridge
    - front faces any 2ft error   # nothing within 2ft of its door
    - back not faces wall 2ft error "The back of the fridge shows"
  furniture kind table
    - around any 2ft error        # a side and no relation faces: around faces any 2ft
  space kind bath
    finish                        # its floor, walls and ceiling
      - floor carpet wood error   # a carpet or wood floor is the fault
      - walls waterproof preferred
  space
    door                          # the doors of every space, seen from it
      - front faces any 2ft error
    window
      - front not faces outdoors error
  on upper                        # only on some floors: ground, upper, basement, top, or "Floor name"
    space kind bedroom
      - has balcony preferred
```

- **A rule line:** `- [not] [SIDE] [not] RELATION WORDS [and|or …] [LEVEL] ["message"]`. The message, when written, is what a problem says.
- **Subjects:** `space kind KIND…` (a room kind or a narrower one, `balcony`; `stair` and `ramp` on their own), `space named "NAME"`, `space` (every space), `furniture kind ITEM…`, `fixture kind ITEM…` (fixtures, lights and outlets), `furniture|fixture named "NAME"`, `furniture`, `fixture`, `door`, `entrance`, `window`, `floor`, `building`. A space's kind is its `kind`, or read from its name when no kind is written. `space kind bath` covers toilets; `space kind toilet` covers toilets only. A name nothing in the plan has is a warning.
- **Which rule wins:** the plan's own over a built-in one, an `on` rule over one for every floor, then the narrower subject: a name, then a narrower kind (toilet), one kind (bath), several kinds, every space. An `ok` silences only rules no narrower than itself.
- **Parts of a space:** a `door`, `entrance`, `window`, `furniture …`, `fixture …` or `finish` block under a space subject is about those of that space; `- have ITEM …` is the short form for one item. A door between two spaces is checked from each.
- **Sides:** `front`, `back`, `left`, `right`, `sides` (left or right), `around` (any side), before `faces` or `against`; `not` goes before or after the side. An item's front is where it is used from (a fridge's door, a sofa's seat); a table, rug, pool table and the like are alike all round and take only `around`. A door's or window's front looks away from its space, its back into it: a window's front is outside.
- **Relations:** `open-in`, `rises-to`, `next-to`, `against`, `faces`, `blocked swing`, `swing-into`, `has`, `floors over|under N`, `smaller W D`, `narrower LENGTH`, and under `finish`: `floor`, `walls`, `ceiling`. Join them with `and` / `or` (`and` first); `not` turns one round. `faces WHAT [DISTANCE]` looks out from a side (the front when none is written) up to the wall, or as far as the distance; `against WHAT` is touching it (an item's back when no side is written).
- **Finishes:** under `finish`, `- floor MATERIALS…` holds when the floor's finish or a flooring zone is one of them; `- walls …` a wall finish, `- ceiling …` the ceiling. `waterproof` stands for tile, porcelain, marble, granite, terrazzo, concrete, stone and vinyl; `any` for any finish. A finish not written is none (the drawing shows wood in its place): `- floor carpet wood error` passes it, `- floor waterproof preferred` misses it.
- **What faces and against look for:** `any`, `wall`, `door`, `window`, `glass`, `stair`, `furniture`, `fixture`, an item, or a space (for doors and windows: what is beyond).
- **Spaces after a relation:** a space kind, `room` (a bedroom, bath or closet), `shared` (hall, living, dining, open floor), `wet`, `open`, `outdoors`, `stair`, `balcony`, `any`.
- A rule's id is its subject and words joined (`kitchen-open-in-room`, `fridge-front-faces-any-2ft`): it names the rule in problems, and writing the same rule again replaces it.
- In the playground the rules have their own tab beside the code, with colours, suggestions (Ctrl+Space), problems on their lines and a description of each word on hover; the tab shows how many preferences the plan meets. The file keeps them at its end. The example "Design rules" uses each part; the built-in sets are listed in the Rules tab.
- Every word, kind, material and built-in set is listed in [reference.md](reference.md), generated from what the checker reads.

## Checks (warnings unless noted)

Unknown keywords (with the nearest valid one) and keywords in the wrong place (with where they go) are errors, as are spaces that do not fit and overlapping pins. Also reported: openings longer than their wall, windows on interior walls, columns in doors or windows, furniture sticking out of its room, plot outlines that do not close, floors outside the plot or in the setbacks, and the **structure** rules of thumb: slabs spanning further than the construction's typical span, upper walls with nothing under them, overhangs over 2ft.

## Layers and sheets

Layers: site, structure, structure checks, openings, labels, dimensions, finishes, furniture, fixtures, electrical. Sheets are sets of them (site, structural, floor, furniture, finishes, electrical, plumbing, presentation). Hiding a layer only hides it.

The full keyword list is [reference.md](reference.md), generated from the compiler's schema.
