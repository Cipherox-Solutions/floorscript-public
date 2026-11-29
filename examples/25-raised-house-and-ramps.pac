# Raised houses and ramps
# A house on a plinth with a ramp to its door, a ramped gate, and the ground falling away outside the boundary.

plot 60ft 60ft
  . setback 20ft 8ft
  boundary 5ft
    gate s 12ft ramp 4ft
    apron n 3ft drop 9in

  building "Home"
    . level 2ft
    floor "Ground" 30ft 16ft
      space "Hall" fill fill
        door s 4ft entrance access ramp 16ft
        window n 6ft
