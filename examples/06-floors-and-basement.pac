# Floors and basements
# Storeys below and above ground, with their own wall thickness, heights and cladding, and a void that leaves the floor open.

plot 50ft 50ft
  . setback 8ft

  building "Home"
    . construction masonry
    basement "Basement" 30ft 16ft
      . wall 12in
      . inner 6in
      . at 0ft 0ft
      . height 9ft
      . cladding stone grey
      space "Media room" 16ft fill
        furniture
          sofa against s
          tv against n
      space "Plant room" fill fill
        door w 3ft
    floor "Ground" 30ft 16ft
      . wall 9in
      . inner 4.5in
      . at 0ft 0ft
      . height 11ft
      . cladding brick
      space "Living" 16ft fill
        window w 6ft
        door s 3ft entrance
      space "Kitchen" fill fill
        window e 4ft
        open w 6ft
    floor "First" 30ft 16ft
      . at 0ft 0ft
      . height 10ft
      . cladding plaster cream
      void "Over living" 16ft fill
      space "Bed" fill fill
        window n 4ft
        door w 3ft
