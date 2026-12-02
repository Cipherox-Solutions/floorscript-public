# Design rules
# rules picks the sets a plan is checked by; a subject is space kind KIND, space named "NAME", furniture kind KIND or fixture kind KIND; a rules "name" block writes its own, or overrides a built-in rule by writing it again. Each rule ends in error, warn, preferred, ok or off.

units ft
plot 50ft 40ft
  . setback 5ft

  floor "Ground" 36ft 26ft
    space "Living" 22ft 14ft
      door n 3ft at 2ft entrance
      window n 8ft at 11ft
      furniture
        sofa against w
        tv against e
    space "Kitchen" fill 14ft
      window e 5ft
      open w
      fixtures
        counter 8ft 2ft against n
        fridge against e
    space "Bed" 14ft fill
      door n 3ft
      window s 5ft
      furniture
        bed queen against w
        wardrobe 5ft against e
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

rules residential feng-shui

rules "residential"
  space kind bedroom
    - next-to bath off
  space kind office
    - open-in shared off

rules "this house"
  space kind living
    - not has sofa warn "A living room needs somewhere to sit"
  space named "Study"
    - has desk preferred
  on ground
    space kind kitchen
      - have fridge against wall preferred
