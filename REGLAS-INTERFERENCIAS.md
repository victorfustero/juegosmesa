# Interferencias

El teléfono escacharrado con dibujos, en la línea de
[Drawphone](https://drawphone.tannerkrewson.com/), Gartic Phone o Telestrations.
De 3 a 10 jugadores. No se gana: se juega para ver cómo se deforma un dibujo
hasta quedar irreconocible.

## Cómo se juega

1. **Cada cadena arranca con algo que dibujar**, y lo reparte el juego. El
   anfitrión elige de qué manera:
   - **Palabra** (lo normal): una cosa de una pieza, fácil de dibujar pero con
     algo que contar — *«Un pulpo»*, *«Un faro»*, *«Una momia»*. Nada de casa,
     árbol o pelota.
   - **Frase**: el modo difícil, escenas enteras al estilo de Gartic Phone —
     *«Un pingüino atracando un banco»*, *«Una tostadora que escupe fuego»*.
     Dan mucho juego, pero hay que saber dibujar un rato.
   - **La pone cada uno**: nadie reparte nada y cada cual abre su cadena con lo
     que se le ocurra.
2. **Todos dibujan.** A cada uno le llega lo de otro y tiene que dibujarlo. No
   puede escribir nada.
3. **Todos adivinan.** A cada uno le llega un dibujo y escribe qué cree que es.
4. Se alterna dibujar y adivinar hasta que cada cadena ha pasado por todos.
5. Al final se enseñan las cadenas enteras, una a una, paso a paso.

Todos juegan **a la vez**, cada uno en una cadena distinta, así que no hay que
esperar el turno de nadie.

## El reparto de cadenas

Hay tantas cadenas como jugadores y tantos pasos como jugadores. En el paso
*k*, el jugador que ocupa la posición *i* se encarga de la cadena *i − k*. De
ahí salen dos propiedades que se cumplen siempre:

- Nadie trabaja dos veces en la misma cadena.
- Nadie recibe su propio texto ni su propio dibujo.

Con 3 jugadores, por ejemplo: la primera cadena la dibuja Bea y la adivina
Caro. Si los arranques los ponéis vosotros, la cadena de Ana la empieza Ana.

## Decisiones propias

El juego de mesa deja cosas al aire que aquí hay que concretar. Todo esto es
**[casa]**:

- **[casa] Lo que reparte el juego es nuestro**: 268 palabras y 226 frases.
  Buscamos listas en castellano para juegos de dibujar con licencia clara y no
  hay ninguna, así que están escritas aquí. Las frases van en la línea de las
  de Gartic Phone —una acción rara, un objeto fuera de sitio—, pero ninguna
  está copiada. Cuando reparte el juego, el primer eslabón ya viene hecho, así
  que cada uno dibuja o adivina un paso menos.
- **Los pasos son tantos como jugadores.** Con 4 jugadores, 4 pasos. No se
  configura: así cada cadena pasa por todo el mundo exactamente una vez.
- **El tiempo**: el anfitrión elige 60, 90, 120 o 180 segundos para dibujar.
  Los pasos de escribir se llevan la mitad, con un mínimo de 30 segundos,
  porque escribir lo que ves cuesta mucho menos que dibujarlo.
- **El paso se cierra solo** al agotarse el tiempo o en cuanto han pulsado
  *Listo* todos los que están conectados.
- **No se puede pasar en blanco**: hace falta escribir algo o pintar algo,
  aunque sea un garabato. Si se agota el tiempo sin nada, en la cadena aparece
  *(no escribió nada)* o *(no dibujó nada)*.
- **Se puede rectificar** mientras no se acabe el tiempo, con *Quiero
  cambiarlo*.
- **Quien entra a mitad de partida mira**, no se le reparte cadena. Entra en
  la siguiente.
- **El anfitrión pasa la presentación**, hacia delante y hacia atrás, para que
  dé tiempo a reírse. Al terminar, cualquiera puede volver a ver una cadena
  tocándola en la lista.
- **No hay puntos ni ganador**, igual que en el juego original.

## Los dibujos

No se guardan como imagen sino como **lista de trazos** con las coordenadas
entre 0 y 1: el color, el grosor y los puntos por donde ha pasado el dedo.

- Pesan unos pocos kilobytes en vez de cientos, que es lo que importa cuando
  ocho móviles mandan dibujos por una conexión doméstica.
- Se ven nítidos en cualquier pantalla, porque se redibujan al tamaño que haga
  falta.
- Deshacer es quitar el último trazo de la lista.

El lienzo tiene 12 colores, 4 grosores, deshacer y borrar todo. El blanco de la
paleta hace de goma, porque el fondo es blanco. Mientras dibujas se va
guardando solo cada segundo y medio, así que si se corta la conexión o se acaba
el tiempo no se pierde el trabajo.
