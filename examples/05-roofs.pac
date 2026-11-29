# Roofs, dormers and gables
# A pitched roof with a dormer and a cross gable over the house, a lean-to over one wing and a roof terrace behind a rail.

plot 100ft 60ft
  . setback 8ft

  building "House"
    . at 8ft 14ft
    roof gable pitch 8/12 ridge e-w overhang 1ft6in material clay color terracotta
      dormer s 5ft at 4ft
      crossgable s 12ft at 18ft
    floor "Ground" 34ft 16ft
      space "Living" fill fill
        window s 8ft
        door n 4ft entrance

  building "Wing"
    . at 50ft 14ft
    floor "Ground" 16ft 16ft
      roof shed pitch 3/12 slope e material metal color charcoal
      space "Studio" fill fill
        window s 6ft
        door w 3ft entrance

  building "Pavilion"
    . at 72ft 14ft
    floor "Ground" 16ft 16ft
      roof flat parapet 1ft rail glass material concrete
      space "Gym" fill fill
        window s 6ft
        door w 3ft entrance
