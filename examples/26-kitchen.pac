# Kitchen and cabinets
# A counter run with a stove and sink set into it, upper cabinets with the exhaust hidden in them, and fronts designed bay by bay.

plot 40ft 30ft
  . setback 5ft

  floor "Ground" 18ft 14ft
    space "Kitchen" fill fill
      door s 3ft at 12ft entrance
      fixtures
        counter against n fill style shaker color navy fronts door drawers doors drawers doors door
          sink at 2ft
          stove at 8ft
        uppercabinet fill against n style shaker color navy fronts glass doors vent doors open
        counter 8ft against w at 3ft style slatted fronts drawers drawers doors
        island 6ft at 6ft 7ft style flat fronts drawers microwave drawers
        pantry 3ft against e at 2ft fronts oven
        fridge french against e at 5.5ft
