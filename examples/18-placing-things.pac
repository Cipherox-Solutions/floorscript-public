# Placing furniture
# Against a wall or into a corner, at a point measured from any corner, centred, turned, resized, coloured and styled.

plot 50ft 40ft
  . setback 5ft

  floor "Ground" 22ft 16ft
    space "Living room" fill fill
      door s 3ft entrance
      window n 6ft
      furniture
        sofa 3seater against w color teal style chesterfield
        armchair against ne
        bookshelf against es
        coffeetable at 5ft 6ft rotate 90
        rug center size 8ft 5ft color cream style bordered
        sidetable at 2ft 1.5ft from se
        sideboard
          . width 7ft
          . depth 1ft6in
          . against s at 12ft
        piano upright against e at 6ft 1ft
        plant at 1ft 1ft from sw style palm
