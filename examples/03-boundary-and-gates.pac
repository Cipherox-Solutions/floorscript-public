# Boundary wall and gates
# A wall around the plot, with gates, a stretch left open, a finish of its own on one side, lamps and a fence on top.

plot 60ft 60ft
  . setback 14ft 6ft
  . ground pavers
  boundary 6ft 9in
    . material brick
    . color terracotta
    wall s stone
    open n 12ft at 4ft
    lamp s every 10ft
    fence e 2ft color black
    gate s 12ft at 30ft main style sliding color charcoal
    gate s 4ft at 44ft
    gate w 3ft at 20ft back
    gate e 8ft at 20ft service style swing

  floor "Ground" 36ft 16ft
    space "Hall" fill fill
      door s 4ft entrance
      window n 8ft
