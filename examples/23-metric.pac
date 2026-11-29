# Metres
# The same language in metric: bare numbers and dimension labels are in metres.

units m
plot 15 12
  . setback 1.5

  floor "Ground" 10 8
    space "Living" 6 4.5
      window n 2.4
      door w 0.9 entrance
      furniture
        sofa against s
    space "Kitchen" fill 4.5
      window e 1.2
      open w
    space "Bed" fill fill
      door n 90cm
      window s 1500mm
      furniture
        bed queen against e
