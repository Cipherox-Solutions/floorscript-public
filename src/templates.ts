export type TemplateGroup = 'residential' | 'commercial';

/** The start dialog shows the templates under these headings, in this order. */
export const TEMPLATE_GROUPS: readonly { readonly id: TemplateGroup; readonly name: string }[] = [
  { id: 'residential', name: 'Homes and apartments' },
  { id: 'commercial', name: 'Commercial buildings' },
];

export interface Template {
  readonly id: string;
  readonly group: TemplateGroup;
  readonly name: string;
  readonly description: string;
  readonly source: string;
}

export const TEMPLATES: readonly Template[] = [
  {
    id: 'family-home', group: 'residential', name: 'Modern family home', description: 'Two floors: foyer between dining and an open kitchen, glazed study, guest suite, three en-suite bedrooms with dry and wet baths, lounge, balcony, patio and pool.',
    source: `// A modern family home on two floors. The front door opens into a foyer with the dining
// room and the living room beyond it on the left and the open kitchen on the right; a glazed study,
// a guest powder room with a shower, a pantry and a laundry. Upstairs a family lounge
// with a long balcony, three bedrooms, each with its own bath (dry and wet split by
// glass), and a back terrace. A patio, lawn and pool behind; the street is south.
preset "Bedroom"
  finish oak
    wall all paint color white
    ceiling gypsum
  electrical
    light
    switch s at 1ft

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color greige
  fixtures
    shower fill against n

plot 70ft 104ft
  . setback 30ft 11ft 26ft
  . ground chips
  boundary 5ft
    . material plaster
    . color white
    wall s stone
    lamp s every 10ft
    gate s 12ft at 44ft main sliding
    gate s 4ft at 26ft

  building "Home"
    . construction concrete
    . cladding plaster white
    roof flat parapet 3ft
    columns 12in span 17ft
    column 17ft 30.4ft            // carry the upstairs shower walls
    column 17ft 46ft
    column 17ft 58ft

    floor "Ground" 48ft 44ft
      . cladding stone grey
      space "Family room" 16ft 16ft
        . at 0ft 0ft
        . use "Bedroom"
        . kind lounge
        window w 6ft frame black
        door n 6ft at 6.5ft style french material glass   // onto the patio
        furniture
          sofa sectional against e
          tv against w at 5ft
      space "Guest room" 16ft 16ft
        . at 16ft 0ft
        . use "Bedroom"
        window n 6ft frame black
        door s 3ft at 1ft
        furniture
          bed queen against w at 4.5ft
          wardrobe 5ft 2ft against n at 10ft
      space "Guest bath" 8ft 16ft
        . at 32ft 0ft
        . use "Ensuite"
        window n 3ft frame black
        door w 2ft6in at 12ft
        fixtures
          vanity against e at 10ft
          toilet against e at 6ft
      space "Guest shower" 8ft 16ft
        . at 40ft 0ft
        . use "Shower"
        window n 3ft frame black
        glass w 8ft at 1ft
        open w 2ft6in at 11ft
      space "Study" 16ft 12ft
        . at 0ft 16ft
        finish oak
        glass s 12ft at 2ft            // a glass wall onto the living room
        open n 6ft at 5ft
        window w 5ft frame black
        furniture
          desk against w at 3ft
          chair at 4ft 4ft
          bookshelf fill against e
      stair "Stair" 8ft 12ft
        . at 16ft 16ft
        . type u
        . up n
        open s
      space "Shower room" 8ft 5ft
        . at 24ft 16ft
        . kind bath
        finish tile
        glass s
        fixtures
          shower fill against n
      space "Powder" 8ft 7ft
        . at 24ft 21ft
        . kind toilet
        finish porcelain
        door s 2ft6in at 2.5ft
        fixtures
          toilet against w at 1ft
          vanity against e at 2ft
      space "Pantry" 8ft 12ft
        . at 32ft 16ft
        . kind kitchen
        door s 3ft at 2.5ft
        furniture
          shelving fill against n
          shelving fill against e
      space "Laundry" 8ft 12ft
        . at 40ft 16ft
        finish tile
        window e 4ft frame black
        door e 2ft6in at 8.5ft            // a service door to the yard
        door s 3ft at 2.5ft
        fixtures
          washer against n at 1ft
          washer against n at 4ft
          sink against e at 6ft
          counter 3ft 2ft against e at 2.5ft
      space "Living" 16ft 16ft
        . at 0ft 28ft
        finish oak
          wall w walnut 10ft at 3ft height 9ft
        window s 10ft frame black sill 6in height 7ft6in
        open e
        furniture
          sofa 3seater against w at 4ft
          armchair at 10ft 9ft
          coffeetable 4ft 2ft at 6ft 6ft rotate 90
          rug 8ft 6ft at 4ft 4ft
        electrical
          light
          sconce s at 1ft outside
      space "Foyer" 8ft 16ft
        . at 24ft 28ft
        finish stone
        door s 4ft entrance style pivot material walnut canopy 3ft
        open e
        furniture
          plant against n at 1ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 7ft outside
      space "Dining" 8ft 16ft
        . at 16ft 28ft
        finish oak
        window s 5ft frame black
        open e
        furniture
          table round center
      space "Kitchen" 16ft 16ft
        . at 32ft 28ft
        finish porcelain
          wall n tile color white height 4ft
        window s 8ft frame black
        window e 5ft frame black
        fixtures
          counter fill against n
          uppercabinet fill against n
          stove against n at 6ft
          hood against n at 6ft
          fridge against e at 3ft
          sink against e at 8ft
          island 4ft 2ft center
        electrical
          light
          sconce s at 14ft outside

    floor "First" 48ft 44ft
      space "Bed 3" 16ft 16ft
        . at 16ft 0ft
        . use "Bedroom"
        window n 6ft frame black
        door s 3ft at 10ft
        door e 3ft at 6ft style sliding material glass
        furniture
          bed queen against w at 4.5ft
          desk against n at 1ft
      space "Shower 3" 6ft 16ft
        . at 0ft 0ft
        . use "Shower"
        window n 2ft frame black
        glass e 9ft at 1ft
        open e 2ft6in at 11.5ft
      space "Ensuite 3" 10ft 16ft
        . at 6ft 0ft
        . use "Ensuite"
        window n 3ft frame black
        door e 2ft6in at 1ft
        fixtures
          vanity 5ft 2ft against n at 2ft
          toilet against s at 6ft
      balcony "Back terrace" 16ft 16ft
        . at 32ft 0ft
        finish deck
        furniture
          chair against n at 3ft
          chair against n at 6ft
          plant against e at 1ft
      space "Shower 1" 6ft 12ft
        . at 0ft 16ft
        . use "Shower"
        window w 2ft frame black
        glass e 8ft at 0.5ft
        open e 2ft6in at 9ft
      space "Ensuite 1" 10ft 12ft
        . at 6ft 16ft
        . use "Ensuite"
        door s 2ft6in at 6ft
        fixtures
          vanity 5ft 2ft against n at 2ft
          toilet against e at 2ft
      void "Stairwell" 8ft 12ft
        . at 16ft 16ft
      space "Landing" 8ft 12ft
        . at 24ft 16ft
        finish oak
        open s
      space "Ensuite 2" 8ft 12ft
        . at 32ft 16ft
        . use "Ensuite"
        door s 2ft6in at 3ft
        fixtures
          vanity against w at 4ft
          toilet against n
      space "Shower 2" 8ft 12ft
        . at 40ft 16ft
        . use "Shower"
        window e 2ft frame black
        glass w 8ft at 0.5ft
        open w 2ft6in at 9ft
      space "Bed 1" 16ft 16ft
        . at 0ft 28ft
        . use "Bedroom"
        finish oak
          wall n walnut height 4ft
          ceiling cove
        window w 6ft frame black
        door e 3ft at 1ft
        door s 6ft at 5ft style sliding material glass
        furniture
          bed king against n at 3ft
          nightstand against n at 1.2ft
          nightstand against n at 9.5ft
      space "Lounge" 16ft 16ft
        . at 16ft 28ft
        . raise 2ft                    // a taller volume in the middle of the front
        finish oak
        door s 6ft at 1ft style sliding material glass
        window s 5ft at 9ft frame black sill 2ft height 6ft
        furniture
          sofa sectional against w at 2ft
          tv against e at 5ft
          desk against n at 10ft         // a workstation by the stair
        electrical
          light
      space "Bed 2" 16ft 16ft
        . at 32ft 28ft
        . use "Bedroom"
        window e 6ft frame black
        door w 3ft at 1ft
        door s 6ft at 5ft style sliding material glass
        furniture
          bed queen against e at 5.5ft
          desk against n at 10ft
      balcony "Balcony" 44ft 5ft outside s 2ft
        finish deck
        furniture
          chair against s at 20ft
          chair against s at 23ft
          plant against w
          plant against e

  patio 30ft 12ft at 11ft 18ft
    lounger at 2ft 3ft
    lounger at 6ft 3ft
    patiotable at 14ft 4ft
    umbrella 7ft 7ft at 22ft 2ft
    pot at 28ft 1ft
  pool 22ft 10ft at 42ft 6ft
  lawn 30ft 16ft at 11ft 2ft
    tree 8ft 8ft at 2ft 2ft
    bollard at 28ft 14ft
  driveway 12ft 26ft at 47ft 78ft
    car against s
  path 4ft 26ft at 37ft 78ft
  garden 24ft 6ft at 11ft 80ft
    shrub at 2ft 1ft
    shrub at 8ft 1ft
    bollard at 22ft 2ft
  lawn 24ft 16ft at 11ft 88ft
    tree 10ft 10ft at 2ft 3ft
`,
  },
  {
    id: 'designer-house', group: 'residential', name: 'Designer house, fully fitted', description: 'Raised on a plinth with ramps at the door and gate: sunken living, a sage kitchen with its exhaust in the upper cabinets, wardrobes cut around the bathroom doors, pool, tanks and generator.',
    source: `// A raised two-storey house showing the fittings: a ramp to the door and the gate, a sunken living
// room, a kitchen with a stove and sink set into the counter and the exhaust hidden in the upper
// cabinets, wardrobes cut around the bathroom doors, and the services outside.
preset "Bedroom"
  finish oak
    wall all paint color ivory
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color greige

plot 60ft 84ft
  . setback 24ft 10ft 28ft
  . ground chips
  boundary 5ft
    . material plaster
    . color white
    wall s stone
    lamp s every 10ft
    fence n 2ft
    apron e 3ft drop 9in
    gate s 12ft at 8ft main sliding ramp 4ft color charcoal
    gate s 4ft at 24ft

  building "House"
    . level 2ft
    . construction masonry
    . cladding plaster white
    roof flat parapet 3ft
    . at 10ft 24ft
    column 10ft5in 32ft
    column 19ft 24ft5in
    column 19ft 32ft
    column 19ft 40ft
    column 24ft 40ft
    column 24ft 55ft7in
    column 40ft 24ft5in
    column 40ft 40ft
    column 40ft 55ft7in

    floor "Ground" 40ft 32ft
      . cladding stone grey
      space "Living" 14ft 16ft
        . at 0ft 16ft
        . level -6in
        finish oak
          wall w walnut 8ft at 4ft height 9ft slats
          facade w stone 3ft at 1ft
        window s 6ft frame black
        window w 7ft frame black grill grid
        furniture
          rug 9ft 7ft style bordered center
          sofa style lshape against w at 2ft color greige
          coffeetable style oval at 5ft 8ft
          armchair style wingback against s at 9ft color terracotta
          plant style palm at 11ft 1ft
        electrical
          chandelier
      space "Foyer" 8ft 16ft
        . at 22ft 16ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance access ramp 16ft style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 8ft 16ft
        . at 14ft 16ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table style round center
          painting style gallery against n
        electrical
          pendant
      space "Kitchen" 10ft 16ft
        . at 30ft 16ft
        finish porcelain
        window e 7ft frame black
        window s 4ft frame black
        fixtures
          counter fill against e style shaker color sage fronts door drawers doors drawers drawers doors door
            sink at 7ft
            stove at 2ft
          uppercabinet fill against e style shaker color sage fronts glass vent doors open
          counter fill against n style shaker color sage fronts drawers doors
            fridge french at 3ft
        electrical
          light
      space "Study" 14ft 16ft
        . at 0ft 0ft
        finish oak
        door n 6ft at 4ft style french material glass
        glass s 9ft9in at 6in
        open s 2ft6in at 10ft3in
        window n 6ft frame black
        window w 7ft frame black
        furniture
          desk style lshape against e
          chair style office at 6ft 5ft
          bookshelf against w at 1ft
        electrical
          light
      stair "Stair" 8ft 16ft
        . at 14ft 0ft
        . type u
        . up n
        . material wood
        . rail glass
        open s 6ft3in at 6in
      space "Shower room" 8ft 7ft
        . at 22ft 0ft
        . kind bath
        . use "Shower"
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Powder" 8ft 9ft
        . at 22ft 7ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 1ft
        glass n 3ft9in at 6in
        open n 2ft6in at 4ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 10ft 8ft
        . at 30ft 0ft
        finish tile
        door s 2ft6in at 1ft
        door e 2ft6in at 4ft            // a service door to the yard
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against w at 1ft
          washer against n
      space "Pantry" 10ft 8ft
        . at 30ft 8ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        fixtures
          pantry 4ft against n fronts open open
          pantry 3ft against e fronts open

    floor "First" 40ft 32ft
      space "Bed 1" 14ft 16ft
        . at 0ft 16ft
        . use "Bedroom"
        door e 3ft at 3ft
        door s 8ft at 1ft style sliding material glass
        window w 7ft frame black
        furniture
          wardrobe fill against n style shaker loft 2ft fronts hanging doors mirror drawers hanging
          bed king style canopy against w
          nightstand against w at 2.7ft
        electrical
          light
      space "Lounge" 16ft 16ft
        . at 14ft 16ft
        . kind lounge
        finish oak
        open n 6ft3in at 6in
        door s 8ft at 1ft style sliding material glass
        furniture
          rug 9ft 6ft style striped center
          sofa style chesterfield against w at 4ft color navy
          coffeetable style nesting center
          tv style wall against e
        electrical
          light
      space "Bed 2" 10ft 16ft
        . at 30ft 16ft
        . use "Bedroom"
        door w 3ft at 3ft
        window e 7ft frame black
        door s 6ft at 1ft style sliding material glass
        furniture
          wardrobe fill against n loft 2ft fronts mirror hanging drawers
          bed queen style platform against e at 7ft
        electrical
          light
      space "Shower 1" 9ft 8ft
        . at 0ft 0ft
        . kind bath
        . use "Shower"
        glass s 4ft9in at 6in
        open s 2ft6in at 5ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Ensuite 1" 9ft 8ft
        . at 0ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Walk-in" 5ft 16ft
        . at 9ft 0ft
        . kind closet
        door s 3ft at 1ft
        window n 3ft frame black
        furniture
          wardrobe 11ft against w at 1ft style open fronts hanging shoes drawers hanging carousel
      void "Stairwell" 8ft 16ft
        . at 14ft 0ft
      space "Workstation" 8ft 16ft
        . at 22ft 0ft
        finish oak
        open s 6ft3in at 6in
        window n 4ft frame black
        furniture
          desk style drawers against w
          chair style stool at 4ft 6ft
          bookshelf against e
        electrical
          light
      space "Shower 2" 10ft 8ft
        . at 30ft 0ft
        . kind bath
        . use "Shower"
        glass s 5ft9in at 6in
        open s 2ft6in at 6ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Ensuite 2" 10ft 8ft
        . at 30ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      balcony "Balcony" 36ft 5ft
        . outside s 2ft
        finish deck

  patio 26ft 12ft at 12ft 12ft
    lounger at 2ft 3ft
    lounger at 6ft 3ft
    patiotable at 14ft 4ft
    umbrella 6ft 6ft at 20ft 2ft
    firepit at 1ft 1ft from se
  lawn 40ft 12ft at 10ft 0ft
    tree 8ft 8ft at 30ft 2ft
    bollard at 2ft 10ft
  pool 6ft 14ft at 2ft 36ft
  borewell at 3ft 22ft
  driveway 12ft 28ft at 38ft 56ft
    car against s
    watertank 8ft 6ft at 2ft 2ft
  garden 12ft 5ft at 10ft 58ft
    shrub at 1ft 1ft
    shrub at 6ft 1ft
  lawn 14ft 20ft at 10ft 64ft
    tree 8ft 8ft at 3ft 6ft
    septictank at 1ft 1ft from se
  manhole at 28ft 76ft
  gullytrap at 52ft 24ft
  condenser at 52ft 34ft
  generator at 52ft 42ft
`,
  },
  {
    id: 'courtyard-house', group: 'residential', name: 'Courtyard house', description: 'One storey around a court open to the sky through an iron grating, laid out in groups and percentages: island kitchen behind a glazed half wall, U-shaped sofa, pergola.',
    source: `// A one-storey courtyard house laid out with groups and percentages: a court open to the sky through
// an iron grating in the middle, the living room, foyer and kitchen on the street side, and two
// bedrooms with their own baths at the back.
preset "Bath"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light
  fixtures
    toilet against w at 0.5ft

plot 64ft 70ft
  . setback 12ft 10ft 18ft
  . ground gravel
  boundary 6ft
    . material brick
    gate s 12ft main sliding
    lamp s every 12ft
    apron s 3ft

  floor "Ground" 44ft 40ft
    . cladding brick
    block "Bedrooms" 100% 12ft flow across
      space "Bed 1" 35% fill
        finish oak
        door s 3ft at 7ft
        window n 6ft
        window w 5ft
        furniture
          bed queen against w
      space "Bath 1" 15% fill
        . use "Bath"
        . kind bath
        door w 2ft6in at 8ft
        window n 2ft sill 4ft height 2ft
        fixtures
          shower 3ft 3ft against ne
      space "Bath 2" 15% fill
        . use "Bath"
        . kind bath
        door e 2ft6in at 8ft
        window n 2ft sill 4ft height 2ft
        fixtures
          shower 3ft 3ft against ne
      space "Bed 2" fill fill
        finish oak
        door s 3ft at 11ft
        window n 6ft
        window e 5ft
        furniture
          bed queen against e
    block "Middle" 100% 14ft flow across
      space "Laundry" 12% fill
        finish tile
        door w 2ft6in at 6ft            // a service door to the side yard
        fixtures
          washer against n
      space "Dining" 30% fill
        finish marble
        open e 12ft at 1ft
        furniture
          table 6seater style marble center
        electrical
          pendant
      space "Court" 30% fill
        . kind other
        finish stone
        . open top
        . top grill
        open s 11ft at 1ft
        furniture
          planterbox 4ft against n at 1ft
          plant style palm at 9ft 9ft
          chair style lounge at 2ft 6ft
      space "Powder" 12% fill
        . kind toilet
        . use "Bath"
        door w 2ft6in at 6ft            // off the court
      space "Study" fill fill
        finish oak
        door s 3ft at 1ft
        window e 5ft
        furniture
          desk against n
          chair style office at 2ft 3ft
    block "Street side" 100% 14ft flow across
      space "Living" 40% fill
        finish oak
        window s 10ft frame black
        window w 6ft
        open e 12ft at 6in
        furniture
          rug 8ft 6ft style bordered center
          sofa style ushape against w at 2ft color sage
          coffeetable style round center
          tv style wall against s at 12ft
          fireplace style modern against n at 8ft
        electrical
          ceilingfan
      space "Foyer" 20% fill
        . kind foyer
        finish stone
        open e 12ft at 6in
        door s 5ft style double entrance surround stone
        electrical
          sconce s at 0.5ft outside
      space "Kitchen" fill fill
        finish tile
        halfwall w 3ft 6ft above glass at 6in
        window s 6ft
        window e 4ft
        fixtures
          counter fill against e style slatted color cream fronts door drawers doors drawers
            sink at 1ft
            stove at 6ft
          uppercabinet fill against e style slatted color cream fronts doors vent doors open
          island 6ft 3ft at 6ft 5ft style shaker color navy fronts drawers microwave drawers
          fridge double against n at 6ft
        furniture
          chair style stool at 7ft 9ft
          chair style stool at 10ft 9ft
        electrical
          light

  lawn 64ft 12ft at 0ft 0ft
    tree 9ft 9ft at 2ft 1ft
    tree 9ft 9ft at 2ft 1ft from ne
  pergola 12ft 8ft at 14ft 2ft
  path 5ft 18ft at 26ft 52ft
  watertank at 2ft 2ft from sw
  septictank at 2ft 2ft from se
  manhole at 12ft 2ft from se
`,
  },
  {
    id: 'fitted-apartment', group: 'residential', name: 'Fitted apartment', description: 'Every kind of fitting on one floor: sliding mirrored wardrobes, a slatted charcoal kitchen with island, slat and paint walls, flooring zones, ceilings and lights.',
    source: `// A one-floor apartment fitted out in detail: every kitchen bay, sliding and mirrored wardrobes,
// slatted and painted walls, flooring zones, ceilings and lights, and a balcony.
preset "Bath"
  finish porcelain
    wall all tile color white height 7ft
    ceiling gypsum
  electrical
    light
  fixtures
    toilet against w at 0.5ft

plot 40ft 30ft

  floor "Flat" 40ft 30ft
    space "Bed 1" 13ft 16ft
      . at 0ft 0ft
      finish laminate
        wall n paint color sage
        ceiling gypsum
      door s 3ft at 6ft
      window n 5ft
      window w 5ft
      furniture
        wardrobe fill against e style sliding loft 2ft fronts mirror door mirror door
        bed king style storage against w at 4ft
        nightstand against w at 2ft
        rug 6ft 5ft style striped at 5ft 9ft
      electrical
        light
        switch s at 1ft
    space "Bath 1" 7ft 9ft
      . at 13ft 0ft
      . kind bath
      . use "Bath"
      door w 2ft6in at 5ft
      window n 2ft sill 4ft height 2ft
      fixtures
        shower 3ft 3ft against ne
    space "Powder" 4ft 7ft
      . at 13ft 9ft
      . kind toilet
      . use "Bath"
      door s 2ft6in at 0.5ft
    space "Laundry" 3ft 7ft
      . at 17ft 9ft
      finish tile
      door s 2ft6in at 0ft
      fixtures
        washer against n
    space "Bed 2" 13ft 16ft
      . at 20ft 0ft
      finish oak
        wall e walnut height 9ft slats
      door s 3ft at 0ft
      door e 2ft6in at 3ft
      window n 5ft
      furniture
        wardrobe 10ft against w at 0ft style shaker fronts hanging drawers open hanging carousel
        bed queen style canopy against n at 4ft
        dressingtable against e at 11ft
      electrical
        ceilingfan
    space "Bath 2" 7ft 9ft
      . at 33ft 0ft
      . kind bath
      . use "Bath"
      window n 2ft sill 4ft height 2ft
      window e 2ft sill 4ft height 2ft
      fixtures
        shower 3ft 3ft against ne
    space "Pantry" 7ft 7ft
      . at 33ft 9ft
      finish tile
      door s 2ft6in at 2ft
      window e 3ft sill 4ft height 2ft6in
      furniture
        shelving fill against n
    space "Living" 13ft 14ft
      . at 0ft 16ft
      finish oak
        flooring carpet 8ft 7ft at 2ft 4ft
        ceiling gypsum
      window s 7ft
      window w 6ft
      open e 12ft at 6in
      furniture
        sofa style modern against w at 4ft color navy
        armchair style modern against n at 6ft
        coffeetable style glass at 5ft 7ft
        tv style large against s at 0ft
        painting style portrait against n at 1ft
        plant at 10ft 11ft
      electrical
        chandelier
    space "Foyer" 10ft 14ft
      . at 13ft 16ft
      . kind foyer
      finish marble
      open e 12ft at 6in
      door s 3ft6in entrance style double
      furniture
        sideboard against w at 4ft
        painting style landscape against w at 4ft
    space "Kitchen" 17ft 14ft
      . at 23ft 16ft
      finish tile
      window s 5ft
      window e 6ft
      fixtures
        counter fill against e style slatted color charcoal fronts door drawers doors drawers doors drawers
          sink at 3ft
          stove at 8ft
        uppercabinet fill against e style slatted color charcoal fronts glass doors vent microwave open
        pantry 6ft against n at 3.5ft color white fronts oven doors open
        fridge sidebyside against n at 10ft
        island 5ft 3ft at 6ft 6ft style shaker color sage fronts drawers doors open
      furniture
        table 4seater style glass at 1.5ft 9.5ft
        chair style stool at 7ft 10ft
        chair style stool at 9.5ft 10ft
      electrical
        pendant at 11ft 7ft
    balcony "Balcony" 12ft 5ft
      . outside s 1ft
      finish deck
`,
  },
  {
    id: 'compact-house', group: 'residential', name: 'Compact two-storey', description: 'Foyer between dining and an open kitchen, study behind glass, powder room with shower, two en-suite bedrooms, lounge, balcony.',
    source: `// A compact two-storey house. The front door opens into a foyer between the dining room,
// with the living room beyond it, and the open kitchen; a study behind glass, a powder room with
// its own shower, pantry and laundry. Upstairs two bedrooms, each with a bath split dry and wet
// by glass and a walk-in or desk, a lounge and workstation, and a balcony across the front.
preset "Bedroom"
  finish oak
    wall all paint color ivory
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color greige

plot 60ft 84ft
  . setback 24ft 10ft 28ft
  . ground chips
  boundary 5ft
    . material plaster
    . color white
    wall s stone
    lamp s every 10ft
    gate s 12ft at 8ft main sliding
    gate s 4ft at 24ft

  building "House"
    . construction masonry
    . cladding plaster white
    roof flat parapet 3ft
    . at 10ft 24ft
    column 10ft5in 32ft
    column 19ft 24ft5in
    column 19ft 32ft
    column 19ft 40ft
    column 24ft 40ft
    column 24ft 55ft7in
    column 40ft 24ft5in
    column 40ft 40ft
    column 40ft 55ft7in

    floor "Ground" 40ft 32ft
      . cladding stone grey
      space "Living" 14ft 16ft
        . at 0ft 16ft
        finish oak
          wall w walnut 8ft at 4ft height 9ft
        window s 6ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 22ft 16ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 8ft 16ft
        . at 14ft 16ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table 4seater center
        electrical
          light
      space "Kitchen" 10ft 16ft
        . at 30ft 16ft
        finish porcelain
        window e 7ft frame black
        window s 4ft frame black
        electrical
          light
      space "Study" 14ft 16ft
        . at 0ft 0ft
        finish oak
        door n 6ft at 4ft style french material glass
        glass s 9ft9in at 6in
        open s 2ft6in at 10ft3in
        window n 6ft frame black
        window w 7ft frame black
        furniture
          desk against e
        electrical
          light
      stair "Stair" 8ft 16ft
        . at 14ft 0ft
        . type u
        . up n
        open s 6ft3in at 6in
      space "Shower room" 8ft 7ft
        . at 22ft 0ft
        . kind bath
        . use "Shower"
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Powder" 8ft 9ft
        . at 22ft 7ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 1ft
        glass n 3ft9in at 6in
        open n 2ft6in at 4ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 10ft 8ft
        . at 30ft 0ft
        finish tile
        door s 2ft6in at 1ft
        door e 2ft6in at 4ft            // a service door to the yard
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against w at 1ft
          washer against n
      space "Pantry" 10ft 8ft
        . at 30ft 8ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n

    floor "First" 40ft 32ft
      space "Bed 1" 14ft 16ft
        . at 0ft 16ft
        . use "Bedroom"
        door e 3ft at 1ft
        door s 8ft at 1ft style sliding material glass
        window w 7ft frame black
        electrical
          light
      space "Lounge" 16ft 16ft
        . at 14ft 16ft
        . kind lounge
        finish oak
        open n 6ft3in at 6in
        door s 8ft at 1ft style sliding material glass
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Bed 2" 10ft 16ft
        . at 30ft 16ft
        . use "Bedroom"
        door w 3ft at 1ft
        window e 7ft frame black
        door s 6ft at 1ft style sliding material glass
        electrical
          light
      space "Shower 1" 9ft 8ft
        . at 0ft 0ft
        . kind bath
        . use "Shower"
        glass s 4ft9in at 6in
        open s 2ft6in at 5ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Ensuite 1" 9ft 8ft
        . at 0ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Walk-in" 5ft 16ft
        . at 9ft 0ft
        door s 3ft at 1ft
        window n 3ft frame black
        furniture
          wardrobe fill against n
      void "Stairwell" 8ft 16ft
        . at 14ft 0ft
      space "Workstation" 8ft 16ft
        . at 22ft 0ft
        finish oak
        open s 6ft3in at 6in
        window n 4ft frame black
        furniture
          desk against w
          bookshelf against e
        electrical
          light
      space "Shower 2" 10ft 8ft
        . at 30ft 0ft
        . kind bath
        . use "Shower"
        glass s 5ft9in at 6in
        open s 2ft6in at 6ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Ensuite 2" 10ft 8ft
        . at 30ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      balcony "Balcony" 36ft 5ft
        . outside s 2ft
        finish deck

  patio 26ft 12ft at 12ft 12ft
    lounger at 2ft 3ft
    lounger at 6ft 3ft
    patiotable at 14ft 4ft
    umbrella 6ft 6ft at 20ft 2ft
  lawn 40ft 12ft at 10ft 0ft
    tree 8ft 8ft at 30ft 2ft
    bollard at 2ft 10ft
  driveway 12ft 28ft at 38ft 56ft
    car against s
  path 4ft 28ft at 33.5ft 56ft
  garden 15ft 5ft at 10ft 58ft
    shrub at 1ft 1ft
    shrub at 6ft 1ft
    bollard at 13ft 2ft
  lawn 15ft 20ft at 10ft 64ft
    tree 8ft 8ft at 3ft 6ft
`,
  },
  {
    id: 'craftsman', group: 'residential', name: 'Craftsman family house', description: 'Stone and siding under a slate gable, a porch on round columns, three en-suite bedrooms with dry and wet baths.',
    source: `// A craftsman-style family house: stone below, blue-grey siding above, a slate gable roof and a
// covered porch on round columns. The front door opens into a foyer between the dining room, with
// the living room beyond it, and the open kitchen; a family room and study behind glass, a powder room with
// a shower, pantry and laundry. Upstairs three bedrooms, each with its own bath split dry and wet,
// a walk-in for the main one, and a lounge with a workstation over the porch.
preset "Bedroom"
  finish oak
    wall all paint color white
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color sage

plot 70ft 90ft
  . setback 24ft 11ft 30ft
  . ground grass
  boundary 4ft
    . material wood
    . color white
    gate s 4ft at 30ft
    gate s 12ft at 3ft main

  building "House"
    . construction masonry
    . cladding plaster sky
    roof gable pitch 8/12 material slate color charcoal
    . at 11ft 24ft
    column 21ft 24ft5in
    column 21ft 34ft
    column 21ft 44ft
    column 27ft 44ft
    column 27ft 59ft7in
    column 35ft 32ft
    column 45ft 32ft
    column 45ft 44ft
    column 45ft 59ft7in
    column 51ft 24ft5in
    column 51ft 32ft
    column 58ft7in 32ft
    column 58ft7in 44ft

    floor "Ground" 48ft 36ft
      . cladding stone
      space "Living" 16ft 16ft
        . at 0ft 20ft
        finish oak
          wall w stone 8ft at 4ft height 9ft
        window s 7ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 26ft 20ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 10ft 16ft
        . at 16ft 20ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table 6seater center rotate 90
        electrical
          light
      space "Kitchen" 14ft 16ft
        . at 34ft 20ft
        finish porcelain
        window e 7ft frame black
        window s 6ft frame black
        fixtures
          island 6ft 3ft center
        electrical
          light
      space "Family room" 16ft 10ft
        . at 0ft 0ft
        . kind lounge
        finish oak
        door n 6ft at 5ft style french material glass
        open s 14ft3in at 6in
        window n 7ft frame black
        window w 4ft frame black
        furniture
          sofa 3seater against e
        electrical
          light
      space "Study" 16ft 10ft
        . at 0ft 10ft
        finish oak
        glass s 11ft9in at 6in
        open s 2ft6in at 12ft3in
        window w 4ft frame black
        furniture
          desk against e
        electrical
          light
      stair "Stair" 8ft 20ft
        . at 16ft 0ft
        . type u
        . up n
        open s 6ft3in at 6in
      space "Store" 10ft 6ft
        . at 24ft 0ft
        . kind store
        finish tile
        door e 2ft6in at 1ft9in
        window n 4ft frame black
        furniture
          shelving fill against w
      space "Shower room" 10ft 6ft
        . at 24ft 6ft
        . kind bath
        . use "Shower"
        fixtures
          shower fill against n
      space "Powder" 10ft 8ft
        . at 24ft 12ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 3ft
        glass n 5ft9in at 6in
        open n 2ft6in at 6ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 14ft 12ft
        . at 34ft 0ft
        finish tile
        door n 3ft at 9ft
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
      space "Pantry" 14ft 8ft
        . at 34ft 12ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n
      balcony "Porch" 30ft 8ft
        . outside s 13ft
        . covered
        . posts round
        finish deck
        furniture
          bench against s at 3ft
          plant against w
          plant against e

    floor "First" 48ft 36ft
      space "Bed 1" 16ft 16ft
        . at 0ft 20ft
        . use "Bedroom"
        door e 3ft at 1ft
        door s 8ft at 1ft style sliding material glass
        window w 7ft frame black
        electrical
          light
      space "Lounge" 18ft 16ft
        . at 16ft 20ft
        . kind lounge
        finish oak
        open n 6ft3in at 6in
        door s 8ft at 1ft style sliding material glass
        furniture
          rug 8ft 6ft center
          desk against n at 12ft
        electrical
          light
      space "Bed 2" 14ft 16ft
        . at 34ft 20ft
        . use "Bedroom"
        door w 3ft at 1ft
        window e 7ft frame black
        door s 8ft at 1ft style sliding material glass
        electrical
          light
      space "Shower 1" 10ft 10ft
        . at 0ft 0ft
        . kind bath
        . use "Shower"
        glass s 5ft9in at 6in
        open s 2ft6in at 6ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Ensuite 1" 10ft 10ft
        . at 0ft 10ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Walk-in" 6ft 20ft
        . at 10ft 0ft
        door s 3ft at 1ft6in
        window n 3ft frame black
        furniture
          wardrobe fill against n
      void "Stairwell" 8ft 20ft
        . at 16ft 0ft
      space "Ensuite 3" 10ft 8ft
        . at 24ft 0ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      space "Bed 3" 10ft 12ft
        . at 24ft 8ft
        . use "Bedroom"
        door s 3ft at 1ft
        furniture
          bed full against w
        electrical
          light
      space "Shower 3" 6ft 8ft
        . at 34ft 0ft
        . kind bath
        . use "Shower"
        glass w 3ft9in at 6in
        open w 2ft6in at 4ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Shower 2" 8ft 8ft
        . at 40ft 0ft
        . kind bath
        . use "Shower"
        glass s 3ft9in at 6in
        open s 2ft6in at 4ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Ensuite 2" 14ft 12ft
        . at 34ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against w
      balcony "Balcony" 30ft 5ft
        . outside s 13ft
        finish deck

  patio 30ft 12ft at 11ft 12ft
    patiotable at 4ft 4ft
    firepit at 20ft 4ft
    seat at 18ft 1ft
    seat at 25ft 1ft
  lawn 48ft 12ft at 11ft 0ft
    tree 10ft 10ft at 38ft 1ft
    shrub at 1ft 1ft
  driveway 12ft 30ft at 11ft 60ft
    car against s
  path 4ft 22ft at 38ft 68ft
  lawn 19ft 22ft at 42ft 68ft
    tree 10ft 10ft at 7ft 8ft
    bollard at 1ft 1ft
    bollard at 1ft 19ft
  garden 14ft 22ft at 24ft 68ft
    shrub at 2ft 3ft
    shrub at 2ft 12ft
`,
  },
  {
    id: 'modern-villa', group: 'residential', name: 'Modern villa, double height', description: 'The living room is open to the floor above and glazed full height; a gallery, guest suite, three en-suite bedrooms, pool.',
    source: `// A modern villa with a double-height living room: the floor above is open over it (a void)
// and glazed full height to the garden. The foyer sits between the dining room, with the living
// room beyond it, and the open kitchen; a guest suite, a powder room with a shower, pantry and laundry.
// Upstairs a gallery with a workstation looks over the living room; three bedrooms, each with
// a bath split dry and wet; a balcony; a flat roof; a pool, patio and pergola in the garden.
preset "Bedroom"
  finish oak
    wall all paint color white
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color charcoal

plot 70ft 92ft
  . setback 26ft 13ft 30ft
  . ground chips
  boundary 6ft
    . material plaster
    . color white
    wall s stone
    lamp s every 10ft
    fence e 2ft
    fence w 2ft
    gate s 12ft at 6ft main sliding
    gate s 4ft at 40ft

  building "Villa"
    . construction masonry
    . cladding plaster white
    roof flat parapet 3ft
    . at 13ft 26ft
    column 13ft5in 32ft
    column 13ft5in 46ft
    column 19ft 26ft5in
    column 19ft 32ft
    column 31ft 26ft5in
    column 31ft 32ft
    column 31ft 40ft
    column 31ft 61ft7in
    column 39ft 26ft5in
    column 39ft 32ft
    column 39ft 40ft
    column 39ft 46ft
    column 39ft 61ft7in
    column 49ft 26ft5in
    column 49ft 32ft
    column 49ft 38ft
    column 49ft 46ft
    column 56ft7in 32ft
    column 56ft7in 38ft
    column 56ft7in 46ft
    column 56ft7in 61ft7in

    floor "Ground" 44ft 36ft
      space "Living" 18ft 16ft
        . at 0ft 20ft
        finish marble
          wall w walnut 10ft at 3ft height 14ft
          facade s stone 3ft
        window s 8ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 26ft 20ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 8ft 16ft
        . at 18ft 20ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table 4seater center
        electrical
          light
      space "Kitchen" 10ft 16ft
        . at 34ft 20ft
        finish porcelain
        window e 7ft frame black
        window s 4ft frame black
        electrical
          light
      space "Guest room" 12ft 12ft
        . at 0ft 0ft
        . use "Bedroom"
        door s 3ft at 1ft
        window n 5ft frame black
        window w 5ft frame black
        electrical
          light
      space "Guest bath" 6ft 6ft
        . at 12ft 0ft
        . kind bath
        . use "Ensuite"
        door w 2ft6in at 1ft9in
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Guest shower" 6ft 6ft
        . at 12ft 6ft
        . kind bath
        . use "Shower"
        glass n 1ft9in at 6in
        open n 2ft6in at 2ft3in
        fixtures
          shower fill against w
      space "Study" 18ft 8ft
        . at 0ft 12ft
        finish oak
        glass s 13ft9in at 6in
        open s 2ft6in at 14ft3in
        window w 4ft frame black
        furniture
          desk against e
        electrical
          light
      stair "Stair" 8ft 20ft
        . at 18ft 0ft
        . type u
        . up n
        open s 6ft3in at 6in
      space "Store" 8ft 6ft
        . at 26ft 0ft
        . kind store
        finish tile
        door e 2ft6in at 1ft9in
        window n 4ft frame black
        furniture
          shelving fill against w
      space "Shower room" 8ft 6ft
        . at 26ft 6ft
        . kind bath
        . use "Shower"
        fixtures
          shower fill against n
      space "Powder" 8ft 8ft
        . at 26ft 12ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 1ft
        glass n 3ft9in at 6in
        open n 2ft6in at 4ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 10ft 10ft
        . at 34ft 0ft
        finish tile
        door n 3ft at 6ft
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
      space "Pantry" 10ft 10ft
        . at 34ft 10ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n

    floor "First" 44ft 36ft
      void "Open to living" 18ft 16ft
        . at 0ft 20ft
        glass s 16ft at 0.5ft
      space "Gallery" 8ft 22ft
        . at 18ft 14ft
        . kind hall
        finish oak
        glass w 14ft3in at 6ft6in
        open n 6ft3in at 6in
        furniture
          plant against s
          desk against e at 9ft
      space "Bed 2" 18ft 16ft
        . at 26ft 20ft
        . use "Bedroom"
        door w 3ft at 1ft
        window e 7ft frame black
        door s 8ft at 1ft style sliding material glass
        electrical
          light
      space "Shower 1" 6ft 6ft
        . at 0ft 0ft
        . kind bath
        . use "Shower"
        glass e 1ft9in at 6in
        open e 2ft6in at 2ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against s
      space "Ensuite 1" 12ft 6ft
        . at 6ft 0ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Bed 1" 18ft 14ft
        . at 0ft 6ft
        . use "Bedroom"
        door e 3ft at 9ft6in
        window w 6ft frame black
        furniture
          bed queen against s
        electrical
          light
      void "Stairwell" 8ft 14ft
        . at 18ft 0ft
      space "Ensuite 3" 10ft 6ft
        . at 26ft 0ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      space "Bed 3" 10ft 14ft
        . at 26ft 6ft
        . use "Bedroom"
        door w 3ft at 9ft6in
        furniture
          bed full against e
        electrical
          light
      space "Shower 3" 8ft 6ft
        . at 36ft 0ft
        . kind bath
        . use "Shower"
        glass w 1ft9in at 6in
        open w 2ft6in at 2ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against s
      space "Shower 2" 8ft 6ft
        . at 36ft 6ft
        . kind bath
        . use "Shower"
        glass s 3ft9in at 6in
        open s 2ft6in at 4ft3in
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against n
      space "Ensuite 2" 8ft 8ft
        . at 36ft 12ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      balcony "Balcony" 26ft 5ft
        . outside s 18ft
        finish deck

  patio 30ft 14ft at 13ft 12ft
    lounger at 2ft 4ft
    lounger at 6ft 4ft
    patiotable at 14ft 5ft
    umbrella 7ft 7ft at 21ft 2ft
    pot at 28ft 1ft
  pool 20ft 9ft at 45ft 14ft
  lawn 44ft 12ft at 13ft 0ft
    pergola 10ft 10ft at 31ft 1ft
    tree 8ft 8ft at 1ft 2ft
    bollard at 20ft 10ft
  driveway 12ft 30ft at 45ft 62ft
    car against s
  path 4ft 30ft at 40.5ft 62ft
  garden 18ft 5ft at 13ft 64ft
    shrub at 2ft 1ft
    shrub at 9ft 1ft
    bollard at 16ft 2ft
  lawn 18ft 21ft at 13ft 70ft
    tree 10ft 10ft at 4ft 6ft
`,
  },
  {
    id: 'carport', group: 'residential', name: 'Carport under the first floor', description: 'The upper floor reaches over a two-car carport on posts: three en-suite bedrooms, terrace, balcony, roof rail.',
    source: `// The first floor reaches 12ft past the ground floor on posts: under it, a carport for two
// cars at the front door. The foyer sits between the dining room, with the living room beyond it,
// and the open kitchen; a study behind glass, a powder room with a shower, pantry and laundry. Upstairs
// three bedrooms, each with a bath split dry and wet, a lounge with a workstation, a terrace and
// a balcony over the carport.
preset "Bedroom"
  finish oak
    wall all paint color ivory
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color greige

plot 60ft 96ft
  . setback 24ft 10ft 28ft
  . ground chips
  boundary 5ft
    . material plaster
    . color white
    wall s stone
    lamp s every 10ft
    gate s 18ft at 20ft main sliding
    gate s 4ft at 2ft

  building "House"
    . construction masonry
    . cladding plaster white
    roof flat parapet 3ft rail glass
    . at 10ft 24ft
    column 10ft5in 32ft
    column 10ft5in 55ft7in
    column 10ft5in 68ft
    column 16ft 55ft7in
    column 16ft 68ft
    column 19ft 24ft5in
    column 19ft 32ft
    column 19ft 40ft
    column 24ft 40ft
    column 24ft 55ft7in
    column 24ft 68ft
    column 40ft 24ft5in
    column 40ft 40ft
    column 40ft 55ft7in
    column 40ft 68ft
    column 49ft7in 55ft7in
    column 49ft7in 68ft

    floor "Ground" 40ft 32ft
      . cladding stone grey
      space "Living" 14ft 16ft
        . at 0ft 16ft
        finish oak
          wall w walnut 8ft at 4ft height 9ft
        window s 6ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 22ft 16ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 8ft 16ft
        . at 14ft 16ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table 4seater center
        electrical
          light
      space "Kitchen" 10ft 16ft
        . at 30ft 16ft
        finish porcelain
        window e 7ft frame black
        window s 4ft frame black
        electrical
          light
      space "Study" 14ft 16ft
        . at 0ft 0ft
        finish oak
        door n 6ft at 4ft style french material glass
        glass s 9ft9in at 6in
        open s 2ft6in at 10ft3in
        window n 6ft frame black
        window w 7ft frame black
        furniture
          desk against e
        electrical
          light
      stair "Stair" 8ft 16ft
        . at 14ft 0ft
        . type u
        . up n
        open s 6ft3in at 6in
      space "Shower room" 8ft 7ft
        . at 22ft 0ft
        . kind bath
        . use "Shower"
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Powder" 8ft 9ft
        . at 22ft 7ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 1ft
        glass n 3ft9in at 6in
        open n 2ft6in at 4ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 10ft 8ft
        . at 30ft 0ft
        finish tile
        door s 2ft6in at 1ft
        door e 2ft6in at 4ft            // a service door to the yard
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against w at 1ft
          washer against n
      space "Pantry" 10ft 8ft
        . at 30ft 8ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n

    floor "First" 40ft 44ft
      space "Shower 3" 6ft 12ft
        . at 0ft 32ft
        . kind bath
        . use "Shower"
        glass e 7ft9in at 6in
        open e 2ft6in at 8ft3in
        window s 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against n
      space "Ensuite 3" 8ft 12ft
        . at 6ft 32ft
        . kind bath
        . use "Ensuite"
        door e 2ft6in at 1ft
        window s 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Bed 3" 16ft 12ft
        . at 14ft 32ft
        . use "Bedroom"
        door n 3ft at 1ft
        door s 8ft at 1ft style sliding material glass
        furniture
          bed queen against e
        electrical
          light
      balcony "Terrace" 10ft 12ft
        . at 30ft 32ft
        finish deck
        furniture
          chair against e at 2ft
          chair against e at 5ft
          plant against s
      space "Bed 1" 14ft 16ft
        . at 0ft 16ft
        . use "Bedroom"
        door e 3ft at 1ft
        window w 7ft frame black
        furniture
          bed queen against s
        electrical
          light
      space "Lounge" 16ft 16ft
        . at 14ft 16ft
        . kind lounge
        finish oak
        open n 6ft3in at 6in
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Bed 2" 10ft 16ft
        . at 30ft 16ft
        . use "Bedroom"
        door s 6ft at 1ft style sliding material glass
        door w 3ft at 1ft
        window e 7ft frame black
        electrical
          light
      space "Shower 1" 9ft 8ft
        . at 0ft 0ft
        . kind bath
        . use "Shower"
        glass s 4ft9in at 6in
        open s 2ft6in at 5ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Ensuite 1" 9ft 8ft
        . at 0ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Walk-in" 5ft 16ft
        . at 9ft 0ft
        door s 3ft at 1ft
        window n 3ft frame black
        furniture
          wardrobe fill against n
      void "Stairwell" 8ft 16ft
        . at 14ft 0ft
      space "Workstation" 8ft 16ft
        . at 22ft 0ft
        finish oak
        open s 6ft3in at 6in
        window n 4ft frame black
        furniture
          desk against w
          bookshelf against e
        electrical
          light
      space "Shower 2" 10ft 8ft
        . at 30ft 0ft
        . kind bath
        . use "Shower"
        glass s 5ft9in at 6in
        open s 2ft6in at 6ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Ensuite 2" 10ft 8ft
        . at 30ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      balcony "Balcony" 16ft 5ft
        . outside s 14ft
        finish deck

  parking 38ft 11ft at 11ft 56.5ft
    car against w at 1ft
    car against e at 1ft
  patio 26ft 12ft at 12ft 12ft
    lounger at 2ft 3ft
    lounger at 6ft 3ft
    patiotable at 14ft 4ft
    umbrella 6ft 6ft at 20ft 2ft
  lawn 40ft 12ft at 10ft 0ft
    tree 8ft 8ft at 30ft 2ft
    bollard at 2ft 10ft
  driveway 18ft 28ft at 20ft 68ft
  lawn 9ft 28ft at 10ft 68ft
    tree 7ft 7ft at 1ft 4ft
    bollard at 7ft 20ft
  lawn 11ft 28ft at 39ft 68ft
    tree 8ft 8ft at 2ft 10ft
    bollard at 1ft 20ft
`,
  },
  {
    id: 'farmhouse', group: 'residential', name: 'Farmhouse with a porch', description: 'White boards on a stone base, a metal gable, a covered porch on square posts, a double-height living room, three en-suite bedrooms.',
    source: `// A farmhouse: white board siding on a stone base, a steep metal gable roof and a covered porch
// on square posts. The front door opens into a foyer between the dining room, with a double-height
// living room beyond it, and the open kitchen; a study behind glass, a family room onto the garden, a
// powder room with a shower, pantry and laundry. Upstairs a gallery with a workstation looks
// down into the living room; three bedrooms, each with a bath split dry and wet, and a balcony.
preset "Bedroom"
  finish oak
    wall all paint color ivory
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color sage

plot 76ft 96ft
  . setback 26ft 12ft 30ft
  . ground grass
  boundary 4ft
    . material wood
    . color white
    fence e 3ft
    fence w 3ft
    gate s 4ft at 32ft
    gate s 12ft at 52ft main

  building "Farmhouse"
    . construction masonry
    . cladding wood white
    roof gable pitch 10/12 material metal color charcoal
      dormer s 5ft at 3ft
      dormer s 5ft at 11ft
      dormer s 5ft at 19ft
      crossgable s 14ft at 34ft
    . at 12ft 26ft
    column 12ft5in 32ft
    column 12ft5in 44ft
    column 22ft 26ft5in
    column 22ft 32ft
    column 30ft 32ft
    column 30ft 36ft
    column 30ft 59ft7in
    column 38ft 26ft5in
    column 38ft 36ft
    column 38ft 44ft
    column 38ft 59ft7in
    column 52ft 26ft5in
    column 52ft 32ft
    column 52ft 44ft
    column 52ft 52ft
    column 52ft 59ft7in
    column 63ft7in 32ft
    column 63ft7in 44ft
    column 63ft7in 52ft

    floor "Ground" 52ft 34ft
      . cladding stone
      space "Living" 18ft 16ft
        . at 0ft 18ft
        . double
        finish oak
          wall w stone 8ft at 4ft height 16ft
        window s 8ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 28ft 18ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 10ft 16ft
        . at 18ft 18ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table 6seater center rotate 90
        electrical
          light
      space "Kitchen" 16ft 16ft
        . at 36ft 18ft
        finish porcelain
        window e 7ft frame black
        window s 7ft frame black
        fixtures
          island 6ft 3ft center
        electrical
          light
      space "Study" 18ft 10ft
        . at 0ft 8ft
        finish oak
        glass s 13ft9in at 6in
        open s 2ft6in at 14ft3in
        window w 4ft frame black
        furniture
          desk against e
        electrical
          light
      space "Family room" 18ft 8ft
        . at 0ft 0ft
        . kind lounge
        finish oak
        door n 6ft at 6ft style french material glass
        open s 16ft3in at 6in
        window n 8ft frame black
        window w 4ft frame black
        furniture
          sofa 3seater against e
        electrical
          light
      stair "Stair" 8ft 18ft
        . at 18ft 0ft
        . type u
        . up n
        . rail metal
        open s 6ft3in at 6in
      space "Store" 10ft 5ft
        . at 26ft 0ft
        . kind store
        finish tile
        door e 2ft6in at 1ft3in
        window n 4ft frame black
        furniture
          shelving fill against w
      space "Shower room" 10ft 5ft
        . at 26ft 5ft
        . kind bath
        . use "Shower"
        fixtures
          shower fill against n
      space "Powder" 10ft 8ft
        . at 26ft 10ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 3ft
        glass n 5ft9in at 6in
        open n 2ft6in at 6ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 16ft 8ft
        . at 36ft 0ft
        finish tile
        door n 3ft at 11ft
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
      space "Pantry" 16ft 10ft
        . at 36ft 8ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n
      balcony "Porch" 26ft 8ft
        . outside s 0ft
        . covered
        . posts square
        finish deck
        furniture
          bench against s align start gap 3ft
          chair against s align start gap 2ft count 2
          plant against w

    floor "First" 52ft 34ft
      space "Gallery" 8ft 24ft
        . at 18ft 10ft
        . kind hall
        finish oak
        glass w 14ft6in at 8ft
        open n 6ft3in at 6in
        furniture
          plant against s
          desk against e align end gap 2ft
      void "Stairwell" 8ft 10ft
        . at 18ft 0ft
      space "Bed 3" 18ft 12ft
        . at 0ft 6ft
        . use "Bedroom"
        door e 3ft at 5ft
        window w 5ft frame black
        furniture
          bed queen against s
        electrical
          light
      space "Ensuite 3" 10ft 6ft
        . at 0ft 0ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
      space "Shower 3" 8ft 6ft
        . at 10ft 0ft
        . kind bath
        . use "Shower"
        glass w 1ft9in at 6in
        open w 2ft6in at 2ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Bed 1" 14ft 18ft
        . at 26ft 0ft
        . use "Bedroom"
        door w 3ft at 11ft
        window n 6ft frame black
        furniture
          bed queen against s
        electrical
          light
      space "Ensuite 1" 12ft 12ft
        . at 40ft 6ft
        . kind bath
        . use "Ensuite"
        door w 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against s
      space "Shower 1" 12ft 6ft
        . at 40ft 0ft
        . kind bath
        . use "Shower"
        glass s 7ft9in at 6in
        open s 2ft6in at 8ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Bed 2" 14ft 16ft
        . at 26ft 18ft
        . use "Bedroom"
        door w 3ft at 1ft
        door s 8ft at 1ft style sliding material glass
        furniture
          bed queen against n
        electrical
          light
      space "Ensuite 2" 12ft 8ft
        . at 40ft 26ft
        . kind bath
        . use "Ensuite"
        door w 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        window s 3ft sill 4ft height 2ft6in frame black
      space "Shower 2" 12ft 8ft
        . at 40ft 18ft
        . kind bath
        . use "Shower"
        glass s 7ft9in at 6in
        open s 2ft6in at 8ft3in
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against n
      balcony "Balcony" 14ft 5ft
        . outside s 26ft
        finish deck

  patio 30ft 14ft at 12ft 10ft
    patiotable at 4ft 4ft
    firepit at 20ft 5ft
    seat at 18ft 1ft
    seat at 24ft 1ft
  lawn 52ft 10ft at 12ft 0ft
    tree 10ft 10ft at 40ft 0ft
    shrub at 1ft 1ft
  garden 22ft 14ft at 42ft 10ft
    shrub at 2ft 2ft
    shrub at 8ft 2ft
    shrub at 14ft 2ft
  driveway 12ft 30ft at 52ft 66ft
    car against s
  path 4ft 28ft at 42ft 68ft
  lawn 30ft 28ft at 12ft 68ft
    tree 12ft 12ft at 4ft 10ft
    bollard at 18ft 1ft
  lawn 6ft 28ft at 46ft 68ft
    shrub at 2ft 20ft
`,
  },
  {
    id: 'townhouse', group: 'residential', name: 'Brick townhouse, narrow lot', description: 'Two floors on 28ft: open-tread stair, two en-suite bedrooms, wash courts on both floors open to the sky through iron gratings.',
    source: `// A brick townhouse on a narrow lot. The front door opens into a foyer beside the living room;
// behind it the dining room and the open kitchen, a powder room with a shower, and a wash court
// open to the sky through an iron grating. A U stair with open treads and a metal rail climbs to
// two bedrooms, each with a bath split dry and wet; the back one has a workstation, a walk-in
// and a drying deck over the wash court, grated above too. A balcony on the street.
preset "Bedroom"
  finish oak
    wall all paint color white
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color charcoal

plot 28ft 84ft
  . setback 14ft 3ft 22ft
  . ground chips
  boundary 5ft
    . material brick
    . color terracotta
    gate s 4ft at 19ft
    gate s 12ft at 2ft main sliding
    lamp s every 8ft

  building "Townhouse"
    . construction masonry
    . cladding brick terracotta
    roof flat parapet 3ft rail metal
    . at 3ft 14ft
    column 3ft5in 26ft
    column 3ft5in 45ft
    column 3ft5in 61ft7in
    column 9ft 14ft5in
    column 9ft 22ft
    column 9ft 26ft
    column 17ft 14ft5in
    column 17ft 22ft
    column 17ft 26ft
    column 17ft 40ft
    column 17ft 45ft
    column 17ft 50ft
    column 17ft 54ft
    column 17ft 61ft7in
    column 24ft7in 14ft5in
    column 24ft7in 22ft
    column 24ft7in 40ft
    column 24ft7in 50ft
    column 24ft7in 54ft

    floor "Ground" 22ft 48ft
      space "Living" 14ft 16ft
        . at 0ft 32ft
        finish oak
          wall w brick 8ft at 4ft height 9ft
        window s 6ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 14ft 32ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        window e 7ft frame black
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      stair "Stair" 8ft 18ft
        . at 14ft 14ft
        . type u
        . up n
        . risers open
        . rail metal
        open s 6ft3in at 6in
      space "Dining" 14ft 14ft
        . at 0ft 18ft
        finish oak
        open s 12ft3in at 6in
        window w 6ft frame black
        furniture
          table 6seater center
        electrical
          light
      space "Kitchen" 14ft 10ft
        . at 0ft 8ft
        finish porcelain
        open s 12ft3in at 6in
        window w 4ft frame black
        electrical
          light
      space "Powder" 8ft 8ft
        . at 6ft 0ft
        . kind toilet
        . use "Ensuite"
        door w 2ft6in at 4ft            // off the wash court, not the kitchen
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          toilet against s
      space "Shower room" 8ft 6ft
        . at 14ft 0ft
        . kind bath
        . use "Shower"
        glass w 2ft at 6in
        open w 2ft6in at 2ft6in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Wash court" 6ft 8ft
        . at 0ft 0ft
        finish tile
        . kind laundry
        . top grill
        door n 2ft6in at 0ft
        door s 2ft6in at 0ft
        window n 2ft at 2ft9in sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against e at 1ft
          washer against e at 4ft
      space "Store" 8ft 8ft
        . at 14ft 6ft
        . kind store
        finish tile
        door w 3ft at 3ft9in
        window e 3ft sill 4ft height 2ft6in frame black
        furniture
          shelving fill against n

    floor "First" 22ft 48ft
      space "Bed 1" 14ft 17ft
        . at 0ft 31ft
        . use "Bedroom"
        door e 3ft at 1ft
        door s 8ft at 1ft style sliding material glass
        window w 8ft frame black
        furniture
          bed queen against n
        electrical
          light
      space "Ensuite 1" 8ft 8ft
        . at 14ft 40ft
        . kind bath
        . use "Ensuite"
        door w 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        window s 3ft sill 4ft height 2ft6in frame black
      space "Shower 1" 8ft 4ft
        . at 14ft 36ft
        . kind bath
        . use "Shower"
        glass s 3ft9in at 6in
        open s 2ft6in at 4ft3in
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Landing" 8ft 10ft
        . at 14ft 26ft
        . kind hall
        finish oak
        open n 6ft3in at 6in
        furniture
          plant against e
      void "Stairwell" 8ft 12ft
        . at 14ft 14ft
      space "Bed 2" 14ft 19ft
        . at 0ft 12ft
        . use "Bedroom"
        door e 3ft at 15ft
        window w 8ft frame black
        furniture
          bed queen against s
          desk against e align start gap 1ft
        electrical
          light
      space "Walk-in" 6ft 4ft
        . at 0ft 8ft
        door s 2ft6in at 6in
        window w 3ft frame black
        furniture
          wardrobe fill against e
      space "Drying deck" 6ft 8ft
        . at 0ft 0ft
        finish tile
        . kind laundry
        . top grill
        door s 2ft6in at 1ft9in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against e at 1ft
          washer against w at 1ft
      space "Ensuite 2" 8ft 12ft
        . at 6ft 0ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against w
      space "Shower 2" 8ft 8ft
        . at 14ft 0ft
        . kind bath
        . use "Shower"
        glass w 3ft9in at 6in
        open w 2ft6in at 4ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against s
      space "Linen" 8ft 6ft
        . at 14ft 8ft
        . kind store
        finish tile
        door w 2ft6in at 9in
        window e 3ft frame black
        furniture
          shelving fill against e
      balcony "Balcony" 14ft 4ft
        . outside s 0ft
        finish deck
        furniture
          chair against s align center count 2

  patio 22ft 10ft at 3ft 2ft
    patiotable at 3ft 3ft
    pot at 18ft 1ft
    pot at 1ft 1ft
  driveway 12ft 22ft at 3ft 62ft
    car against s
  path 4ft 22ft at 19ft 62ft
  garden 4ft 22ft at 15ft 62ft
    shrub at 0ft 3ft
    shrub at 0ft 12ft
    bollard at 1ft 19ft
`,
  },
  {
    id: 'cantilever', group: 'residential', name: 'Cantilevered box', description: 'A timber box reaching 10ft past a concrete ground floor over the carport: double-height living, floating stair, glass rail.',
    source: `// A cantilevered box: a timber-clad first floor reaches 10ft past the concrete ground floor with
// no posts, over the carport. The foyer sits between the dining room, with a double-height living
// room beyond it, and the open kitchen; a study behind glass, a powder room with a shower, pantry and
// laundry. A U stair with floating treads and a glass rail rises to a gallery with a workstation
// over the living room, a lounge, three bedrooms each with a bath split dry and wet, a balcony.
preset "Bedroom"
  finish oak
    wall all paint color white
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color charcoal

plot 66ft 84ft
  . setback 24ft 8ft 30ft
  . ground chips
  boundary 5ft
    . material concrete
    . color grey
    wall s wood
    lamp s every 10ft
    gate s 4ft at 24ft
    gate s 10ft at 48ft main sliding

  building "Box"
    . construction masonry
    . cladding wood walnut
    roof flat parapet 2ft
    . at 8ft 24ft
    column 8ft5in 30ft
    column 16ft 24ft5in
    column 16ft 30ft
    column 22ft 30ft
    column 22ft 35ft
    column 22ft 53ft7in
    column 30ft 24ft5in
    column 30ft 34ft
    column 30ft 35ft
    column 30ft 53ft7in
    column 40ft 34ft
    column 40ft 40ft
    column 40ft 53ft7in
    column 44ft 24ft5in
    column 44ft 34ft

    floor "Ground" 40ft 30ft
      . cladding concrete grey
      space "Living" 14ft 14ft
        . at 0ft 16ft
        . double
        finish oak
          wall w concrete 8ft at 3ft height 18ft
        window s 6ft frame black
        window w 6ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 12ft
        . at 22ft 18ft
        . kind foyer
        finish stone
        open w 10ft3in at 6in
        open e 10ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 8ft 12ft
        . at 14ft 18ft
        open w 10ft3in at 6in
        finish oak
        open e 10ft3in at 6in
        window s 4ft frame black
        furniture
          table 4seater center
        electrical
          light
      space "Kitchen" 10ft 14ft
        . at 30ft 16ft
        finish porcelain
        window e 6ft frame black
        window s 4ft frame black
        electrical
          light
      space "Study" 14ft 16ft
        . at 0ft 0ft
        finish oak
        door n 6ft at 4ft style sliding material glass
        glass s 9ft9in at 6in
        open s 2ft6in at 10ft3in
        window n 6ft frame black
        window w 7ft frame black
        furniture
          desk against e
        electrical
          light
      stair "Stair" 8ft 18ft
        . at 14ft 0ft
        . type u
        . up n
        . risers open
        . rail glass
        open s 6ft3in at 6in
      space "Store" 8ft 5ft
        . at 22ft 0ft
        . kind store
        finish tile
        door e 3ft at 1ft
        window n 4ft frame black
        furniture
          shelving fill against w
      space "Shower room" 8ft 5ft
        . at 22ft 5ft
        . kind bath
        . use "Shower"
        glass s 3ft9in at 6in
        open s 2ft6in at 4ft3in
        fixtures
          shower fill against n
      space "Powder" 8ft 8ft
        . at 22ft 10ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 1ft
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 10ft 10ft
        . at 30ft 6ft
        finish tile
        door s 2ft6in at 1ft
        door e 2ft6in at 6.5ft            // a service door to the yard
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against w at 1ft
          washer against w at 4ft
      space "Pantry" 10ft 6ft
        . at 30ft 0ft
        . kind store
        finish tile
        door s 2ft6in at 1ft
        window n 4ft frame black
        window e 3ft frame black

    floor "First" 50ft 30ft
      . cantilever
      space "Gallery" 8ft 19ft
        . at 14ft 11ft
        . kind hall
        finish oak
        glass w 12ft at 5ft6in
        open n 6ft3in at 6in
        furniture
          plant against s
          desk against n
      void "Stairwell" 8ft 11ft
        . at 14ft 0ft
      space "Bed 3" 14ft 10ft
        . at 0ft 6ft
        . use "Bedroom"
        door e 3ft at 6ft
        window w 4ft frame black
        furniture
          bed full against s
        electrical
          light
      space "Ensuite 3" 8ft 6ft
        . at 0ft 0ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
      space "Shower 3" 6ft 6ft
        . at 8ft 0ft
        . kind bath
        . use "Shower"
        glass w 1ft9in at 6in
        open w 2ft6in at 2ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Lounge" 10ft 20ft
        . at 22ft 10ft
        . kind lounge
        finish oak
        open w 17ft3in at 1ft6in
        door s 6ft at 1ft style sliding material glass
        electrical
          light
      space "Bed 1" 18ft 14ft
        . at 32ft 16ft
        . use "Bedroom"
        door w 3ft at 1ft
        window e 6ft frame black
        door s 8ft at 1ft style sliding material glass
        electrical
          light
      space "Ensuite 1" 10ft 6ft
        . at 32ft 10ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        fixtures
          vanity against n
          toilet against n at 7ft
      space "Shower 1" 8ft 10ft
        . at 42ft 6ft
        . kind bath
        . use "Shower"
        glass w 1ft9in at 4ft6in
        open w 2ft6in at 6ft3in
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against n
      space "Bed 2" 14ft 10ft
        . at 22ft 0ft
        . use "Bedroom"
        door s 3ft at 1ft
        window n 6ft frame black
        furniture
          bed full against n
        electrical
          light
      space "Ensuite 2" 6ft 10ft
        . at 36ft 0ft
        . kind bath
        . use "Ensuite"
        door w 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against s
      space "Shower 2" 8ft 6ft
        . at 42ft 0ft
        . kind bath
        . use "Shower"
        glass w 1ft9in at 6in
        open w 2ft6in at 2ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against s
      balcony "Balcony" 28ft 5ft
        . outside s 22ft
        finish deck

  patio 26ft 12ft at 8ft 10ft
    lounger at 2ft 3ft
    lounger at 6ft 3ft
    patiotable at 16ft 4ft
    umbrella 7ft 7ft at 18ft 1ft
  lawn 40ft 10ft at 8ft 0ft
    tree 8ft 8ft at 30ft 1ft
    shrub at 1ft 1ft
  garden 14ft 12ft at 34ft 10ft
    shrub at 2ft 2ft
    shrub at 9ft 2ft
  parking 10ft 30ft at 48ft 24ft
    car against n at 1ft
  driveway 10ft 30ft at 48ft 54ft
  path 4ft 30ft at 32ft 54ft
  lawn 32ft 30ft at 0ft 54ft
    tree 10ft 10ft at 6ft 8ft
    bollard at 22ft 1ft
  garden 12ft 30ft at 36ft 54ft
    shrub at 2ft 4ft
    shrub at 8ft 18ft
`,
  },
  {
    id: 'basement-house', group: 'residential', name: 'House with a basement', description: 'Media room, gym, bath, store and utility below; the open ground floor and two en-suite bedrooms above.',
    source: `// A two-storey house over a basement. Below ground a media room, a gym, a bath with a shower,
// storage and a utility room around the stair hall. On the ground floor the front door opens into
// a foyer between the dining room, with the living room beyond it, and the open kitchen; a study behind glass,
// a powder room with a shower, pantry and laundry. Upstairs two bedrooms, each with a bath split
// dry and wet, a lounge with a workstation, and a balcony across the front.
preset "Bedroom"
  finish oak
    wall all paint color ivory
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color greige

plot 60ft 84ft
  . setback 24ft 10ft 28ft
  . ground chips
  boundary 5ft
    . material plaster
    . color white
    wall s stone
    lamp s every 10ft
    gate s 12ft at 8ft main sliding
    gate s 4ft at 24ft

  building "House"
    . construction masonry
    . cladding brick
    roof hip pitch 5/12 material slate color charcoal
    . at 10ft 24ft
    column 10ft5in 24ft5in
    column 10ft5in 32ft
    column 10ft5in 40ft
    column 19ft 24ft5in
    column 19ft 32ft
    column 19ft 40ft
    column 24ft 40ft
    column 24ft 55ft7in
    column 40ft 24ft5in
    column 40ft 40ft
    column 40ft 55ft7in

    basement "Basement" 40ft 32ft
      . height 9ft
      space "Media room" 14ft 16ft
        . at 0ft 16ft
        finish carpet
          wall all paint color navy
        window s 4ft sill 6ft6in height 1ft6in
        window s 6ft frame black
        window w 7ft frame black
        furniture
          sofa sectional against n
          rug 8ft 6ft center
        electrical
          light
      space "Stair hall" 8ft 16ft
        . at 14ft 16ft
        . kind hall
        finish stone
        open w 14ft3in at 6in
        window s 4ft frame black
      space "Gym" 18ft 16ft
        . at 22ft 16ft
        . kind living
        finish vinyl
        window s 4ft sill 6ft6in height 1ft6in
        door w 3ft at 1ft
        window e 7ft frame black
        window s 8ft frame black
        furniture
          rug 8ft 6ft center
          bench against w
          rug 6ft 4ft center
        electrical
          light
      space "Store" 14ft 8ft
        . at 0ft 0ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window n 6ft frame black
        window w 4ft frame black
        furniture
          shelving fill against e
      space "Wine cellar" 14ft 8ft
        . at 0ft 8ft
        . kind store
        finish tile
        door e 3ft at 1ft
        window w 4ft frame black
        furniture
          shelving fill against s
      stair "Stair" 8ft 16ft
        . at 14ft 0ft
        . type u
        . up n
        open s 6ft3in at 6in
      space "Bath" 8ft 7ft
        . at 22ft 0ft
        . kind bath
        . use "Ensuite"
        glass s 3ft9in at 6in
        open s 2ft6in at 4ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against w
          toilet against e
      space "Shower" 8ft 9ft
        . at 22ft 7ft
        . kind bath
        . use "Shower"
        door s 2ft6in at 1ft
        fixtures
          shower fill against w
      space "Utility" 10ft 8ft
        . at 30ft 0ft
        finish tile
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against w at 1ft
          washer against n
      space "Plant room" 10ft 8ft
        . at 30ft 8ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n

    floor "Ground" 40ft 32ft
      . cladding stone grey
      space "Living" 14ft 16ft
        . at 0ft 16ft
        finish oak
          wall w walnut 8ft at 4ft height 9ft
        window s 6ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 22ft 16ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 8ft 16ft
        . at 14ft 16ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table 4seater center
        electrical
          light
      space "Kitchen" 10ft 16ft
        . at 30ft 16ft
        finish porcelain
        window e 7ft frame black
        window s 4ft frame black
        electrical
          light
      space "Study" 14ft 16ft
        . at 0ft 0ft
        finish oak
        door n 6ft at 4ft style french material glass
        glass s 9ft9in at 6in
        open s 2ft6in at 10ft3in
        window n 6ft frame black
        window w 7ft frame black
        furniture
          desk against e
        electrical
          light
      stair "Stair" 8ft 16ft
        . at 14ft 0ft
        . type u
        . up n
        open s 6ft3in at 6in
      space "Shower room" 8ft 7ft
        . at 22ft 0ft
        . kind bath
        . use "Shower"
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Powder" 8ft 9ft
        . at 22ft 7ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 1ft
        glass n 3ft9in at 6in
        open n 2ft6in at 4ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 10ft 8ft
        . at 30ft 0ft
        finish tile
        door s 2ft6in at 1ft
        door e 2ft6in at 4ft            // a service door to the yard
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          washer against w at 1ft
          washer against n
      space "Pantry" 10ft 8ft
        . at 30ft 8ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n

    floor "First" 40ft 32ft
      space "Bed 1" 14ft 16ft
        . at 0ft 16ft
        . use "Bedroom"
        door e 3ft at 1ft
        door s 8ft at 1ft style sliding material glass
        window w 7ft frame black
        electrical
          light
      space "Lounge" 16ft 16ft
        . at 14ft 16ft
        . kind lounge
        finish oak
        open n 6ft3in at 6in
        door s 8ft at 1ft style sliding material glass
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Bed 2" 10ft 16ft
        . at 30ft 16ft
        . use "Bedroom"
        door w 3ft at 1ft
        window e 7ft frame black
        door s 6ft at 1ft style sliding material glass
        electrical
          light
      space "Shower 1" 9ft 8ft
        . at 0ft 0ft
        . kind bath
        . use "Shower"
        glass s 4ft9in at 6in
        open s 2ft6in at 5ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Ensuite 1" 9ft 8ft
        . at 0ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Walk-in" 5ft 16ft
        . at 9ft 0ft
        door s 3ft at 1ft
        window n 3ft frame black
        furniture
          wardrobe fill against n
      void "Stairwell" 8ft 16ft
        . at 14ft 0ft
      space "Workstation" 8ft 16ft
        . at 22ft 0ft
        finish oak
        open s 6ft3in at 6in
        window n 4ft frame black
        furniture
          desk against w
          bookshelf against e
        electrical
          light
      space "Shower 2" 10ft 8ft
        . at 30ft 0ft
        . kind bath
        . use "Shower"
        glass s 5ft9in at 6in
        open s 2ft6in at 6ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Ensuite 2" 10ft 8ft
        . at 30ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      balcony "Balcony" 36ft 5ft
        . outside s 2ft
        finish deck

  patio 26ft 12ft at 12ft 12ft
    lounger at 2ft 3ft
    lounger at 6ft 3ft
    patiotable at 14ft 4ft
    umbrella 6ft 6ft at 20ft 2ft
  lawn 40ft 12ft at 10ft 0ft
    tree 8ft 8ft at 30ft 2ft
    bollard at 2ft 10ft
  driveway 12ft 28ft at 38ft 56ft
    car against s
  path 4ft 28ft at 33.5ft 56ft
  garden 15ft 5ft at 10ft 58ft
    shrub at 1ft 1ft
    shrub at 6ft 1ft
    bollard at 13ft 2ft
  lawn 15ft 20ft at 10ft 64ft
    tree 8ft 8ft at 3ft 6ft
`,
  },
  {
    id: 'patio-bungalow', group: 'residential', name: 'Bungalow with a covered patio', description: 'One storey, about 92 sq m: two bedroom wings with tall black windows, a timber-canopied entrance, family room through to a covered patio.',
    source: `// A white single-storey home: two bedroom wings with big black-framed windows either side of a
// taller entrance with a timber canopy. A family room with the dining table runs through to a
// covered patio at the back; three bedrooms, two baths and an open kitchen.
plot 60ft 60ft
  . setback 14ft 14ft 18ft
  . ground pavers
  building "Home"
    . cladding plaster white
    roof flat parapet 1ft6in
    floor "Ground" 32ft 28ft
      space "Bedroom 1" 11ft 13ft
        . at 0ft 0ft
        finish porcelain
        window w 4ft frame black
        door e 3ft at 8ft
        glass n 6ft at 2ft
        furniture
          bed queen against w
          nightstand against nw
          nightstand against sw
      balcony "Covered patio" 21ft 5ft
        . at 11ft 0ft
        . covered
        . posts square
        finish porcelain
        furniture
          armchair at 1ft 1ft
          armchair at 6ft 1ft
          sidetable at 4ft 2ft
          plant against ne
      space "Bath" 11ft 6ft
        . at 0ft 13ft
        . kind bath
        finish tile
        door e 2ft6in at 2ft9in
        window w 3ft sill 4ft height 2ft frame black
        fixtures
          shower against w
          toilet against n at 4ft6in
          vanity against n at 7ft
      space "Bedroom 3" 11ft 9ft
        . at 0ft 19ft
        finish porcelain
        window s 8ft sill 1ft height 7ft frame black
        door e 3ft at 1ft
        furniture
          bed queen against wn
          nightstand against sw
      space "Family room" 12ft 23ft
        . at 11ft 5ft
        . raise 1ft6in
        finish porcelain
        door n 8ft style sliding material glass
        door s 4ft at 4ft entrance style pivot material walnut canopy 3ft
        glass s 3ft at 0.5ft
        glass s 3ft at 8ft
        open e 8ft at 14ft
        finish
          facade s plaster 12ft color white
        furniture
          sofa sectional at 1ft6in 3ft
          coffeetable at 3ft 7ft
          rug 8ft 7ft at 2ft 5ft
          plant against nw
          table 6seater at 3ft 15ft
          plant against sw
        electrical
          light
          sconce s at 0.3ft outside
          sconce s at 10.8ft outside
      space "Bedroom 2" 9ft 10ft
        . at 23ft 5ft
        . kind bedroom
        finish porcelain
        window e 4ft frame black
        door w 2ft6in at 7ft
        furniture
          bed full against ne
          nightstand against nw
      space "Bath 2" 9ft 5ft
        . at 23ft 15ft
        . kind bath
        finish tile
        door w 2ft6in
        window e 2ft sill 4ft height 2ft frame black
        fixtures
          shower 2ft6in 2ft6in against e
          toilet against n at 3ft
      space "Kitchen" 9ft 8ft
        . at 23ft 20ft
        finish porcelain
        window s 7ft sill 1ft height 7ft frame black
        fixtures
          counter fill against e
          sink against e at 1ft
          stove against e at 4ft
          counter 3ft 2ft against n at 3ft
          fridge against nw
          microwave against n at 3ft
  lawn 32ft 8ft at 14ft 4ft
    shrub at 2ft 2ft
    tree 7ft 7ft at 23ft 0ft
  path 6ft 18ft at 29ft 42ft
  lawn 15ft 16ft at 14ft 44ft
    hedge 12ft 2ft at 1ft 1ft
    tree 7ft 7ft at 0ft 6ft
  lawn 11ft 16ft at 35ft 44ft
    hedge 9ft 2ft at 1ft 1ft
    bollard at 1ft 12ft
  driveway 10ft 18ft at 47ft 42ft
    car against s
`,
  },
  {
    id: 'garage-bungalow', group: 'residential', name: 'Bungalow with a garage', description: 'One storey on a plinth: stone pillar, glass entrance under a canopy, a garage, three bedrooms, one en-suite.',
    source: `// A single-storey home on a raised plinth: a tall bedroom front with a full-height window, a stone
// pillar beside a glass entrance under a canopy, and a garage. Living and dining in front, the
// kitchen between two bedrooms at the back, a third bedroom, a bath and an en-suite.
plot 66ft 60ft
  . setback 8ft 12ft 26ft
  . ground chips
  boundary 6ft
    . material plaster
    . color white
    gate s 12ft at 43ft main sliding
    gate s 4ft at 27ft
  building "Home"
    . plinth 1ft
    . cladding plaster white
    roof flat parapet 1ft6in
    floor "Ground" 41ft 26ft
      space "Bedroom 2" 11ft 9ft
        . at 0ft 0ft
        finish oak
        window n 4ft frame black
        furniture
          bed twin against sw
          wardrobe 4ft 2ft against ne
      space "Kitchen" 9ft 9ft
        . at 11ft 0ft
        finish porcelain
        window n 5ft frame black
        open s
        fixtures
          counter fill against n
          sink against n at 2ft
          stove against w at 2ft
          fridge against e at 2ft
      space "Bedroom 1" 12ft 9ft
        . at 20ft 0ft
        . kind bedroom
        finish oak
        window n 4ft frame black
        door s 3ft at 6ft
        door e 2ft6in at 4ft
        furniture
          bed full against nw
          wardrobe 4ft 1ft6in against ne
      space "En-suite" 9ft 8ft
        . at 32ft 0ft
        . kind bath
        finish tile
        window e 2ft sill 4ft height 2ft frame black
        window n 2ft sill 4ft height 2ft frame black
        fixtures
          shower against ne
          vanity against s at 2ft
          toilet against n at 1ft
      space "Bath" 8ft 7ft
        . at 0ft 9ft
        . kind bath
        finish tile
        door e 2ft6in at 3ft6in
        window w 3ft sill 4ft height 2ft frame black
        fixtures
          shower 2ft6in 2ft6in against nw
          vanity against n at 3ft
          toilet against s
      space "Hall" 24ft 6ft
        . at 8ft 9ft
        finish porcelain
        open s 19ft at 3ft
        door n 3ft at 0.5ft
        furniture
          plant against e
      space "Bedroom 3" 11ft 10ft
        . at 0ft 16ft
        . raise 1ft6in
        finish oak
        door n 3ft at 7ft
        window s 5ft sill 0.5ft height 9ft frame black
        window w 3ft frame black
        furniture
          bed full against sw
          wardrobe 4ft 1ft6in against es
      space "Living" 21ft 11ft
        . at 11ft 15ft
        finish porcelain
        door s 5ft at 3ft entrance style french material glass canopy 4ft height 8ft
        window s 6ft at 12ft frame black
        finish
          facade s stone 2ft6in
        furniture
          sofa against w at 1ft
          coffeetable at 4ft 4ft
          table 4seater at 13ft 4ft
        electrical
          light
          sconce s at 1ft outside
          sconce s at 9.5ft outside
      space "Garage" 9ft 18ft
        . at 32ft 8ft
        finish concrete
        door s 8ft style garage
        electrical
          sconce s at 0.2ft outside
          sconce s at 7.6ft outside
        fixtures
          car center
      balcony "Porch" 8ft 4ft outside s 12ft6in
        . covered
        finish stone
        furniture
          plant against w
          plant against e
  driveway 9ft 26ft at 44ft 34ft
  path 6ft 22ft at 26ft 38ft
  lawn 12ft 26ft at 12ft 34ft
    hedge 10ft 2ft at 1ft 1ft
    shrub at 2ft 5ft
    tree 8ft 8ft at 2ft 14ft
  lawn 11ft 22ft at 32ft 38ft
    hedge 9ft 2ft at 1ft 1ft
`,
  },
  {
    id: 'navy-bungalow', group: 'residential', name: 'Navy bungalow with columns', description: 'One storey: classical columns on the verandah, a stone pillar on a raised lounge, a stone-framed window, plinth and planters.',
    source: `// A navy single-storey home: a raised lounge with a stone pillar, glass doors behind a verandah
// on classical columns, a stone-framed bedroom window, wall lights and a plinth with steps.
plot 60ft 54ft
  . setback 8ft 10ft 16ft
  . ground grass
  building "Home"
    . plinth 1ft
    . cladding plaster navy
    roof flat parapet 2ft
    floor "Ground" 40ft 30ft
      space "Master bath" 7ft 10ft
        . at 0ft 0ft
        finish porcelain
        window n 2ft sill 4ft height 2ft frame black
        door s 2ft6in at 3ft
        fixtures
          shower against nw
          vanity against n at 3ft
          toilet against w at 5ft
      space "Closet" 6ft 10ft
        . at 7ft 0ft
        finish oak
        door s 2ft6in at 1ft
        furniture
          wardrobe fill against e
      space "Kitchen" 13ft 12ft
        . at 13ft 0ft
        finish oak
        window n 5ft frame black
        open s 9ft at 2ft
        fixtures
          counter fill against n
          stove against n at 4ft
          sink against n at 8ft
          fridge against w at 2ft
          oven against w at 6ft
      balcony "Back porch" 7ft 8ft
        . at 26ft 0ft
        finish stone
        door w 3ft at 2ft
      space "Store" 7ft 4ft
        . at 26ft 8ft
        finish tile
        door w 2ft6in at 0.5ft
      space "Bath" 7ft 12ft
        . at 33ft 0ft
        finish tile
        window e 2ft sill 4ft height 2ft frame black
        door s 2ft6in at 2ft
        fixtures
          tub against n
          vanity against e at 5ft
          toilet against w at 4ft
      space "Master bedroom" 13ft 20ft
        . at 0ft 10ft
        finish oak
        window s 6ft sill 1ft height 7ft frame black grill
        door e 3ft at 2ft
        furniture
          bed king against w
          nightstand against w at 1ft6in
          nightstand against w at 15ft6in
          rug center
        electrical
          sconce s at 0.5ft outside
          sconce s at 11ft outside
      space "Lounge" 14ft 18ft
        . at 13ft 12ft
        . raise 1ft6in
        finish oak
        door s 9ft at 0.5ft style french swing out material glass entrance height 8ft
        finish
          facade s stone 2ft6in at 11ft
        furniture
          sofa 3seater against n at 2ft
          coffeetable at 5ft 7ft
          sofa 2seater at 4ft 11ft rotate 180
          tv style wall against e at 7ft
          rug 8ft 7ft at 3ft 5ft
        electrical
          light
      space "Bedroom 2" 13ft 18ft
        . at 27ft 12ft
        finish oak
        window s 5ft at 4ft sill 1ft height 6ft frame black surround stone
        door w 3ft at 1ft
        furniture
          bed queen against e
          nightstand against e at 2ft
          nightstand against e at 12ft
      balcony "Verandah" 14ft 5ft outside s 13ft
        . covered
        . posts classical
        finish stone
        furniture
          planterbox 3ft 1ft4in against w
  patio 50ft 5ft at 5ft 44ft
    planterwall 3ft 1ft6in at 3ft 1ft
    planterwall 3ft 1ft6in at 38ft 1ft
  lawn 50ft 5ft at 5ft 49ft
`,
  },
  {
    id: 'stone-pillar-house', group: 'residential', name: 'One-storey with a stone pillar', description: 'About 7 m by 10 m: two bedrooms, open kitchen and living, laundry, covered entry, a stone pillar past the roof.',
    source: `// A compact one-storey house (about 7m × 10m): two bedrooms and a bath down one side, an open
// kitchen, dining and living down the other, a laundry behind, a covered entry porch, a stone
// pillar rising past the roof and a planter under the bedroom window.
plot 40ft 52ft
  . setback 7ft 8ft 12ft
  . ground chips
  boundary 6ft
    . material plaster
    . color greige
    gate s 4ft at 23ft
  building "Home"
    . cladding plaster beige
    roof flat parapet 1ft6in
    floor "Ground" 23ft 27ft
      space "Bedroom 2" 11ft 11ft
        . at 0ft 0ft
        finish porcelain
        window n 5ft frame black
        door e 2ft8in at 7ft
        furniture
          bed full against w
          nightstand against nw
          bookshelf against e at 2ft
      space "Bathroom" 11ft 5ft
        . at 0ft 11ft
        finish tile
        door e 2ft4in at 2.25ft
        window w 2ft sill 4ft height 2ft frame black
        fixtures
          toilet against n at 2ft
          vanity against n at 4ft6in
      space "Bedroom 1" 11ft 11ft
        . at 0ft 16ft
        finish porcelain
        window s 6ft sill 2ft height 5ft frame black surround plaster
        door e 2ft8in at 0.5ft
        furniture
          bed queen against w
          nightstand against sw
        electrical
          sconce s at 0.5ft outside
      space "Dining" 5ft 14ft
        . at 11ft 0ft
        finish porcelain
        open e
        open s
        furniture
          table 4seater at 0.9ft 5ft rotate 90 clear 1ft
      space "Kitchen" 7ft 14ft
        . at 16ft 0ft
        finish porcelain
        door n 2ft8in at 0.25ft
        window e 4ft at 9ft frame black
        open s
        fixtures
          counter 8ft 2ft against e at 2.5ft
          stove against e at 6.5ft
          sink against e at 3ft
          fridge against ne
      space "Living" 12ft 13ft
        . at 11ft 14ft
        . raise 1ft6in
        finish porcelain
        door s 3ft at 3ft entrance style hinged material black
        window s 1ft6in at 7ft sill 2ft height 6ft frame white
        window s 1ft6in at 9ft6in sill 3ft height 5ft frame white
        finish
          facade s stone 2ft6in
        furniture
          sofa 3seater against e at 2ft
          sidetable at 5ft 5ft
          armchair at 2ft 6ft rotate 90
        electrical
          sconce s at 6.6ft outside
      balcony "Laundry" 12ft 3ft outside n 11ft
        finish tile
        fixtures
          washer against e
      balcony "Entry porch" 12ft 3ft outside s 11ft
        . covered
        . posts square
        finish stone
        furniture
          plant against e
  garden 11ft 3ft at 8ft 35ft
    planterwall 9ft 1ft6in at 1ft 0.5ft
  path 5ft 12ft at 21ft 40ft
  lawn 15ft 12ft at 6ft 40ft
    bollard at 1ft 9ft
    shrub at 3ft 2ft
  lawn 8ft 12ft at 28ft 40ft
    bollard at 5ft 9ft
`,
  },
  {
    id: 'blank', group: 'residential', name: 'Blank', description: 'One room: the rest of the floor shows as open area.',
    source: `// Spaces fill the floor in order. What is left shows as open area:
// click it to make it a room, or drag a wall and watch it follow.
plot 40ft 50ft
  . setback 5ft

  floor "Ground" 30ft 24ft
    space "Room" 15ft 12ft
`,
  },
  {
    id: 'studio', group: 'residential', name: 'Studio apartment', description: '24′ × 20′ studio with kitchenette and bath.',
    source: `// Studio apartment: one open room, a kitchenette and a bath.
plot 28ft 24ft
  . setback 2ft
  columns 12in span 12ft

  floor "Studio" 24ft 20ft
    space "Studio" 16ft fill
      finish wood
      window n 8ft
      door s 3ft at 11ft
      furniture
        bed full against w at 1ft
        nightstand against w at 6ft
        sofa 6ft 3ft against e at 8ft
        coffeetable 3ft 2ft at 9ft 10ft rotate 90
        tv 4ft 1.4ft against w at 11ft
        desk against n at 7ft
      electrical
        light
        outlet w at 9ft
        switch s at 10ft
    space "Kitchen" 8ft 10ft
      finish tile
      window n 3ft
      open w
      fixtures
        fridge against n at 0ft
        counter 6ft 2ft against e at 0ft
        stove against e at 6ft
      electrical
        light
    space "Bath" fill fill
      finish tile
      door w 2ft6in at 1ft
      fixtures
        toilet against e at 1ft
        vanity against s at 3.8ft
        shower against s at 0.5ft
      electrical
        light
`,
  },
  {
    id: 'one-bed', group: 'residential', name: 'One-bed apartment', description: 'Open living and dining, balcony, L-kitchen with island, bedroom, walk-in closet, bath.',
    source: `// One-bedroom apartment: open living and dining with a balcony,
// an L-shaped kitchen with an island, bedroom, walk-in closet and bath.
plot 46ft 34ft
  . setback 2ft
  columns 12in span 16ft

  floor "Apartment" 42ft 30ft
    space "Living" 14ft 15ft
      finish wood
      window n 9ft
      open e
      furniture
        rug 6ft 8ft at 3.5ft 4ft
        sofa against w
        coffeetable 4ft 2ft at 4.5ft 6ft rotate 90
        armchair against n at 6ft
        plant at 11ft 1ft
      electrical
        light
    balcony "Balcony" 13ft 5ft
      furniture
        plant against n at 1ft
        chair against n at 5ft
        chair against n at 7.5ft
    space "Bedroom" 15ft 15ft
      finish carpet
      window n 8ft
      door s 3ft at 1ft
      furniture
        bed queen against e
        nightstand against e at 2.6ft
        nightstand against e at 9.8ft
        dresser against w
      electrical
        light
        switch s at 4.5ft
    space "Dining" 13ft 10ft
      finish wood
      open w
      open s
      door n 3ft at 2ft
      furniture
        table 5ft 3ft center
      electrical
        light
    space "Entry" 13ft 10ft
      finish wood
      open n
      open e
      door w 3ft at 4ft
      electrical
        outlet s at 6ft
        switch w at 1ft
    space "Kitchen" 14ft 15ft
      finish wood
      open n
      fixtures
        counter 5ft 2ft against s at 0ft
        stove against e at 6.5ft
        counter 6ft 2ft against s at 7.5ft
        counter 4ft 2ft against e at 0ft
        sink against e at 4ft
        fridge against e at 9ft
        island 4ft 2ft center rotate 90
      electrical
        light
    space "Hall" 15ft 4ft
      finish wood
      open w
    space "Closet" 5ft 11ft
      door n 2ft6in
      furniture
        wardrobe 4ft 2ft against e
    space "Bath" fill fill
      finish tile
      door n 2ft6in at 1ft
      window e 3ft
      fixtures
        vanity 6ft 2ft against e at 0.5ft
        toilet against e at 7ft
        shower 4ft 3ft against s at 0.5ft
      electrical
        light
    space "Coats" 5ft 5ft
      door n 2ft6in
    space "Laundry" 4ft 5ft
      finish tile
      door n 2ft6in style bifold
      fixtures
        washer against s
    space "Linen" fill fill
      door n 2ft6in
`,
  },
  {
    id: 'apartment-block', group: 'residential', name: 'Apartment block', description: 'Five storeys of two-bedroom flats, four a floor off a central corridor, a stair and a lift in the core, an entrance lobby and parking.',
    source: `// A five-storey block of flats: four two-bedroom flats a floor off a central corridor, each with
// an open kitchen, living room, two bedrooms and a bathroom. A stair and a lift rise through the
// core; the ground floor gives one flat up to the entrance lobby. The first floor is written
// once and stacked three times above it.
plot 124ft 100ft
  . setback 10ft 10ft 26ft 10ft
  . ground grass
  parking 104ft 18ft at 10ft 78ft

  building "Apartments"
    . construction concrete
    . cladding plaster white
    columns 20in grid 26ft 21ft
    column "B" size 24in
    column "C" size 24in
    roof flat parapet 3ft

    floor "Ground" 104ft 64ft
      . height 10ft
      space "Corridor" 104ft 8ft
        . at 0ft 28ft
        . kind corridor
      stair "Stair" 12ft 18ft
        . at 46ft 0ft
        . type u
      space "Lift" 8ft 10ft
        . at 46ft 18ft
        . kind lift
        door s 4ft at 1ft
      space "Riser" 4ft 10ft
        . at 54ft 18ft
        . kind plant
        door s 2ft6in
      space "Bins and bikes" 12ft 28ft
        . at 46ft 36ft
        . kind store
        door s 4ft at 0.5ft
      space "Flat 1 Living" 18ft 28ft
        . at 0ft 0ft
        . kind living
        finish oak
        window n 8ft
        window w 10ft
        furniture
          sofa against w align start gap 4ft
          armchair against n align start gap 10ft
          tv against e align start gap 6ft
          table 5ft 3ft against s align start gap 6ft
      space "Flat 1 Kitchen" 10ft 12ft
        . at 18ft 16ft
        . kind kitchen
        finish tile
        open w
        fixtures
          counter 4ft 2ft against e align start gap 0ft
          sink against e align start gap 0ft
          stove against e align start gap 0ft
          fridge against s align end gap 0ft
      space "Flat 1 Hall" 8ft 12ft
        . at 28ft 16ft
        . kind hall
        finish oak
        open w
        door s 3ft at 4ft
      space "Flat 1 Bath" 10ft 12ft
        . at 36ft 16ft
        . kind bath
        finish tile
        door w 2.5ft at 1ft
        fixtures
          shower against e align start gap 0ft
          toilet against e align end gap 1ft
          vanity against s align start gap 1ft
      space "Flat 1 Bedroom" 14ft 16ft
        . at 18ft 0ft
        . kind bedroom
        finish carpet
        window n 5ft at 1ft
        door s 3ft at 10.5ft
        furniture
          bed queen against n align center
          wardrobe 5ft 2ft against w align end gap 1ft
      space "Flat 1 Bedroom 2" 14ft 16ft
        . at 32ft 0ft
        . kind bedroom
        finish carpet
        window n 6ft
        door s 3ft at 0.5ft
        furniture
          bed full against n align center
          desk against e align end gap 2ft
      space "Flat 2 Living" 18ft 28ft
        . at 86ft 0ft
        . kind living
        finish oak
        window n 8ft
        window e 10ft
        furniture
          sofa against e align start gap 4ft
          armchair against n align end gap 10ft
          tv against w align start gap 6ft
          table 5ft 3ft against s align end gap 6ft
      space "Flat 2 Kitchen" 10ft 12ft
        . at 76ft 16ft
        . kind kitchen
        finish tile
        open e
        fixtures
          counter 4ft 2ft against w align start gap 0ft
          sink against w align start gap 0ft
          stove against w align start gap 0ft
          fridge against s align start gap 0ft
      space "Flat 2 Hall" 8ft 12ft
        . at 68ft 16ft
        . kind hall
        finish oak
        open e
        door s 3ft at 1ft
      space "Flat 2 Bath" 10ft 12ft
        . at 58ft 16ft
        . kind bath
        finish tile
        door e 2.5ft at 1ft
        fixtures
          shower against w align start gap 0ft
          toilet against w align end gap 1ft
          vanity against s align end gap 1ft
      space "Flat 2 Bedroom" 14ft 16ft
        . at 72ft 0ft
        . kind bedroom
        finish carpet
        window n 5ft at 8ft
        door s 3ft at 0.5ft
        furniture
          bed queen against n align center
          wardrobe 5ft 2ft against e align end gap 1ft
      space "Flat 2 Bedroom 2" 14ft 16ft
        . at 58ft 0ft
        . kind bedroom
        finish carpet
        window n 6ft
        door s 3ft at 10.5ft
        furniture
          bed full against n align center
          desk against w align end gap 2ft
      space "Flat 3 Living" 18ft 28ft
        . at 86ft 36ft
        . kind living
        finish oak
        window s 8ft
        window e 10ft
        furniture
          sofa against e align end gap 4ft
          armchair against s align end gap 10ft
          tv against w align end gap 6ft
          table 5ft 3ft against n align end gap 6ft
      space "Flat 3 Kitchen" 10ft 12ft
        . at 76ft 36ft
        . kind kitchen
        finish tile
        open e
        fixtures
          counter 4ft 2ft against w align end gap 0ft
          sink against w align end gap 0ft
          stove against w align end gap 0ft
          fridge against n align start gap 0ft
      space "Flat 3 Hall" 8ft 12ft
        . at 68ft 36ft
        . kind hall
        finish oak
        open e
        door n 3ft at 1ft
      space "Flat 3 Bath" 10ft 12ft
        . at 58ft 36ft
        . kind bath
        finish tile
        door e 2.5ft at 8.5ft
        fixtures
          shower against w align end gap 0ft
          toilet against w align start gap 1ft
          vanity against n align end gap 1ft
      space "Flat 3 Bedroom" 14ft 16ft
        . at 72ft 48ft
        . kind bedroom
        finish carpet
        window s 5ft at 8ft
        door n 3ft at 0.5ft
        furniture
          bed queen against s align center
          wardrobe 5ft 2ft against e align start gap 1ft
      space "Flat 3 Bedroom 2" 14ft 16ft
        . at 58ft 48ft
        . kind bedroom
        finish carpet
        window s 6ft
        door n 3ft at 10.5ft
        furniture
          bed full against s align center
          desk against w align start gap 2ft
      space "Lobby" 46ft 28ft
        . at 0ft 36ft
        . kind lobby
        open n
        door s 6ft at 14ft style glass entrance
        window s 12ft at 4ft

    floor "Level 1" 104ft 64ft
      . height 10ft
      space "Corridor" 104ft 8ft
        . at 0ft 28ft
        . kind corridor
      stair "Stair" 12ft 18ft
        . at 46ft 0ft
        . type u
      space "Lift" 8ft 10ft
        . at 46ft 18ft
        . kind lift
        door s 4ft at 1ft
      space "Riser" 4ft 10ft
        . at 54ft 18ft
        . kind plant
        door s 2ft6in
      space "Store" 12ft 28ft
        . at 46ft 36ft
        . kind store
        door n 3ft
      space "Flat 1 Living" 18ft 28ft
        . at 0ft 0ft
        . kind living
        finish oak
        window n 8ft
        window w 10ft
        furniture
          sofa against w align start gap 4ft
          armchair against n align start gap 10ft
          tv against e align start gap 6ft
          table 5ft 3ft against s align start gap 6ft
      space "Flat 1 Kitchen" 10ft 12ft
        . at 18ft 16ft
        . kind kitchen
        finish tile
        open w
        fixtures
          counter 4ft 2ft against e align start gap 0ft
          sink against e align start gap 0ft
          stove against e align start gap 0ft
          fridge against s align end gap 0ft
      space "Flat 1 Hall" 8ft 12ft
        . at 28ft 16ft
        . kind hall
        finish oak
        open w
        door s 3ft at 4ft
      space "Flat 1 Bath" 10ft 12ft
        . at 36ft 16ft
        . kind bath
        finish tile
        door w 2.5ft at 1ft
        fixtures
          shower against e align start gap 0ft
          toilet against e align end gap 1ft
          vanity against s align start gap 1ft
      space "Flat 1 Bedroom" 14ft 16ft
        . at 18ft 0ft
        . kind bedroom
        finish carpet
        window n 5ft at 1ft
        door s 3ft at 10.5ft
        furniture
          bed queen against n align center
          wardrobe 5ft 2ft against w align end gap 1ft
      space "Flat 1 Bedroom 2" 14ft 16ft
        . at 32ft 0ft
        . kind bedroom
        finish carpet
        window n 6ft
        door s 3ft at 0.5ft
        furniture
          bed full against n align center
          desk against e align end gap 2ft
      space "Flat 2 Living" 18ft 28ft
        . at 86ft 0ft
        . kind living
        finish oak
        window n 8ft
        window e 10ft
        furniture
          sofa against e align start gap 4ft
          armchair against n align end gap 10ft
          tv against w align start gap 6ft
          table 5ft 3ft against s align end gap 6ft
      space "Flat 2 Kitchen" 10ft 12ft
        . at 76ft 16ft
        . kind kitchen
        finish tile
        open e
        fixtures
          counter 4ft 2ft against w align start gap 0ft
          sink against w align start gap 0ft
          stove against w align start gap 0ft
          fridge against s align start gap 0ft
      space "Flat 2 Hall" 8ft 12ft
        . at 68ft 16ft
        . kind hall
        finish oak
        open e
        door s 3ft at 1ft
      space "Flat 2 Bath" 10ft 12ft
        . at 58ft 16ft
        . kind bath
        finish tile
        door e 2.5ft at 1ft
        fixtures
          shower against w align start gap 0ft
          toilet against w align end gap 1ft
          vanity against s align end gap 1ft
      space "Flat 2 Bedroom" 14ft 16ft
        . at 72ft 0ft
        . kind bedroom
        finish carpet
        window n 5ft at 8ft
        door s 3ft at 0.5ft
        furniture
          bed queen against n align center
          wardrobe 5ft 2ft against e align end gap 1ft
      space "Flat 2 Bedroom 2" 14ft 16ft
        . at 58ft 0ft
        . kind bedroom
        finish carpet
        window n 6ft
        door s 3ft at 10.5ft
        furniture
          bed full against n align center
          desk against w align end gap 2ft
      space "Flat 3 Living" 18ft 28ft
        . at 86ft 36ft
        . kind living
        finish oak
        window s 8ft
        window e 10ft
        furniture
          sofa against e align end gap 4ft
          armchair against s align end gap 10ft
          tv against w align end gap 6ft
          table 5ft 3ft against n align end gap 6ft
      space "Flat 3 Kitchen" 10ft 12ft
        . at 76ft 36ft
        . kind kitchen
        finish tile
        open e
        fixtures
          counter 4ft 2ft against w align end gap 0ft
          sink against w align end gap 0ft
          stove against w align end gap 0ft
          fridge against n align start gap 0ft
      space "Flat 3 Hall" 8ft 12ft
        . at 68ft 36ft
        . kind hall
        finish oak
        open e
        door n 3ft at 1ft
      space "Flat 3 Bath" 10ft 12ft
        . at 58ft 36ft
        . kind bath
        finish tile
        door e 2.5ft at 8.5ft
        fixtures
          shower against w align end gap 0ft
          toilet against w align start gap 1ft
          vanity against n align end gap 1ft
      space "Flat 3 Bedroom" 14ft 16ft
        . at 72ft 48ft
        . kind bedroom
        finish carpet
        window s 5ft at 8ft
        door n 3ft at 0.5ft
        furniture
          bed queen against s align center
          wardrobe 5ft 2ft against e align start gap 1ft
      space "Flat 3 Bedroom 2" 14ft 16ft
        . at 58ft 48ft
        . kind bedroom
        finish carpet
        window s 6ft
        door n 3ft at 10.5ft
        furniture
          bed full against s align center
          desk against w align start gap 2ft
      space "Flat 4 Living" 18ft 28ft
        . at 0ft 36ft
        . kind living
        finish oak
        window s 8ft
        window w 10ft
        furniture
          sofa against w align end gap 4ft
          armchair against s align start gap 10ft
          tv against e align end gap 6ft
          table 5ft 3ft against n align start gap 6ft
      space "Flat 4 Kitchen" 10ft 12ft
        . at 18ft 36ft
        . kind kitchen
        finish tile
        open w
        fixtures
          counter 4ft 2ft against e align end gap 0ft
          sink against e align end gap 0ft
          stove against e align end gap 0ft
          fridge against n align end gap 0ft
      space "Flat 4 Hall" 8ft 12ft
        . at 28ft 36ft
        . kind hall
        finish oak
        open w
        door n 3ft at 4ft
      space "Flat 4 Bath" 10ft 12ft
        . at 36ft 36ft
        . kind bath
        finish tile
        door w 2.5ft at 8.5ft
        fixtures
          shower against e align end gap 0ft
          toilet against e align start gap 1ft
          vanity against n align start gap 1ft
      space "Flat 4 Bedroom" 14ft 16ft
        . at 18ft 48ft
        . kind bedroom
        finish carpet
        window s 5ft at 1ft
        door n 3ft at 10.5ft
        furniture
          bed queen against s align center
          wardrobe 5ft 2ft against w align start gap 1ft
      space "Flat 4 Bedroom 2" 14ft 16ft
        . at 32ft 48ft
        . kind bedroom
        finish carpet
        window s 6ft
        door n 3ft at 0.5ft
        furniture
          bed full against s align center
          desk against e align start gap 2ft

    floor "Level 2"
      . use "Level 1"
      . repeat 3
`,
  },
  {
    id: 'home-warehouse', group: 'commercial', name: 'House and warehouse', description: 'Two buildings: a two-floor brick house with en-suite bedrooms and a steel warehouse with a service gate, yard and parking.',
    source: `// One plot, two buildings: a two-floor brick house at the front (an en-suite for every bedroom) and a steel-framed warehouse
// at the back, a service gate and yard for trucks, parking, and a garden.
preset "Bedroom"
  finish oak
    wall all paint color greige
    ceiling gypsum

preset "Ensuite"
  finish porcelain
    wall all tile color white height 7ft
  electrical
    light

preset "Shower"
  finish tile
    wall all tile color sage

plot 120ft 110ft
  . setback 10ft 8ft
  boundary 6ft
  gate s 14ft at 84ft main sliding
  gate e 16ft at 12ft service sliding

  building "Warehouse"
    . construction steel
    . cladding metal grey
    roof shed pitch 2/12 slope n material metal color grey
    . at 52ft 10ft
    columns 12in span 20ft
    column 72ft 30ft
    column 92ft 30ft
    floor "Store" 60ft 40ft
      . height 20ft
      space "Warehouse" 44ft fill
        . kind store
        door s 12ft at 8ft style sliding material metal
        window n 8ft at 6ft sill 12ft height 4ft grill bars
        window n 8ft at 26ft sill 12ft height 4ft grill bars
        furniture
          shelving fill against n
          shelving fill against w
      space "Office" fill 26ft
        finish vinyl
          wall all paint color sky
        window e 6ft
        door w 3ft at 2ft
        furniture
          desk against e
          chair at 4ft 6ft
        electrical
          light
      space "WC" fill fill
        finish tile
        door w 2ft6in at 1ft
        fixtures
          toilet against e
          vanity against n

  building "Home"
    . construction masonry
    . cladding brick
    roof gable pitch 7/12 material clay
    . at 8ft 62ft
    column 18ft 62ft5in
    column 18ft 72ft
    column 18ft 82ft
    column 24ft 82ft
    column 24ft 97ft7in
    column 32ft 70ft
    column 42ft 70ft
    column 42ft 82ft
    column 42ft 97ft7in
    column 48ft 62ft5in
    column 48ft 70ft
    column 55ft7in 70ft
    column 55ft7in 82ft

    floor "Ground" 48ft 36ft
      . cladding brick
      space "Living" 16ft 16ft
        . at 0ft 20ft
        finish oak
          wall w stone 8ft at 4ft height 9ft
        window s 7ft frame black
        window w 7ft frame black
        furniture
          rug 8ft 6ft center
        electrical
          light
      space "Foyer" 8ft 16ft
        . at 26ft 20ft
        . kind foyer
        finish stone
        open w 14ft3in at 6in
        open e 14ft3in at 6in
        door s 4ft at 1ft7in entrance style pivot material walnut canopy 3ft
        electrical
          sconce s at 0.5ft outside
          sconce s at 6ft6in outside
      space "Dining" 10ft 16ft
        . at 16ft 20ft
        open w 14ft3in at 6in
        finish oak
        open e 14ft3in at 6in
        window s 4ft frame black
        furniture
          table 6seater center rotate 90
        electrical
          light
      space "Kitchen" 14ft 16ft
        . at 34ft 20ft
        finish porcelain
        window e 7ft frame black
        window s 6ft frame black
        fixtures
          island 6ft 3ft center
        electrical
          light
      space "Family room" 16ft 10ft
        . at 0ft 0ft
        . kind lounge
        finish oak
        door n 6ft at 5ft style french material glass
        open s 14ft3in at 6in
        window n 7ft frame black
        window w 4ft frame black
        furniture
          sofa 3seater against e
        electrical
          light
      space "Study" 16ft 10ft
        . at 0ft 10ft
        finish oak
        glass s 11ft9in at 6in
        open s 2ft6in at 12ft3in
        window w 4ft frame black
        furniture
          desk against e
        electrical
          light
      stair "Stair" 8ft 20ft
        . at 16ft 0ft
        . type u
        . up n
        open s 6ft3in at 6in
      space "Store" 10ft 6ft
        . at 24ft 0ft
        . kind store
        finish tile
        door e 2ft6in at 1ft9in
        window n 4ft frame black
        furniture
          shelving fill against w
      space "Shower room" 10ft 6ft
        . at 24ft 6ft
        . kind bath
        . use "Shower"
        fixtures
          shower fill against n
      space "Powder" 10ft 8ft
        . at 24ft 12ft
        . kind toilet
        . use "Ensuite"
        door s 2ft6in at 3ft
        glass n 5ft9in at 6in
        open n 2ft6in at 6ft3in
        fixtures
          toilet against w
          vanity against e
      space "Laundry" 14ft 12ft
        . at 34ft 0ft
        finish tile
        door n 3ft at 9ft
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
      space "Pantry" 14ft 8ft
        . at 34ft 12ft
        . kind store
        finish tile
        door s 3ft at 1ft
        window e 4ft frame black
        furniture
          shelving fill against n

    floor "First" 48ft 36ft
      space "Bed 1" 16ft 16ft
        . at 0ft 20ft
        . use "Bedroom"
        door e 3ft at 1ft
        door s 8ft at 1ft style sliding material glass
        window w 7ft frame black
        electrical
          light
      space "Lounge" 18ft 16ft
        . at 16ft 20ft
        . kind lounge
        finish oak
        open n 6ft3in at 6in
        door s 8ft at 1ft style sliding material glass
        furniture
          rug 8ft 6ft center
          desk against n at 12ft
        electrical
          light
      space "Bed 2" 14ft 16ft
        . at 34ft 20ft
        . use "Bedroom"
        door w 3ft at 1ft
        window e 7ft frame black
        door s 8ft at 1ft style sliding material glass
        electrical
          light
      space "Shower 1" 10ft 10ft
        . at 0ft 0ft
        . kind bath
        . use "Shower"
        glass s 5ft9in at 6in
        open s 2ft6in at 6ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Ensuite 1" 10ft 10ft
        . at 0ft 10ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window w 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against e
      space "Walk-in" 6ft 20ft
        . at 10ft 0ft
        door s 3ft at 1ft6in
        window n 3ft frame black
        furniture
          wardrobe fill against n
      void "Stairwell" 8ft 20ft
        . at 16ft 0ft
      space "Ensuite 3" 10ft 8ft
        . at 24ft 0ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against n
      space "Bed 3" 10ft 12ft
        . at 24ft 8ft
        . use "Bedroom"
        door s 3ft at 1ft
        furniture
          bed full against w
        electrical
          light
      space "Shower 3" 6ft 8ft
        . at 34ft 0ft
        . kind bath
        . use "Shower"
        glass w 3ft9in at 6in
        open w 2ft6in at 4ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against e
      space "Shower 2" 8ft 8ft
        . at 40ft 0ft
        . kind bath
        . use "Shower"
        glass s 3ft9in at 6in
        open s 2ft6in at 4ft3in
        window n 3ft sill 4ft height 2ft6in frame black
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          shower fill against w
      space "Ensuite 2" 14ft 12ft
        . at 34ft 8ft
        . kind bath
        . use "Ensuite"
        door s 2ft6in at 1ft
        window e 3ft sill 4ft height 2ft6in frame black
        fixtures
          vanity against w
      balcony "Balcony" 30ft 5ft
        . outside s 13ft
        finish deck

  driveway 14ft 30ft at 74ft 70ft
    car against s
  parking 12ft 18ft at 92ft 70ft
    car against s
  patio 18ft 12ft at 8ft 50ft
  lawn 34ft 10ft at 26ft 50ft
  tree 8ft 8ft at 60ft 90ft
  hedge 30ft 2ft at 22ft 104ft

rules residential commercial
`,
  },
  {
    id: 'shop-flat', group: 'commercial', name: 'Shop with a flat above', description: 'A glass shop front on the street, a column under the flat’s walls, a balcony over the pavement.',
    source: `// A corner shop with a flat above: a glass shop front on the street (north),
// a column in the middle of the shop so the flat's walls have something to stand on,
// and a balcony over the street.
plot 34ft 66ft
  . setback 4ft 2ft 8ft

  building "Shop and flat"
    . construction concrete
    . cladding plaster cream
    roof flat parapet 3ft6in
    columns 12in span 15ft
    column 16ft 17ft            // in the shop, under the flat's walls
    column 16ft 4.4ft

    floor "Shop" 30ft 40ft
      space "Shop" fill 26ft
        . kind store
        finish terrazzo
        glass n 20ft at 1ft
        door n 6ft at 22ft entrance style double material glass
        window w 8ft at 4ft
        furniture
          shelving fill against w
          shelving fill against s
        fixtures
          counter 8ft 2ft at 18ft 18ft
      space "Store" 14ft 7ft
        . at 0ft 26ft
        finish concrete
        door n 3ft at 1ft
        window w 4ft grill bars
        furniture
          shelving fill against e
      space "Stock" 14ft 7ft
        . at 0ft 33ft
        . kind store
        finish concrete
        door n 3ft at 6ft
        furniture
          shelving fill against s
      stair "Stair" 4ft 14ft
        . at 14ft 26ft
        . up n
        door s 3ft
      space "Back hall" 12ft 9ft
        . at 18ft 26ft
        door n 3ft at 1ft
        door e 3ft
      space "Washroom" 12ft 5ft
        . at 18ft 35ft
        . kind bath
        finish tile
        door n 2ft6in at 0.5ft
        fixtures
          toilet against s at 3.5ft
          vanity against s at 5.5ft
          washer against e

    floor "Flat" 30ft 40ft
      . cladding plaster cream
      space "Living" 14ft 13ft
        finish oak
          wall e walnut 6ft at 3ft height 8ft
        window n 6ft
        window w 5ft
        door e 3ft at 8ft
        door s 3ft at 9ft
        furniture
          sofa 3seater against w
          tv against n
          rug 7ft 5ft at 3ft 4ft
        electrical
          light
      space "Kitchen" fill 13ft
        finish porcelain
          wall n tile height 4ft
        window n 6ft
        window e 4ft
        fixtures
          counter fill against n
          uppercabinet fill against n
          stove against n at 3ft
          sink against e at 6ft
          fridge against e at 9ft
        furniture
          table 2seater at 5ft 8ft
      space "Dining" 14ft 13ft
        . at 0ft 13ft
        finish oak
        window w 5ft
        furniture
          table 4seater at 5ft 5ft
      space "Family room" 16ft 13ft
        . at 14ft 13ft
        finish oak
          wall all paint color sage
        window e 5ft
        door n 3ft at 1ft
        furniture
          desk against e at 4ft
          bookshelf against s at 7ft
      space "Bed 2" 14ft 7ft
        . at 0ft 26ft
        finish carpet
        window w 4ft
        door n 2ft8in at 9ft
        furniture
          bed full against w
      space "Bath 2" 14ft 7ft
        . at 0ft 33ft
        . kind bath
        finish tile
        window w 3ft
        door n 2ft6in at 9ft
        fixtures
          shower against sw
          toilet against s at 5ft
          vanity against s at 10ft
      void "Stairwell" 4ft 14ft
        . at 14ft 26ft
      space "Bedroom" 12ft 9ft
        . at 18ft 26ft
        finish oak
          wall all paint color blush
          ceiling cove
        window e 3ft at 4ft
        door n 3ft at 3ft
        door s 2ft6in at 0.5ft
        furniture
          bed queen against n at 6ft
          wardrobe 5ft against w at 0ft
      space "Ensuite" 12ft 5ft
        . at 18ft 35ft
        . kind bath
        finish marble
        window s 2ft at 4ft
        fixtures
          shower against se
          toilet against s at 3ft
          vanity against s at 5ft
      balcony "Balcony" 12ft 4ft outside n 9ft
        furniture
          chair against n at 1ft
          chair against n at 3ft
          plant against e

  patio fill fill
  tree 6ft 6ft at 24ft 52ft

rules residential commercial
`,
  },
  {
    id: 'angled-lot', group: 'residential', name: 'Angled corner lot', description: 'A floor that follows a chamfered lot: angled exterior wall, rooms packed inside.',
    source: `// A corner lot with a chamfered side. The floor follows the lot (shape plot),
// inset by setbacks that differ per side; rooms pack inside the outline and
// the slivers along the angled wall are left as open floor.
plot
  . dimensions 70ft 40ft 28.2843ft 50ft 60ft / 90deg 90deg 135deg 135deg 90deg
  . setback 6ft 5ft 6ft 5ft
  columns 12in span 16ft

  floor "Ground" shape plot
    space "Living" 26ft 16ft
      finish oak
      window n 8ft at 2ft
      window w 6ft
      door s 3ft at 10ft
      furniture
        sofa 3seater against w
        coffeetable 4ft 2ft at 5ft 7ft rotate 90
        tv against e
      electrical
        light
    space "Kitchen" 16ft 16ft
      finish porcelain
      window n 6ft
      open w
      fixtures
        counter fill against n
        uppercabinet fill against n
        island 6ft 3ft center
    space "Dining" fill 16ft
      finish oak
      window n 6ft
      window e 4ft
      open w
      furniture
        table 6seater center
      electrical
        light
    space "Hall" 58ft6in 5ft     // the full width inside the outline walls
      finish oak
      door w 3ft entrance
    space "Bed 1" 16ft 16ft
      finish carpet
      window w 4ft at 2ft
      door n 3ft at 1ft
      furniture
        bed queen against w
        wardrobe fill against e
    space "Bath" 9ft 9ft
      finish marble
      door n 2ft6in
      fixtures
        toilet against e at 1ft
        vanity against s
    space "Bed 2" 14ft 16ft
      finish carpet
      door n 3ft at 2ft
      furniture
        bed full against e
`,
  },
  {
    id: 'irregular-plot', group: 'residential', name: 'Irregular plot', description: 'A lot given by side lengths and corner angles, with a garage, driveway and lawn.',
    source: `// A plot given by its sides (clockwise from the top-left corner)
// and each corner's interior angle. Change one angle: the outline
// stops closing and the gap is flagged.
plot
  . dimensions 60ft 91ft 61ft 80ft / 90deg 90deg 79.61deg 100.39deg
  columns 12in span 14ft
  column 40ft 37ft              // mid-span support for the 24ft dining room

  floor "Ground" 44ft 56ft
    roof hip pitch 6/12
    . at 8ft 8ft
    space "Garage" 20ft 16ft
      finish concrete
      door n 16ft style garage // sectional overhead door
      door s 3ft at 1ft
    space "Living" fill 16ft
      finish wood
      window n 10ft
      window e 6ft
      furniture
        sofa against e
    space "Kitchen" 20ft 14ft
      finish tile
      window w 5ft
      open e
      fixtures
        counter 8ft 2ft against w at 1ft
    space "Utility" 20ft 12ft at 0ft 30ft   // pinned: it is placed first
      finish tile
      door n 3ft
      door w 3ft at 8ft            // a service door to the yard
      window w 3ft
      fixtures
        washer against s
    space "Dining" fill 26ft
      finish wood
      window e 6ft
      open n
      furniture
        table 6ft 3ft center
    space "Bed" 24ft 14ft
      finish carpet
      window s 6ft
      door n 2ft6in at 20ft
      furniture
        bed queen against w
    space "Bath" fill fill
      finish tile
      window s 3ft
      door w 2ft6in
      fixtures
        tub against e

  driveway 16ft 8ft at 10ft 0ft
  lawn 40ft 14ft at 8ft 66ft
`,
  },
  {
    id: 'office-tower', group: 'commercial', name: 'Office tower', description: 'Twelve storeys on a concrete grid: a centre core with stairs, lifts and toilets, open office and meeting rooms behind a curtain wall, a lobby with a cafe.',
    source: `// A twelve-storey office tower on a 30ft by 25ft concrete grid. A centre core holds two
// stairs, three lifts and the toilets; open office wraps it as four bands behind a curtain
// wall. The lobby floor is written once, the office floor once, and stacked ten times.
plot 210ft 170ft
  . setback 30ft
  . ground pavers
  parking 150ft 28ft at 30ft 138ft

  building "Tower"
    . construction concrete
    columns 24in grid 30ft 25ft
    column "B" size 36in
    column "C" size 36in
    column "D" size 36in
    roof flat parapet 4ft

    floor "Lobby" 150ft 100ft
      . height 18ft
      . cladding glass
      space "Cafe" 150ft 30ft
        . at 0ft 0ft
        . kind food
        window n 130ft height 14ft sill 1ft
        open s
      space "Reception" 150ft 30ft
        . at 0ft 70ft
        . kind hall
        window s 120ft height 14ft sill 1ft
        door s 12ft at 69ft style sliding entrance
        open n
      space "Lounge W" 45ft 40ft
        . at 0ft 30ft
        . kind hall
        window w 30ft height 14ft sill 1ft
      space "Lounge E" 45ft 40ft
        . at 105ft 30ft
        . kind hall
        window e 30ft height 14ft sill 1ft
      stair "Stair A" 10ft 24ft
        . at 45ft 30ft
        . type u
      space "Lift 1" 8ft 8ft
        . at 55ft 30ft
        . kind lift
        door s 4ft
      space "Lift 2" 8ft 8ft
        . at 63ft 30ft
        . kind lift
        door s 4ft
      space "Lift 3" 8ft 8ft
        . at 71ft 30ft
        . kind lift
        door s 4ft
      space "Lift hall" 24ft 32ft
        . at 55ft 38ft
        . kind hall
        open s
      space "Toilets" 16ft 40ft
        . at 79ft 30ft
        . kind toilet
        door w 3ft at 30ft
        fixtures
          toilet against e align start gap 1ft count 4
          basin against n align start gap 1ft count 2
      stair "Stair B" 10ft 24ft
        . at 95ft 30ft
        . type u
      space "Riser A" 10ft 16ft
        . at 45ft 54ft
        . kind plant
        door s 3ft
      space "Riser B" 10ft 16ft
        . at 95ft 54ft
        . kind plant
        door s 3ft

    floor "L2" 150ft 100ft
      . height 13ft
      . cladding glass
      space "Office N" 150ft 30ft
        . at 0ft 0ft
        . kind office
        window n 130ft height 9ft sill 1ft
        open s
        furniture
          desk against n align start gap 3ft count 18
      space "Office S" 150ft 30ft
        . at 0ft 70ft
        . kind office
        window s 130ft height 9ft sill 1ft
        open n
        furniture
          desk against s align start gap 3ft count 18
      space "Meeting W" 45ft 40ft
        . at 0ft 30ft
        . kind office
        window w 30ft height 9ft sill 1ft
        door n 4ft style glass
      space "Meeting E" 45ft 40ft
        . at 105ft 30ft
        . kind office
        window e 30ft height 9ft sill 1ft
        door n 4ft style glass
      stair "Stair A" 10ft 24ft
        . at 45ft 30ft
        . type u
      space "Lift 1" 8ft 8ft
        . at 55ft 30ft
        . kind lift
        door s 4ft
      space "Lift 2" 8ft 8ft
        . at 63ft 30ft
        . kind lift
        door s 4ft
      space "Lift 3" 8ft 8ft
        . at 71ft 30ft
        . kind lift
        door s 4ft
      space "Lift hall" 24ft 32ft
        . at 55ft 38ft
        . kind hall
        open s
      space "Toilets" 16ft 40ft
        . at 79ft 30ft
        . kind toilet
        door w 3ft at 30ft
        fixtures
          toilet against e align start gap 1ft count 4
          basin against n align start gap 1ft count 2
      stair "Stair B" 10ft 24ft
        . at 95ft 30ft
        . type u
      space "Riser A" 10ft 16ft
        . at 45ft 54ft
        . kind plant
        door s 3ft
      space "Riser B" 10ft 16ft
        . at 95ft 54ft
        . kind plant
        door s 3ft

    floor "L3"
      . use "L2"
      . repeat 10

rules commercial
`,
  },
  {
    id: 'shopping-mall', group: 'commercial', name: 'Shopping mall', description: 'Two levels over a parking basement: a supermarket, fitted-out shops, an escalator pair, a food court over an atrium, a cinema and a car ramp.',
    source: `// A two-level shopping mall over a parking basement. A supermarket anchors the west end, shops
// line the north side and a promenade, and an escalator pair rises from the entrance concourse.
// Upstairs the food court opens into an atrium over the promenade and a cinema takes the anchor's
// place. Cars drive down a ramp beside the mall to 22 bays; a lift and a fire stair run through.
plot 230ft 140ft
  . setback 15ft 20ft 25ft 15ft
  . ground pavers

  building "Mall"
    . construction concrete
    . cladding glass
    columns 24in grid 30ft 25ft
    column "B" size 30in
    column "C" size 30in
    roof flat parapet 4ft

    basement "P1" 192ft 100ft
      . height 11ft
      // 12ft wider than the mall, on the west: the ramp climbs to the street beside it.
      stair "Car ramp" 12ft 90ft
        . at 0ft 10ft
        . type ramp
        . for cars
        . up s
        open e
      space "Car park" 164ft fill
        . at 12ft 0ft
        . kind garage
        fixtures
          bay against n align start count 16
          car against n at 1ft3in gap 2ft6in count 12
            . overlap ok
          bay against s align start count 16
          car against s at 1ft3in gap 2ft6in count 9
            . overlap ok
      space "Lift" 8ft 12ft
        . at 176ft 0ft
        . kind lift
        door s 4ft
      space "Plant room" 8ft 12ft
        . at 184ft 0ft
        . kind plant
        door s 3ft
      space "Store" 16ft 64ft
        . at 176ft 12ft
        . kind store
        door w 4ft
      stair "Fire stair" 16ft 24ft
        . at 176ft 76ft
        . type u
        . up s

    floor "Ground" 180ft 100ft
      . at 12ft 0ft
      . height 16ft
      space "Supermarket" 44ft 40ft
        . at 0ft 0ft
        . kind retail
        door s 10ft style sliding
        fixtures
          gondola 24ft 4ft at 6ft 6ft
          gondola 24ft 4ft at 6ft 16ft
          checkout against s align start gap 3ft count 2
      space "Shop 1" 30ft 40ft
        . at 44ft 0ft
        . kind retail
        door s 6ft style glass
        fixtures
          checkout against s align end
          rack against w align start gap 1ft count 3
          display against n
      space "Shop 2" 30ft 40ft
        . at 74ft 0ft
        . kind retail
        door s 6ft style glass
        fixtures
          rack against e align start gap 1ft count 4
          checkout against s align end
      space "Shop 3" 30ft 40ft
        . at 104ft 0ft
        . kind retail
        door s 6ft style glass
        fixtures
          display against n align start gap 2ft count 4
          checkout against s align end
      space "Shop 4" 30ft 40ft
        . at 134ft 0ft
        . kind retail
        door s 6ft style glass
        fixtures
          gondola 16ft 4ft at 7ft 10ft
          gondola 16ft 4ft at 7ft 22ft
          checkout against s align end
      space "Lift" 8ft 12ft
        . at 164ft 0ft
        . kind lift
        door s 4ft
      space "Plant room" 8ft 12ft
        . at 172ft 0ft
        . kind plant
        door s 3ft
      space "Toilets" 16ft 64ft
        . at 164ft 12ft
        . kind toilet
        door w 4ft at 30ft
        fixtures
          toilet against e align start gap 1ft count 6
          basin against e align end gap 1ft count 3
      stair "Fire stair" 16ft 24ft
        . at 164ft 76ft
        . type u
        . up s
      space "Concourse" 50ft 60ft
        . at 0ft 40ft
        . kind hall
        door s 12ft at 6ft style sliding entrance
      stair "Escalator up" 6ft 60ft
        . at 50ft 40ft
        . type escalator
        . up n
        open n
        open s
      stair "Escalator down" 6ft 60ft
        . at 56ft 40ft
        . type escalator
        . up n
        open n
        open s
        open w
      space "Food court" 42ft 60ft
        . at 62ft 40ft
        . kind food
        open w
        fixtures
          checkout against n align start gap 4ft count 3
          display against e align start gap 4ft count 4
      space "Promenade" 60ft 30ft
        . at 104ft 40ft
        . kind hall
        open w
      space "Shop 5" 30ft 30ft
        . at 104ft 70ft
        . kind retail
        door n 6ft style glass
        door s 6ft at 4ft style glass
        fixtures
          rack against w align start gap 1ft count 3
          checkout against e align end
      space "Shop 6" 30ft 30ft
        . at 134ft 70ft
        . kind retail
        door n 6ft style glass
        fixtures
          display against s align start gap 2ft count 3
          checkout against e align start

    floor "Level 1"
      . use "Ground"
      void "Escalator up" 6ft 60ft
        . at 50ft 40ft
      void "Escalator down" 6ft 60ft
        . at 56ft 40ft
      remove "Supermarket"
      space "Cinema" 44ft 40ft
        . at 0ft 0ft
        . kind other
        door s 8ft
      space "Concourse" 50ft 60ft
        . at 0ft 40ft
        . kind hall
        window s 30ft height 10ft sill 1ft
      remove "Promenade"
      void "Atrium" 60ft 30ft
        . at 104ft 40ft

rules commercial
`,
  },
  {
    id: 'car-park', group: 'commercial', name: 'Multi-storey car park', description: 'Three concrete decks of 84 bays joined by car ramps at alternate ends, a stair, a lift and a pay station.',
    source: `// A three-level car park: 84 bays on concrete decks, a car ramp up from each level at
// alternate ends, a stair, a lift and a pay station in the core. The two upper decks are
// written once and differ only in which ramp they carry.
plot 180ft 120ft
  . setback 15ft
  . ground pavers

  building "Car park"
    . construction concrete
    columns 18in grid 30ft 28ft
    column "B" size 24in
    column "C" size 24in
    roof flat parapet 3ft6in

    floor "Ground" 150ft 84ft
      . height 10ft
      stair "Ramp up" 100ft 12ft
        . at 20ft 0ft
        . type ramp
        . for cars
        . up e
        open s
      space "Deck" 130ft 60ft
        . at 0ft 12ft
        . kind garage
        door w 16ft at 22ft style garage entrance
        fixtures
          bay against n align start count 14
          car against n at 1ft3in gap 2ft6in count 8
            . overlap ok
          bay against s align start count 14
          car against s at 1ft3in gap 2ft6in count 6
            . overlap ok
      space "Lift" 10ft 10ft
        . at 130ft 12ft
        . kind lift
        door w 4ft
      space "Pay station" 10ft 10ft
        . at 140ft 12ft
        . kind office
        door s 3ft
      stair "Stair" 10ft 24ft
        . at 130ft 22ft
        . type u
      space "Lobby" 10ft 24ft
        . at 140ft 22ft
        . kind lobby
        open n
        open s
        door e 3ft entrance
      space "Store" 20ft 26ft
        . at 130ft 46ft
        . kind store
        door w 4ft

    floor "Level 2" 150ft 84ft
      . height 10ft
      void "Ramp from below" 100ft 12ft
        . at 20ft 0ft
      stair "Ramp up" 100ft 12ft
        . at 30ft 72ft
        . type ramp
        . for cars
        . up w
        open n
      space "Deck" 130ft 60ft
        . at 0ft 12ft
        . kind garage
        open n
        fixtures
          bay against n align start count 14
          car against n at 1ft3in gap 2ft6in count 5
            . overlap ok
          bay against s align start count 14
      space "Lift" 10ft 10ft
        . at 130ft 12ft
        . kind lift
        door w 4ft
      stair "Stair" 10ft 24ft
        . at 130ft 22ft
        . type u
      space "Lobby" 10ft 34ft
        . at 140ft 12ft
        . kind lobby
        open s
      space "Store" 20ft 26ft
        . at 130ft 46ft
        . kind store
        door w 4ft

    floor "Roof deck" 150ft 84ft
      . height 10ft
      void "Ramp from below" 100ft 12ft
        . at 30ft 72ft
      space "Deck" 130ft 60ft
        . at 0ft 12ft
        . kind garage
        open s
        fixtures
          bay against n align start count 14
          bay against s align start count 14
          car against s at 1ft3in gap 2ft6in count 4
            . overlap ok
      space "Lift" 10ft 10ft
        . at 130ft 12ft
        . kind lift
        door w 4ft
      space "Lobby" 10ft 34ft
        . at 140ft 12ft
        . kind lobby
        open w
      space "Plant room" 20ft 26ft
        . at 130ft 46ft
        . kind plant
        door w 4ft

rules commercial
`,
  },
  {
    id: 'supermarket', group: 'commercial', name: 'Supermarket', description: 'One storey on a steel frame: gondola aisles, six checkouts, fresh produce, a stockroom with a loading bay, staff rooms and a car park.',
    source: `// A one-storey supermarket on a steel frame: a sales floor of gondola aisles behind a glass
// front and six checkouts, fresh produce along one side, a stockroom with a loading bay at the
// back, offices and staff rooms, and a car park out front.
plot 220ft 200ft
  . setback 20ft 30ft 70ft 30ft
  . ground pavers
  parking 160ft 48ft at 30ft 142ft

  building "Supermarket"
    . construction steel
    . cladding metal grey
    columns 18in grid 32ft 30ft
    roof flat parapet 3ft

    floor "Ground" 160ft 110ft
      . height 18ft
      space "Sales floor" 120ft 80ft
        . at 0ft 30ft
        . kind retail
        door s 12ft at 38ft style sliding entrance
        door s 12ft at 100ft style sliding
        window s 12ft at 6ft height 10ft sill 1ft
        fixtures
          gondola 30ft 4ft at 6ft 6ft
          gondola 30ft 4ft at 6ft 18ft
          gondola 30ft 4ft at 6ft 30ft
          gondola 30ft 4ft at 6ft 42ft
          gondola 30ft 4ft at 44ft 6ft
          gondola 30ft 4ft at 44ft 18ft
          gondola 30ft 4ft at 44ft 30ft
          gondola 30ft 4ft at 44ft 42ft
          gondola 30ft 4ft at 82ft 6ft
          gondola 30ft 4ft at 82ft 18ft
          gondola 30ft 4ft at 82ft 30ft
          gondola 30ft 4ft at 82ft 42ft
          checkout at 20ft 60ft
          checkout at 32ft 60ft
          checkout at 44ft 60ft
          checkout at 56ft 60ft
          checkout at 68ft 60ft
          checkout at 80ft 60ft
      space "Fresh produce" 40ft 80ft
        . at 120ft 30ft
        . kind retail
        open w
        window s 20ft at 10ft height 10ft sill 1ft
        fixtures
          display against e align start gap 2ft count 6
          rack against n align start gap 1ft count 4
      space "Stockroom" 96ft 30ft
        . at 0ft 0ft
        . kind store
        door s 8ft at 40ft style double
        door n 14ft at 12ft style garage
      space "Loading bay" 24ft 30ft
        . at 96ft 0ft
        . kind store
        door n 14ft style garage
        open w
      space "Office" 14ft 30ft
        . at 120ft 0ft
        . kind office
        door s 3ft
      space "Staff room" 14ft 18ft
        . at 134ft 0ft
        . kind living
        door s 3ft
      space "WC" 12ft 18ft
        . at 148ft 0ft
        . kind toilet
        door s 3ft
        fixtures
          toilet against n align start gap 1ft count 2
      space "Staff hall" 26ft 12ft
        . at 134ft 18ft
        . kind hall
        open s

rules commercial
`,
  },
];

export const DEFAULT_TEMPLATE_ID = 'family-home';
