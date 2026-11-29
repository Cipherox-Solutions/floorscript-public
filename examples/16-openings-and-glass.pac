# Openings and glass walls
# Take a wall away, or part of it, or put a glass partition there instead.

plot 50ft 36ft
  . setback 5ft

  floor "Ground" 36ft 15ft
    space "Living" 20ft fill
      door s 3ft entrance
      open e 8ft at 2ft
      window w 6ft
    space "Kitchen" fill 8ft
      window e 4ft
      open
        . side s
        . width 4ft
      glass
        . side e
        . width 6ft
    space "Study" fill fill
      glass w
      glass n 8ft at 2ft
