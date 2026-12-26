# Henschien Cup

Resultados en vivo para la copa: medal neto, long drive (hoyo 5) y best approach (hoyo 16).

## Publicar en Netlify
1. En Netlify: **Add new project > Import an existing project > GitHub** y elegí este repositorio.
2. No hay que cambiar nada: `netlify.toml` ya trae la configuración. Tocá **Deploy**.
3. Apenas esté publicada, abrila, tocá **Admin** y creá tu PIN. El primero que lo crea es el admin.

Los resultados se guardan en Netlify Database (Postgres). Netlify la crea sola en la primera publicación.
Si te olvidás del PIN, creá en Netlify la variable de entorno `ADMIN_PIN` con uno nuevo (6 a 10 números) y volvé a publicar.

## Accesos
| Quién | Cómo entra | Puede |
|---|---|---|
| Cualquiera con el link | Sin PIN | Ver todo |
| Marker | Botón Marker, su línea y el PIN de esa línea | Anotar solo en su línea |
| Admin | Botón Admin, PIN propio | Todo |

Los PIN iniciales de los markers (`MARKER_PINS`, en `netlify/lib/core.mjs`) son públicos: cambialos antes de la copa en **Admin > Cambiar los PIN y cerrar sesiones**. Los nuevos quedan en la base de datos y se cierran todas las sesiones abiertas.

## El día de la copa
1. **Admin > Agregar jugador**: nombre, handicap de juego y línea.
2. **Revisar la tarjeta de la cancha** contra la tarjeta oficial.
3. Mandá el link a todos. Los markers entran con su PIN, con señal, antes de salir.
4. **Comenzar la partida**. Al final, **Terminar la partida**.

Para ensayar antes: cargá scores de prueba y después usá **Borrar resultados y volver a preparar** (conserva los jugadores).

## Reglas
- Se juega solo Medal: gana el menor neto (golpes menos handicap) en los 18 hoyos.
- Tope de 10 golpes por hoyo: quien llega a 10 levanta la pelota, anota 10 y sigue en el próximo.
- Sin lie mejorado.
- Bola perdida: dropeo en el medio del fairway, a la altura de donde se cree que está, con 2 golpes de penalidad.
- Bola fuera de límites: dropeo en el medio del fairway, a la altura de donde salió, con 2 golpes de penalidad.
- Se anota siempre el gross.
- Long drive (hoyo 5) y best approach (hoyo 16) son premios individuales.
- Empates: mejor neto de la vuelta, de los últimos 6 y de los últimos 3 hoyos. Si siguen iguales, la app muestra el empate y se juega un hoyo de desempate.

Todo el cálculo está en `public/js/scoring.js`.

## Desarrollo
`npm install`, `npm run dev` (http://localhost:8888) y `npm test`.
