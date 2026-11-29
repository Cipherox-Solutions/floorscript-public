# Lights, sockets and air
# Wall things sit on a wall at an offset, inside or out; ceiling things go where you put them.

plot 50ft 40ft
  . setback 8ft

  floor "Ground" 26ft 15ft
    space "Room" fill fill
      door s 3ft entrance
      window n 6ft
      electrical
        light at 4ft 4ft
        light at 4ft 4ft from se
        ceilingfan center
        chandelier at 16ft 6ft
        outlet w at 2ft
        switch s at 1ft
        sconce s at 18ft outside
        acunit e at 4ft
        exhaust n at 1ft
