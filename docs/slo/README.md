# SLI y SLO

Qué promete RepoGitHubMind a quien lo usa, cómo se mide y cuándo avisa. Dos promesas, las dos sobre lo que nota una persona: **la web responde** y **buscar es rápido**. Nada de CPU, memoria ni disco: esas son causas, y se miran cuando un síntoma salta.

El despliegue condiciona los números: un solo VPS, sin réplica, y despliegues que recrean los contenedores (`deploy/desplegar.sh`, RGM-14). Un 99,9 % mensual son 43 minutos de caída al mes, y un despliegue con migración y un reinicio del VPS ya los gastan. Los objetivos de abajo son los de partida: se recalibran con dos semanas de datos reales.

## SLI 1 · Disponibilidad

|                            |                                                                                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Qué mide**               | Sondeos correctos / sondeos totales                                                                                                                                                |
| **Sondeo correcto**        | `GET https://<dominio>/api/health/ready` responde 200 y el cuerpo contiene `"database":"ok"`                                                                                       |
| **Desde dónde**            | Desde fuera, por Cloudflare Tunnel: recorre el mismo camino que una persona (DNS, túnel, web, base). La configuración del monitor está en [`monitor-uptime.md`](monitor-uptime.md) |
| **SLO**                    | **99,5 %** en 30 días móviles                                                                                                                                                      |
| **Presupuesto de errores** | 0,5 %: **216 minutos** en 30 días. Con un sondeo cada 15 minutos, 14 de 2.880 sondeos                                                                                              |

`/api/health/ready` y no `/api/health`, porque una web que responde sin llegar a la base no sirve a nadie. El healthcheck del contenedor usa `/api/health` a propósito: una base lenta no debe reiniciar la web.

## SLI 2 · Latencia de la búsqueda

|                            |                                                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Qué mide**               | Búsquedas buenas / búsquedas válidas                                                                                                      |
| **Búsqueda válida**        | `GET /api/v1/search` que no responde 4xx. Un 422 o un 401 son errores de quien pregunta, no del sistema                                   |
| **Búsqueda buena**         | Responde 2xx en menos de **800 ms**, medido en el servidor. Un 5xx cuenta como mala                                                       |
| **Fuente**                 | La duración del span de servidor `GET /api/v1/search` que emite Next (`@rgm/shared/trazas`, S14). El nombre del span no lleva la consulta |
| **SLO**                    | **95 %** en 30 días móviles, es decir, p95 por debajo de 800 ms                                                                           |
| **Presupuesto de errores** | 5 % de las búsquedas válidas                                                                                                              |

Los 800 ms incluyen el embedding de la consulta en OpenRouter, que es una llamada de red, más PostgreSQL FTS, pgvector y la fusión RRF. Sin clave de IA la búsqueda es léxica y mucho más rápida, así que el SLI solo es representativo con la IA activa.

**Hoy no hay medición en producción.** El collector de OpenTelemetry va en el compose de desarrollo (perfil `observabilidad`) y entra en el de producción cuando RGM-14 esté en `main`. Hasta entonces el SLI está definido y medible en local, pero no medido.

## Alertas por burn rate

El burn rate es a qué velocidad se gasta el presupuesto: 1 lo agota justo en 30 días; 14,4 gasta el 2 % en una hora. Se avisa por síntoma y en dos ventanas a la vez, larga y corta, para no avisar de algo que ya pasó. Es la política de varias ventanas del _SRE Workbook_ de Google.

| Aviso                    | Condición                              | Presupuesto gastado | Para qué                   |
| ------------------------ | -------------------------------------- | ------------------- | -------------------------- |
| **Urgente** (email ya)   | burn rate ≥ 14,4 en 1 h **y** en 5 min | 2 % en 1 h          | Caída en curso             |
| **Ticket** (esta semana) | burn rate ≥ 6 en 6 h **y** en 30 min   | 5 % en 6 h          | Degradación sostenida      |
| **Revisión** (semanal)   | burn rate ≥ 1 en 3 días                | 10 % en 3 días      | Se acabará antes de tiempo |

### Disponibilidad, con lo que da el monitor gratuito

El monitor ([`monitor-uptime.md`](monitor-uptime.md)) no calcula burn rates: avisa cuando un sondeo falla. Con un sondeo cada 15 minutos y un SLO del 99,5 %:

- **Urgente.** 14,4 × 0,5 % = 7,2 % de sondeos malos en 1 h, y una hora tiene 4 sondeos. Un solo sondeo malo, el 25 %, ya supera ese umbral. El aviso de un run en rojo es, por tanto, el aviso urgente.
- **Ticket.** 6 × 0,5 % = 3 % en 6 h es menos de un sondeo de 24: el aviso urgente ya lo cubre.
- **Revisión.** Cada semana, la proporción de runs en verde de 7 y 30 días contra el 99,5 %, con el comando de [`monitor-uptime.md`](monitor-uptime.md), y que el workflow siga activo.

### Latencia, cuando haya trazas en producción

Con el collector en producción, su conector `spanmetrics` convierte los spans en métricas: un contador y un histograma de duración por nombre de span y código. Las condiciones de arriba pasan a ser expresiones sobre la proporción de búsquedas malas:

```text
malas(v)    = búsquedas 5xx en v + búsquedas 2xx de ≥ 800 ms en v
válidas(v)  = búsquedas en v − búsquedas 4xx en v
burn(v)     = (malas(v) / válidas(v)) / 0,05

urgente:  burn(1h)  ≥ 14,4  y  burn(5m)  ≥ 14,4
ticket:   burn(6h)  ≥ 6     y  burn(30m) ≥ 6
```

Hasta que existan, el aviso de latencia no existe, y se dice.

## Si se agota el presupuesto

- **Disponibilidad agotada** en la ventana de 30 días: no se despliega nada que no sea un arreglo de fiabilidad hasta que el uptime vuelva por encima del 99,5 %.
- **Latencia agotada**: la siguiente unidad de trabajo es la latencia de la búsqueda, con las trazas de las búsquedas lentas como punto de partida.

Las dos decisiones las toma el autor, y quedan escritas en `docs/hallazgos.md` con su fecha.
