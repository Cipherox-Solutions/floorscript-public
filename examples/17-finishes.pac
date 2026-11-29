# Finishes, walls and facades
# Floor materials and zones, painted and panelled walls, ceilings, half walls, and the outside face of a wall.

plot 60ft 44ft
  . setback 8ft

  floor "Ground" 38ft 28ft
    space "Living" 22ft 15ft
      finish oak
        flooring marble 8ft 6ft at 2ft 2ft
        flooring terrazzo 50% fill at 50% 0ft
        wall all paint color sage
        wall e walnut 10ft at 4ft height 8ft
        wall n wood 6ft at 2ft slats color charcoal
        ceiling cove height 9ft color ivory
        facade n stone 6ft at 1ft height 9ft
        facade w wood 10ft slats color "#8a6a4f"
      window n 6ft at 12ft
      door w 3ft entrance
    space "Bar" fill 15ft
      finish tile
      halfwall w 3ft6in 8ft at 2ft above glass
      halfwall s 3ft above grill
    space "Bed" 18ft 13ft
      finish carpet
      wall s
      halfwall e 4ft
    space "Terrace" fill fill
      finish deck
