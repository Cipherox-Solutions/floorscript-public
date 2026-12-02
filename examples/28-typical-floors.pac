# Typical floors
# A floor written once and used by the floors above: repeat stacks copies, a room of the same name overrides, remove leaves one out. Basements reuse the same way.

plot 100ft 90ft
  . setback 10ft

  building "Offices"
    . construction concrete
    columns 18in grid 18ft 16ft
    basement "B1" 72ft 48ft
      . height 11ft
      space "Storage" 36ft fill
        . kind store
      stair "Stair" 10ft 24ft
        . type u
      space "Plant" fill fill
        . kind store
    basement "B2"
      . use "B1"
      . repeat 2
    floor "Ground" 72ft 48ft
      . height 14ft
      space "Lobby" 36ft fill
        door s 8ft style glass entrance at 22ft
        window s 14ft at 2ft
      stair "Stair" 10ft 24ft
        . type u
      space "Cafe" fill fill
        window e 12ft
    floor "L2" 72ft 48ft
      . height 12ft
      space "Office" 36ft fill
        window s 14ft at 2ft
        window n 14ft at 20ft
      stair "Stair" 10ft 24ft
        . type u
      space "Meeting" fill fill
        window e 12ft
    floor "L3"
      . use "L2"
      . repeat 3
    floor "Roof deck"
      . use "L2"
      space "Office"
        . kind living
      remove "Stair"
    roof flat parapet 4ft

rules commercial
