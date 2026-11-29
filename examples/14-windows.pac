# Windows
# Width, position, sill, height, frames, security grills, a canopy and a surround.

plot 60ft 40ft
  . setback 8ft

  floor "Ground" 40ft 15ft
    space "Gallery" fill fill
      door w 3ft entrance
      window n 4ft at 2ft frame white sill 3ft height 4ft
      window n 4ft at 10ft frame black grill bars
      window n 4ft at 18ft frame wood grill grid
      window n 4ft at 26ft frame aluminium grill none
      window s 8ft at 3ft frame bronze sill 1ft height 7ft
      window s 6ft at 16ft canopy 2ft surround concrete
      window
        . side e
        . width 6ft
        . at 4ft
