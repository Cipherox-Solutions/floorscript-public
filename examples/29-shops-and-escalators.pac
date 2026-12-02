# Shops and escalators
# A small mall: fitted-out shops, an escalator pair, a lift that runs straight up, parking bays in the basement
# with a car ramp up to the street, and larger columns on the grid line that carries the most.

plot 162ft 130ft
  . setback 15ft

  building "Mall"
    . construction concrete
    columns 24in grid 30ft 25ft
    column "C" size 30in
    basement "P1" 132ft 100ft
      . height 11ft
      # 12ft wider than the mall, on the west: the ramp climbs to the street beside it.
      stair "Car ramp" 12ft 90ft
        . at 0ft 10ft
        . type ramp
        . for cars
        . up s
        open e
      space "Car park" 104ft fill
        . at 12ft 0ft
        fixtures
          bay against n align start count 11
          car against n at 1ft3in gap 2ft6in count 11
            . overlap ok
          bay against s align start count 11
      space "Lift" 8ft 12ft
        . at 116ft 0ft
        door s 4ft
      space "Plant room" 8ft 12ft
        . at 124ft 0ft
        door s 3ft
      space "Store" 16ft 64ft
        . at 116ft 12ft
        door w 4ft
      stair "Fire stair" 16ft 24ft
        . at 116ft 76ft
        . type u
        . up s
    floor "Ground" 120ft 100ft
      . at 12ft 0ft
      . height 16ft
      space "Shop 1" 30ft 40ft
        door s 6ft style glass
        fixtures
          checkout against s align end
          rack against w align start gap 1ft count 3
          display against n
      space "Shop 2" 30ft 40ft
        door s 6ft style glass
      space "Supermarket" 44ft 40ft
        door s 10ft style glass
        fixtures
          gondola at 8ft 6ft
          gondola at 8ft 16ft
          gondola at 24ft 6ft
          gondola at 24ft 16ft
          checkout against s align start gap 2ft count 2
      space "Lift" 8ft 12ft
        . at 104ft 0ft
        door s 4ft
      space "Plant room" 8ft 12ft
        . at 112ft 0ft
        door s 3ft
      space "Toilets" 16ft 52ft
        . at 104ft 12ft
        door s 4ft
      space "Toilet lobby" 16ft 12ft
        . at 104ft 64ft
        . kind lobby
        door w 4ft
      space "Concourse" 50ft 60ft
        . at 0ft 40ft
        door s 12ft at 6ft style glass entrance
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
        open w
      stair "Fire stair" 16ft 24ft
        . at 104ft 76ft
        . type u
        . up s
    floor "Level 1"
      . use "Ground"
      void "Escalator up" 6ft 60ft
        . at 50ft 40ft
      void "Escalator down" 6ft 60ft
        . at 56ft 40ft
      remove "Supermarket"
      space "Cinema" 44ft 40ft
        . at 60ft 0ft
        door s 8ft

rules commercial
