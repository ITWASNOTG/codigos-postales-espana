# Códigos postales de España

Todos los códigos postales de España, cada uno con su municipio (código INE) y unas coordenadas. Sale todo de datos públicos y se regenera con un comando.

10.790 códigos postales, los 8.132 municipios, 1.864 CP repartidos entre más de un municipio y 10.711 con coordenadas. El callejero que uso es el del INE a 31-12-2025.

> *English:* every Spanish postal code with its municipality (INE code) and a centroid, built only from open data (INE's electoral census street map plus an open CC BY 4.0 estimate of postal code areas). CSVs in `datos/`, rebuild with `node generar.mjs`.

## Por qué lo he hecho

Necesitaba saber a qué municipio pertenece cada código postal de España y me encontré con que no hay ningún conjunto de datos abierto que lo diga. Correos tiene los polígonos, pero los vende; se podían bajar de CartoCiudad hasta 2017 y luego se cerró. El INE no publica códigos postales. Lo que circula por ahí son listas de GeoNames o tablas sacadas a mano que fallan en cuanto sales de las capitales. Yo mismo estaba usando un modelo de IA para asignar zonas y me colaba códigos postales que existían, sí, pero eran de otro pueblo.

Mirando el MCP que acaba de sacar el INE (que no tiene códigos postales, por cierto) me puse a revisar qué más publica, y ahí estaba el callejero del censo electoral. Trae el código postal de cada tramo de calle de España, 1,5 millones de tramos. Si los cuentas, sabes qué códigos postales existen, de qué municipio es cada uno y, cuando uno está repartido entre varios pueblos, cuánto le toca a cada uno.

Lo he montado para mí, pero me pareció que más gente podría construir cosas encima, así que aquí está.

## Los ficheros

Están en `datos/`.

`codigos_postales.csv` tiene una fila por código postal:

| columna | qué es |
|---|---|
| `cp` | el código postal, como texto (con el cero delante) |
| `cod_provincia`, `provincia` | la provincia según el prefijo |
| `cod_ine_principal`, `municipio_principal` | el municipio con más calles en ese CP |
| `n_municipios` | en cuántos municipios hay calles con ese CP |
| `lat`, `lng` | el centro del área estimada del CP; vacío si no hay área |
| `area_km2` | lo que mide esa área |

`codigos_postales_municipios.csv` tiene una fila por cada pareja de CP y municipio, que es como de verdad funciona esto (un CP puede ser de varios pueblos y un pueblo tiene varios CP):

| columna | qué es |
|---|---|
| `cp`, `cod_ine`, `municipio`, `cod_provincia`, `provincia` | |
| `tramos` | cuántos tramos de calle de ese municipio llevan ese CP |
| `pct_tramos` | qué porcentaje del CP es eso |
| `principal` | 1 si es el municipio con más tramos |

`municipios.csv` va al revés: una fila por municipio con todos sus códigos postales en la columna `cps`, separados por espacios.

`fuentes.json` guarda qué ficheros se usaron, la fecha del callejero y los CP que aparecen en una fuente y no en la otra.

## De dónde sale

El código postal de cada calle viene del [Callejero del Censo Electoral](https://www.ine.es/dyngs/DAB/es/index.htm?cid=1390) del INE. Del fichero de tramos (`TRAM`) leo el municipio (columnas 1 a 5) y el CP (columnas 43 a 47). El INE lo publica en enero y en julio.

Los nombres de los municipios salen de la [relación de municipios del INE](https://www.ine.es/daco/daco42/codmun/) (`diccionarioAA.xlsx`). El INE escribe el artículo detrás («Guarda, A») y yo lo pongo delante («A Guarda»).

Las coordenadas son del conjunto [«Códigos postales de España»](https://doi.org/10.5281/zenodo.23698418) de Diego Hernangómez (Zenodo, CC BY 4.0), que estima el área de cada código postal a partir de las direcciones abiertas de CartoCiudad y los límites municipales. Yo calculo el centro de cada área y lo paso de EPSG:25830 a latitud y longitud.

Lo bueno es que son dos fuentes que no tienen nada que ver (el censo por un lado, CartoCiudad por otro) y coinciden en 10.711 códigos postales. Las diferencias están apuntadas en `fuentes.json`.

## Las erratas del callejero

El callejero tiene algún tramo suelto con el CP de otro sitio, así que quito dos cosas:

1. Un municipio que aparece en un CP con 2 tramos o menos y menos del 5 % del total. Por ejemplo, hay un tramo de Puerto del Rosario metido en el 35500, que es Arrecife.
2. Un municipio de otra provincia con 3 tramos o menos. «15654 Tremp» es una errata (Tremp está en Lleida y el 15 es A Coruña), y el «56662» directamente no existe.

Ojo con la segunda, porque hay pueblos de frontera que usan de verdad el código postal de la provincia de al lado: el Condado de Treviño lleva códigos de Álava, y Petilla de Aragón o La Molsosa también cruzan. Esos se quedan. Y Tresviso, en Cantabria, solo tiene el 33554, que es asturiano, porque se llega por Asturias; ese también se queda.

Si quieres otros umbrales, están arriba del todo en `generar.mjs`.

## Lo que no es

No es la base de datos de Correos. Faltan los códigos sin calles: apartados, grandes empresas, organismos (el 28070, por ejemplo). Si buscas un CP de una dirección normal y no está aquí, lo más probable es que esté mal escrito.

Un código postal puede ser de varios municipios. El «principal» es el que tiene más calles, que no siempre es el que tiene más gente. Si necesitas el municipio exacto de una dirección, tira de la dirección y no solo del CP.

Las coordenadas son el centro de un área estimada, no la oficina de correos ni nada oficial. Valen para calcular distancias o pintar un mapa a escala de barrio o de pueblo. En códigos muy grandes o con formas raras, el centro puede caer fuera del área.

Y la parte de coordenadas va al ritmo de Zenodo, no del INE.

## Regenerarlo

Necesitas Node 22.5 o más (uso `node:sqlite` para leer el GeoPackage).

```bash
npm install
node generar.mjs
```

Se baja el último callejero, el diccionario de municipios y las áreas a `.cache/` y reescribe `datos/`. Si ya tienes los ficheros:

```bash
node generar.mjs --callejero caj_esp_012026.zip --diccionario diccionario26.xlsx --gpkg codigos_postales_simplificado.gpkg
```

## Si lo usas, cuéntamelo

Úsalo para lo que quieras, también para un negocio. Solo te pido una cosa, y es un favor, no una condición: cuéntame qué has hecho con él. Abre una [discusión](../../discussions) o un issue. Me hace ilusión saber qué se construye encima, y si encuentras un CP mal asignado o un pueblo que falta, lo arreglo para todos.

## Licencia

El código (`generar.mjs`) es MIT. Los datos (`datos/`) son [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es), así que si los usas cita de dónde salen:

- INE, Callejero del Censo Electoral y Relación de municipios y sus códigos por provincias.
- Hernangómez, D. (2026). Códigos postales de España (v1.0.0). Zenodo. https://doi.org/10.5281/zenodo.23698418, a partir de CartoCiudad (IGN/CNIG).

No es un conjunto oficial. Ni el INE, ni el IGN, ni Correos tienen nada que ver con él.

---

[Gonzalo Muñoz Fernández](https://itwasgonz.com) · [@itwasgonz](https://x.com/itwasgonz)
