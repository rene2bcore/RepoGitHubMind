#!/usr/bin/env node
/**
 * Contrasta la documentación viva contra el código.
 *
 * No genera nada: comprueba. La diferencia importa, porque un generador
 * produce documentos que nadie lee y que quedan bien aunque el código haga
 * otra cosa; esto falla cuando el documento y el código dejan de coincidir,
 * que es el único momento en que el documento importa.
 *
 * Se ejecuta con `node scripts/verificar-docs.mjs` y en CI. Sale con código 1
 * si encuentra una discrepancia, para que rompa la build en vez de avisar en un
 * log que nadie mira.
 *
 * Dos clases de comprobación:
 *
 * - Las **genéricas**, que vienen con el harness y valen para cualquier
 *   proyecto: placeholders sin rellenar, enlaces del README, AGENTS.md,
 *   pipefail en los workflows, trazabilidad con filas, ADRs con sus
 *   secciones, .env.example sin secretos, rutas de CLAUDE.md contra el
 *   contrato.
 * - Las **específicas del proyecto**, que se añaden abajo cuando hay un
 *   defecto real que prevenir, y no antes. Cada una cita el hallazgo o el ADR
 *   del que sale.
 *
 * Y una regla que no se negocia (R-14): toda comprobación que se añada aquí
 * se demuestra mutando el código a propósito y viendo que se pone en rojo
 * **por ese motivo**, y se registra en `scripts/mutaciones.mjs`. Una
 * comprobación que no se ha visto fallar no cuenta.
 */
import { appendFileSync, readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative } from 'node:path'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')
const problemas = []
const comprobaciones = []

const leer = (ruta) => readFileSync(join(RAIZ, ruta), 'utf8')

/**
 * Lee un fichero con los comentarios fuera.
 *
 * No es cosmética. En el proyecto de origen, cuatro comprobaciones se
 * satisfacían con un comentario: bastaba dejar el nombre de una función en un
 * JSDoc para que el verificador diera luz verde sobre código que hacía lo
 * contrario. Una comprobación que un comentario puede satisfacer no comprueba
 * nada.
 *
 * Viene para
 * JS/TS (`/* *\/` y `//`). Para Python, añade `.replace(/(^|[^'"])#.*$/gm, '$1')`
 * y las docstrings.
 */
const leerCodigo = (ruta) =>
  leer(ruta)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')

function comprobar(nombre, fn) {
  try {
    const detalle = fn()
    comprobaciones.push({ nombre, ok: true, detalle })
  } catch (error) {
    comprobaciones.push({ nombre, ok: false, detalle: error.message })
    problemas.push(`${nombre}: ${error.message}`)
  }
}

/** Ficheros versionados, preguntados a git y no recorriendo el disco. */
function ficherosVersionados() {
  return execFileSync('git', ['ls-files', '-z'], { cwd: RAIZ, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
}

// ---------------------------------------------------------------------------
// Genéricas
// ---------------------------------------------------------------------------

comprobar('No queda ningún placeholder del harness sin rellenar', () => {
  // El harness llega con marcas `[PON AQUÍ: ...]`. Una que se quede es un
  // fichero a medio configurar con apariencia de terminado: un workflow con
  // un comando inventado, un hook que protege una rama que no existe.
  // Se excluye este script y PLACEHOLDERS.md, que documentan la marca.
  const marca = /\[PON AQU[IÍ]:/
  const excluidos = new Set(['scripts/verificar-docs.mjs', 'PLACEHOLDERS.md'])
  const conMarca = []
  for (const fichero of ficherosVersionados()) {
    if (excluidos.has(fichero)) continue
    if (/\.(png|jpg|jpeg|gif|ico|pdf|woff2?|zip|sqlite3)$/i.test(fichero)) continue
    const ruta = join(RAIZ, fichero)
    if (!existsSync(ruta) || statSync(ruta).isDirectory()) continue
    const texto = readFileSync(ruta, 'utf8')
    const lineas = texto.split('\n')
    lineas.forEach((linea, i) => {
      if (marca.test(linea)) conMarca.push(`${fichero}:${i + 1}`)
    })
  }
  if (conMarca.length) {
    throw new Error(
      `placeholders sin rellenar: ${conMarca.slice(0, 10).join(', ')}${conMarca.length > 10 ? ` y ${conMarca.length - 10} más` : ''}`,
    )
  }
  return 'ninguno'
})

comprobar('AGENTS.md se puede leer en cualquier sistema', () => {
  // Era un symlink a `CLAUDE.md`, modo `120000` en el índice. Un symlink solo
  // se materializa donde el sistema lo permite: en Windows, con
  // `core.symlinks=false`, git escribe un fichero de texto cuyo contenido es
  // la cadena `CLAUDE.md`. Se comprueba el **modo en el índice**, no el
  // fichero del disco.
  const entrada = execFileSync('git', ['ls-files', '-s', 'AGENTS.md'], {
    cwd: RAIZ,
    encoding: 'utf8',
  }).trim()

  if (!entrada) throw new Error('AGENTS.md no está en el índice')

  const modo = entrada.split(/\s+/)[0]
  if (modo === '120000') {
    throw new Error('AGENTS.md ha vuelto a ser un symlink: en Windows se lee como texto suelto')
  }

  const contenido = leer('AGENTS.md')
  if (!contenido.includes('CLAUDE.md')) {
    throw new Error('AGENTS.md ya no apunta a CLAUDE.md')
  }

  return `modo ${modo}, apunta a CLAUDE.md`
})

comprobar('Los documentos que el README enlaza existen', () => {
  // Se derivan de los enlaces del README y no de una lista escrita a mano:
  // una lista a mano no falla cuando el README enlaza algo que no está.
  const readme = leer('README.md')
  const enlaces = [...readme.matchAll(/\]\((?!https?:|#|mailto:)([^)]+)\)/g)]
    .map((m) => m[1].split('#')[0].trim())
    .filter(Boolean)
    .map((ruta) => ruta.replace(/^\.\//, ''))

  const ausentes = [...new Set(enlaces)].filter((ruta) => !existsSync(join(RAIZ, ruta)))
  if (ausentes.length) throw new Error(`enlaces rotos: ${ausentes.join(', ')}`)

  // Los que tienen que existir siempre,
  // enlace o no: sin ellos el proyecto no se puede explicar ni verificar.
  const imprescindibles = [
    'CLAUDE.md',
    'REVIEW.md',
    'prompts.md',
    'docs/prd.md',
    'docs/architecture.md',
    'docs/data-model.md',
    'docs/traceability.md',
    'docs/hallazgos.md',
    'docs/api/openapi.json',
  ]
  const faltan = imprescindibles.filter((ruta) => !existsSync(join(RAIZ, ruta)))
  if (faltan.length) throw new Error(`faltan: ${faltan.join(', ')}`)

  return `${new Set(enlaces).size} enlaces del README`
})

comprobar('La matriz de trazabilidad tiene filas y cada fila sus columnas', () => {
  // Una matriz vacía o con filas a medias es la misma mentira que no tenerla:
  // dice que hay trazabilidad y no traza nada. Se exige la tabla con la
  // cabecera acordada y, en cada fila, las seis columnas. Las celdas pueden
  // ir en blanco («sin prueba», «no construido»): el hueco es información;
  // la fila corta, no.
  const texto = leer('docs/traceability.md')
  const cabecera = texto.match(
    /^\|\s*Ticket[^\n]*\|\s*Historia[^\n]*\|\s*Criterio[^\n]*\|\s*Spec[^\n]*\|\s*Prueba[^\n]*\|\s*C[oó]digo[^\n]*\|\s*$/m,
  )
  if (!cabecera) {
    throw new Error(
      'no se encuentra la cabecera `| Ticket | Historia | Criterio | Spec | Prueba | Código |`',
    )
  }
  const desde = texto.indexOf(cabecera[0])
  // La tabla termina en la primera línea que no empieza por `|`: lo que venga
  // después son otras tablas, con otras columnas, y no cuentan aquí.
  const datos = []
  for (const l of texto.slice(desde).split('\n').slice(1)) {
    if (!/^\|/.test(l.trim())) break
    if (/^\|[\s|:-]+\|$/.test(l.trim())) continue
    datos.push(l)
  }
  if (!datos.length) throw new Error('la matriz no tiene ninguna fila')
  const cortas = datos.filter((l) => l.trim().split('|').length - 2 < 6)
  if (cortas.length) throw new Error(`${cortas.length} fila(s) con menos de seis columnas`)
  return `${datos.length} filas`
})

comprobar('Cada ADR tiene contexto, decisión, estado y consecuencias', () => {
  // Un ADR sin alternativas o sin consecuencias es una nota, no una decisión
  // registrada. Se exigen las secciones que hacen que el documento sirva
  // dentro de un año: qué había, qué se decidió, qué se descartó y qué cuesta.
  const directorio = join(RAIZ, 'docs/adr')
  if (!existsSync(directorio)) throw new Error('no existe docs/adr/')
  const adrs = readdirSync(directorio).filter((f) => /^\d{4}-.+\.md$/.test(f))
  if (!adrs.length) throw new Error('no hay ningún ADR numerado en docs/adr/')

  const requeridas = ['Estado', 'Contexto', 'Decisi', 'Alternativas', 'Consecuencias']
  const incompletos = []
  for (const f of adrs) {
    const texto = leer(`docs/adr/${f}`)
    const faltan = requeridas.filter((s) => !new RegExp(`^##+\\s+${s}`, 'm').test(texto))
    if (faltan.length) incompletos.push(`${f} (sin ${faltan.join(', ')})`)
  }
  if (incompletos.length) throw new Error(`ADRs incompletos: ${incompletos.join('; ')}`)
  return `${adrs.length} ADRs`
})

comprobar('Ningún .env.example trae un valor que parezca real', () => {
  // El `.env.example` es el fichero que copia todo el que llega. Un secreto
  // real ahí es un secreto versionado. Se buscan las formas de token que se
  // conocen y cualquier valor largo y opaco en una variable con nombre de
  // secreto.
  const ejemplos = ficherosVersionados().filter((f) => /(^|\/)\.env\.example$/.test(f))
  if (!ejemplos.length) return 'no hay .env.example'

  const sospechosos = []
  const formasDeToken = /(sk-ant-|ghp_|gho_|github_pat_|AKIA[0-9A-Z]{12,}|xox[bap]-|-----BEGIN )/
  for (const f of ejemplos) {
    for (const [i, linea] of leer(f).split('\n').entries()) {
      const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
      if (!m) continue
      const [, clave, valorCrudo] = m
      const valor = valorCrudo.replace(/^['"]|['"]$/g, '').trim()
      if (formasDeToken.test(valor)) sospechosos.push(`${f}:${i + 1} ${clave}`)
      else if (
        /(SECRET|TOKEN|PASSWORD|KEY|PRIVATE)/.test(clave) &&
        /^[A-Za-z0-9+/=_-]{32,}$/.test(valor)
      ) {
        sospechosos.push(`${f}:${i + 1} ${clave}`)
      }
    }
  }
  if (sospechosos.length) throw new Error(`valores que parecen reales: ${sospechosos.join(', ')}`)
  return `${ejemplos.length} ficheros`
})

comprobar('La tabla de rutas de CLAUDE.md corresponde con el contrato', () => {
  // CLAUDE.md es lo primero que lee quien llega al repositorio, y la tabla de
  // rutas es lo que más rápido se desactualiza. Se contrasta contra el
  // contrato versionado, que a su vez CI contrasta contra el código: si las
  // tres cosas coinciden, la tabla dice la verdad.
  //
  // Si tu framework da una forma de listar las rutas reales (por ejemplo
  // `node ace list:routes --json`), contrasta contra eso además: es más
  // fuerte que contra el contrato.
  const documentadas = new Set(
    [...leer('CLAUDE.md').matchAll(/^\|\s*(GET|POST|PATCH|PUT|DELETE)\s*\|\s*`([^`]+)`/gm)].map(
      (m) => `${m[1]} ${m[2].replace(/\{([^}]+)\}/g, ':$1')}`,
    ),
  )
  if (!documentadas.size) throw new Error('no se encuentra la tabla de rutas en CLAUDE.md')

  const contrato = JSON.parse(leer('docs/api/openapi.json'))
  const enContrato = new Set(
    Object.entries(contrato.paths ?? {}).flatMap(([ruta, ops]) =>
      Object.keys(ops)
        .filter((m) => /^(get|post|put|patch|delete)$/i.test(m))
        .map((m) => `${m.toUpperCase()} ${ruta.replace(/\{([^}]+)\}/g, ':$1')}`),
    ),
  )
  if (!enContrato.size) throw new Error('el contrato no declara ninguna operación')

  const faltan = [...enContrato].filter((r) => !documentadas.has(r))
  const sobran = [...documentadas].filter((r) => !enContrato.has(r))
  if (faltan.length) throw new Error(`sin documentar en CLAUDE.md: ${faltan.join(', ')}`)
  if (sobran.length) throw new Error(`en CLAUDE.md pero fuera del contrato: ${sobran.join(', ')}`)

  return `${enContrato.size} rutas`
})

comprobar(
  'El contrato no repite ningún parámetro ni deja sin seguridad una operación protegida',
  () => {
    // OpenAPI exige que la pareja `name` + `in` sea única dentro de una
    // operación. Y `security: []` **no** es «no se ha dicho nada» sino «esta
    // ruta es pública»: en el origen, el contrato declaró públicas dos rutas
    // protegidas durante un día. Las rutas protegidas se declaran en CLAUDE.md
    // con «sí» en la columna Auth, y aquí se contrastan.
    const contrato = JSON.parse(leer('docs/api/openapi.json'))
    const protegidas = new Set(
      [
        ...leer('CLAUDE.md').matchAll(
          /^\|\s*(GET|POST|PATCH|PUT|DELETE)\s*\|\s*`([^`]+)`\s*\|\s*s[ií]\s*\|/gim,
        ),
      ].map((m) => `${m[1].toUpperCase()} ${m[2].replace(/\{([^}]+)\}/g, ':$1')}`),
    )

    const repetidos = []
    const publicasQueNo = []
    for (const [ruta, operaciones] of Object.entries(contrato.paths ?? {})) {
      for (const [metodo, operacion] of Object.entries(operaciones)) {
        if (!/^(get|post|put|patch|delete)$/i.test(metodo)) continue
        const clave = `${metodo.toUpperCase()} ${ruta.replace(/\{([^}]+)\}/g, ':$1')}`
        const vistos = new Set()
        for (const { name, in: donde } of operacion.parameters ?? []) {
          const k = `${donde}:${name}`
          if (vistos.has(k)) repetidos.push(`${clave} -> ${k}`)
          vistos.add(k)
        }
        if (protegidas.has(clave)) {
          const seguridad = operacion.security ?? contrato.security ?? []
          if (!seguridad.length) publicasQueNo.push(clave)
        }
      }
    }
    if (repetidos.length)
      throw new Error(`parámetros repetidos: ${[...new Set(repetidos)].join(', ')}`)
    if (publicasQueNo.length)
      throw new Error(`el contrato las declara públicas: ${publicasQueNo.join(', ')}`)
    return `${protegidas.size} rutas protegidas con esquema de seguridad`
  },
)

comprobar('Toda tubería de un workflow declara pipefail', () => {
  // R-06: se verifica por código de salida, nunca por la última línea. Una
  // tubería devuelve el código de su último comando, así que `npm test | tee`
  // sale 0 aunque la suite falle. En Actions, un `run:` sin `shell:` explícito
  // corre con `bash -e`, **sin** `pipefail`: la tubería tapa el rojo en
  // silencio.
  //
  // Se leen los workflows como texto estructurado por pasos: cada bloque
  // `run:` se recorta y se le quitan comentarios y cadenas entre comillas
  // antes de buscar la tubería, porque el `|` de un filtro de `jq` no es una
  // tubería del shell. Sin dependencia de un parser YAML a propósito: el
  // verificador corre desde la raíz, donde no hay `node_modules`.
  const directorio = join(RAIZ, '.github', 'workflows')
  if (!existsSync(directorio)) throw new Error('no existe .github/workflows/')
  const conTuberia = /(^|[^|])\|(?!\|)/
  const sinCadenas = (linea) =>
    linea
      .replace(/'[^']*'/g, "''")
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/(^|\s)#.*$/, '$1')

  let revisados = 0
  const sinPipefail = []
  for (const fichero of readdirSync(directorio).filter((f) => /\.ya?ml$/.test(f))) {
    const texto = leer(`.github/workflows/${fichero}`)
    // Con `shell: bash` explícito a nivel de workflow, Actions ya añade
    // `-o pipefail` en todos los pasos.
    if (/^\s*defaults:\s*\n\s*run:\s*\n\s*shell:\s*bash\s*$/m.test(texto)) continue
    const lineas = texto.split('\n')
    for (let i = 0; i < lineas.length; i++) {
      const m = lineas[i].match(/^(\s*)(?:-\s+)?run:\s*(\|[-+]?|>[-+]?)?\s*(.*)$/)
      if (!m) continue
      const sangria = m[1].length
      let cuerpo = m[3] ? [m[3]] : []
      if (m[2]) {
        cuerpo = []
        for (let j = i + 1; j < lineas.length; j++) {
          const l = lineas[j]
          if (l.trim() === '') {
            cuerpo.push('')
            continue
          }
          const s = l.match(/^\s*/)[0].length
          if (s <= sangria) break
          cuerpo.push(l)
        }
      }
      const run = cuerpo.join('\n')
      if (!cuerpo.map(sinCadenas).some((l) => conTuberia.test(l))) continue
      // Un `shell: bash` en el mismo paso también cubre.
      const pasoDesde = Math.max(0, i - 12)
      const contextoPaso = lineas.slice(pasoDesde, i + cuerpo.length + 4).join('\n')
      if (/^\s*shell:\s*bash\s*$/m.test(contextoPaso)) continue
      revisados++
      if (!/\bset\s+-[a-z]*o\s+pipefail\b|\bset\s+-o\s+pipefail\b/.test(run)) {
        sinPipefail.push(`${fichero}:${i + 1}`)
      }
    }
  }

  if (!revisados)
    throw new Error('no se encontró ningún paso con tubería: la lectura dejó de ver algo')
  if (sinPipefail.length) throw new Error(`sin pipefail: ${sinPipefail.join('; ')}`)
  return `${revisados} pasos con tubería, todos con pipefail`
})

comprobar('Toda acción de un workflow va fijada por SHA, con su versión al lado', () => {
  // S13, cadena de suministro. Una etiqueta como `@v7` la mueve quien controle
  // el repositorio de la acción, y el siguiente push ejecuta otro código con
  // el token del job. Por SHA completo no cambia. El comentario `# v7.0.1` es
  // lo que lee una persona y lo que Dependabot reescribe al subir el SHA.
  // `./` es una acción del propio repositorio; `docker://` va por digest.
  const directorio = join(RAIZ, '.github', 'workflows')
  const sueltas = []
  let revisadas = 0
  for (const fichero of readdirSync(directorio).filter((f) => /\.ya?ml$/.test(f))) {
    leer(`.github/workflows/${fichero}`)
      .split('\n')
      .forEach((linea, i) => {
        const m = linea.match(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/)
        if (!m) return
        revisadas++
        const [, ref, resto] = m
        if (ref.startsWith('./')) return
        if (/^docker:\/\/[^@\s]+@sha256:[0-9a-f]{64}$/.test(ref)) return
        if (
          /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ref) &&
          /^\s+#\s+v\d+\.\d+\.\d+\s*$/.test(resto)
        )
          return
        sueltas.push(`${fichero}:${i + 1} ${ref}`)
      })
  }
  if (!revisadas) throw new Error('no se encontró ningún `uses:`: la lectura dejó de ver algo')
  if (sueltas.length) throw new Error(`sin fijar por SHA con su versión: ${sueltas.join('; ')}`)
  return `${revisadas} acciones, todas por SHA`
})

comprobar('Las imágenes que lanzan los scripts de CI van fijadas por digest', () => {
  // Trivy, gitleaks y el canario del escaneo se lanzan con `docker run`, y ahí
  // Dependabot no mira. Por etiqueta, el escáner podría cambiar sin que nadie
  // lo viera, y el canario dejar de tener los CRITICAL que prueban que el
  // escaneo muerde.
  const constantes = {
    'scripts/escanear-imagenes.sh': 'TRIVY',
    'scripts/buscar-secretos.sh': 'GITLEAKS',
    'scripts/probar-escaneo.sh': 'CANARIO',
  }
  const malas = []
  for (const [fichero, nombre] of Object.entries(constantes)) {
    const m = leer(fichero).match(new RegExp(`^${nombre}='([^']+)'$`, 'm'))
    if (!m) malas.push(`${fichero} no declara ${nombre}`)
    else if (!/@sha256:[0-9a-f]{64}$/.test(m[1])) malas.push(`${fichero}: ${nombre}=${m[1]}`)
  }
  if (malas.length) throw new Error(`sin digest: ${malas.join('; ')}`)
  return `${Object.keys(constantes).length} imágenes, todas por digest`
})

comprobar('Toda excepción de Trivy dice qué paquete, por qué y cuándo caduca', () => {
  // `.trivyignore.yaml`. Una excepción por CVE a secas taparía el mismo fallo
  // en cualquier otro paquete: va acotada por `purls` o `paths`. Una sin fecha
  // se queda para siempre: Trivy deja de aplicarla el día de su
  // `expired_at`, y desde ese día el job de imágenes vuelve a fallar hasta
  // que alguien la revise. Más de un año es lo mismo que ninguna fecha. Sin
  // parser YAML, como el resto del verificador: cada entrada empieza por
  // `- id:` y sus campos van debajo.
  const entradas = leer('.trivyignore.yaml')
    .split(/^\s*-\s+id:\s*/m)
    .slice(1)
  const malas = []
  for (const entrada of entradas) {
    const id = entrada.split('\n')[0].trim()
    if (!/^\s+(purls|paths):\s*\n\s+-\s+\S/m.test(entrada))
      malas.push(`${id} sin acotar a un paquete (purls o paths)`)
    if (!/^\s+statement:\s*\S/m.test(entrada)) malas.push(`${id} sin motivo (statement)`)
    const fecha = entrada.match(/^\s+expired_at:\s*(\d{4}-\d{2}-\d{2})\s*$/m)
    if (!fecha) malas.push(`${id} sin caducidad (expired_at)`)
    else if (new Date(fecha[1]) - Date.now() > 366 * 24 * 3600 * 1000)
      malas.push(`${id} caduca a más de un año (${fecha[1]})`)
  }
  if (malas.length) throw new Error(malas.join('; '))
  return entradas.length
    ? `${entradas.length} excepciones, acotadas, con motivo y fecha`
    : 'ninguna excepción'
})

comprobar('Toda excepción a la edad mínima de pnpm dice por qué y hasta cuándo', () => {
  // `minimumReleaseAge` en pnpm-workspace.yaml: pnpm no resuelve versiones de
  // menos de siete días. Cada paquete de `minimumReleaseAgeExclude` lleva un
  // comentario `- paquete (hasta AAAA-MM-DD): motivo`, y pasada la fecha esto
  // falla hasta que alguien lo quite: una excepción sin vigilante se queda.
  const texto = leer('pnpm-workspace.yaml')
  const lista = texto.match(/^minimumReleaseAgeExclude:\s*\n((?:\s+-\s+.+\n?)+)/m)
  if (!lista) return 'ninguna excepción'
  const paquetes = [...lista[1].matchAll(/^\s+-\s+(\S+)/gm)].map((m) => m[1])
  const hoy = new Date().toISOString().slice(0, 10)
  const malas = []
  for (const paquete of paquetes) {
    const escapado = paquete.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    const nota = texto.match(
      new RegExp(`^#\\s+-\\s+${escapado}\\s+\\(hasta (\\d{4}-\\d{2}-\\d{2})\\):\\s*\\S`, 'm'),
    )
    if (!nota) malas.push(`${paquete} sin motivo ni fecha`)
    else if (nota[1] < hoy) malas.push(`${paquete} caducó el ${nota[1]}: se quita de la lista`)
  }
  if (malas.length) throw new Error(malas.join('; '))
  return `${paquetes.length} excepciones, con motivo y fecha`
})

comprobar('Ningún checkout deja la credencial de git en el runner', () => {
  // Auditoría S14 (9b): `actions/checkout` guarda el token del job en
  // `.git/config` por defecto. En el job del revisor corre un modelo sobre un
  // diff que no es de confianza; una inyección que le hiciera leer ese
  // fichero lo publicaría en el comentario del PR. Ningún job hace push.
  const directorio = join(RAIZ, '.github', 'workflows')
  const sinQuitar = []
  let revisados = 0
  for (const fichero of readdirSync(directorio).filter((f) => /\.ya?ml$/.test(f))) {
    const lineas = leer(`.github/workflows/${fichero}`).split('\n')
    lineas.forEach((linea, i) => {
      const m = linea.match(/^(\s*)-\s+uses:\s*actions\/checkout@/)
      if (!m) return
      revisados++
      const sangria = `${m[1]}  `
      const bloque = []
      for (let j = i + 1; j < lineas.length && lineas[j].startsWith(sangria); j++)
        bloque.push(lineas[j])
      if (!bloque.some((l) => /^\s+persist-credentials:\s*false\s*$/.test(l)))
        sinQuitar.push(`${fichero}:${i + 1}`)
    })
  }
  if (!revisados) throw new Error('no se encontró ningún checkout: la lectura dejó de ver algo')
  if (sinQuitar.length)
    throw new Error(`checkout sin persist-credentials: false: ${sinQuitar.join('; ')}`)
  return `${revisados} checkouts, todos sin credencial persistida`
})

comprobar('Los puertos que publica Docker solo escuchan en 127.0.0.1', () => {
  // Auditoría S14 (9a): `'5434:5432'` publica en todas las interfaces, y en
  // una red compartida cualquiera entraba en la base de desarrollo con
  // `rgm`/`rgm`. En Linux, Docker además se salta ufw. En producción la web
  // solo escucha en 127.0.0.1 y entra por Cloudflare Tunnel.
  const abiertos = []
  let revisados = 0
  for (const fichero of readdirSync(join(RAIZ, 'docker')).filter((f) => /\.ya?ml$/.test(f))) {
    const lineas = leer(`docker/${fichero}`).split('\n')
    lineas.forEach((linea, i) => {
      const m = linea.match(/^(\s*)ports:\s*$/)
      if (!m) return
      for (let j = i + 1; j < lineas.length; j++) {
        const item = lineas[j].match(/^\s*-\s*['"]?([^'"\s]+)/)
        if (!item || lineas[j].search(/\S/) <= m[1].length) break
        revisados++
        if (!item[1].startsWith('127.0.0.1:')) abiertos.push(`${fichero}:${j + 1} ${item[1]}`)
      }
    })
  }
  if (!revisados)
    throw new Error('no se encontró ningún puerto publicado: la lectura dejó de ver algo')
  if (abiertos.length) throw new Error(`publicados en todas las interfaces: ${abiertos.join('; ')}`)
  return `${revisados} puertos, todos en 127.0.0.1`
})

comprobar('Ningún componente usa un color fuera de los tokens', () => {
  // S12. Los colores salen de los tokens de `apps/web/src/app/globals.css`, con
  // su modo oscuro y su contraste medido por axe. Un `text-white` o un `#hex`
  // en un componente se salta las dos cosas: en oscuro, un `text-white` sobre
  // el rojo de peligro quedaba por debajo de 3:1 (H-29).
  //
  // Se mira el TypeScript y el CSS de `apps/web/src`. En el CSS, un color
  // literal solo cabe en la definición de un token (`--color-…`). En el
  // TypeScript no cabe ninguno: ni clases de la paleta de Tailwind, ni `#hex`,
  // `rgb()` y parecidos, ni colores con nombre en `style`, `fill` o `stroke`.
  // La única excepción son las dos líneas exactas de `themeColor` del layout,
  // que Next necesita en literal y tienen que ser `--color-bg` en claro y en
  // oscuro. Los comentarios se quitan antes de mirar, pero no un `//` dentro de
  // un atributo (`href="//x"`), que se llevaría la clase de al lado.
  const paleta =
    /\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|placeholder|caret|accent|decoration|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/
  const literal = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|lab|lch|color-mix)\(/
  const nombres =
    'white|black|red|green|blue|gray|grey|yellow|orange|purple|pink|brown|silver|navy|maroon|teal|olive|lime|aqua|fuchsia|gold'
  const conNombreTs = new RegExp(
    `\\b(?:color|fill|stroke|background|backgroundColor|borderColor|outlineColor)\\s*[:=]\\s*\\{?\\s*['"](?:${nombres})['"]`,
    'i',
  )
  const conNombreCss = new RegExp(`:\\s*(?:[^;]*\\s)?(?:${nombres})\\s*(?:;|$)`, 'i')
  const themeColor =
    /^\s*\{ media: '\(prefers-color-scheme: (?:light|dark)\)', color: '#[0-9a-fA-F]{6}' \},$/
  const sinComentarios = (texto) =>
    texto
      .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
      .replace(/(^|\s)\/\/.*$/gm, '$1')
  const sueltos = []
  const ficheros = ficherosVersionados().filter(
    (f) => /^apps\/web\/src\/.+\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f),
  )
  for (const fichero of ficheros) {
    const css = fichero.endsWith('.css')
    sinComentarios(leer(fichero))
      .split('\n')
      .forEach((linea, i) => {
        if (css) {
          if (/^\s*--color-[\w-]+\s*:/.test(linea)) return
          if (!literal.test(linea) && !conNombreCss.test(linea)) return
        } else {
          if (fichero === 'apps/web/src/app/layout.tsx' && themeColor.test(linea)) return
          if (!paleta.test(linea) && !literal.test(linea) && !conNombreTs.test(linea)) return
        }
        sueltos.push(`${fichero}:${i + 1} ${linea.trim().slice(0, 60)}`)
      })
  }
  const css = leer('apps/web/src/app/globals.css')
  const fondos = [...css.matchAll(/--color-bg:\s*(#[0-9a-fA-F]{3,8})/g)].map((m) => m[1])
  const tema = [
    ...leer('apps/web/src/app/layout.tsx').matchAll(/color:\s*'(#[0-9a-fA-F]{3,8})'/g),
  ].map((m) => m[1])
  if (fondos.length !== 2 || tema.join() !== fondos.join())
    sueltos.push(`layout.tsx themeColor ${tema.join(', ')} no es --color-bg ${fondos.join(', ')}`)
  if (sueltos.length) throw new Error(`colores fuera de los tokens: ${sueltos.join('; ')}`)
  return `${ficheros.length} ficheros, todos con tokens`
})

comprobar('Cada hallazgo abierto dice cómo se reproduce y qué lo vigila', () => {
  // Un hallazgo sin reproducción es una sospecha; uno sin vigilante vuelve
  // solo. En el origen volvieron nueve al cambiar de rama. Se exige que cada
  // entrada `## H-nn` lleve las dos líneas, y que las cerradas digan en qué
  // rama o commit se cerraron.
  const texto = leer('docs/hallazgos.md')
  const entradas = texto.split(/^## (?=H-\d+)/m).slice(1)
  if (!entradas.length) return 'sin hallazgos todavía'
  const incompletos = []
  for (const e of entradas) {
    const id = e.match(/^H-\d+/)[0]
    const faltan = []
    if (!/\*\*Reproducci[oó]n:?\*\*/i.test(e)) faltan.push('Reproducción')
    if (!/\*\*Qu[eé] lo vigila:?\*\*/i.test(e)) faltan.push('Qué lo vigila')
    if (!/\*\*Estado:?\*\*/i.test(e)) faltan.push('Estado')
    if (faltan.length) incompletos.push(`${id} (sin ${faltan.join(', ')})`)
  }
  if (incompletos.length) throw new Error(`hallazgos incompletos: ${incompletos.join('; ')}`)
  return `${entradas.length} hallazgos`
})

// ---------------------------------------------------------------------------
// Comprobaciones específicas del proyecto
//
// Se añaden cuando hay un defecto real que prevenir, citando el hallazgo o el
// ADR, y **con su entrada en scripts/mutaciones.mjs**. Dos ejemplos de la
// forma, tomados del proyecto de origen y comentados porque no aplican aquí:
//
// comprobar('Las pruebas no pueden escribir sobre la base de desarrollo', () => {
//   // ADR-0003. Se exige que la elección del fichero dependa del entorno y
//   // que la conexión use esa variable; comprobar solo que la cadena aparece
//   // lo satisfacía un comentario, y comprobar solo que existe el fichero de
//   // test lo satisfacía una constante muerta.
//   const config = leerCodigo('backend/config/database.ts')
//   const eleccion = config.match(/const\s+(\w+)\s*=\s*app\.inTest\s*\?\s*'([^']+)'\s*:\s*'([^']+)'/)
//   if (!eleccion) throw new Error('config/database.ts no elige el fichero según el entorno')
//   const [, variable, enTest, fuera] = eleccion
//   if (enTest === fuera) throw new Error('el fichero de test y el de desarrollo son el mismo')
//   if (!new RegExp(`filename:\\s*app\\.tmpPath\\(${variable}\\)`).test(config)) {
//     throw new Error(`la conexión no usa \`${variable}\``)
//   }
//   return `${enTest} en test, ${fuera} fuera`
// })
//
// comprobar('El volcado de depuración va apagado salvo que se encienda', () => {
//   // ADR-0004. El valor tiene que ser **exactamente** la expresión que
//   // decide el ADR: una lista negra («ni true, ni inProduction») la pasaba
//   // `env.get(...) || !app.inTest` dejando el volcado encendido.
//   const handler = leerCodigo('backend/app/exceptions/handler.ts')
//   const debug = handler.match(/protected debug = (.+)/)
//   if (!debug) throw new Error('el handler no declara `debug`')
//   const valor = debug[1].trim().replace(/;$/, '')
//   if (valor !== "env.get('DEBUG_HTTP_ERRORS', false)") {
//     throw new Error(`\`debug\` vale \`${valor}\`, y debe ser env.get('DEBUG_HTTP_ERRORS', false)`)
//   }
//   return 'apagado'
// })
// ---------------------------------------------------------------------------

comprobar('Las pruebas no pueden escribir sobre la base de desarrollo', () => {
  // ADR-0003. Se exige que la elección dependa del entorno, que en `test` no
  // haya forma de caer sobre `DATABASE_URL`, que la conexión use esa elección
  // y que el arranque de la suite de integración compruebe el entorno.
  // Comprobar solo que la cadena aparece lo satisfacía un comentario, y por
  // eso se lee el código sin ellos.
  const cliente = leerCodigo('packages/db/src/client.ts')
  const eleccion = cliente.match(/const url = env\.NODE_ENV === 'test' \? env\.(\w+) : env\.(\w+)/)
  if (!eleccion) throw new Error('packages/db/src/client.ts no elige la base según NODE_ENV')
  const [, enTest, fuera] = eleccion
  if (enTest === fuera) throw new Error('la base de pruebas y la de desarrollo son la misma')
  if (enTest !== 'DATABASE_URL_TEST') throw new Error(`en test se usa \`${enTest}\``)
  if (!/postgres\(databaseUrlForEnv\(\)/.test(cliente)) {
    throw new Error('la conexión no usa `databaseUrlForEnv()`')
  }
  const arranque = leerCodigo('vitest.global.integration.ts')
  if (!/process\.env\.NODE_ENV !== 'test'/.test(arranque)) {
    throw new Error('vitest.global.integration.ts no comprueba que NODE_ENV sea test')
  }
  return `${enTest} en test, ${fuera} fuera`
})

comprobar('El volcado de depuración va apagado salvo que se encienda', () => {
  // ADR-0004. La rama sin depuración tiene que ser **exactamente** el cuerpo
  // cerrado, y la variable un booleano con tipo: como cadena, `'false'` es
  // truthy y el volcado quedaría encendido con el `.env.example` diciendo
  // `false`.
  const http = leerCodigo('apps/web/src/lib/http.ts')
  if (!/const debug = readEnv\(\)\.DEBUG_HTTP_ERRORS/.test(http)) {
    throw new Error('http.ts no decide el volcado con `readEnv().DEBUG_HTTP_ERRORS`')
  }
  if (!/const body = debug\s*\?[\s\S]*?:\s*INTERNAL_ERROR_BODY/.test(http)) {
    throw new Error('sin DEBUG_HTTP_ERRORS el cuerpo del 500 no es INTERNAL_ERROR_BODY')
  }
  const env = leerCodigo('packages/shared/src/env.ts')
  if (!/DEBUG_HTTP_ERRORS: bool,/.test(env) || !/\.default\('false'\)/.test(env)) {
    throw new Error('DEBUG_HTTP_ERRORS no es un booleano con tipo apagado por defecto')
  }
  const ejemplo = leer('.env.example')
  if (!/^DEBUG_HTTP_ERRORS=false$/m.test(ejemplo)) {
    throw new Error('.env.example no deja DEBUG_HTTP_ERRORS=false')
  }
  return 'apagado'
})

comprobar('El worker no escribe un error crudo en el log', () => {
  // H-30. Node imprime un error con todas sus propiedades, y un
  // `DrizzleQueryError` lleva en `params` los valores de la consulta: README,
  // análisis, tokens. Un `console.*` del worker que reciba el error tal cual,
  // como argumento, lo saca entero; tiene que pasar antes por `paraElLog` o
  // `mensajeSinDatos`, o quedarse en `error.message`.
  const crudos = []
  for (const fichero of ficherosVersionados()) {
    if (!/^apps\/worker\/src\/.+\.ts$/.test(fichero)) continue
    const texto = leerCodigo(fichero)
    for (const llamada of texto.matchAll(/console\.(error|warn|log|info)\(/g)) {
      let nivel = 1
      let fin = llamada.index + llamada[0].length
      while (nivel > 0 && fin < texto.length) {
        if (texto[fin] === '(') nivel += 1
        if (texto[fin] === ')') nivel -= 1
        fin += 1
      }
      const argumentos = texto.slice(llamada.index + llamada[0].length, fin - 1)
      if (/(^|,)\s*(error|err|e)\s*(,|$)/.test(argumentos.trim())) {
        crudos.push(`${fichero} · ${texto.slice(llamada.index, fin).replace(/\s+/g, ' ')}`)
      }
    }
  }
  if (crudos.length) throw new Error(`error crudo en el log: ${crudos.join(', ')}`)
  return 'cada error pasa por paraElLog o mensajeSinDatos'
})

comprobar('El diagrama de data-model.md tiene las tablas y columnas del esquema', () => {
  // H-35. El diagrama dibujó durante tres historias un `background_jobs.user_id`
  // que el esquema nunca tuvo, y le faltaba `max_attempts`. Se contrasta cada
  // tabla de `pgTable` con su bloque del `erDiagram`; una tabla puede quedar
  // fuera solo si el texto la nombra como «(no dibujada)».
  const esquema = new Map()
  for (const trozo of leerCodigo('packages/db/src/schema.ts')
    .split(/pgTable\(\s*'/)
    .slice(1)) {
    const inicio = trozo.indexOf('{')
    let fin = inicio
    for (let nivel = 0; fin < trozo.length; fin += 1) {
      if (trozo[fin] === '{') nivel += 1
      else if (trozo[fin] === '}' && --nivel === 0) break
    }
    const columnas = [...trozo.slice(inicio, fin).matchAll(/^\s+\w+: \w+\(\s*'(\w+)'/gm)]
    esquema.set(
      trozo.match(/^(\w+)'/)[1],
      columnas.map((m) => m[1]),
    )
  }
  if (!esquema.size) throw new Error('no se encuentra ningún pgTable en el esquema')

  const documento = leer('docs/data-model.md')
  const diagrama = documento.match(/```mermaid\r?\n(erDiagram[\s\S]*?)```/)
  if (!diagrama) throw new Error('docs/data-model.md no tiene el erDiagram')
  const dibujadas = new Map()
  for (const m of diagrama[1].matchAll(/^ {4}(\w+) \{\r?\n([\s\S]*?)^ {4}\}/gm)) {
    dibujadas.set(
      m[1],
      [...m[2].matchAll(/^\s+\S+ (\w+)/gm)].map((c) => c[1]),
    )
  }
  const sinDibujar = new Set([...documento.matchAll(/`(\w+)` \(no dibujada\)/g)].map((m) => m[1]))

  const discrepancias = []
  for (const [tabla, columnas] of esquema) {
    const dibujo = dibujadas.get(tabla)
    if (!dibujo) {
      if (!sinDibujar.has(tabla)) discrepancias.push(`${tabla} sin dibujar`)
      continue
    }
    const faltan = columnas.filter((c) => !dibujo.includes(c))
    const sobran = dibujo.filter((c) => !columnas.includes(c))
    if (faltan.length) discrepancias.push(`${tabla} sin ${faltan.join(', ')}`)
    if (sobran.length) discrepancias.push(`${tabla} dibuja ${sobran.join(', ')}, que no existe`)
  }
  for (const tabla of dibujadas.keys()) {
    if (!esquema.has(tabla)) discrepancias.push(`${tabla} dibujada y no está en el esquema`)
  }
  if (discrepancias.length) throw new Error(discrepancias.join('; '))
  return `${dibujadas.size} tablas dibujadas, ${sinDibujar.size} fuera a propósito`
})

comprobar('Ningún documento vivo habla del código como si faltara', () => {
  // H-37. `architecture.md` y `runbooks.md` siguieron diciendo «no hay
  // código» tres entregas después de que lo hubiera, y el primero dibujaba
  // una cola y unos módulos que nunca existieron; no lo vio CI, sino la
  // revisión de LIDR de la primera entrega. Se rechazan las frases de antes
  // del código en `docs/` y en los documentos de la raíz. Los históricos
  // quedan fuera: hallazgos, ADR, prompts y el changelog cuentan lo que era
  // verdad en su fecha.
  const frases =
    /(?:todavía )?no hay código|(?:una vez|cuando) exista el código|hasta que exista `?package\.json`?/i
  const historicos = /^(?:docs\/(?:hallazgos\.md|adr\/|prompts\/)|prompts\.md$|CHANGELOG\.md$)/
  const vivos = ficherosVersionados().filter(
    (f) => f.endsWith('.md') && (f.startsWith('docs/') || !f.includes('/')) && !historicos.test(f),
  )
  const encontradas = []
  for (const f of vivos) {
    leer(f)
      .split('\n')
      .forEach((linea, i) => {
        const m = linea.match(frases)
        if (m) encontradas.push(`${f}:${i + 1} «${m[0]}»`)
      })
  }
  if (encontradas.length) throw new Error(`frases de antes del código: ${encontradas.join('; ')}`)
  return `${vivos.length} documentos, ninguno dice que falta el código`
})

// ---------------------------------------------------------------------------
// Salida
// ---------------------------------------------------------------------------

for (const { nombre, ok, detalle } of comprobaciones) {
  console.log(`${ok ? 'OK  ' : 'FALLA'}  ${nombre}${detalle ? ` · ${detalle}` : ''}`)
}

// En CI, la tabla va también al resumen del job: un «FALLA» que solo está en
// el log obliga a abrirlo para saber qué pasó.
if (process.env.GITHUB_STEP_SUMMARY) {
  const celda = (texto) =>
    String(texto ?? '')
      .replace(/\|/g, '\\|')
      .replace(/\r?\n/g, ' ')
  const filas = [...comprobaciones].sort((a, b) => Number(a.ok) - Number(b.ok))
  const titulo = problemas.length ? `${problemas.length} en rojo` : 'todo en verde'
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      `### Documentación contra código: ${titulo}`,
      '',
      '| | Comprobación | Detalle |',
      '|---|---|---|',
      ...filas.map(
        (c) => `| ${c.ok ? 'OK' : '**FALLA**'} | ${celda(c.nombre)} | ${celda(c.detalle)} |`,
      ),
      '',
    ].join('\n'),
  )
}

if (problemas.length) {
  console.error(`\n${problemas.length} discrepancia(s) entre la documentación y el código.`)
  process.exit(1)
}

console.log('\nLa documentación corresponde con el código.')
