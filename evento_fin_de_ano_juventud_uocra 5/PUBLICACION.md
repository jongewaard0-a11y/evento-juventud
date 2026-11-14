# Cómo poner en línea «Evento fin de año JUVENTUD UOCRA»

La aplicación tiene un **servidor real**, no es una página HTML estática. No se puede publicar en un hosting de archivos estáticos ni basta con compartir el ZIP.

## Método recomendado: servidor Node.js con volumen persistente

1. Subí esta carpeta al proveedor de hosting que elijas, compatible con **Node 22.13+**. También se incluye un `Dockerfile` por si el proveedor usa contenedores.
2. Usá el comando de inicio `node server.js` (o el `Dockerfile`).
3. Configurá cuatro variables privadas en el panel del proveedor:
   - `NODE_ENV=production`
   - `SESSION_SECRET`: valor aleatorio largo, mínimo **64 caracteres**. Generación local: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   - `ADMIN_PASSWORD`: tu contraseña secreta de **14 caracteres o más**, que NO esté en ningún archivo compartido con invitados.
   - `COOKIE_SECURE=1` (el enlace público debe ser HTTPS).
4. Configurá `DB_PATH=/app/data/evento.sqlite` si usás Docker, o la ruta de un **volumen/disco persistente de escritura** de tu proveedor. Los datos deben sobrevivir a reinicios y actualizaciones.
5. Exponé el puerto `PORT` que asigne el proveedor (por defecto `3000`) y activá HTTPS en su dominio.
6. Publicá **una sola instancia** de la aplicación con el volumen montado. No uses una plataforma con disco efímero para esta versión de SQLite.
7. El proveedor te dará el enlace público real. En `https://tu-dominio.example/admin/ingresar` entrarás con tu contraseña; cada invitado usará la portada con su clave.

> Este proyecto **no está alojado por ChatGPT**. Para obtener el enlace compartible se necesita conectar tu propio servicio de hosting y seguir los pasos anteriores. No se incluyen cuentas de hosting ni datos de producción.

## Primer ingreso como administrador

1. Entrá a `/admin/ingresar` con `ADMIN_PASSWORD`.
2. En **Generar claves individuales**, ingresá un nombre y apellido por renglón para que cada clave quede vinculada a una persona. Podés generar hasta **70 claves**.
3. Descargá y guardá el CSV de claves **cuando se crea**: no se guardan los códigos originales en el servidor y no se pueden volver a consultar después.
4. Mandá privadamente a cada invitado **el mismo enlace público** más **su código personal**.
5. Consultá la ocupación desde `/admin` y exportá los pedidos musicales antes del evento.

## Protección de datos

- Cada asistente debe saber que otros invitados autorizados podrán ver su nombre y asiento.
- Una clave usada no se puede reutilizar. Si cancelás una reserva desde el panel de administración, el asiento queda libre y esa clave permanece revocada.
- Se recomienda hacer copias de seguridad del volumen `evento.sqlite` y conservarlas en un lugar privado.
- El sitio registra solicitudes musicales, **no garantiza** que el DJ las reproduzca.
- **No compartas** `ADMIN_PASSWORD`, `SESSION_SECRET`, el archivo de base de datos ni el CSV completo de invitaciones.

## Prueba local antes de publicarlo (Mac, Windows o Linux)

Requiere Node 22.13+.

```sh
# Mac o Linux. Ejecutar dentro de la carpeta del proyecto:
export SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
export ADMIN_PASSWORD="ELEGIR_UNA_CONTRASENA_SEGURA_LARGA"
export COOKIE_SECURE=0
node server.js
```

Abrí `http://localhost:3000` para invitados, `http://localhost:3000/admin/ingresar` para administración. Para detener el servidor, Ctrl+C.

### Pruebas automáticas

```sh
python3 tests/smoke_test.py
```

Este test usa una base de datos temporal y no cambia las confirmaciones reales.
