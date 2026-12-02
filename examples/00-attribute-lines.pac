# Things and attributes
# A line under another is a thing inside it, or, starting with a dot, its attributes. Several attributes may share a dot line.

plot 70ft 84ft
  . setback 8ft 8ft 26ft 8ft
  boundary 6ft
    gate s 12ft at 50ft main sliding
  building "Home"
    . construction concrete
    columns 12in span 15ft
    floor "Ground" 54ft 18ft
      . cladding stone
      . wall all 9in 12ft
      space "Living" 24ft 18ft
        . kind living
        . open top
        open n 6ft
        finish marble
          wall e walnut 10ft at 4ft
            . height 9ft
        window n 10ft
          . sill 2ft frame black
        furniture
          wardrobe against s at 0ft
            . width 14ft
            . loft 2ft
      stair "Stair" 8ft 14ft
        . type u
      space
        . name "Bath"
        . kind bath
        . width 8ft
        finish tile
      space "Kitchen" fill fill
        . kind kitchen
