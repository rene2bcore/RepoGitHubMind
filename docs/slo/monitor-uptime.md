# Monitor de uptime

El monitor externo es a la vez **la medición del SLI de disponibilidad** y **su aviso urgente** ([`README.md`](README.md)).

## Qué servicio

Comprobado el 2026-12-01 en sus páginas de precios, y GitHub Actions el 2026-12-08 en su documentación de `schedule`:

| Servicio                      | Plan gratuito                                                                                                                                           | Encaja                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Cloudflare Health Checks      | No está en el plan Free: 0 comprobaciones ([fuente](https://developers.cloudflare.com/health-checks/))                                                  | No, sin pagar el plan Pro  |
| UptimeRobot                   | 50 monitores, cada 5 minutos, monitor por palabra clave, comprobación desde otra ubicación antes de avisar ([fuente](https://uptimerobot.com/pricing/)) | Sí, con una cuenta nueva   |
| Better Stack Uptime           | 10 monitores, avisos por email y Slack ([fuente](https://betterstack.com/pricing)). Intervalo y palabra clave del plan gratuito sin confirmar           | Alternativa                |
| **GitHub Actions programado** | Gratis en un repositorio público; `schedule` con un mínimo de 5 minutos, que GitHub puede retrasar; aviso por correo de un run en rojo                  | **Sí, sin cuentas nuevas** |

El 2026-12-01 se eligió UptimeRobot. El 2026-12-08 se cambia por **un workflow programado en este repositorio**, [`.github/workflows/monitor-produccion.yml`](../../.github/workflows/monitor-produccion.yml): no pide una cuenta ni un secreto más, vive versionado junto al código y comprueba lo mismo. Lo que se pierde, y se acepta: el intervalo baja de 5 a 15 minutos, GitHub puede retrasar una ejecución programada, y no hay una segunda ubicación que confirme el fallo antes de avisar.

## Configuración

| Campo                     | Valor                                                                                                                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sondeo                    | `curl -fsS --retry 2 --max-time 20 https://githubmind.2bcores.com/api/health/ready`                                                                                                          |
| Correcto                  | responde 2xx **y** el cuerpo contiene `"database":"ok"`. Cubre el 503 de la base caída, un 502 de Cloudflare con el túnel abajo, y cualquier otra respuesta                                  |
| Intervalo                 | 15 minutos (`*/15 * * * *`), más `workflow_dispatch` para lanzarlo a mano                                                                                                                    |
| Aviso                     | el run queda en rojo y GitHub manda un correo a quien cambió por última vez el `schedule` del fichero. Se comprueba en la configuración de notificaciones de GitHub de esa cuenta: «Actions» |
| Permisos                  | `permissions: {}` y ningún secreto: solo sale a la red                                                                                                                                       |
| Ventanas de mantenimiento | ninguna. Un despliegue que deja la web caída la deja caída para quien la usa, y cuenta                                                                                                       |

`/api/health/ready` es pública, no lleva sesión y responde `{"status":"ok","database":"ok"}` o un 503 sin detalle (ADR-0004). No expone nada que el monitor no necesite.

**Lo que puede apagarlo sin avisar:** en un repositorio público, GitHub desactiva los workflows programados tras 60 días sin actividad en el repositorio. Se reactiva en Actions > «Monitor de producción» > Enable workflow, y se revisa en la revisión semanal de [`README.md`](README.md).

## Lo que hace el aviso

Con 4 sondeos por hora, un solo sondeo malo ya supera el burn rate urgente. Al recibir el correo:

1. Abrir `https://githubmind.2bcores.com/api/health/ready` desde el navegador. Si responde, fue un corte de red entre GitHub y Cloudflare: relanzar el workflow a mano, anotarlo y seguir.
2. Si no responde, entrar en el VPS y seguir [`../runbooks.md`](../runbooks.md) §7. El orden es túnel, contenedores y base: `docker compose -f docker/docker-compose.prod.yml ps`.
3. Al cerrar, anotar en `docs/hallazgos.md` la causa si no es trivial.

## La medición del SLI

Cada run es un sondeo: verde, correcto; rojo, malo. El SLI de 30 días se lee de la historia de runs y se compara contra el 99,5 %:

```bash
gh run list --workflow monitor-produccion.yml --limit 3000 \
  --created ">=$(date -u -d '30 days ago' +%F)" --json conclusion \
  --jq 'group_by(.conclusion) | map({(.[0].conclusion): length}) | add'
```

Un run cancelado o que no llegó a correr no es un sondeo: no cuenta ni como bueno ni como malo.
