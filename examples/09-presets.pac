# Presets
# Write a room's finishes and fittings once and reuse them; a room's own lines add to the preset.

preset "Bedroom"
  finish oak
    wall all paint color greige
    ceiling gypsum
  window n 5ft
  electrical
    light
    switch s at 1ft

plot 50ft 36ft
  . setback 5ft

  floor "Ground" 36ft 22ft
    space "Bed 1" 12ft 14ft
      . use "Bedroom"
      furniture
        bed queen against w
    space "Bed 2" 12ft 14ft
      . use "Bedroom"
      finish carpet
      furniture
        bed twin against w
    space "Bed 3" fill 14ft
      . use "Bedroom"
      furniture
        bunkbed against e
    space "Hall" fill fill
      door w 3ft entrance
