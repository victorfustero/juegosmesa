# Juegos de mesa

Plataforma para jugar a juegos de mesa cortos desde el móvil. Uno crea una
**sala**, pasa el código de 4 caracteres y el resto se une. Todo pasa en el
navegador: no hay que instalar nada.

Las reglas de cada juego se leen también desde la propia web, tocando *Reglas*
en el lobby o el nombre del juego en la portada: son estos mismos ficheros.

Los juegos van en dos estantes: los **rápidos**, de echar unas risas en diez
minutos, y los de **cartas**, que piden mesa y cabeza.

Rápidos:

- **TR3S** · 1-8 jugadores — [reglas](REGLAS-TR3S.md)
- **Mente Vacuna** · 3-12 jugadores — [reglas](REGLAS-MENTEVACUNA.md)
- **Interferencias** · 3-10 jugadores — [reglas](REGLAS-INTERFERENCIAS.md)
- **Unánimo** · 3-8 jugadores — [reglas](REGLAS-UNANIMO.md)
- **Fake Artist NY** · 4-10 jugadores — [reglas](REGLAS-FARSANTE.md)
- **Just One** · 3-8 jugadores — [reglas](REGLAS-JUSTONE.md)
- **Chao Pescao** · 4-10 jugadores — [reglas](REGLAS-PESCAO.md)
- **Numerama** · 1-12 jugadores — [reglas](REGLAS-NUMERAMA.md)
- **Picto Rush** · 3-8 jugadores — [reglas](REGLAS-PICTORUSH.md)

Con cartas:

- **Sherlock 13** · 3-4 jugadores — [reglas](REGLAS-SHERLOCK.md)
- **Twins** · 3-8 jugadores — [reglas](REGLAS-TWINS.md)

## Arrancar

```
npm install
npm run diccionario   # opcional pero recomendado, ver abajo
npm start
```

Y abrir `http://localhost:3000`. Para desarrollar, `npm run dev` reinicia el
servidor al guardar.

### Jugar desde los móviles de casa

Los móviles tienen que llegar al ordenador que hace de servidor. En la misma
wifi, basta con mirar la IP local del ordenador y entrar desde el móvil a
`http://ESA-IP:3000`:

```powershell
ipconfig | Select-String IPv4
```

Si Windows pregunta por el cortafuegos, hay que permitir Node en redes privadas.

### Probar tú solo

Quien eres se guarda en el navegador, así que dos pestañas del mismo sitio son
el mismo jugador. Para hacer de varios y ver todas las pantallas sin reunir a
nadie, añade `?yo=` a la dirección con lo que quieras detrás:

```
http://localhost:3000/?yo=1
http://localhost:3000/?yo=2
http://localhost:3000/?yo=3
```

Cada pestaña es un jugador distinto, con su nombre y sus puntos, y lo dice en
el título de la pestaña y debajo del logo. Aguanta recargas. Vale igual en el
móvil o en la versión publicada.

### Bots

Si faltan manos, el anfitrión puede **sentar bots** en el lobby: un botón
debajo de la lista de jugadores, uno por cada toque, y se quitan igual. Solo
antes de empezar; una vez repartido, la mesa es la que es.

Un bot **juega legal pero no piensa**: el juego le dice qué jugadas valen en
cada momento y elige una al azar. Cuando hay que escribir algo, escribe una
palabra cualquiera de su vocabulario (sesenta palabras corrientes); cuando hay
que dibujar, hace un garabato de dos rayas. No mira lo que han hecho los
demás ni intenta ganar: están para completar una mesa corta y para probar
pantallas sin reunir a nadie.

Mueve uno cada medio segundo o segundo y medio, para que se note que hay
alguien al otro lado y no salten todos a la vez. Nunca son anfitrión, no
cuentan para dar la sala por viva (una sala con solo bots se cierra sola) y
hay cosas que no pueden hacer: en Picto Rush no leen, porque el lector tiene
que oír las respuestas y decir si valen.

Cómo piensa cada uno está en su juego, en la función `bot()`; lo que tienen
en común (nombres, palabras, garabatos) en `server/lib/bots.js`.

### Diccionario

`npm run diccionario` descarga una lista de palabras en castellano y la deja en
`server/data/palabras.txt`. Con ella, las palabras se validan solas y solo se
vota lo que no aparece. Sin ella el juego funciona igual, pero se vota todo.

El fichero no está en git. Puedes sustituirlo por cualquier lista tuya: una
palabra por línea, en UTF-8.

## Cómo está montado

```
server/
  index.js              servidor web + websockets (socket.io)
  salas.js              salas, jugadores, anfitrión, reconexión, temporizadores
  lib/
    texto.js            normalización y comprobación de letras
    trazos.js           recorte de los dibujos que llegan del móvil
    diccionario.js      carga y consulta del diccionario
    ids.js              códigos de sala e identificadores
  games/
    registro.js         catálogo de juegos
    tr3s/               el juego TR3S (reglas + bolsa de letras)
    mentevacuna/        Mente Vacuna (reglas + banco de preguntas)
    interferencias/     Interferencias (reglas + palabras y frases de arranque)
    unanimo/            Unánimo (reglas + lista de temas)
    farsante/           Fake Artist NY (reglas + categorias y palabras)
    justone/            Just One (reglas + lista de palabras)
    pescao/             Chao Pescao (reglas + banco de preguntas)
    numerama/           Numerama (bolsa de fichas y tabla de puntos)
    pictorush/          Picto Rush (reglas + lista de palabras para garabatear)
    sherlock/           Sherlock 13 (los 13 personajes y sus simbolos)
    twins/              Twins (lista de dibujos para emparejar)
  data/palabras.txt     diccionario (no versionado)
public/
  index.html            las tres pantallas: inicio, lobby y juego
  css/estilos.css
  js/app.js             identidad, salas, lobby
  js/ui.js              piezas de interfaz comunes a todos los juegos
  js/lienzo.js          lienzo de dibujo a dedo, por trazos
  js/markdown.js        pinta las reglas de cada juego en la pantalla
  js/juegos/tr3s.js     pantallas de TR3S
  js/juegos/mentevacuna.js      pantallas de Mente Vacuna
  js/juegos/interferencias.js   pantallas de Interferencias
  js/juegos/unanimo.js          pantallas de Unánimo
  js/juegos/farsante.js         pantallas de Fake Artist NY
  js/juegos/justone.js          pantallas de Just One
  js/juegos/pescao.js           pantallas de Chao Pescao
  js/juegos/numerama.js         pantallas de Numerama
  js/juegos/pictorush.js        pantallas de Picto Rush
  js/juegos/sherlock.js         pantallas de Sherlock 13
  js/juegos/twins.js            pantallas de Twins
REGLAS-*.md             las reglas de cada juego, en markdown
scripts/
  descargar-diccionario.mjs
```

El servidor manda: el estado de la partida vive solo en el servidor y los
móviles reciben una foto de lo que les toca ver. Así nadie ve las palabras de
los demás antes de tiempo ni puede tocar su puntuación desde el navegador.

Las salas están en memoria. Si reinicias el servidor se pierden, lo cual para
partidas de 15 minutos no es problema. Si se cae la conexión o alguien recarga
la página, vuelve a entrar solo en la misma sala y con sus palabras intactas
(hay 2 minutos de margen antes de darle por ido). El anfitrión puede **pausar**
la partida o **terminarla** en cualquier momento.

Cualquiera puede **abandonar la sala** cuando quiera, con el botón *Salir* que
sale abajo a la izquierda mientras se juega y al pie del lobby. Antes de irse
se le dice cómo queda la cosa: si los demás pueden seguir, si les corta la
partida porque ya no llegan al mínimo de jugadores, o —si la partida ha
terminado— que quedándose puede jugar otra con los mismos. A los que se quedan
les llega un recado con quién se ha ido. Si el que se va hacía falta para que
la partida siguiera, la sala vuelve al lobby; si no, el juego sigue sin él: el
módulo se entera por `alSalirJugador` y cierra la fase con los que quedan en
vez de esperar a alguien que ya no está.

## Añadir un juego

Cada juego es un módulo con una interfaz fija. El esqueleto está documentado en
`server/games/registro.js`; lo corto:

1. Crea `server/games/tujuego/index.js` y exporta por defecto un objeto con
   `id`, `nombre`, `descripcion`, `minJugadores`, `maxJugadores`,
   `configPorDefecto`, `opcionesConfig` y las funciones `crear`, `accion`,
   `tick`, `vencimiento`, `estadoPublico` y `puntuaciones`.
2. Añádelo a la lista `JUEGOS` de `server/games/registro.js` y quítalo de
   `PROXIMAMENTE`.
3. Crea `public/js/juegos/tujuego.js` con `pintar`, `tic` y `reiniciar`, y
   regístralo en `RENDERIZADORES` dentro de `public/js/app.js`. Las tarjetas,
   los botones, la cabecera con el cronómetro y la lista de jugadores salen de
   `public/js/ui.js`.

El lobby, las salas, la reconexión, el marcador y los ajustes ya te los da la
plataforma: el módulo solo se ocupa de su juego.

Escribe sus reglas en un `REGLAS-TUJUEGO.md` en la raíz y decláralo en el
módulo con `reglas: 'REGLAS-TUJUEGO.md'`. El servidor lo sirve en
`/api/reglas/tujuego` y la web lo enseña tal cual, así que las reglas se
escriben una vez y valen para GitHub y para el móvil.

Si quieres que los bots sepan jugarlo, añade un `bot(estado, jugadorId, api)`
que devuelva una jugada legal (o varias en un array, o `null` si no le toca
mover). Sin esa función los bots se sientan igual, pero se quedan mirando.

Si tu juego manda cambios muy a menudo que solo afectan a quien los hace (ir
guardando un dibujo, por ejemplo), ponlos en `accionesCalladas` para que el
servidor no reenvíe el estado a toda la sala por cada uno.

## Publicarlo en internet

El proyecto trae un [`render.yaml`](render.yaml) listo para [Render](https://render.com),
que tiene plan gratuito, no pide tarjeta y aguanta websockets.

1. Sube el proyecto a un repositorio de GitHub.
2. En Render: **New → Blueprint**, conecta el repositorio y acepta lo que
   propone `render.yaml`. No hay nada que configurar a mano.
3. Queda publicado en `https://EL-NOMBRE.onrender.com`. El nombre sale del
   campo `name` del `render.yaml` y tiene que ser único en toda la plataforma,
   así que cámbialo si te lo rechaza.

A partir de ahí, cada push a la rama principal vuelve a desplegar solo.

**La pega del plan gratuito:** el servicio se duerme tras 15 minutos sin
tráfico y tarda cerca de un minuto en despertar. Quien monte la sala que abra
el enlace un minuto antes de convocar al resto. Mientras jugáis no se duerme,
porque los mensajes de websocket cuentan como tráfico. Al dormirse se pierden
las salas abiertas, igual que al reiniciar.

Si queréis que no se duerma nunca, el plan Starter de Render son unos 7 $/mes,
y una máquina pequeña en Fly.io o un VPS en Hetzner salen por entre 2 y 5 € al
mes.

El diccionario se descarga en cada despliegue (está en el `buildCommand`), así
que no hace falta subir los 6,7 MB al repositorio. Si la descarga falla, el
despliegue continúa y el juego arranca votando todas las palabras; lo verás en
los logs de Render.

Vale cualquier otro sitio que ejecute Node con conexiones largas: solo necesita
`npm start` y la variable `PORT`. Lo que **no** sirve es un alojamiento PHP
tipo InfinityFree, ni Vercel o Netlify, porque no mantienen la conexión abierta
ni guardan estado en memoria.
