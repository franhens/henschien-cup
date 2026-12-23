# Henschien Cup

Resultados en vivo para la copa: medal neto, equipos por puntos, mejor gross, long drive (hoyo 5) y best approach (hoyo 16).

## Publicar en Netlify
1. En Netlify: **Add new project > Import an existing project > GitHub** y elegí este repositorio.
2. No hay que cambiar nada: `netlify.toml` ya trae la configuración. Tocá **Deploy**.
3. Apenas esté publicada, abrila y creá tu PIN. El primero que entra es el organizador.

Los resultados se guardan en Netlify Database (Postgres). Netlify la crea sola en la primera publicación.
Si te olvidás del PIN, creá en Netlify la variable de entorno `ADMIN_PIN` con uno nuevo (6 a 10 números) y volvé a publicar.

## Usuarios
| Usuario | Entra con | Puede |
|---|---|---|
| Organizador | PIN propio | Todo |
| Anotador | Link o clave de anotadores | Elegir su línea, cargar scores, long drive y best approach |
| Veedor | Link o clave de veedores | Ver todo, sin modificar |

## El día de la copa
1. **Organizar > Agregar jugador**: nombre, handicap de juego, línea y equipo.
2. **Revisar la tarjeta de la cancha** contra la tarjeta oficial.
3. En **Accesos**, mandá un link a los anotadores y otro a los veedores. Que lo abran con señal antes de salir.
4. **Comenzar la partida**. Al final, **Terminar la partida**.

Para ensayar antes: cargá scores de prueba y después usá **Borrar resultados y volver a preparar** (conserva los jugadores).

## Reglas
- Puntos netos por hoyo: águila 3, birdie 2, par 1, bogey 0, doble o más -1 (albatros 4).
- Máximo 12 golpes por hoyo; quien levanta anota 12.
- Un equipo con menos jugadores se lleva a su equivalente del equipo más grande. Después se suman los premios.
- Long drive y best approach: 2 puntos cada uno para el equipo.
- Quien gana la medal no gana también el mejor gross.
- Empates: últimos 9, 6, 3 y el hoyo 18.

Todo el cálculo está en `public/js/scoring.js`.

## Desarrollo
`npm install`, `npm run dev` (http://localhost:8888) y `npm test`.
