# Levantar RescatAlimentos

## Requisitos

- Docker Engine y Docker Compose v2 para la opción empaquetada.
- Para desarrollo local: Python 3.13 recomendado (es la versión de CI y la imagen backend), Node.js 24 y npm. También se necesita PostgreSQL si se elige esa base de datos.

Los comandos de esta guía usan PowerShell desde la raíz del repositorio, salvo que indiquen otra carpeta.

## Docker Compose

1. Crea el archivo de entorno raíz desde la plantilla:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Completa `.env` con valores propios para `POSTGRES_PASSWORD` y `JWT_SECRET_KEY`. La clave JWT debe tener al menos 32 caracteres. Para generar valores aleatorios:

   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

   Ejecuta el comando dos veces y asigna los valores correspondientes a las variables. Mantén `.env` fuera del control de versiones; usa una contraseña PostgreSQL URL-safe porque Compose la incorpora a `DATABASE_URL`. `POSTGRES_DB` y `POSTGRES_USER` tienen los valores ilustrativos de `.env.example`.

3. Construye y arranca los servicios:

   ```powershell
   docker compose up --build -d
   docker compose ps
   ```

   Compose inicia PostgreSQL 17 y espera a que esté saludable. El contenedor backend ejecuta `alembic upgrade head` antes de iniciar Uvicorn. El frontend servido por Nginx queda en <http://localhost:8080>; la API y las imágenes se enrutan desde allí. La documentación OpenAPI está en <http://localhost:8080/docs>.

4. Crea el primer administrador de forma interactiva:

   ```powershell
   docker compose exec backend python -m app.cli.bootstrap_admin
   ```

   Ingresa correo y contraseña cuando se soliciten. El comando solo crea un ADMIN activo si todavía no existe uno; no hay credenciales predeterminadas. Después inicia sesión en la interfaz.

5. Para revisar registros o detener servicios sin borrar datos:

   ```powershell
   docker compose logs -f backend
   docker compose down
   ```

   Los volúmenes `postgres_data` y `uploaded_images` persisten los datos y las imágenes. `docker compose down -v` elimina esos volúmenes: úsalo solo si quieres borrar deliberadamente esos datos.

## Desarrollo local

### Backend

1. En otra terminal, prepara la configuración y el entorno virtual:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   Set-Location backend
   py -3.13 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements-dev.txt
   ```

2. Edita `backend/.env` (no lo publiques). Define:

   - `DATABASE_URL`: por ejemplo, `postgresql+psycopg://usuario:contraseña@localhost:5432/rescatalimentos` para PostgreSQL, o `sqlite:///./rescatalimentos.db` para SQLite local.
   - `JWT_SECRET_KEY`: clave aleatoria de al menos 32 caracteres.
   - `JWT_ALGORITHM`: opcional; por defecto `HS256` (se admiten HS256, HS384 y HS512).
   - `JWT_ACCESS_TOKEN_EXPIRE_MINUTES`: opcional; por defecto `30`.
   - `UPLOADS_DIR`: opcional; por defecto `uploads`.

   La plantilla `backend/.env.example` contiene una URL PostgreSQL de ejemplo. Asegúrate de que la base de datos PostgreSQL esté creada y disponible si escoges esa opción. SQLite es útil para desarrollo y pruebas, pero PostgreSQL es la base de datos de Compose.

3. Aplica las migraciones, crea el administrador y arranca la API:

   ```powershell
   alembic upgrade head
   python -m app.cli.bootstrap_admin
   uvicorn app.main:app --reload
   ```

   Alembic aplica la cadena completa de migraciones. El bootstrap solicita correo y contraseña (8–128 caracteres) y no crea otro ADMIN si ya hay uno. La API y OpenAPI quedan en <http://127.0.0.1:8000> y <http://127.0.0.1:8000/docs>.

### Frontend

1. Abre otra terminal en la raíz y ejecuta:

   ```powershell
   Set-Location frontend-rescatalimentos
   npm ci
   npm run dev
   ```

   Vite usa `/api` y `/uploads` como proxy hacia `http://127.0.0.1:8000`. Abre la dirección local que muestra Vite al iniciar (por defecto, <http://localhost:5173>).

## Pruebas y verificaciones

Las pruebas del backend usan SQLite temporal; no requieren PostgreSQL:

```powershell
Set-Location backend
python -m pytest -q
ruff check app tests
```

Pruebas, lint y build del frontend:

```powershell
Set-Location frontend-rescatalimentos
npm test
npm run lint
npm run build
```

GitHub Actions usa Python 3.13 y Node.js 24. En CI ejecuta además `python -m pytest -q --cov=app --cov-report=term-missing --cov-report=xml`, `npm run test:coverage` y `npm run build`. El job Sonar se omite si no están configurados `SONAR_TOKEN`, `SONAR_HOST_URL` y `SONAR_PROJECT_KEY`.
