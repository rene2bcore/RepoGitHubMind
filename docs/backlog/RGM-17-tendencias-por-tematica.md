# RGM-17 · D3 · Tendencias por temática y biblioteca agrupada

**Identificador:** `RGM-17`
**Épica:** RGM-1
**Traza:** prompt maestro §27, §34, §55 (descubrimiento con GitHub Search, repositorios en tendencia), adelantado por [ADR-0014](../adr/0014-descubrimiento-adelantado-sin-oauth.md)
**Prioridad:** should-have · **Entrega:** final si cabe · **Spec:** [`specs/discovery`](../specs/discovery/spec.md), requisitos «Descubrimiento diario», «Tendencias como en GitHub», «Por temática, las que sigo primero», «Guardar desde las tendencias», «Coste acotado», «Mi biblioteca por temática» y «La pantalla de tendencias»

## Historia

> Como persona que sigue ciertos temas (desarrollo iOS, diseño web, agentes de IA), quiero ver los repositorios que están ganando estrellas en esos temas, como en github.com/trending pero agrupados por tema, y guardarlos con un clic, para enterarme de lo nuevo sin buscarlo.

## Criterios de aceptación

**CA-1 · Tendencias como en GitHub**
DADA la pantalla de tendencias
CUANDO elijo hoy, semana o mes, y opcionalmente un lenguaje
ENTONCES veo los repositorios que más estrellas ganaron en ese periodo, con «+N estrellas», y un enlace a la página equivalente de github.com/trending.

**CA-2 · Por temática**
DADAS las temáticas del catálogo
CUANDO miro las tendencias
ENTONCES aparecen agrupadas por temática (iOS, Android, componentes de interfaz, frameworks web, IA...), con las que sigo primero.

**CA-3 · Guardar con un clic**
DADO un repositorio en tendencia
CUANDO pulso «+ Guardar»
ENTONCES entra en mi biblioteca como si hubiera pegado su URL.

**CA-4 · Mi biblioteca por temática**
DADA mi biblioteca
CUANDO la agrupo por temática
ENTONCES veo mis repositorios bajo cada categoría del catálogo, con cuántos hay en cada una.

**CA-5 · Coste acotado**
DADO el descubrimiento diario
CUANDO entran repositorios nuevos al corpus
ENTONCES se analizan con IA como mucho los de un tope diario configurable.

## Fuera de alcance

- Leer la página de github.com/trending ([ADR-0014](../adr/0014-descubrimiento-adelantado-sin-oauth.md)).
- Recomendaciones personalizadas por historial (R2 completo).
