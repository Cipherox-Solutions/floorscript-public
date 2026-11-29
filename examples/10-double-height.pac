# Double height and open tops
# Rooms that rise into the floor above, ledges looking into them, a raised volume and a wash court open to the sky.

plot 60ft 44ft
  . setback 6ft

  building "Home"
    floor "Ground" 40ft 28ft
      space "Living" 18ft 16ft
        . double
        ledge 1ft
        ledge n 3ft rail metal
        window n 8ft
      space "Gallery" 12ft 16ft
        . double 1
        window n 6ft
      space "Wash court" fill 16ft
        . open top
        . top grill
      space "Dining" 18ft fill
        door s 3ft entrance
        . raise 3ft
      space "Conservatory" fill fill
        . top glass
        window s 8ft
    floor "First" 40ft 28ft
      space "Lounge" fill fill
