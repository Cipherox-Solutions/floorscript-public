# Wardrobes
# A full wall of wardrobe cut around its door, top cupboards across it, and bays for hanging, mirrors, drawers, shoes and turning end shelves.

plot 40ft 30ft
  . setback 5ft

  floor "Ground" 18ft 14ft
    space "Bedroom" fill fill
      door w 3ft at 5ft
      window s 5ft
      furniture
        wardrobe fill against w loft 2ft fronts hanging doors drawers carousel
        bed queen against e
        wardrobe 8ft against n style sliding fronts doors mirror glass shoes
