# Bankroll · Patrimonio y posiciones

La primera lectura responde cuánto tengo, cuánto queda disponible y qué parte está comprometida. La segunda conecta cada saldo con el evento que lo explica. La tercera permite estudiar los resultados de un periodo. No mezclar estos ámbitos al añadir filtros.

## Sistema

- IBM Plex Sans para títulos, controles e importes, con cifras tabulares en las columnas financieras. La fuente se sirve localmente con licencia OFL.
- En bankroll.css, reutilizar --bg, --raised, --text, --muted, --accent y --border. Reservar --green y --red para el resultado firmado. En el mapa, el color identifica el evento y el subrayado señala la selección.
- Usar superficies continuas y separadores solo entre grupos distintos. Reservar paneles elevados para edición contextual. Mantener el saldo alineado con los importes de detalle y utilizar cifras tabulares.
- En escritorio el inspector comparte el campo visual con la selección. En móvil se coloca inmediatamente debajo y conserva la selección al girar el dispositivo.
- El símbolo representa dos entradas que convergen. Mantener una sola tinta y el trazado de mark.svg.

## Posiciones

positions.js consume registros visibles, sin escribirlos. Ordena por fecha y hora y ofrece una lista con detalle y un mapa alternativo de tres eventos por página. El subtotal de página se distingue del saldo global. Las líneas discontinuas indican selecciones sin inversión monetaria. Los importes de apuestas gratuitas y las partes ya cobradas se excluyen del dinero en juego.

Los escenarios usan nmShownProfit, sbResultProfit y coPartProfit. Son estimaciones condicionadas al resultado indicado. Una apuesta combinada o un middle puede tener condiciones adicionales. No inferir un beneficio garantizado a partir de un escenario. Si los importes del libro de cuentas difieren, conservar la conciliación visible.

## Revisión

Con Node, Playwright y Chromium disponibles, ejecutar node tools/positions-check.mjs desde la raíz. Trabaja sobre una sesión aislada, bloquea conexiones externas y no persiste apuestas. Revisar además los dos temas, nombres largos, control por teclado, panel vacío y editor con teclado virtual. Contrastar la sincronización en un entorno autorizado antes de validar esa parte.

Conservar la compatibilidad con GitHub Pages bajo /bankroll/, los identificadores usados por integraciones y las preferencias de visibilidad. No incluir datos personales en capturas.
