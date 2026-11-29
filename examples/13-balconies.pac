# Balconies and porches
# A balcony hanging off the floor, a covered porch on columns inside it, and the posts that carry them.

plot 60ft 50ft
  . setback 10ft

  building "Home"
    floor "Ground" 34ft 24ft
      balcony "Verandah" 22ft 8ft at 0ft 0ft from sw
        . covered
        . posts classical
      space "Living" fill fill
        window n 8ft
        door s 3ft entrance
    floor "First" 34ft 24ft
      space "Study" fill 16ft
        window n 6ft
      space "Lounge" fill fill
        door s 4ft style sliding
        door e 3ft
      balcony "Front balcony" 14ft 5ft outside s 4ft
        . covered
        . posts round
      balcony "Side balcony" 4ft 10ft outside e 13ft
        . posts square
