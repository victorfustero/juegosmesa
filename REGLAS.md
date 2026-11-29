# TR3S — reglas tal y como están implementadas

TR3S es un juego de Eloi Pujadas editado por [Brain Picnic](https://brainpicnic.com/tr3s/).
De 1 a 8 jugadores, 15 minutos, a partir de 8 años. Esta implementación sigue las
reglas que publica la web oficial y rellena con criterio propio los huecos que la
web no concreta. Todo lo que es decisión nuestra está marcado como **[casa]**.

## Cómo se juega

1. Se reparten **9 letras al azar en una cuadrícula de 3 × 3**.
2. Todos los jugadores escriben a la vez, contra reloj, **6 palabras**: una por
   cada fila y una por cada columna.
3. Cada palabra debe **contener las 3 letras** de su fila o columna.
4. Cuando termina el tiempo (o cuando han terminado todos), se puntúa.

## Puntuación

| Situación | Puntos |
|---|---|
| La palabra lleva las 3 letras **desordenadas** | 1 |
| La palabra lleva las 3 letras **en el mismo orden** de la línea | 2 |
| Las lleva en orden **y otro jugador ha escrito la misma palabra** | 3 |
| La palabra no lleva las 3 letras, o el grupo la rechaza | 0 |

Además hay un **bono por terminar antes que el resto**.

## Decisiones propias

La web oficial no detalla estos puntos, así que aquí se han resuelto así:

- **[casa] "Contener las 3 letras" es como subsecuencia.** Las letras pueden ir
  separadas por otras. Para *L-O-E* vale `flores` (f-**l**-**o**-r-**e**-s).
- **[casa] "Respetar el orden" es el orden de la línea**, de izquierda a derecha
  en las filas y de arriba abajo en las columnas. `cuerpo` lleva *O-R-P* pero no
  en ese orden: 1 punto. `oropel` sí: 2 puntos.
- **[casa] Las letras repetidas cuentan.** Si una línea es *N-T-N*, la palabra
  necesita dos enes.
- **[casa] La coincidencia se compara línea a línea.** Dos jugadores puntúan 3 si
  escriben la misma palabra *para la misma fila o columna*.
- **[casa] Se ignoran mayúsculas y tildes.** `canción` y `cancion` son la misma
  palabra. La `ñ` sí se distingue de la `n`.
- **[casa] Bono por terminar: +3, +2 y +1** para el primero, el segundo y el
  tercero en pulsar *Ya he terminado*, y **solo si sus 6 palabras son válidas**.
  Quien pulsa con una palabra inválida se queda sin bono.
- **[casa] Mínimo 3 letras por palabra.**
- **[casa] Los 3 niveles de dificultad** de la caja no están descritos en la web.
  Aquí regulan cuántas vocales y cuántas letras raras (`f g h j ñ v y z`) salen
  en la cuadrícula:

  | Nivel | Vocales | Letras raras |
  |---|---|---|
  | Fácil | 4 o 5 | ninguna |
  | Normal | 3 o 4 | como mucho 1 |
  | Difícil | 2 o 3 | sin límite |

- **[casa] La bolsa de letras** son 58 fichas, como la caja física, pero la
  distribución exacta no es pública: se usa una proporcional al Scrabble español
  (ver `server/games/tr3s/letras.js`).
- **[casa] El tótem y las 6 fichas de número** de la caja física no se usan.

## Validación de palabras

1. Lo primero es automático y no se discute: **¿lleva las 3 letras?** Si no, 0
   puntos y no se vota.
2. Si las lleva, se busca en el **diccionario español** (`server/data/palabras.txt`).
   Si está, vale.
3. Si no está, o no hay diccionario cargado, la palabra pasa a **votación del
   grupo**. No puedes votar las tuyas. Gana la mayoría simple de los que votan;
   en empate, la palabra vale.
4. Una palabra que han escrito **todos** no la vota nadie: se da por buena.

Para activar el diccionario:

```
npm run diccionario
```

Sin él el juego funciona igual, pero se vota casi todo y las rondas se alargan.

## Las 6 palabras van numeradas

Para poder cantarlas en voz alta sin liarse, cada combinación lleva su número:

| Nº | Línea |
|---|---|
| 1, 2, 3 | las tres **filas**, de arriba abajo |
| 4, 5, 6 | las tres **columnas**, de izquierda a derecha |

El número aparece en el campo donde escribes, en la lista de la votación y en
el detalle de resultados.

## Controles del anfitrión

Durante la partida, solo el anfitrión ve dos botones:

- **Pausa** — congela el reloj y bloquea los campos de todos. Nadie puede
  escribir ni votar hasta que pulse **Reanudar**, y el tiempo que ha estado
  parado se devuelve a la ronda.
- **Terminar partida** — corta aquí. Hay que pulsarlo dos veces para
  confirmar. Sale la clasificación con lo puntuado hasta ese momento; la ronda
  que estuviera a medias no cuenta. Desde ahí se puede pedir revancha o volver
  al lobby.

## Fin de la partida

Se juegan las rondas configuradas (1 a 10). Al terminar la última sale la
clasificación final y el anfitrión puede pedir revancha o volver al lobby.
