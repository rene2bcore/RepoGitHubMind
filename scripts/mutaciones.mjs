/**
 * R-14: una comprobación cuenta cuando se la ha visto fallar.
 *
 * Hasta que existió este script, en el proyecto de origen se hacía a mano:
 * mutar, mirar el rojo, revertir, y escribir en un hallazgo que se había
 * hecho. Siete revisiones adversariales encontraron comprobaciones en verde
 * sobre mutaciones reales, y el mismo día que se escribió este fichero una
 * mutación a mano **no llegó a aplicarse** por el escapado del shell y dio un
 * verde que no probaba nada.
 *
 * Cada entrada del catálogo es un defecto que ya existió, reintroducido tal
 * cual, y las comprobaciones que dicen cubrirlo. Para cada una:
 *
 * 1. Las comprobaciones tienen que estar en **verde sin mutar**. Un rojo que ya
 *    estaba no demuestra nada.
 * 2. El texto a mutar tiene que aparecer **exactamente una vez**. Si el código
 *    cambió y ya no aparece, el catálogo está desfasado y eso es un fallo: una
 *    mutación que no se aplica es un verde falso.
 * 3. Con la mutación puesta, **todas** tienen que salir distinto de cero **y
 *    nombrar lo que se espera**: rojo por el motivo correcto, no por otro.
 * 4. El fichero vuelve a su contenido exacto, también si se interrumpe.
 *
 * Fuera del catálogo a propósito: cualquier mutación que, puesta, haga daño
 * real a quien la ejecuta (por ejemplo, apuntar la suite a la base de
 * desarrollo). Esas las vigila solo el verificador, que no ejecuta la suite.
 *
 * Uso: node scripts/mutaciones.mjs [id ...]     # todas, o las nombradas
 *      node scripts/mutaciones.mjs --listar
 */
import { spawnSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')

// ---------------------------------------------------------------------------
// Comprobaciones: cómo se ejecuta cada una y cómo marca **una línea de fallo**.
//
// No basta con que la salida contenga el motivo: el verificador imprime el
// nombre de todas sus comprobaciones, también las que pasan, así que un rojo
// de otra cualquiera habría dado por buena la entrada. El motivo tiene que
// estar en una línea que diga que eso falló.
//
// `args` se ejecuta con `process.execPath` (node) para no depender del PATH
// ni del shell. Para un runner que no sea node, usa `programa`.
// ---------------------------------------------------------------------------

// pnpm es un `.cmd` en Windows, y Node se niega a lanzar un `.cmd` sin shell
// desde la corrección de seguridad de 2024. Las comprobaciones que pasan por
// pnpm declaran `programa` y el motor lo lanza con shell solo en Windows.
const PNPM = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'

/**
 * Las pruebas de Vitest filtradas por fichero, sobre el workspace entero.
 * Vitest marca la prueba fallida con `×` o con `FAIL` al principio de línea.
 */
const pruebas = (filtro) => ({
  nombre: `vitest: ${filtro}`,
  cwd: '.',
  programa: PNPM,
  args: ['vitest', 'run', filtro],
  fallo: /^\s*(×|FAIL\s)/,
})
const VERIFICADOR = {
  nombre: 'verificar-docs',
  cwd: '.',
  args: ['scripts/verificar-docs.mjs'],
  fallo: /^FALLA\b/,
}
const CONTRATO = {
  nombre: 'openapi:check',
  cwd: '.',
  programa: PNPM,
  args: ['openapi:check'],
  fallo: /(falta|sobra) en el fichero|valor distinto/,
}
const PLAYWRIGHT = {
  nombre: 'playwright',
  cwd: '.',
  programa: PNPM,
  args: ['test:e2e'],
  // La cabecera del detalle, `1) [escritorio] › …`, es igual en Windows y
  // Linux y solo sale cuando algo falla.
  fallo: /^\s*\d+\) \[(escritorio|movil)\]/,
}
const FORMATO = {
  nombre: 'format:check',
  cwd: '.',
  programa: PNPM,
  args: ['format:check'],
  fallo: /^\[warn\]\s/,
}
const HOOK = {
  nombre: 'probar-hook-rama',
  cwd: '.',
  args: ['scripts/probar-hook-rama.mjs'],
  fallo: /^FALLA\b/,
}
const MENSAJE = {
  nombre: 'probar-hook-mensaje',
  cwd: '.',
  args: ['scripts/probar-hook-mensaje.mjs'],
  fallo: /^FALLA\b/,
}
const AUDITORIA = {
  nombre: 'probar-auditoria',
  cwd: '.',
  args: ['scripts/probar-auditoria.mjs'],
  fallo: /^FALLA\b/,
}
const FIX = {
  nombre: 'probar-fix-con-prueba',
  cwd: '.',
  args: ['scripts/probar-fix-con-prueba.mjs'],
  fallo: /^FALLA\b/,
}
// Pregunta a la API de GitHub: necesita red, y en CI usa GITHUB_TOKEN.
const UPSTREAM = {
  nombre: 'probar-upstream',
  cwd: '.',
  args: ['scripts/probar-upstream.mjs'],
  fallo: /^FALLA\b/,
}
// Las dos de la cadena de suministro necesitan Docker: corren Trivy y gitleaks
// como contenedores.
const ESCANEO = {
  nombre: 'probar-escaneo',
  cwd: '.',
  programa: 'bash',
  args: ['scripts/probar-escaneo.sh'],
  fallo: /^FALLA\b/,
}
const SECRETOS = {
  nombre: 'probar-secretos',
  cwd: '.',
  programa: 'bash',
  args: ['scripts/probar-secretos.sh'],
  fallo: /^FALLA\b/,
}
// ---------------------------------------------------------------------------
// El catálogo.
//
// Una entrada por cada defecto real que se haya arreglado, con el id de su
// hallazgo o ADR. Las cuatro primeras mutan ficheros del propio harness y
// muerden desde el primer push, sin código. Las de producto llegan con cada
// historia: el flujo principal, el aislamiento de la base, la fuga de datos
// personales entre cuentas. Los ejemplos comentados enseñan la forma.
// ---------------------------------------------------------------------------

const CATALOGO = [
  {
    id: 'R-01',
    que: 'el hook de rama deja de rechazar main',
    fichero: '.githooks/pre-commit',
    cambios: [['  main)', '  rama-que-no-existe)']],
    muerden: [[HOOK, 'main · aceptado']],
  },
  {
    id: 'commit-msg',
    que: 'el hook de mensaje deja de rechazar',
    fichero: '.githooks/commit-msg',
    cambios: [['  exit 1', '  exit 0']],
    muerden: [[MENSAJE, 'arreglo el bug']],
  },
  {
    id: 'R-08',
    que: 'la comprobación de R-08 deja de reconocer un fix con ruptura',
    fichero: 'scripts/fix-con-prueba.mjs',
    cambios: [['/^fix(\\([^)]*\\))?!?:/', '/^fix(\\([^)]*\\))?:/']],
    muerden: [[FIX, 'fix(tasks)!: sin prueba y rompiendo']],
  },
  {
    id: 'R-06',
    que: 'una tubería de CI vuelve a tapar el código de salida de la suite',
    fichero: '.github/workflows/verificacion.yml',
    cambios: [
      [
        '          set -o pipefail\n          pnpm test 2>&1 | tee salida-pruebas.txt\n          node scripts/recuento-pruebas.mjs monorepo',
        '          pnpm test 2>&1 | tee salida-pruebas.txt\n          node scripts/recuento-pruebas.mjs monorepo',
      ],
    ],
    muerden: [[VERIFICADOR, 'Toda tubería de un workflow declara pipefail']],
  },
  {
    // H-16: la organización del curso pasó a `LIDR-academy-temp` y el revisor
    // seguía buscando PR en la antigua, que responde 404.
    id: 'upstream-del-revisor',
    que: 'el revisor adversarial busca los PR en un repositorio que ya no existe',
    fichero: '.github/workflows/revision-adversarial.yml',
    cambios: [
      [
        "UPSTREAM: 'LIDR-academy-temp/AI4Devs-finalproject'",
        "UPSTREAM: 'LIDR-academy/AI4Devs-finalproject'",
      ],
    ],
    muerden: [[UPSTREAM, 'el upstream del revisor no existe']],
  },
  // S15. La evaluación de la búsqueda (apps/web/tests/evaluacion-busqueda.test.ts)
  // tiene que notar que se pierde un canal: solo texto da recall@10 0,9375.
  {
    id: 'busqueda-sin-vectores',
    que: 'la búsqueda híbrida deja de fusionar la lista de vectores',
    fichero: 'apps/web/src/modules/search/service.ts',
    cambios: [
      [
        '  const fused = fuseRankings([lexical.map((c) => c.id), semantic.map((c) => c.id)]).slice(',
        '  const fused = fuseRankings([lexical.map((c) => c.id)]).slice(',
      ],
    ],
    muerden: [
      [pruebas('apps/web/tests/evaluacion-busqueda'), 'la búsqueda tal cual encuentra lo esperado'],
    ],
  },
  // S15. El análisis sale solo de la metadata y el README, y ai_usage no
  // guarda el README, la salida del modelo ni el prompt.
  {
    id: 'prompt-sin-regla-de-contexto',
    que: 'el prompt deja de prohibir que el modelo complete con lo que sabe del repositorio',
    fichero: 'packages/ai/src/prompts/analyze.ts',
    cambios: [
      [
        '- Usa solo la metadata y el README de este mensaje. Aunque conozcas el repositorio o a su autor,',
        '- Aunque conozcas el repositorio o a su autor,',
      ],
    ],
    muerden: [[pruebas('packages/ai/tests/prompt'), 'prohíbe completar con lo que el modelo sepa']],
  },
  {
    id: 'ai-usage-con-contenido',
    que: 'ai_usage guarda la salida del modelo cuando no valida',
    fichero: 'packages/ai/src/analyze.ts',
    cambios: [
      [
        "      error: `salida inválida: ${parsed.issues.join('; ')}`.slice(0, 500),",
        '      error: `salida inválida: ${completion.content}`.slice(0, 500),',
      ],
    ],
    muerden: [[pruebas('apps/worker/tests/analisis'), 'ai_usage no guarda el README']],
  },
  {
    id: 'auditoria-reintenta-avisos',
    que: 'la auditoría de dependencias reintenta también un aviso de vulnerabilidad',
    fichero: 'scripts/auditar-dependencias.mjs',
    cambios: [
      [
        '  if (/vulnerabilit(y|ies) found/i.test(salida)) return false',
        '  if (false) return false',
      ],
    ],
    muerden: [[AUDITORIA, 'un aviso cuyo título habla de timeouts sigue siendo un aviso']],
  },
  // S12, sistema de diseño (H-29).
  {
    id: 'color-fuera-de-tokens',
    que: 'el botón de peligro vuelve a usar text-white, sin modo oscuro ni contraste medido',
    fichero: 'apps/web/src/components/ui/button.tsx',
    cambios: [
      [
        "  danger: 'bg-danger text-danger-fg hover:opacity-90',",
        "  danger: 'bg-danger text-white hover:opacity-90',",
      ],
    ],
    muerden: [[VERIFICADOR, 'Ningún componente usa un color fuera de los tokens']],
  },
  {
    // Revisión adversarial del bloque S12: la comprobación no miraba el CSS.
    id: 'color-en-css',
    que: 'el estilo del README vuelve a llevar un color literal fuera de los tokens',
    fichero: 'apps/web/src/app/globals.css',
    cambios: [['  color: var(--color-muted);', '  color: #6b7280;']],
    muerden: [[VERIFICADOR, 'Ningún componente usa un color fuera de los tokens']],
  },
  {
    // Revisión adversarial del bloque S12: no veía colores con nombre.
    id: 'color-con-nombre',
    que: 'un componente pone un color con nombre en style',
    fichero: 'apps/web/src/components/app-shell.tsx',
    cambios: [
      [
        '          <span className="truncate" title={email}>',
        '          <span className="truncate" style={{ color: \'red\' }} title={email}>',
      ],
    ],
    muerden: [[VERIFICADOR, 'Ningún componente usa un color fuera de los tokens']],
  },
  {
    id: 'theme-color-desfasado',
    que: 'el color de la barra del navegador deja de ser el fondo en oscuro',
    fichero: 'apps/web/src/app/layout.tsx',
    cambios: [["color: '#0b0f17'", "color: '#000000'"]],
    muerden: [[VERIFICADOR, 'Ningún componente usa un color fuera de los tokens']],
  },
  {
    id: 'pre-sin-foco',
    que: 'un bloque de código del README vuelve a no poder recorrerse con el teclado',
    fichero: 'apps/web/src/components/readme.ts',
    cambios: [
      ["createElement('pre', { tabIndex: 0 }, children)", "createElement('pre', {}, children)"],
    ],
    muerden: [[pruebas('apps/web/src/components/readme'), 'un bloque de código se puede recorrer']],
  },
  {
    id: 'contraste-acento',
    que: 'en oscuro, el texto de los botones vuelve a ser blanco sobre el acento (2,5:1)',
    fichero: 'apps/web/src/app/globals.css',
    cambios: [['    --color-accent-fg: #0b0f17;', '    --color-accent-fg: #ffffff;']],
    muerden: [[PLAYWRIGHT, 'las pantallas clave no tienen violaciones graves de accesibilidad']],
  },
  // Auditoría de seguridad de la Entrega final (S14). Cada defecto se vio en
  // rojo con su prueba antes de arreglarlo; aquí se reintroduce tal cual.
  {
    id: 'H-17',
    que: 'el acceso vuelve a aceptar un formulario text/plain de otro sitio (CSRF)',
    fichero: 'apps/web/src/lib/http.ts',
    cambios: [["  if (tipo !== 'application/json') {", '  if (false) {']],
    muerden: [[pruebas('apps/web/tests/auth'), 'un formulario text/plain de otro sitio']],
  },
  {
    id: 'H-18',
    que: 'la base vuelve a guardar el token de sesión en claro',
    fichero: 'apps/web/src/lib/session.ts',
    cambios: [["  return createHash('sha256').update(token).digest('hex')", '  return token']],
    muerden: [[pruebas('apps/web/tests/auth'), 'la base guarda el token de sesión cifrado']],
  },
  {
    id: 'H-19',
    que: 'producción detrás de un proxy arranca con AUTH_URL en http y la cookie sin Secure',
    fichero: 'packages/shared/src/env.ts',
    cambios: [
      ["env.TRUST_PROXY && !env.AUTH_URL.startsWith('https://')", 'env.TRUST_PROXY && false'],
    ],
    muerden: [[pruebas('packages/shared/tests/env'), 'AUTH_URL en http no arranca']],
  },
  {
    id: 'H-20',
    que: 'cada IPv6 de un mismo /64 vuelve a tener su propio límite',
    fichero: 'apps/web/src/lib/http.ts',
    cambios: [
      [
        "  return cabecera ? claveDeDireccion(cabecera) : 'sin-proxy'",
        "  return cabecera ?? 'sin-proxy'",
      ],
    ],
    muerden: [[pruebas('apps/web/tests/auth'), 'las direcciones IPv6 de un mismo /64']],
  },
  {
    // Revisión adversarial del bloque S14: el docblock prometía lista blanca y
    // cualquier atributo `rgm.*` pasaba con su valor.
    id: 'trazas-lista-blanca',
    que: 'un atributo cualquiera de un span sale de la web con su valor',
    fichero: 'packages/shared/src/trazas.ts',
    cambios: [['    if (!PERMITIDOS.has(clave)) continue\n', '']],
    muerden: [[pruebas('packages/shared/tests/trazas'), 'solo salen los atributos de la lista']],
  },
  {
    id: 'H-20-barrido',
    que: 'los contadores vencidos del rate limit vuelven a quedarse para siempre',
    fichero: 'apps/web/src/lib/rate-limit.ts',
    cambios: [['    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)\n', '']],
    muerden: [[pruebas('apps/web/src/lib/rate-limit'), 'los contadores vencidos se borran']],
  },
  {
    id: 'H-21',
    que: 'un cuerpo de cualquier tamaño se vuelve a leer entero',
    fichero: 'apps/web/src/lib/http.ts',
    cambios: [['const MAX_CUERPO = 64 * 1024', 'const MAX_CUERPO = Infinity']],
    muerden: [[pruebas('apps/web/tests/auth'), 'un cuerpo de más de 64 KB']],
  },
  {
    id: 'H-22',
    que: 'el log de un fallo de consulta vuelve a llevar sus parámetros',
    fichero: 'packages/shared/src/log.ts',
    cambios: [
      [
        '  return `${error.name}: ${consulta === null ? error.message : `Failed query: ${consulta}`}${',
        '  return `${error.name}: ${error.message}${',
      ],
    ],
    muerden: [[pruebas('apps/web/tests/errores'), 'el log de un fallo de consulta no lleva']],
  },
  {
    id: 'H-30',
    que: 'last_error vuelve a guardar los parámetros de un fallo de consulta',
    fichero: 'packages/db/src/queue.ts',
    cambios: [
      [
        '  const message = mensajeSinDatos(error)',
        '  const message = error instanceof Error ? error.message : String(error)',
      ],
    ],
    muerden: [[pruebas('apps/worker/tests/cola'), 'un fallo de consulta deja en last_error']],
  },
  {
    id: 'H-30-log',
    que: 'el worker vuelve a escribir el error entero en el log',
    fichero: 'apps/worker/src/index.ts',
    cambios: [
      [
        "console.error('worker: fallo tomando un trabajo', paraElLog(error))",
        "console.error('worker: fallo tomando un trabajo', error)",
      ],
    ],
    muerden: [[VERIFICADOR, 'El worker no escribe un error crudo en el log']],
  },
  {
    id: 'H-31',
    que: 'el formulario de acceso enviado antes de hidratar vuelve a poner la contraseña en la URL',
    fichero: 'apps/web/src/components/auth-form.tsx',
    cambios: [['<form method="post" onSubmit={submit}', '<form onSubmit={submit}']],
    muerden: [[PLAYWRIGHT, 'enviado antes de hidratar no pone la contraseña en la URL']],
  },
  {
    id: 'H-31-notas',
    que: 'las notas enviadas antes de hidratar vuelven a salir en la URL',
    fichero: 'apps/web/src/components/personal-editor.tsx',
    cambios: [['<form method="post" onSubmit={save}', '<form onSubmit={save}']],
    muerden: [[PLAYWRIGHT, 'las notas enviadas antes de hidratar no salen en la URL']],
  },
  {
    id: 'H-23',
    que: 'un README de cualquier tamaño se vuelve a guardar entero',
    fichero: 'packages/github/src/rest.ts',
    cambios: [['const MAX_README_BYTES = 1024 * 1024', 'const MAX_README_BYTES = Infinity']],
    muerden: [[pruebas('packages/github/tests/rest'), 'un README de más de 1 MB']],
  },
  {
    id: 'H-24',
    que: 'las páginas vuelven a poder enmarcarse en otro sitio',
    fichero: 'apps/web/src/lib/csp.ts',
    cambios: [['    "frame-ancestors \'none\'",\n', '']],
    muerden: [[pruebas('apps/web/src/lib/csp'), 'en producción: scripts solo con el nonce']],
  },
  {
    // Auditoría S14 (9b): el revisor corre un modelo sobre un diff ajeno con
    // la credencial de git en `.git/config`.
    id: 'checkout-sin-credencial',
    que: 'el checkout del revisor vuelve a dejar el token en .git/config',
    fichero: '.github/workflows/revision-adversarial.yml',
    cambios: [['          persist-credentials: false\n', '']],
    muerden: [[VERIFICADOR, 'Ningún checkout deja la credencial de git en el runner']],
  },
  {
    // Auditoría S14 (9a): la base de desarrollo, abierta a la red.
    id: 'puerto-abierto',
    que: 'PostgreSQL de desarrollo vuelve a escuchar en todas las interfaces',
    fichero: 'docker/docker-compose.yml',
    cambios: [["      - '127.0.0.1:5434:5432'", "      - '5434:5432'"]],
    muerden: [[VERIFICADOR, 'Los puertos que publica Docker solo escuchan en 127.0.0.1']],
  },
  {
    // S13. Hasta este cambio, todas las acciones iban por etiqueta.
    id: 'acciones-por-sha',
    que: 'una acción vuelve a ir por etiqueta, que puede cambiar de código sin avisar',
    fichero: '.github/workflows/verificacion.yml',
    cambios: [
      [
        'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2',
        'actions/upload-artifact@v7',
      ],
    ],
    muerden: [
      [VERIFICADOR, 'Toda acción de un workflow va fijada por SHA, con su versión al lado'],
    ],
  },
  {
    id: 'escaner-por-digest',
    que: 'Trivy vuelve a lanzarse por etiqueta',
    fichero: 'scripts/escanear-imagenes.sh',
    cambios: [
      [
        "TRIVY='aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb'",
        "TRIVY='aquasec/trivy:0.76.2'",
      ],
    ],
    muerden: [[VERIFICADOR, 'Las imágenes que lanzan los scripts de CI van fijadas por digest']],
  },
  {
    id: 'trivy-umbral',
    que: 'un CRITICAL en una imagen de producción deja el job en verde',
    fichero: 'scripts/escanear-imagenes.sh',
    cambios: [['      criticas=1\n', '      criticas=0\n']],
    muerden: [[ESCANEO, 'el escaneo no muerde']],
  },
  {
    id: 'trivy-excepcion-sin-fecha',
    que: 'una excepción de Trivy se queda sin caducidad, y para siempre',
    fichero: '.trivyignore.yaml',
    cambios: [['    expired_at: 2027-03-01\n', '']],
    muerden: [[VERIFICADOR, 'Toda excepción de Trivy dice qué paquete, por qué y cuándo caduca']],
  },
  {
    // Revisión adversarial del bloque 1: por CVE a secas, la excepción de
    // zlib1g taparía el mismo CVE en cualquier otro paquete.
    id: 'trivy-excepcion-sin-paquete',
    que: 'una excepción de Trivy vale para cualquier paquete con ese CVE',
    fichero: '.trivyignore.yaml',
    cambios: [['    purls:\n      - pkg:deb/debian/zlib1g\n', '']],
    muerden: [[VERIFICADOR, 'Toda excepción de Trivy dice qué paquete, por qué y cuándo caduca']],
  },
  {
    // Revisión adversarial del bloque 1: la excepción de cross-spawn prometía
    // una fecha que nada vigilaba. Ya no hay ninguna: la mutación mete una
    // sin comentario.
    id: 'pnpm-excepcion-sin-fecha',
    que: 'una excepción a la edad mínima de pnpm entra sin fecha ni motivo',
    fichero: 'pnpm-workspace.yaml',
    cambios: [
      [
        'minimumReleaseAge: 10080\n',
        'minimumReleaseAge: 10080\nminimumReleaseAgeExclude:\n  - cross-spawn\n',
      ],
    ],
    muerden: [[VERIFICADOR, 'Toda excepción a la edad mínima de pnpm dice por qué y hasta cuándo']],
  },
  {
    // Una excepción de gitleaks que lo deja pasar todo.
    id: 'gitleaks-excepcion-amplia',
    que: 'la excepción de las claves de prueba deja pasar cualquier secreto',
    fichero: '.gitleaks.toml',
    cambios: [["regexes = ['''^sk-or-v1-(clave-)?de-prueba$''']", "regexes = ['''.*''']"]],
    muerden: [[SECRETOS, 'el escaneo detecta un token de GitHub']],
  },
  {
    // Sin la excepción, las claves falsas de las pruebas no pasarían: es la
    // excepción la que las deja pasar, no que gitleaks no las vea.
    id: 'gitleaks-sin-excepcion',
    que: 'las claves falsas de las pruebas del proveedor de IA dejan de pasar',
    fichero: '.gitleaks.toml',
    cambios: [["regexes = ['''^sk-or-v1-(clave-)?de-prueba$''']", "regexes = ['''^$''']"]],
    muerden: [[SECRETOS, 'la clave falsa de las pruebas pasa']],
  },
  {
    // Revisión adversarial del bloque 1: nada distinguía la configuración de
    // la base de la del PR.
    id: 'gitleaks-config-del-pr',
    que: 'gitleaks usa el .gitleaks.toml del PR, que puede traer su propia excepción',
    fichero: 'scripts/buscar-secretos.sh',
    cambios: [
      [
        '  git -C "$repo" show "$base:.gitleaks.toml" > "$trabajo/gitleaks.toml"\n',
        '  cp "$repo/.gitleaks.toml" "$trabajo/gitleaks.toml"\n',
      ],
    ],
    muerden: [[SECRETOS, 'un PR no se deja pasar ampliando su .gitleaks.toml']],
  },
  {
    // Revisión adversarial del bloque 1, reproducida en rojo antes del arreglo.
    id: 'gitleaks-allow',
    que: 'un comentario gitleaks:allow en el PR deja pasar un secreto',
    fichero: 'scripts/buscar-secretos.sh',
    cambios: [[' --ignore-gitleaks-allow \\\n', ' \\\n']],
    muerden: [[SECRETOS, 'un PR no se deja pasar con gitleaks:allow']],
  },
  {
    // Revisión adversarial del bloque 1, reproducida en rojo antes del
    // arreglo: gitleaks lee el `.gitleaksignore` de la raíz del repositorio,
    // y con el árbol del PR sacado sería el del PR.
    id: 'gitleaksignore-del-pr',
    que: 'un .gitleaksignore en el PR deja pasar un secreto',
    fichero: 'scripts/buscar-secretos.sh',
    cambios: [
      [
        '    git -C /repo symbolic-ref HEAD refs/heads/head\n',
        '    git -C /repo checkout -q head\n',
      ],
    ],
    muerden: [[SECRETOS, 'un PR no se deja pasar con un .gitleaksignore']],
  },
  {
    id: 'rutas-documentadas',
    que: 'una ruta desaparece de la tabla de CLAUDE.md sin salir del contrato',
    fichero: 'CLAUDE.md',
    cambios: [['| GET    | `/api/v1/auth/me`                   | sí   |\n', '']],
    muerden: [[VERIFICADOR, 'La tabla de rutas de CLAUDE.md corresponde con el contrato']],
  },
  {
    id: 'ruta-protegida-publica',
    que: 'el contrato declara pública una ruta que exige sesión',
    fichero: 'docs/api/openapi.json',
    cambios: [
      [
        '"/api/v1/auth/me": {\n      "get": {\n        "summary": "La cuenta de la sesión presentada",',
        '"/api/v1/auth/me": {\n      "get": {\n        "security": [],\n        "summary": "La cuenta de la sesión presentada",',
      ],
    ],
    muerden: [
      [
        VERIFICADOR,
        'El contrato no repite ningún parámetro ni deja sin seguridad una operación protegida',
      ],
    ],
  },
  {
    id: 'ADR-0003',
    que: 'la suite vuelve a apuntar a la base de desarrollo',
    fichero: 'packages/db/src/client.ts',
    cambios: [
      [
        "const url = env.NODE_ENV === 'test' ? env.DATABASE_URL_TEST : env.DATABASE_URL",
        "const url = env.NODE_ENV === 'test' ? env.DATABASE_URL : env.DATABASE_URL",
      ],
    ],
    muerden: [[VERIFICADOR, 'Las pruebas no pueden escribir sobre la base de desarrollo']],
  },
  {
    id: 'ADR-0004',
    que: 'un 500 vuelve a salir con el mensaje del error, que en la base es la sentencia SQL',
    fichero: 'apps/web/src/lib/http.ts',
    cambios: [['      const debug = readEnv().DEBUG_HTTP_ERRORS\n', '      const debug = true\n']],
    muerden: [
      [VERIFICADOR, 'El volcado de depuración va apagado salvo que se encienda'],
      [pruebas('errores'), 'un 5xx responde la forma cerrada sin el mensaje de la excepción'],
    ],
  },
  {
    id: 'ADR-0005',
    que: 'una carrera de altas con el mismo email responde 500 en vez de 422',
    fichero: 'apps/web/src/modules/auth/service.ts',
    cambios: [['    if (isUniqueViolation(error)) throw new ValidationError([EMAIL_TAKEN])\n', '']],
    muerden: [
      [pruebas('auth'), 'la carrera de altas la para el índice único y responde 422, no 500'],
    ],
  },
  {
    id: 'repositorio-unico',
    que: 'cada cuenta que guarda un repositorio vuelve a pedirlo a GitHub y crea otra fila global',
    fichero: 'apps/web/src/modules/repositories/service.ts',
    cambios: [
      [
        '  let repositoryId = known?.id\n',
        '  let repositoryId = undefined as string | undefined\n',
      ],
    ],
    muerden: [
      [
        pruebas('repositories'),
        'la segunda cuenta que guarda lo mismo no vuelve a pedirlo a GitHub y solo crea su relación',
      ],
    ],
  },
  {
    // ADR-0009: la regla de la caché la preguntan la web al encolar y el
    // worker antes de llamar. Se muta la regla y no uno de los dos sitios:
    // mutar solo uno lo tapa el otro, y la prueba seguiría en verde sin
    // demostrar nada de la regla.
    id: 'ADR-0009',
    que: 'la caché deja de reutilizar el análisis y cada cuenta que guarda un repositorio vuelve a pagar la IA',
    fichero: 'packages/ai/src/cache.ts',
    cambios: [['  return null\n}', "  return 'expired'\n}"]],
    muerden: [
      [
        pruebas('apps/web/tests/analisis'),
        'la segunda cuenta ve el análisis al momento y no se registra ninguna fila nueva en ai_usage',
      ],
      [
        pruebas('packages/ai/tests/cache'),
        'un análisis completado, vigente y posterior al último push se reutiliza',
      ],
    ],
  },
  {
    // RGM-6, specs/search · «Buscar en el corpus global». El primer grave de
    // REVIEW.md para este producto: en `global` el repositorio es de todos y
    // la relación es de una sola cuenta. La cuenta de la sesión va en la
    // condición del join; sin ella, el resultado trae la relación de
    // cualquiera que lo guardara, con su nota, su estado y su rating.
    id: 'busqueda-global-privada',
    que: 'la búsqueda global devuelve la nota, el estado y el rating de otra cuenta',
    fichero: 'apps/web/src/modules/repositories/service.ts',
    cambios: [
      [
        '          eq(userRepositories.repositoryId, repositories.id),\n          eq(userRepositories.userId, userId),\n',
        '          eq(userRepositories.repositoryId, repositories.id),\n',
      ],
    ],
    muerden: [
      [
        pruebas('apps/web/tests/search'),
        'en global, la nota, el estado y el rating de Ada no salen ni se buscan para Grace',
      ],
    ],
  },
  {
    // RGM-6, specs/search · «Buscar en mi biblioteca»: `library` es la
    // relación de la cuenta de la sesión, no la de cualquiera.
    id: 'busqueda-biblioteca-privada',
    que: 'la búsqueda en mi biblioteca encuentra lo que guardaron otras cuentas',
    fichero: 'packages/search/src/candidates.ts',
    cambios: [['      eq(userRepositories.userId, scope.userId),\n', '']],
    muerden: [
      [
        pruebas('apps/web/tests/search'),
        'en global, la nota, el estado y el rating de Ada no salen ni se buscan para Grace',
      ],
    ],
  },
  {
    // La vertical del PRD: la única mutación que recorre el flujo principal
    // entero. Sin ella, ninguna comprobación demuestra que el producto se
    // puede demostrar.
    id: 'flujo-principal',
    que: 'la biblioteca deja de ser privada y cada cuenta ve las de todas',
    fichero: 'apps/web/src/modules/repositories/service.ts',
    cambios: [
      [
        '  const conditions: SQL[] = [eq(userRepositories.userId, userId)]\n',
        '  const conditions: SQL[] = []\n',
      ],
    ],
    muerden: [
      [pruebas('library'), 'la biblioteca de Grace no trae el estado ni la nota de Ada'],
      [
        PLAYWRIGHT,
        'registrarse, guardar un repositorio por URL, anotarlo, salir y volver a entrar',
      ],
    ],
  },
  {
    // RGM-15, specs/discovery · «La conexión es de la cuenta»: el usuario de
    // GitHub de una persona y el estado de su sincronización no los lee otra.
    id: 'ADR-0014',
    que: 'otra cuenta lee la conexión con GitHub de la primera que conectó',
    fichero: 'apps/web/src/modules/discovery/github-connection.ts',
    cambios: [
      ['    .where(eq(githubConnections.userId, userId))\n    .limit(1)\n', '    .limit(1)\n'],
    ],
    muerden: [
      [
        pruebas('apps/web/tests/github-connection'),
        'la conexión es de la cuenta: otra cuenta lee null y no puede desconectarla',
      ],
    ],
  },
  // RGM-16, specs/discovery · «Refresco diario», «Estrellas ganadas» y «El
  // cupo de GitHub»: el refresco gasta el cupo del token del servidor, y las
  // estrellas ganadas no deben contar como de esta semana las de otra.
  {
    id: 'RGM-16-una-llamada',
    que: 'el refresco pide README, lenguajes y release aunque no haya habido push',
    fichero: 'apps/worker/src/refresh.ts',
    cambios: [
      [
        '      changed ? await github.fetchRepository(summary.owner, summary.name) : summary,',
        '      await github.fetchRepository(summary.owner, summary.name),',
      ],
    ],
    muerden: [[pruebas('apps/worker/tests/refresco'), 'sin push nuevo, una sola llamada a GitHub']],
  },
  {
    id: 'RGM-16-solo-lo-guardado',
    que: 'el programador refresca también lo que nadie tiene en su biblioteca',
    fichero: 'apps/worker/src/refresh.ts',
    cambios: [
      ['      and exists (select 1 from user_repositories ur where ur.repository_id = r.id)\n', ''],
    ],
    muerden: [
      [pruebas('apps/worker/tests/refresco'), 'encola lo que alguien guarda y lleva más de un día'],
    ],
  },
  {
    id: 'RGM-16-una-vez-al-dia',
    que: 'el programador vuelve a pedir cada diez minutos lo que GitHub ya no encontró',
    fichero: 'apps/worker/src/refresh.ts',
    cambios: [
      [
        "          and j.updated_at > now() - interval '1 day'",
        "          and j.status in ('QUEUED', 'PROCESSING')",
      ],
    ],
    muerden: [[pruebas('apps/worker/tests/refresco'), 'lo que se intentó en las últimas 24 horas']],
  },
  {
    id: 'RGM-16-fotos-viejas',
    que: 'las estrellas ganadas de una semana antigua salen como si fueran de esta',
    fichero: 'packages/db/src/repositories.ts',
    cambios: [
      [
        '    where ultima.captured_on >= current_date - 1\n      and primera.captured_on',
        '    where primera.captured_on',
      ],
    ],
    muerden: [[pruebas('packages/db/tests/fotos'), 'con la última de hace más de un día']],
  },
  {
    id: 'RGM-17-creado-en-el-periodo',
    que: 'un repositorio creado dentro del periodo solo cuenta las estrellas desde su primera foto',
    fichero: 'packages/db/src/trending.ts',
    cambios: [
      [
        "            when r.github_created_at >= (ultima.captured_on - ${P}::int)::timestamp at time zone 'UTC'\n              then ultima.stars\n",
        '',
      ],
    ],
    muerden: [
      [pruebas('packages/db/tests/tendencias'), 'con la cifra más exacta que dan las fotos'],
    ],
  },
  {
    id: 'RGM-17-foto-reciente',
    que: 'las tendencias cuentan un repositorio sin foto de hoy ni de ayer',
    fichero: 'packages/db/src/trending.ts',
    cambios: [['        and ultima.captured_on >= current_date - 1\n', '']],
    muerden: [[pruebas('packages/db/tests/tendencias'), 'lo que no tiene foto reciente']],
  },
  {
    id: 'RGM-17-sigo-primero',
    que: 'las temáticas que sigo no salen primero',
    fichero: 'apps/web/src/modules/discovery/trending.ts',
    cambios: [
      [
        '    data: [...sections.filter((s) => s.followed), ...sections.filter((s) => !s.followed)],',
        '    data: sections,',
      ],
    ],
    muerden: [[pruebas('apps/web/tests/tendencias'), 'con las que sigo primero']],
  },
  {
    id: 'RGM-17-sigo-solo-yo',
    que: 'las temáticas que sigue otra cuenta salen como seguidas por la mía',
    fichero: 'apps/web/src/modules/discovery/trending.ts',
    cambios: [['      .where(eq(followedCategories.userId, userId)),', '      ,']],
    muerden: [[pruebas('apps/web/tests/tendencias'), 'solo cambia mi relación']],
  },
  {
    id: 'RGM-17-guardar-entero',
    que: 'guardar un repositorio que solo se conocía por un listado lo deja sin README',
    fichero: 'apps/web/src/modules/repositories/service.ts',
    cambios: [['  if (!repositoryId || !known?.detailsFetchedAt) {', '  if (!repositoryId) {']],
    muerden: [[pruebas('apps/web/tests/tendencias'), 'trae el README que el listado no traía']],
  },
  {
    id: 'RGM-17-refresco-sin-detalles',
    que: 'el refresco no trae nunca los detalles de un repositorio que solo se conocía por un listado',
    fichero: 'apps/worker/src/refresh.ts',
    cambios: [
      [
        '      !repo.detailsFetchedAt ||\n      (summary.githubPushedAt?.getTime() ?? 0) > repo.detailsFetchedAt.getTime()',
        '      (summary.githubPushedAt?.getTime() ?? 0) > (repo.detailsFetchedAt?.getTime() ?? Infinity)',
      ],
    ],
    muerden: [[pruebas('apps/worker/tests/refresco'), 'solo se conocía por un listado']],
  },
  {
    id: 'RGM-17-listado-no-toca',
    que: 'un listado (tendencias, estrellas) marca como traídos unos detalles que no trajo',
    fichero: 'packages/db/src/repositories.ts',
    cambios: [
      [
        "  const details = 'readme' in data ? { detailsFetchedAt: now } : {}",
        '  const details = { detailsFetchedAt: now }',
      ],
    ],
    muerden: [
      [pruebas('apps/worker/tests/descubrimiento'), 'conserva su README y cuándo se trajo'],
    ],
  },
  {
    id: 'RGM-17-tope-diario',
    que: 'el análisis de lo descubierto no cuenta lo encolado hoy y pasa del tope diario',
    fichero: 'apps/worker/src/discover.ts',
    cambios: [
      ['  const remaining = dailyLimit - (today?.count ?? 0)', '  const remaining = dailyLimit'],
    ],
    muerden: [[pruebas('apps/worker/tests/descubrimiento'), 'no pasa del tope diario']],
  },
  {
    id: 'RGM-17-una-busqueda-al-dia',
    que: 'el programador vuelve a buscar en cuanto termina una temática ya buscada hoy',
    fichero: 'apps/worker/src/discover.ts',
    cambios: [
      [
        "        and j.updated_at > now() - interval '1 day'",
        "        and j.status in ('QUEUED', 'PROCESSING')",
      ],
    ],
    muerden: [[pruebas('apps/worker/tests/descubrimiento'), 'una vez al día']],
  },
  {
    id: 'RGM-17-cada-dia',
    que: 'una temática ya buscada no se vuelve a buscar al día siguiente',
    fichero: 'apps/worker/src/discover.ts',
    cambios: [["        and j.updated_at > now() - interval '1 day'\n", '']],
    muerden: [[pruebas('apps/worker/tests/descubrimiento'), 'una vez al día']],
  },
  {
    id: 'RGM-17-seguir-en-pantalla',
    que: 'seguir una temática desde la pantalla no la sube arriba hasta recargar',
    fichero: 'apps/web/src/components/trending-view.tsx',
    cambios: [
      [
        '      else await api.followTheme(section.theme.slug)\n      router.refresh()',
        '      else await api.followTheme(section.theme.slug)',
      ],
    ],
    muerden: [[PLAYWRIGHT, 'seguir una temática la sube arriba']],
  },
  {
    id: 'RGM-17-temas-quietas',
    que: 'el botón de la temática que se sigue salta al principio y deja otro debajo del puntero',
    fichero: 'apps/web/src/components/trending-view.tsx',
    cambios: [
      [
        '        {[...sections]\n          .sort((a, b) => themeOrder.indexOf(a.theme.slug) - themeOrder.indexOf(b.theme.slug))\n          .map((s) => (',
        '        {sections\n          .map((s) => (',
      ],
    ],
    muerden: [[PLAYWRIGHT, 'seguir una temática la sube arriba']],
  },
  {
    id: 'RGM-17-biblioteca-mia',
    que: 'la biblioteca por temática cuenta repositorios de otras cuentas',
    fichero: 'apps/web/src/modules/repositories/service.ts',
    cambios: [['        where ur.user_id = ${userId}\n', '']],
    muerden: [[pruebas('apps/web/tests/biblioteca-por-tema'), 'agrupa por rama raíz']],
  },
  {
    id: 'RGM-17-topic-valido',
    que: 'un topic que GitHub no admite llega a la consulta de búsqueda',
    fichero: 'packages/github/src/rest.ts',
    cambios: [
      [
        '    if (!GITHUB_TOPIC.test(search.topic)) throw new Error(`topic no válido: ${search.topic}`)\n',
        '',
      ],
    ],
    muerden: [
      [pruebas('packages/github/tests/rest'), 'un topic que GitHub no admite no llega a GitHub'],
    ],
  },
  // Revisión adversarial de los PR #28 y #32 (H-32 a H-35).
  {
    id: 'H-32-cola-por-cuenta',
    que: 'encolar solo deduplica por (type, repository_id) y una sincronización de estrellas repetida rompe la petición',
    fichero: 'packages/db/src/queue.ts',
    cambios: [
      [
        '    .values(jobs.map((job) => ({ type, ...job })))\n    .onConflictDoNothing()\n',
        "    .values(jobs.map((job) => ({ type, ...job })))\n    .onConflictDoNothing({\n      target: [backgroundJobs.type, backgroundJobs.repositoryId],\n      where: sql`${backgroundJobs.status} in ('QUEUED', 'PROCESSING')`,\n    })\n",
      ],
    ],
    muerden: [
      [
        pruebas('apps/worker/tests/cola'),
        'la sincronización de estrellas, sin repositorio, deja una sola esperando por cuenta',
      ],
      [
        pruebas('apps/web/tests/github-connection'),
        'varias conexiones simultáneas de la misma cuenta responden 202',
      ],
    ],
  },
  {
    id: 'H-32-reintento',
    que: 'una sincronización que falla con otra de la misma cuenta esperando se queda PROCESSING para siempre',
    fichero: 'packages/db/src/queue.ts',
    cambios: [
      [
        '    if (!isUniqueViolation(requeueError)) throw requeueError\n',
        '    throw requeueError\n',
      ],
    ],
    muerden: [
      [
        pruebas('apps/worker/tests/cola'),
        'si al reintentar ya espera otra sincronización de la misma cuenta',
      ],
    ],
  },
  {
    id: 'H-33',
    que: 'el contrato de GET /api/v1/github-connection rechaza la respuesta sin conexión, { data: null }',
    fichero: 'apps/web/src/openapi/document.ts',
    cambios: [
      ['        z.union([githubConnection, z.null()]),', '        githubConnection.nullable(),'],
    ],
    muerden: [
      [
        pruebas('apps/web/tests/github-connection'),
        'el contrato de GET admite la respuesta sin conexión',
      ],
    ],
  },
  {
    id: 'H-34',
    que: 'el comentario del cupo de GitHub vuelve a contar cuatro llamadas por refresco con push',
    fichero: 'apps/worker/src/refresh.ts',
    cambios: [['de 120 a 600 llamadas por hora', 'de 120 a 480 llamadas por hora']],
    muerden: [
      [
        pruebas('apps/worker/tests/refresco'),
        'el cupo que declara el comentario de REFRESH_PER_PASS',
      ],
    ],
  },
  {
    id: 'H-35',
    que: 'el diagrama del modelo de datos vuelve a dibujar un background_jobs.user_id que no existe',
    fichero: 'docs/data-model.md',
    cambios: [['        int max_attempts\n', '        uuid user_id FK\n']],
    muerden: [
      [VERIFICADOR, 'El diagrama de data-model.md tiene las tablas y columnas del esquema'],
    ],
  },
  {
    id: 'H-37-arquitectura',
    que: 'la arquitectura vuelve a leer los imports «una vez exista el código»',
    fichero: 'docs/architecture.md',
    cambios: [
      [
        'Las flechas son dependencias leídas de los imports, no llamadas',
        'Las flechas son dependencias leídas de los imports una vez exista el código, no llamadas',
      ],
    ],
    muerden: [[VERIFICADOR, 'Ningún documento vivo habla del código como si faltara']],
  },
  {
    id: 'H-37-runbook',
    que: 'el runbook vuelve a decir que no hay código',
    fichero: 'docs/runbooks.md',
    cambios: [
      [
        'Se borra solo `repogithubmind_test`, nunca la de desarrollo,',
        'Todavía no hay código; se borra solo `repogithubmind_test`, nunca la de desarrollo,',
      ],
    ],
    muerden: [[VERIFICADOR, 'Ningún documento vivo habla del código como si faltara']],
  },
  {
    id: 'RGM-7-puntuacion',
    que: 'un enlace de un chat seguido de un punto o una exclamación vuelve a contar como inválido',
    fichero: 'packages/shared/src/github-url.ts',
    cambios: [["parseGitHubUrl(candidate.replace(/[.,;:!?]+$/, ''))", 'parseGitHubUrl(candidate)']],
    muerden: [
      [
        pruebas('packages/shared/tests/import'),
        'un enlace seguido de puntuación en un chat cuenta como repositorio',
      ],
    ],
  },
  {
    id: 'RGM-7-reservadas',
    que: 'github.com/topics/rag vuelve a contar como el repositorio topics/rag',
    fichero: 'packages/shared/src/github-url.ts',
    cambios: [['  if (RESERVED_OWNERS.has(owner)) throw new InvalidGitHubUrlError()\n', '']],
    muerden: [
      [
        pruebas('packages/shared/tests/import'),
        'una página de GitHub que no es un repositorio cuenta como inválida',
      ],
      [pruebas('packages/shared/tests/github-url'), 'rechaza https://github.com/topics/rag'],
    ],
  },
  {
    id: 'RGM-7-clasificar',
    que: 'la vista previa vuelve a dar por nuevos los repositorios que ya están en la biblioteca',
    fichero: 'packages/shared/src/import.ts',
    cambios: [['fresh: refs.filter((ref) => !saved.has(ref.fullName)),', 'fresh: refs,']],
    muerden: [
      [
        pruebas('packages/shared/tests/import'),
        'reparte entre nuevos y ya guardados en el orden del texto',
      ],
    ],
  },
  {
    id: 'RGM-7-texto-maximo',
    que: 'el texto de una importación vuelve a no tener tamaño máximo',
    fichero: 'packages/shared/src/schemas.ts',
    cambios: [['.max(IMPORT_MAX_CHARS, `', '.max(Infinity, `']],
    muerden: [
      [
        pruebas('packages/shared/tests/import'),
        'el texto no puede ir vacío, pasar del límite ni llevar campos de más',
      ],
    ],
  },
  {
    id: 'RGM-7-otra-cuenta',
    que: 'la vista previa vuelve a dar por guardado lo que está en la biblioteca de otra cuenta',
    fichero: 'apps/web/src/modules/imports/service.ts',
    cambios: [['            eq(userRepositories.userId, userId),\n', '']],
    muerden: [
      [
        pruebas('apps/web/tests/imports'),
        'la vista previa reparte contra la biblioteca de la sesión',
      ],
    ],
  },
  {
    id: 'RGM-7-progreso-ajeno',
    que: 'el progreso de una importación vuelve a contar las importaciones de otras cuentas',
    fichero: 'apps/web/src/modules/imports/service.ts',
    cambios: [["        sql`${backgroundJobs.payload}->>'userId' = ${userId}`,\n", '']],
    muerden: [
      [pruebas('apps/web/tests/imports'), 'el progreso cuenta solo las importaciones de la sesión'],
    ],
  },
  {
    id: 'RGM-7-cuerpo',
    que: 'la vista previa vuelve al límite general de 64 KB y rechaza un chat exportado',
    fichero: 'apps/web/src/app/api/v1/imports/preview/route.ts',
    cambios: [[', { maxBytes: IMPORT_MAX_BODY_BYTES })', ')']],
    muerden: [[pruebas('apps/web/tests/imports'), 'un texto de más de 64 KB se acepta']],
  },
  {
    id: 'RGM-7-maximo-repositorios',
    que: 'una importación vuelve a aceptar cualquier número de repositorios',
    fichero: 'apps/web/src/modules/imports/service.ts',
    cambios: [['if (refs.length > IMPORT_MAX_REPOSITORIES) {', 'if (false) {']],
    muerden: [
      [
        pruebas('apps/web/tests/imports'),
        'más repositorios de los que admite una importación es 422 sobre text',
      ],
    ],
  },
  {
    id: 'RGM-7-duplicados',
    que: 'importar dos veces el mismo texto vuelve a fallar en vez de no duplicar',
    fichero: 'packages/db/src/queue.ts',
    cambios: [['    .onConflictDoNothing()\n', '']],
    muerden: [
      [
        pruebas('apps/web/tests/imports'),
        'importar encola solo los nuevos, con la cuenta de la sesión, y repetirlo no duplica',
      ],
    ],
  },
  {
    id: 'RGM-7-limite',
    que: 'la vista previa vuelve a no contar en el límite por cuenta',
    fichero: 'apps/web/src/app/api/v1/imports/preview/route.ts',
    cambios: [['  checkRateLimit(`import:${user.id}`)\n', '']],
    muerden: [
      [
        pruebas('apps/web/tests/imports'),
        'sin sesión es 401, y pasar el límite de la cuenta es 429',
      ],
    ],
  },
  {
    id: 'RGM-7-conocido',
    que: 'el worker vuelve a pedir a GitHub un repositorio que el sistema ya conoce',
    fichero: 'apps/worker/src/import.ts',
    cambios: [
      ['let repositoryId = known?.id', 'let repositoryId = undefined as string | undefined'],
    ],
    muerden: [
      [
        pruebas('apps/worker/tests/importacion'),
        'un repositorio que el sistema ya conoce entra en la biblioteca sin llamar a GitHub',
      ],
    ],
  },
  {
    id: 'RGM-7-desconocido',
    que: 'un repositorio que GitHub no conoce vuelve a fallar el trabajo y reintentarse',
    fichero: 'apps/worker/src/import.ts',
    cambios: [["      if (error instanceof RepositoryNotFoundError) return 'gone'\n", '']],
    muerden: [
      [
        pruebas('apps/worker/tests/importacion'),
        'un repositorio que GitHub no conoce termina sin tocar la biblioteca',
      ],
    ],
  },
  {
    id: 'H-31-importar',
    que: 'el texto de una importación enviado antes de hidratar vuelve a salir en la URL',
    fichero: 'apps/web/src/components/import-view.tsx',
    cambios: [['        method="post"\n        onSubmit={review}', '        onSubmit={review}']],
    muerden: [
      [PLAYWRIGHT, 'el texto de una importación enviado antes de hidratar no sale en la URL'],
    ],
  },
  {
    id: 'RGM-7-navegacion',
    que: 'la pantalla de importar vuelve a no estar en la navegación',
    fichero: 'apps/web/src/components/app-shell.tsx',
    cambios: [["  { href: '/import', label: 'Importar', icon: ClipboardPaste },\n", '']],
    muerden: [[PLAYWRIGHT, 'pegar un chat con enlaces, ver la vista previa e importar los nuevos']],
  },
  {
    id: 'H-38',
    que: 'esperar la ventana de rate limit de GitHub vuelve a gastar un intento del trabajo',
    fichero: 'packages/db/src/queue.ts',
    cambios: [
      [
        'const exhausted = permanent || (!waited && job.attempts >= job.maxAttempts)',
        'const exhausted = permanent || job.attempts >= job.maxAttempts',
      ],
    ],
    muerden: [
      [pruebas('apps/worker/tests/cola'), 'esperar la ventana de GitHub no gasta intentos'],
    ],
  },
  {
    id: 'H-38-devolver',
    que: 'el trabajo que espera la ventana de GitHub vuelve a quedarse con el intento que sumó al tomarlo',
    fichero: 'packages/db/src/queue.ts',
    cambios: [
      ['        ...(waited ? { attempts: sql`${backgroundJobs.attempts} - 1` } : {}),\n', ''],
    ],
    muerden: [
      [pruebas('apps/worker/tests/cola'), 'esperar la ventana de GitHub no gasta intentos'],
    ],
  },
]

// ---------------------------------------------------------------------------
// El motor. No hace falta tocarlo.
// ---------------------------------------------------------------------------

const sinColor = (texto) => texto.replace(/\x1b\[[0-9;]*m/g, '')
const lineas = (texto) => texto.split(/\r?\n/)

/**
 * Cuando algo no casa, la salida entera de lo que se ejecutó. Sin ella, un
 * «rojo por otro motivo» en CI solo se puede adivinar.
 */
function volcar(salida) {
  const resto = lineas(salida).filter((l) => l.trim())
  for (const l of resto.slice(-60)) console.log(`    | ${l}`)
}

function ejecutar({ cwd, args, programa }) {
  const r = spawnSync(programa ?? process.execPath, args, {
    cwd: join(RAIZ, cwd),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // Solo para `.cmd` en Windows; con `node` no hace falta shell y evitarlo
    // impide que un argumento con espacios se reinterprete.
    shell: Boolean(programa) && process.platform === 'win32',
    // Sin el resumen del job: el verificador escribe en él, y aquí se ejecuta
    // una vez por mutación.
    env: { ...process.env, FORCE_COLOR: '0', GITHUB_STEP_SUMMARY: '' },
  })
  return { status: r.status, salida: sinColor(`${r.stdout ?? ''}${r.stderr ?? ''}`) }
}

if (process.argv.includes('--listar')) {
  for (const m of CATALOGO) {
    console.log(`${m.id.padEnd(22)} ${m.que} · ${m.muerden.map(([c]) => c.nombre).join(', ')}`)
  }
  process.exit(0)
}

const pedidos = process.argv.slice(2)
const elegidas = pedidos.length ? CATALOGO.filter((m) => pedidos.includes(m.id)) : CATALOGO
const desconocidos = pedidos.filter((id) => !CATALOGO.some((m) => m.id === id))
if (desconocidos.length) {
  console.error(`No están en el catálogo: ${desconocidos.join(', ')}`)
  process.exit(2)
}
if (!elegidas.length) {
  console.error(
    'El catálogo está vacío. Cada comprobación que añadas necesita su entrada aquí (R-14).',
  )
  process.exit(1)
}

const originales = new Map()
function restaurarTodo() {
  for (const [ruta, contenido] of originales) writeFileSync(ruta, contenido)
}
process.on('SIGINT', () => {
  restaurarTodo()
  process.exit(130)
})

const fallos = []

// 1. Verde sin mutar, una vez por comprobación distinta.
const base = new Map()
for (const [comprobacion] of elegidas.flatMap((m) => m.muerden)) {
  if (base.has(comprobacion.nombre)) continue
  const { status, salida } = ejecutar(comprobacion)
  base.set(comprobacion.nombre, status === 0)
  console.log(`${status === 0 ? 'verde' : 'ROJO '} sin mutar · ${comprobacion.nombre}`)
  if (status !== 0) {
    fallos.push(`${comprobacion.nombre} ya está en rojo sin mutar nada`)
    volcar(salida)
  }
}
if (fallos.length) {
  console.error(`\n${fallos.join('\n')}\nSin un verde de partida, ningún rojo demuestra nada.`)
  process.exit(1)
}

// 2 y 3. Cada mutación, aplicada exactamente, y cada comprobación en rojo por su motivo.
for (const m of elegidas) {
  const ruta = join(RAIZ, m.fichero)
  const original = readFileSync(ruta, 'utf8')
  const eol = original.includes('\r\n') ? '\r\n' : '\n'
  const conEol = (texto) => texto.replace(/\r?\n/g, eol)

  let mutado = original
  const noAplica = []
  for (const [de, a] of m.cambios) {
    const buscado = conEol(de)
    const veces = mutado.split(buscado).length - 1
    if (veces !== 1) noAplica.push(`aparece ${veces} veces: ${de.split('\n')[0].trim()}`)
    else mutado = mutado.replace(buscado, () => conEol(a))
  }
  if (noAplica.length) {
    fallos.push(`${m.id}: el catálogo ya no corresponde con ${m.fichero} (${noAplica.join('; ')})`)
    console.log(`\nNO APLICA ${m.id} · ${noAplica.join('; ')}`)
    continue
  }

  console.log(`\n${m.id} · ${m.que}`)
  originales.set(ruta, original)
  writeFileSync(ruta, mutado)
  try {
    for (const [comprobacion, motivo] of m.muerden) {
      const { status, salida } = ejecutar(comprobacion)
      if (status === 0) {
        fallos.push(`${m.id}: ${comprobacion.nombre} sigue en verde con la mutación puesta`)
        console.log(`  SOBREVIVE ${comprobacion.nombre}`)
      } else if (!lineas(salida).some((l) => comprobacion.fallo.test(l) && l.includes(motivo))) {
        fallos.push(
          `${m.id}: ${comprobacion.nombre} sale en rojo, pero ninguna línea de fallo nombra «${motivo}»`,
        )
        console.log(`  ROJO POR OTRO MOTIVO ${comprobacion.nombre}`)
        volcar(salida)
      } else {
        console.log(`  muerde ${comprobacion.nombre} · ${motivo}`)
      }
    }
  } finally {
    writeFileSync(ruta, original)
    originales.delete(ruta)
    if (readFileSync(ruta, 'utf8') !== original) {
      console.error(`NO SE PUDO RESTAURAR ${m.fichero}`)
      process.exit(3)
    }
  }
}

const total = elegidas.reduce((n, m) => n + m.muerden.length, 0)
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    fallos.length
      ? `### Mutaciones: ${fallos.length} problemas\n\n${fallos.map((f) => `- ${f}`).join('\n')}\n`
      : `### Mutaciones: ${elegidas.length} mutaciones, ${total} comprobaciones en rojo por su motivo\n`,
  )
}

if (fallos.length) {
  console.error(`\n${fallos.length} problemas:\n- ${fallos.join('\n- ')}`)
  process.exit(1)
}
console.log(
  `\n${elegidas.length} mutaciones, ${total} comprobaciones en rojo por su motivo, todo restaurado.`,
)
