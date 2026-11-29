# Buildings, columns and beams
# Two buildings on one lot, each with its own construction, cladding and columns; named columns carry a beam.

plot 90ft 60ft
  . setback 6ft

  building "House"
    . at 6ft 10ft
    . construction concrete
    . cladding plaster white
    . plinth 2ft
    columns 12in span 16ft base "Ground" maxspan 18ft
    column "A" 0ft 0ft from building
    column "B" 30ft 0ft from building
    beam "A" "B"
    floor "Ground" 30ft 24ft
      space "Living" fill 14ft
        window n 8ft
        door w 3ft entrance
      space "Kitchen" fill fill
        door n 3ft
        window e 4ft

  building "Workshop"
    . at 54ft 10ft
    . construction steel
    . cladding metal grey
    columns 10in span 24ft
    floor "Ground" 28ft 32ft
      space "Workshop" fill fill
        door s 12ft style garage
        window w 6ft
