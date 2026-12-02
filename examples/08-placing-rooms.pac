# Placing rooms
# Rooms go where they first fit. Pin one with at, measure from any corner, take a share of the floor, or group rooms in a block.

plot 60ft 50ft
  . setback 5ft

  floor "Ground" 44ft 34ft
    space "Office" 10ft 10ft at 0ft 0ft from se
    room "Living" 50% 16ft
    block 50% 16ft flow down
      space "Bed" 100% 60%
      space "Bath" 100% fill
        finish tile
    block "Kitchen wing" 20ft 14ft at 0ft 16ft from nw flow across
      space "Kitchen" 12ft fill
      space "Pantry" fill fill
    space "Dining"
      . width 12ft
      . length 14ft
      . at 20ft 0ft from sw
    space "Hall" fill fill
