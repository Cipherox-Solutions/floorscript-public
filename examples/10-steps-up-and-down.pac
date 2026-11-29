# Steps up and down
# A sunken lounge and a dining room on a platform: furniture stands on each floor and the walk follows it.

plot 50ft 36ft
  . setback 6ft

  floor "Ground" 36ft 15ft
    space "Lounge" 14ft fill
      . level -12in
      finish carpet
      open e
      furniture
        sofa against w style ushape
        coffeetable center
    space "Living" 12ft fill
      door s 3ft entrance
      window n 6ft
    space "Dining" fill fill
      . level 6in
      finish oak
      open w
      window e 5ft
      furniture
        table 4seater center
