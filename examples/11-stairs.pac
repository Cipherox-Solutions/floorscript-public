# Stairs
# Straight, L, U and spiral stairs, with their direction, risers, rails, materials and what goes underneath.

plot 70ft 44ft
  . setback 5ft

  floor "Ground" 54ft 18ft
    stair "Straight" 4ft 18ft
      . up n
      . type straight
      . steps 17
      . landings 1
      . risers open
      . rail glass
      . material wood
      . under open
    stair "L stair" 9ft 13ft
      . type l
      . turn end
      . hand left
      . rail metal
      . material concrete
      open w
    stair "U stair" 8ft 14ft
      . up n
      . type u
      . hand right
      . material marble
    stair "Spiral" 10ft 10ft
      . type spiral
      . material iron
    stair "Washroom stair" 4ft 16ft
      . under enclosed
      . material stone
      space "Powder room" kind bath
        finish tile
          wall all paint color sage
        door w 2ft6in at 2.5ft
        fixtures
          toilet against n
    stair "Measured" 4ft 16ft
      . at 0ft 0ft from se
      . rail grill
      . material glass
      . under solid
      . risers closed
