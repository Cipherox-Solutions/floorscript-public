# Values on their own lines
# Everything on a main line can also be written under it, in any order.

/* Comments: // or # to the end of a line,
   and this kind over several lines. */

plot
  . width 50ft
  . depth 40ft
  . setback 5ft

  floor "Ground"
    . width 36ft
    . depth 16ft
    . wall
      . sides all
      . thickness 9in
      . height 10ft
    stair "Stair"
      . width 4ft
      . length 14ft
      . type straight
    space "Hall"
      . width fill
      . height fill
      door
        . side s
        . width 3ft
        . entrance
      window
        . side n
        . width 6ft
      furniture
        sofa
          . size 7ft 3ft
          . against e
      appliances
        fridge
          . against n
