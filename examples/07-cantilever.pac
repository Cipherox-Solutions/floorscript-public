# An upper floor that reaches out
# The first floor is longer than the ground floor and hangs on an engineered frame, leaving the ground under it free.

plot 70ft 50ft
  . setback 6ft
  driveway 18ft 20ft at 46ft 14ft
    car against s

  building "Home"
    . construction steel
    columns 10in span 20ft
    floor "Ground" 18ft 16ft
      . at 10ft 12ft
      space "Living" fill fill
        window w 8ft
        door s 3ft entrance
    floor "First" 28ft 16ft
      . at 10ft 12ft
      . cantilever
      . cladding wood
      space "Studio" 18ft fill
        window s 10ft
      space "Reading nook" fill fill
        door w 3ft
        window e 10ft
