# Códigos postales de España

Todos los códigos postales de España con el municipio al que pertenecen (código INE) y unas coordenadas, sacados **solo de fuentes públicas** y regenerables con un comando.

| | |
|---|---|
| Códigos postales | **10.790** |
| Municipios | **8.132** (todos) |
| CP que comparten varios municipios | 1.864 |
| CP con coordenadas | 10.711 |
| Referencia | callejero del INE a 31-12-2025 |

> *English:* every Spanish postal code mapped to its municipality (INE code) and a centroid, built only from open official data (INE electoral-census street map + an open CC BY 4.0 estimate of postal-code areas). CSV in `datos/`, reproducible with `node generar.mjs`.

## Por qué existe

En España no hay una tabla oficial y gratuita de códigos postales. Los polígonos son de Correos: se podían descargar desde CartoCiudad hasta 2017, y hoy se venden. El INE no publica códigos postales como tal. Por eso cada cual acaba con listas de GeoNames, *scrapings* o tablas que se inventa un modelo de IA, y en cuanto se sale de las capitales fallan.

Pero el INE sí publica, gratis y dos veces al año, el **Callejero del Censo Electoral**, que trae **el código postal de cada tramo de calle de España**: 1,5 millones de tramos. Si se cuentan, sale qué CP existen y a qué municipio pertenece cada uno, y en qué proporción cuando un CP está repartido entre varios.

## Ficheros (`datos/`)

**`codigos_postales.csv`**: una fila por CP.

| columna | |
|---|---|
| `cp` | código postal (texto, 5 dígitos) |
| `cod_provincia`, `provincia` | por el prefijo del CP |
| `cod_ine_principal`, `municipio_principal` | el municipio con más calles en ese CP |
| `n_municipios` | en cuántos municipios hay calles con ese CP |
| `lat`, `lng` | centroide del área estimada del CP (ETRS89 ≈ WGS84); vacío si no hay área |
| `area_km2` | superficie del área estimada |

**`codigos_postales_municipios.csv`**: una fila por par CP-municipio (la relación de muchos a muchos).

| columna | |
|---|---|
| `cp`, `cod_ine`, `municipio`, `cod_provincia`, `provincia` | |
| `tramos` | tramos de calle de ese municipio con ese CP |
| `pct_tramos` | su porcentaje dentro del CP |
| `principal` | 1 si es el municipio con más tramos |

**`municipios.csv`**: una fila por municipio, con sus CP (`cps`, separados por espacios).

**`fuentes.json`**: qué ficheros se usaron, la fecha de referencia, el resumen y los CP que solo aparecen en las áreas estimadas.

## De dónde sale cada cosa

1. **CP → municipio**: [Callejero del Censo Electoral](https://www.ine.es/dyngs/DAB/es/index.htm?cid=1390), INE. Del fichero de tramos (`TRAM`) se leen la provincia y el municipio (columnas 1-5) y el CP (columnas 43-47). Se publica en enero y en julio.
2. **Nombres de municipio**: [Relación de municipios y sus códigos por provincias](https://www.ine.es/daco/daco42/codmun/), INE (`diccionarioAA.xlsx`). El artículo se pone delante («Guarda, A» → «A Guarda»).
3. **Coordenadas**: [«Códigos postales de España»](https://doi.org/10.5281/zenodo.23698418), de Diego Hernangómez (Zenodo, CC BY 4.0). Estima el área de cada CP a partir de las direcciones abiertas de **CartoCiudad** (IGN/CNIG) y los límites municipales. Se toma el centroide por área de cada polígono y se pasa de EPSG:25830 a lat/lng.

Son dos fuentes independientes, una del censo y otra de CartoCiudad, y coinciden en 10.711 CP. Las diferencias están en `fuentes.json`.

## Cómo se limpia

El callejero tiene erratas sueltas: un tramo con el CP de otro sitio. Se quitan con dos reglas:

- **Apariciones sueltas**: un municipio con 2 tramos o menos que además pesan menos del 5 % del CP. Ejemplo: un tramo de Puerto del Rosario dentro del 35500, que es Arrecife.
- **Erratas de provincia**: un municipio de otra provincia distinta a la del prefijo del CP, con 3 tramos o menos. Ejemplos: «15654 Tremp» y «56662», un prefijo que ni existe.
  - Se conservan los pueblos de frontera que de verdad usan el CP de la provincia vecina (el Condado de Treviño con 01xxx, Petilla de Aragón, La Molsosa).
  - También se conserva un municipio cuyo único CP es de la provincia vecina: Tresviso, en Cantabria, con 33554.

Los umbrales están arriba del todo en `generar.mjs`.

## Limitaciones (léelas)

- **No es la base de Correos.** Faltan los CP sin calles: apartados de correos, grandes destinatarios, organismos (por ejemplo 12070 o 28070). Un CP que no está aquí casi seguro que no es de una dirección postal normal.
- **Un CP puede ser de varios municipios** (1.864 lo son). El «principal» es el de más calles, no el de más vecinos. Si necesitas el municipio exacto de una dirección, usa la dirección, no solo el CP.
- **Las coordenadas son un centroide de un área estimada**, no la oficina de correos ni un punto oficial. Sirven para calcular distancias y pintar mapas a escala de barrio o pueblo. En CP muy grandes o con forma de U, el centroide puede caer fuera del área.
- La parte de coordenadas depende de la versión publicada en Zenodo, que no se actualiza al mismo ritmo que el callejero.

## Regenerar

```bash
npm install
node generar.mjs          # baja el callejero más reciente, el diccionario y las áreas a .cache/ y escribe datos/
```

Pide Node 22.5 o posterior (usa `node:sqlite` para leer el GeoPackage). Con los ficheros ya bajados:

```bash
node generar.mjs --callejero caj_esp_012026.zip --diccionario diccionario26.xlsx --gpkg codigos_postales_simplificado.gpkg
```

## ¿Lo usas? Cuéntanoslo

Es libre: úsalo para lo que quieras, también comercialmente, citando las fuentes. Solo te pedimos, como favor y no como condición, que **nos cuentes para qué lo usas**: abre una [discusión](../../discussions) o un *issue*. Nos ayuda a saber si merece la pena mantenerlo, y los errores que encuentres (un CP mal asignado, un pueblo que falta) mejoran los datos para todos.

## Licencia y atribución

- **Código** (`generar.mjs`): MIT.
- **Datos** (`datos/`): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es). Si los usas, cita las fuentes:
  - *Fuente: INE, Callejero del Censo Electoral y Relación de municipios y sus códigos por provincias.*
  - *Coordenadas: Hernangómez, D. (2026). Códigos postales de España (v1.0.0). Zenodo. https://doi.org/10.5281/zenodo.23698418, a partir de CartoCiudad (IGN/CNIG).*

Este conjunto de datos no es oficial y no lo respaldan ni el INE, ni el IGN, ni Correos.

---

Hecho por [**Gonzalo Muñoz Fernández**](https://itwasgonz.com) · [X: @itwasgonz](https://x.com/itwasgonz)
