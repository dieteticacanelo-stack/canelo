# Canelo — estado del proyecto

Documento vivo para que cualquier chat nuevo pueda seguir el trabajo sin perder contexto.
Última actualización: 9/12/2026.

## Regla fija: cuidar el consumo de la base (Neon)

- 10/12/2026: la base se suspendió por pasar los 5 GB de transferencia del plan gratis (la lista de productos traía todas las fotos, ~4,4 MB por consulta). Se pasó Neon a **Launch** (pago por uso, ~USD 7–9/mes estimado), con autoscaling 0,25–1 CU y "scale to zero" a los 5 min; aviso de gasto en Billing.
- Arreglos: `listProducts()` liviano (la base calcula las referencias /api/img y no manda fotos; `withImages: true` solo para el importador); foto de sabor se lee sola; revisiones automáticas de alertas como máximo cada 5 min; el sistema en internet deja de consultar fuera de horario si nadie usa la PC 15 min; la señal de vida del archivo tampoco despierta la base de noche.
- Antes de agregar algo que consulte la base seguido: pensar transferencia (qué columnas trae) y horas encendida (qué tan seguido despierta la base). Nunca traer `image` en listados.
- Febrero 2027: mirar el consumo real de enero en Neon (Billing → Usage) y decidir si volver al plan gratis (< ~70 CU-h/mes) o seguir en Launch.

## El negocio

- **Canelo Tienda Saludable**, Alta Gracia (Córdoba). Productos saludables, incluidos sin TACC, por unidad y fraccionados (compra por kilo y vende por partes). Repone con varios mayoristas (FLOP manda PDF semanal) que piden un mínimo por pedido.
- Dueño: Juan Cruz. Atienden una **empleada** y su **primo**.
- Horario: lunes a viernes 9–13 y 17–21; sábados 9–13.
- Viaje del dueño desde el **31/12/2026** (unos 15 días). Se lleva su PC; en el local queda otra PC con el primo. Durante el viaje: hace caja todos los días, cambia precios, controla stock y trabajamos fuerte en mejoras y rediseño del sistema.
- Textos en español rioplatense, con voseo.

## Las dos piezas

### 1. Tienda web — www.canelotiendasaludable.com.ar
- Repositorio: GitHub `dieteticacanelo-stack/canelo` (rama `main` = producción; Vercel publica solo).
- Vite + React; API Express en `server/app.mjs` como función de Vercel (`api/index.mjs`); base de datos Neon Postgres.
- Gestión (admin): `/#/admin`. Pedidos por WhatsApp y Mercado Pago (Orders API, **todavía en modo prueba**). Envíos por zona.
- Notificaciones al celular con ntfy (canal se carga en Gestión → Envíos y pagos).
- Revisión automática: Vercel cron diario 8:30 (resumen) + GitHub Actions cada ~15 min en horario del local (`.github/workflows/revisar-web.yml`).

### 2. Sistema del local — `lista_precios_XXX.html`
- App de un solo archivo HTML en la PC del local (Windows), JavaScript puro, datos en `localStorage` del navegador, respaldo JSON (`lista_precios_datos (NN).json`).
- Hardware: lector de código de barras; ticketera Xprinter XP-V320N 80 mm con **QZ Tray** (tickets completos con corte).
- Versión en uso: **`lista_precios_156_web.html`** (Descargas). Las versiones nuevas se hacían en otro chat; desde ahora todo se trabaja acá.
- Secciones: Lista de precios (corazón: mayorista, minorista, ganancia, stock; buscador tolerante; botón NP; Cargar PDF del mayorista; Revisión de precios con Conexiones), Ventas (pestañas simultáneas, Vender / Reponer stock, cajas que descuentan unidades, panel de cobro con medios, descuentos, vuelto, envío, cuotas, ticket), Caja (arqueos, Pedidos Ma), Más vendidos, Calculadora de mix, Fraccionamiento, Pedidos mayorista, Sorteos y Sponsors, Pantalla dividida. Secciones con código de acceso (candados): Caja, Más vendidos, Mix, Sorteos, Sponsors. La empleada solo carga apertura de caja y gastos/ingresos, sin ver totales.
- Ctrl+Z / Ctrl+Y global (80 pasos, con aviso).

## Conexión sistema ↔ web (hecha en este chat)

- El bloque "CANELO: CONEXIÓN CON LA PÁGINA WEB (NO BORRAR)" se agrega con `poner_conexion_web.py` (herramienta en el chat; reaplicable a cualquier versión).
- El sistema manda a `/api/sync/items` (texto plano, clave `SYNC_API_KEY` en el cuerpo) cada vez que guarda: nombre, NP (en venta), stock, minorista, ofertas y reglas. Señal de vida cada 5 min (`/api/sync/ping`).
- Globito 🌐 abajo a la izquierda: verde = web al día; rojo = no pudo; si no aparece, esa versión NO está conectada.
- **NP ya está conectado con la web**: con el ajuste activo, en la web solo se ve lo que tiene NP. (El resumen del otro chat decía que era solo interno: quedó desactualizado.)
- Cartel "¿Actualizar también en la web?" al cambiar un precio minorista (cualquier camino: lista, mix, factura). Sí → `/api/sync/price-apply`; No → queda alerta de precio en Gestión.
- Vínculos: Gestión → Sistema del local. Vínculo automático por nombre cuando la coincidencia es clara. Tamaños sin vínculo siguen al artículo vinculado del producto. Buscador tolerante (también por nombre de la web). La ficha de cada producto muestra su vínculo.
- Alertas en Gestión con botones (ver vínculo, abrir producto, poner precio, ver pedidos, "✓ Listo" que revisa y solo saca la alerta si está corregida).
- Granolas (tipo "línea de sabores"): precio propio por sabor y por tamaño.
- El precio de la web NO lo cambia el sistema solo: siempre pregunta (decisión del dueño).

## Decisiones importantes (de ambos chats)

- Fraccionamiento pasa a la lista solo con botón (no automático): cambiar precio implica sistema, web y local. Al pasar, recalcula los mixes que usan ese producto.
- Reconocimiento deductivo de equivalentes (`listaNombre`, `pdfNombre`, `gemelos`); alertas en Revisión → Conexiones.
- Arándanos rojos y azules: mismo precio, 6 ítems anclados a un único cálculo; el PDF toma "arándanos rojos".
- Reglas de oferta por producto: se SUMAN todas las activas; último escalón vale para las siguientes unidades; envío gratis desde monto configurable (`tienda.envioGratisDesde`).
- Orden de Ventas: opción B (promos arriba; Vender/Reponer + pestañas; cargar producto; productos + panel de cobro; día de trabajo; tickets).

## Cómo prefiere trabajar el dueño

- Variedad de opciones; si algo no funciona, probar alternativas en vez de insistir.
- Cambios visuales: mostrar mockup antes de ejecutar.
- Que el sistema sea deductivo y avise todo lo que debería estar conectado y no lo está.
- Paso a paso, en lenguaje simple. Publicar en la web solo con su "sí".
- Probar el sistema con Playwright usando el respaldo JSON y `sessionStorage.canelo_ingreso_ok='1'`.

## Sistema en internet (etapa 1 lista, 9/12)

- Dirección: `/sistema` (ingreso) y `/sistema/app.html` (el sistema). Sin indexar en buscadores.
- Fuente del sistema: `sistema/fuente/lista_precios.html`. Para publicar una mejora: editar la fuente, correr `sistema/armar.sh` (agrega la conexión con la web y la nube) y publicar.
- Ingreso: el dueño con usuario y clave de Gestión; vendedores (el primo) en la tabla `pos_users`, se crean desde el globito ☁️ → Usuarios. Sesión de 60 días por PC.
- Datos: tabla `pos_records` (colección, registro, datos, rev). Cada PC manda lo que cambió (`/api/pos/push`) y trae lo de la otra cada 10 s (`/api/pos/changes`).
- Mezcla a tres bandas (`server/pos.mjs`): cada campo se queda con quien lo cambió; stock y contador se suman; listas con id (gastos, etc.) se juntan; contador de tickets = el mayor.
- Probado con dos navegadores (respaldo real): ventas simultáneas del mismo producto, gastos de caja a la vez y cambio de precio remoto.
- Primera carga: el dueño sube su último respaldo JSON en `/sistema` (solo una vez).

## Sistema en internet — etapa 2 (10/12)

- Tickets: la nube reserva tramos de 20 números por PC (`/api/pos/tickets`, fila `pos_ticket_next` en app_settings). No se repiten entre PC; sin internet usa el contador local.
- Reemplazar datos con un respaldo (dueño): globito ☁️ → "Reemplazar…" → `/sistema/?reemplazar=1`. Guarda antes una copia, cambia la "época" (`pos_epoch`) y las otras PC vuelven a bajar todo.
- Sin internet: service worker `/sistema/sw.js` guarda el sistema; abre igual y sube lo pendiente al volver. Marcador recomendado: `/sistema/` (con barra).
- Copias: diaria a las 8:30 (cron) en `pos_backups`, últimas 30; también antes de reemplazar. Descarga desde ☁️ → "Descargar un respaldo ahora" o "Copias de seguridad automáticas".
- Ticketera: pedidos a QZ Tray firmados (`/api/pos/qz-cert`, `/api/pos/qz-sign`, certificado en app_settings `qz_signing`). En cada PC: descargar "Certificado para QZ Tray" e instalarlo en QZ Tray → Advanced → Site Manager → +, y reiniciar QZ. Configurar "Imprimir directo con QZ Tray" en Datos del local (se guarda por PC).
- Conexión con la web en el sistema de internet: APAGADA hasta el día del cambio (Tienda → Conexión con la página web → tildar Conectado).

## Próximo gran paso: el sistema en internet (antes del 31/12)

Objetivo: abrir el sistema desde una dirección con usuario y contraseña, desde cualquier PC, con los datos compartidos en vivo (las dos PC escriben a la vez sin pisarse) y sin descargar más archivos.

- Etapa 1: sistema actual (156_web) en internet, datos a la base, sincronización entre PC; uso en paralelo al archivo.
- Etapa 2: números de ticket sin repetir entre PC, caja desde cualquiera, funcionamiento sin internet con cola, copias automáticas.
- Etapa 3: prueba como si ya estuviera de viaje.
- Usuarios: dueño (todo) y vendedores (empleada, primo) con permisos limitados; cada venta registra quién la hizo.
- Ojo: la ticketera usa QZ Tray; desde una dirección web hay que autorizar el sitio en QZ Tray.
- Reemplaza la idea pendiente "Exportar/Importar cambios de precios".

## Pendientes

- Mercado Pago en producción (credenciales, webhook, compra real chica).
- Envíos: valores reales (Alta Gracia $3.500; resto con precios de ejemplo).
- Botón de arrepentimiento + Términos y Privacidad.
- Lo vendido por la web no descuenta stock del sistema (se resuelve con el sistema en internet).
- Cambiar contraseña de Neon y actualizarla en Vercel (se pegó en un chat).
- "Está bien así" en alertas: hecho en la rama `esta-bien-asi`, **sin publicar** (el dueño dijo "por ahora no").
- Ideas del sistema: Pedidos Ma que se guarde/imprima/WhatsApp; logo en el ticket.
- Más adelante: seguimiento de envíos, Andreani (contrato), cuenta MP personal vs empresa (contador).
