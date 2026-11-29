# Mente Vacuna — reglas tal y como están implementadas

Adaptación de **Herd Mentality**, a partir de la versión española
[Mentalidad Vacuna](https://trivialidades.infinityfreeapp.com/mentevacuna/).
De 3 a 12 jugadores. Las preguntas son las de esa web, usadas con permiso de su
autor. Lo que es decisión nuestra va marcado como **[casa]**.

## Cómo se juega

1. Sale una **pregunta** en el móvil de todos: *«Nombra algo que puedas
   encontrar en una cueva»*.
2. Todos escriben su respuesta a la vez, contra reloj. Nadie ve la de los demás
   hasta que se revelan.
3. Se agrupan las respuestas iguales y se puntúa.
4. El primero en llegar a la meta de puntos gana... si no lleva la vaca rosa.

## Puntuación

- **1 punto** para cada jugador cuya respuesta esté en el **grupo mayoritario**.
- Si **no hay mayoría clara** (dos o más grupos empatados en cabeza), esa ronda
  **no puntúa nadie**.
- Quien no responde a tiempo no entra en ningún grupo y no puntúa.

## La vaca rosa

Si **uno solo** se sale del rebaño —es decir, todos los demás han dicho lo
mismo y él no—, se lleva la **vaca rosa**.

Mientras la tengas encima **no puedes ganar la partida**, aunque llegues a la
meta. Tu única salida es que otro sea el único en responder distinto y cargue
con ella.

## Fin de la partida

Gana el primero en llegar a la meta (5, 8, 10 o 15 puntos, lo elige el
anfitrión) **sin** la vaca rosa.

- **[casa]** Si llegan dos o más a la vez con los mismos puntos, no gana nadie
  todavía: se sigue jugando hasta que uno se despegue. La pantalla lo avisa.
- **[casa]** Quien lleva la vaca no cuenta para ganar, pero sí sigue sumando
  puntos: cuando se la pase a otro, se le cuentan todos.

## Decisiones propias

Lo que el juego original resuelve hablando en la mesa y aquí hay que concretar:

- **[casa] Las respuestas se agrupan solas cuando se escriben igual**, sin
  distinguir mayúsculas, tildes, signos ni el artículo de delante. *«El
  Madrid»*, *«madrid»* y *«Madrid.»* caen en el mismo grupo.
- **[casa] El anfitrión une a mano el resto.** En la pantalla de repaso toca
  una respuesta y luego otra para juntarlas; el grupo ve la unión al momento.
  *Deshacer las uniones* vuelve a la agrupación automática. Nadie puede separar
  a medias: o se deshace todo o nada.
- **[casa] Se ve quién ha escrito cada cosa**, y si su texto literal no era
  igual que la etiqueta del grupo, se muestra entre comillas.
- **[casa] Se puede cambiar la respuesta** mientras no se acabe el tiempo,
  incluso después de enviarla, con el botón *Cambiar mi respuesta*.
- **[casa] El tiempo** lo elige el anfitrión: 20, 30, 45, 60 o 90 segundos. La
  ronda se cierra sola al agotarse o en cuanto han enviado todos.
- **[casa] El repaso de respuestas no tiene reloj.** Es el momento de discutir,
  y mejor sin prisa; el anfitrión cierra cuando el grupo esté conforme.
- **[casa] Las preguntas no se repiten** hasta que se agota la baraja de 433.

## Controles del anfitrión

Los mismos que en TR3S: **Pausa**, que congela el reloj y bloquea las
respuestas, y **Terminar partida**, a dos toques, que corta y enseña la
clasificación.

## Las preguntas

Están en `server/games/mentevacuna/preguntas.json`, una por línea de la lista.
Puedes añadir las vuestras al final o quitar las que no os gusten; el servidor
las lee al arrancar.
