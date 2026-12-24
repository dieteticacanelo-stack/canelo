# Vale de regalo de Canelo

Diseño elegido por Juan (dic 2026): opción A, cinta verde con moño, "¡Te ganaste un vale!", Instagram abajo a la derecha.
El código va al final de la letra chica, sin resaltar. Líneas para completar a mano: Para, DNI y Vence.

Para hacer un vale nuevo:
1. Juan genera el código en el sistema (Sorteos → Gift cards → 🎲 Generar → Cargar código).
2. `python3 disenos/vale-regalo/render.py CAN-XXXX 25000 [30/01/2027]` genera el JPG listo para imprimir.

Colores del logo: verde #0c5a21, naranja #ffa629, fondo crema #f7efdf.
Tipografías (OFL, en fonts/): Fraunces, Caveat, DM Sans.
Vales ya hechos: CAN-U3XD ($25.000, sorteo 17/12/2026).

## Versión naranja
Abrí `vale-naranja.html#cod=CAN-XXXX&monto=50000&vence=30/01/2027` (mismo render, cambiando vale.html por vale-naranja.html).

## Versión verde con cinta naranja
`vale-verde-naranja.html#cod=CAN-XXXX&monto=50000&vence=30/01/2027`
