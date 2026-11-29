# A plot by its sides
# An irregular lot: side lengths clockwise from the top-left corner, then each corner's angle. The floor and the basement follow the outline.

plot
  . dimensions 44ft 56ft 44.68ft 48.24ft / 90deg 90deg 80deg 100deg
  . setback 6ft
  . ground gravel

  building "Home"
    columns 12in span 15ft
    basement "Store"
      . shape plot
      . wall 12in
      . inner 6in
      . height 9ft
      . cladding concrete
      space "Store A" fill 15ft
      space "Store B" 16ft 15ft
      space "Store C" fill 15ft
    floor "Ground"
      . shape plot
      space "Living" fill 15ft
        window n 8ft
        door w 4ft entrance
      space "Bed" 16ft 15ft
        window w 3ft at 2ft
        door n 3ft
      space "Kitchen" fill 15ft
        window e 4ft
        door n 3ft
