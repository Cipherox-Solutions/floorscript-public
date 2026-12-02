# A first house
# The whole idea in one plan: a plot, a floor, rooms that place themselves, doors, windows and furniture.

units ft
plot 50ft 40ft
  . setback 5ft

  floor "Ground" 36ft 26ft
    space "Living" 22ft 14ft
      door n 3ft at 2ft entrance
      window n 8ft at 11ft
      furniture
        sofa against w
        coffeetable at 5ft 5.5ft rotate 90
    space "Kitchen" fill 14ft
      window e 5ft
      open w
      fixtures
        counter 8ft 2ft against n
        stove against e
    space "Bed" 14ft fill
      door n 3ft
      window s 5ft
      furniture
        bed queen against w
    space "Bath" 8ft fill
      finish tile
      door n 2ft6in
      window s 2ft
      fixtures
        toilet against s at 1ft
    space "Study" fill fill
      door n 3ft
      window s 4ft
      furniture
        desk against e
