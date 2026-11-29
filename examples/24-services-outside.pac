# Services outside
# Water and septic tanks, drain chambers, a borewell, a tank on a stand, a generator and an air conditioner's outdoor unit.

plot 60ft 50ft
  . setback 6ft

  floor "Ground" 30ft 16ft
    . at 6ft 6ft
    space "House" fill fill
      door s 3ft entrance

  driveway 14ft 20ft at 40ft 30ft
  watertank at 41ft 32ft
  septictank at 6ft 38ft
  manhole at 16ft 39ft
  gullytrap at 20ft 25ft
  borewell at 44ft 8ft
  standtank at 44ft 14ft
  generator at 24ft 38ft
  condenser at 6ft 25ft
