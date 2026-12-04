# Panel Hogar 🏠

Panel táctil compartido para el hogar, con **compras, tareas y gastos/facturas divididos**, perfiles por persona, historial de quién hizo qué y reparto de gastos por porcentaje (%) o cantidad fija (€).

Es una app completa lista para escalar: **autenticación por PIN**, **creación de hogar**, **gestión de familiares**, **notificaciones push**, **tiempo real**, **PWA instalable**, un **panel de superadmin** para administrar todas las casas, y **despliegue en Docker** (app + base de datos).

---

## Qué incluye

- **Acceso seguro**: código de casa → perfil → PIN de 4 dígitos (con `scrypt`). El dispositivo recuerda los hogares en los que has entrado. Crear un hogar nuevo con un solo paso.
- **Compras**: añadir, marcar comprado, deshacer y quitar (cantidad, categoría, urgencia).
- **Tareas**: puntuales o periódicas, con categoría y visibilidad (toda la familia o solo algunos).
- **Gastos y facturas**: recurrentes o eventuales, repartidos **por % o €**, reparto equitativo, «marcar pagado», «nuevo ciclo/mes» y edición.
- **Familia**: añadir/quitar personas, roles de admin, cambio de PIN y restablecer el PIN de otra persona. Al añadir a alguien se genera un PIN inicial y un mensaje de bienvenida para enviar por WhatsApp; la primera vez que entra debe crear su propio PIN.
- **Tiempo real** (SSE) y **notificaciones push** respetando la visibilidad.
- **PWA**: instalable, con service worker, offline y notificaciones.
- **Panel superadmin** (`/admin`): ve todas las casas, sus estadísticas y miembros; puede eliminar una casa entera.

---

## Puesta en marcha

### Con Docker (recomendado)

Requisito: Docker con el daemon en marcha.

```bash
cp .env.example .env      # edita SUPERADMIN_PASSWORD
docker compose up --build
# → app en http://localhost:3001
# → superadmin en http://localhost:3001/admin
```

La base de datos SQLite, las claves VAPID y el secreto de superadmin se guardan en el volumen `./data` (persisten entre reinicios). App y base de datos viven en el mismo contenedor.

### Sin Docker (desarrollo)

Requisito: **Node.js 24** (usa `node:sqlite`) y npm.

```bash
npm install
npm run build:css        # compila el CSS de Tailwind (sin CDN)
npm start
```

La primera vez se crea una casa de demostración:

| Dato | Valor |
| --- | --- |
| Código de casa | `CASA-DEMO` |
| PIN de todos los perfiles | `1234` |

Perfiles: **Andrés** y **Lucía** (administradores), **Elena**, **Marco** y **Sofía** (familia). Para probar permisos, entra como **Marco**: no verá las tareas ni gastos privados de papá/mamá.

---

## Panel de superadmin

En `/admin` entras con las credenciales de `SUPERADMIN_USER` / `SUPERADMIN_PASSWORD` (por defecto `admin` / `admin` — **cámbialas en producción**).

- Estadísticas globales: casas, miembros, tareas, compras, gastos y actividad.
- Lista de todas las casas con su código, miembros y actividad reciente (búsqueda incluida).
- Detalle de cada casa con sus miembros.
- **Eliminar una casa** completa (se borran sus datos en cascada).

Pensado para escalar: la API de superadmin (`/api/admin/*`) es el punto de partida para facturación, métricas o soporte por casa.

---

## Variables de entorno

| Variable | Por defecto | Uso |
| --- | --- | --- |
| `PORT` | `3001` | Puerto del servidor. |
| `HOST` | `0.0.0.0` | Interfaz de escucha. |
| `DATA_DIR` | `./data` | Carpeta de base de datos, claves VAPID y secretos. |
| `SUPERADMIN_USER` | `admin` | Usuario del panel superadmin. |
| `SUPERADMIN_PASSWORD` | `admin` | Contraseña del superadmin. Con `NODE_ENV=production` (Docker), el panel no deja entrar mientras siga siendo `admin`. |
| `SUPERADMIN_SECRET` | *(generada)* | Secreto para firmar tokens de superadmin. |
| `TZ` | `Europe/Madrid` (Docker) | Zona horaria con la que se calcula «hoy» en tareas y recurrencias. |
| `VAPID_SUBJECT` | `mailto:hola@panelhogar.local` | Contacto de las notificaciones push. |
| `STRIPE_SECRET_KEY` | *(vacío)* | Clave secreta de Stripe para cobrar el plan Completo (pago único). Sin ella, la app no muestra el botón de pago. |
| `STRIPE_WEBHOOK_SECRET` | *(vacío)* | Secreto del webhook de Stripe (`/api/billing/webhook`, evento `checkout.session.completed`). |
| `BACKUP_S3_ENDPOINT` | *(vacío)* | Copia externa: URL de un almacenamiento compatible con S3 (Cloudflare R2, Backblaze B2, AWS S3, MinIO). Sin ella, las copias solo quedan en el servidor. |
| `BACKUP_S3_BUCKET` | *(vacío)* | Nombre del bucket. |
| `BACKUP_S3_ACCESS_KEY` / `BACKUP_S3_SECRET_KEY` | *(vacío)* | Claves de acceso con permiso de escritura en el bucket. |
| `BACKUP_S3_REGION` | `auto` | Región (R2 usa `auto`; AWS, p. ej. `eu-west-1`). |
| `BACKUP_S3_PREFIX` | `notehome` | Carpeta dentro del bucket. Allí van `backups/` (cada copia) y `receipts/` (fotos de tickets). |

---

## PWA, push y Play Store

### Instalar y notificaciones (requiere HTTPS)

El PIN, la creación de hogar y los datos funcionan en `http://localhost`. **Instalar la PWA y las notificaciones push** solo funcionan en un contexto seguro (`https://` o `localhost`).

Para probarlo en el móvil:

```bash
cloudflared tunnel --url http://localhost:3001
# abre la URL https://…trycloudflare.com en el móvil
```

### Convertirla en app de Play Store

1. Publica la app en **HTTPS** en tu dominio.
2. Genera la configuración de Bubblewrap:

   ```bash
   DOMINIO=https://tu-app.com node scripts/build-android.mjs
   ```

3. Instala Bubblewrap y compila:

   ```bash
   npm install -g @bubblewrap/cli
   bubblewrap init --manifest https://tu-app.com/manifest.webmanifest
   bubblewrap build
   ```

4. Sube el AAB a Google Play Console.

> La configuración de Bubblewrap se genera con `enableNotifications: true` para que el push funcione en la app Android.

---

## Pruebas

```bash
npm test
```

Arrancan el servidor con una base de datos temporal (no tocan `./data`) y comprueban el acceso por PIN, el bloqueo tras fallos, el PIN inicial obligatorio, los repartos de gastos, la lista de la compra, las categorías y las fechas de las tareas que se repiten.

## Estructura

```text
Panel Hogar/
├─ index.html            ← panel táctil (estructura HTML)
├─ admin.html            ← panel de superadmin
├─ server/
│  ├─ index.js           API REST, autenticación, SSE y estáticos
│  ├─ admin.js           autenticación y API de superadmin
│  ├─ db.js              esquema SQLite, utilidades y datos de demo
│  └─ push.js            claves VAPID y envío de notificaciones
├─ public/
│  ├─ app.js             lógica del panel (script clásico)
│  ├─ styles.css         estilos del panel
│  └─ …                  tailwind.css (compilado), iconos, manifest, sw.js
├─ test/                 pruebas (`npm test`): fechas y API con base temporal
├─ scripts/build-android.mjs   genera la config. de Bubblewrap
├─ Dockerfile            imagen multi-etapa (compila CSS y empaqueta la app)
├─ docker-compose.yml    app + base de datos en un solo contenedor
├─ .env.example          plantilla de variables de entorno
└─ data/                 base de datos y claves (volumen, no se versiona)
```

Hecho con cariño para que las cuentas de casa dejen de ser un misterio. 💙
