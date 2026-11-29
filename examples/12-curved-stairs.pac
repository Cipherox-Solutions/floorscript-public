# Curved stairs
# A straight stair whose ends turn on wedge steps, at the bottom, the top or both, with two to four winders.

plot 50ft 36ft
  . setback 5ft

  floor "Ground" 28ft 16ft
    stair "Curved start" 4ft 16ft
      . curve start
      . winders 3
      . hand right
    stair "Curved end" 4ft 16ft
      . curve end
      . winders 2
    stair "Both ends" 4ft 16ft
      . curve both
      . winders 4
      . hand left
