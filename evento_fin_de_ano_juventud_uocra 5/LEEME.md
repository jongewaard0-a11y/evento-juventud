# Evento fin de año JUVENTUD UOCRA

Sitio web de confirmación de asistencia privado para un evento de **70 invitados**, con **7 mesas redondas de 10 lugares**, códigos individuales de un solo uso y solicitud obligatoria de una canción para el DJ. Incluye el logo proporcionado de Juventud UOCRA Bahía Blanca.

## Qué hace

1. El invitado abre el enlace de la página, ve el logo y escribe su **clave individual** (formato `JU-XXXX-XXXX-XXXX`).
2. Lee el texto de bienvenida y las tres **NORMAS DEL EVENTO**. Debe aceptarlas para continuar.
3. Introduce su nombre y apellido. Si la clave fue creada para una persona en particular, el nombre debe coincidir con el de su invitación.
4. En el celular ve un **selector horizontal de siete mesas** y un plano **desde arriba**, una mesa por pantalla, con **70 asientos numerados** en total. Cada asiento muestra si está libre u ocupado, y el sitio permite consultar los nombres de **todas** las reservas confirmadas.
5. En la selección de mesas se destaca **"El evento se realizará el 18 de diciembre en Rincón 555."** Elige un asiento libre y escribe obligatoriamente **canción y artista**. Opcionalmente, puede agregar un enlace a Spotify o YouTube.
6. Antes de confirmar recibe una advertencia de que la elección es definitiva. Al confirmar, aparece una **pantalla de agradecimiento** con el título **"¡Gracias por confirmar asistencia!"**, su mesa, asiento, canción y el recordatorio de fecha y dirección. La aplicación guarda la reserva y **anula esa clave**. Ya no puede volver a ingresar. La canción tampoco puede modificarse desde el acceso de invitados.
7. El administrador entra por **Acceso para administradores** (en la portada) o directamente por `/admin/ingresar`. Utiliza una **contraseña privada distinta de las claves de los invitados**. Puede seguir el **avance de confirmaciones**, porcentaje de ocupación, cantidad de lugares libres, avance de cada mesa, crear códigos, descargar un CSV con las claves, consultar personas/asientos/canciones, exportar los pedidos para el DJ, mover personas o cancelar reservas. Se muestra un botón de **Actualizar confirmaciones** para recargar los datos.

**Nota:** las solicitudes musicales quedan registradas para el DJ; la página no reproduce música de manera automática.

## Requisitos

- Node.js **22.13 o superior**, con soporte incorporado para SQLite (`node:sqlite`).
- Almacenamiento **persistente** para el archivo SQLite (por ejemplo un disco persistente o volumen montado del proveedor de hosting).
- HTTPS para el enlace público.

No es necesario instalar paquetes con npm: el programa utiliza únicamente módulos integrados de Node.js.

## Cómo usarlo en la computadora

1. Extraer los archivos del ZIP.
2. Configurar estas variables de entorno (según el sistema o panel de hosting):
   - `SESSION_SECRET`: cadena aleatoria y privada de al menos 64 caracteres. Podés generarla con `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
   - `ADMIN_PASSWORD`: contraseña fuerte para el panel privado.
   - `PORT`: puerto HTTP, por defecto 3000.
   - `DB_PATH`: ruta absoluta al archivo de base de datos en una carpeta persistente, por defecto `data/evento.sqlite`.
   - `COOKIE_SECURE`: `1` para publicar bajo HTTPS, `0` para pruebas locales HTTP.
3. Desde la carpeta del proyecto ejecutar `npm start` (o `node server.js`).
4. Abrir `http://localhost:3000` para invitados y `http://localhost:3000/admin/ingresar` para administrar. También hay un vínculo **Acceso para administradores** en la portada.
5. Iniciar sesión como administrador y **generar claves individuales**, preferentemente escribiendo un nombre y apellido por línea. El archivo CSV con los códigos **solo se entrega al generarlos**: guardalo en un lugar seguro.
6. Enviar a cada persona el mismo enlace público y **su código personal**, de forma privada.

**Ejemplo Mac/Linux para hacer una prueba local:**

```bash
export SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
export ADMIN_PASSWORD="CAMBIAR_POR_TU_CONTRASENA_LARGA"
export COOKIE_SECURE=0
npm start
```

## Publicación en internet

Para recibir un enlace que puedan abrir los invitados hay que **desplegar la carpeta en un hosting compatible con Node.js y un disco persistente**, activar HTTPS y configurar las variables anteriores. El puerto debe estar expuesto por el servicio de hosting. El enlace se obtendrá del proveedor al completar el despliegue.

**Muy importante:** no usar una instancia cuyo sistema de archivos se borre en cada reinicio o despliegue. En proveedores con disco efímero, el archivo SQLite se perdería, y con él las confirmaciones. Para despliegues con varias instancias simultáneas, hay que adaptar el proyecto a una base de datos compartida/transaccional antes de publicarlo. Configurar **una única instancia** y respaldos periódicos del archivo SQLite.

El proyecto no se publica automáticamente al descargar el ZIP, y **no trae claves reales ni una contraseña de administrador preconfigurada**. La contraseña se define en `ADMIN_PASSWORD` durante el despliegue y debe ser secreta. No uses `ADMIN-DEMO` de la vista previa como contraseña real.

## Seguridad y privacidad

- Los códigos se generan aleatoriamente y solo se guarda su **hash SHA-256**, no su valor en texto plano.
- Cada invitado confirma una sola vez. Una clave ya confirmada no se reutiliza, incluso cuando un administrador cancela una reserva.
- La asignación del asiento se realiza mediante transacciones SQLite y una restricción de unicidad para evitar dobles reservas.
- La lista de nombres solo está disponible después de acceder con una clave válida y completar las etapas iniciales.
- El acceso de administrador tiene contraseña independiente. Se usan cookies de sesión firmadas con `HttpOnly`, protección básica contra intentos repetidos y comprobación CSRF para las acciones privadas.
- Si una clave se comparte **antes de usarla**, otra persona podría usarla primero. Para reducir el riesgo, conviene generar códigos **nominativos**, enviarlos de manera privada y no publicar el archivo CSV.
- Si se muestran nombres de los participantes a otros invitados, **avisarles con antelación** y comprobar que estén de acuerdo.
- Al finalizar el evento, exportar o respaldar lo necesario y eliminar los datos personales conforme al criterio de la organización.

## Vista previa sin servidor

El archivo `vista_previa_movil_juventud_uocra.html` permite recorrer el diseño desde Chrome o Safari sin conexión. Clave de invitado **DEMO** y clave de administrador **ADMIN-DEMO**; son *solamente de demostración*. No guarda datos reales ni valida códigos en un servidor. El sitio real es el que se ejecuta con `npm start`.

## Uso desde un teléfono

La web se adapta a celulares y está optimizada para pantallas pequeñas (320–430 px): ingreso con logo destacado, selector de mesas desplazable, sillas táctiles de 45 px, reserva y canción en una columna y lista desplegable de los 70 nombres. No requiere instalar ninguna app. Los nombres solo son visibles después del ingreso autorizado. Para probarla en tu computadora, abrí Chrome > Herramientas para desarrolladores > vista de dispositivo móvil.

## Qué se puede ajustar

- Texto de bienvenida y normas: `server.js`, función `welcomePage`.
- Diseño y colores: `public/app.css`.
- Plano de mesas: `public/app.js`.
- Logo: `public/logo.png`.
- Cantidad de mesas/asientos: definida por 70 lugares en este proyecto; modificarla requiere ajustar tanto el servidor como el frontend.

## Cómo comprobar el funcionamiento

En una terminal con Python 3 (sin instalar librerías):

```bash
python3 tests/smoke_test.py
```

Esta prueba crea una base de datos temporal y verifica la entrada individual, aceptación de normas, confirmaciones, asiento ocupado, CSV, cancelación y bloqueo de claves usadas. No modifica los datos reales del evento.

## Estado

**Proyecto funcional listo para configurar y desplegar.** Aún no hay una dirección web pública porque falta conectarlo a un servidor de hosting y completar las credenciales de administración.

## Entrega para publicación

Para pasar de la demostración a un enlace público, leé **`PUBLICACION.md`**. La carpeta contiene un `Dockerfile` y un `compose.yaml` para proveedores compatibles con Docker, y un endpoint `/healthz` para verificar el servicio. En producción, el servidor exige una clave secreta estable, una contraseña de administrador fuerte y cookies HTTPS. El despliegue requiere un volumen persistente para SQLite y una sola instancia.
