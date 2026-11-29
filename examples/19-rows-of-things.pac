# Lining things up
# Items along a wall in the order written, with gaps and repeats; clear sets the free space a thing wants.

plot 50ft 40ft
  . setback 5ft

  floor "Ground" 28ft 16ft
    space "Office" fill fill
      door s 3ft entrance
      furniture
        desk against n align start gap 1ft
        filecabinet against n align start gap 6in count 3
        bookshelf against w align center count 3
        chair against e align end gap 1ft count 4
        bench against s align end gap 2ft clear 1ft
        table 6seater center clear 0
