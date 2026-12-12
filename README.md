# RescatAlimentos

Aplicación MVP para publicar lotes de alimentos, reservarlos, coordinar su
transporte y confirmar la recepción. El backend usa FastAPI, PostgreSQL,
SQLAlchemy y Alembic; el frontend usa React y Vite.

## Ejecución empaquetada con Docker Compose

Requisitos: Docker Engine con Docker Compose v2.

1. Copia `.env.example` a `.env` y define `POSTGRES_PASSWORD` y
   `JWT_SECRET_KEY` con valores aleatorios. La clave JWT debe tener al menos
   32 caracteres; usa valores URL-safe para la contraseña PostgreSQL porque
   también forma parte de `DATABASE_URL`.

   En PowerShell:

   ```powershell
   Copy-Item .env.example .env
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

   Copia los valores generados al archivo `.env`. No publiques ese archivo.
2. Construye e inicia el entorno:

   ```powershell
   docker compose up --build -d
   ```

   PostgreSQL espera a que el backend aplique las migraciones Alembic antes de
   iniciar la API. Nginx sirve el frontend en <http://localhost:8080> y enruta
   `/api/` y `/uploads/` al backend.
3. Crea la primera cuenta ADMIN de forma interactiva, usando un correo y una
   contraseña elegidos por el operador:

   ```powershell
   docker compose exec backend python -m app.cli.bootstrap_admin
   ```

   El comando no usa credenciales predeterminadas. Luego inicia sesión en la
   interfaz con esa cuenta.
4. Revisa el estado y los registros con `docker compose ps` y
   `docker compose logs -f backend`.

Los volúmenes `postgres_data` y `uploaded_images` conservan respectivamente
los datos relacionales y las imágenes al recrear contenedores. Para detener el
entorno sin eliminar datos, ejecuta `docker compose down`. No uses
`docker compose down -v` salvo que quieras eliminar deliberadamente ambos
volúmenes.

## Ejecución local para desarrollo

Requisitos: Python 3.13+, Node.js 24+ y PostgreSQL.

1. Configura `backend/.env` a partir de `backend/.env.example`, con un
   `DATABASE_URL` válido, una `JWT_SECRET_KEY` aleatoria de al menos 32
   caracteres y, opcionalmente, `UPLOADS_DIR`.
2. Desde `backend`, instala dependencias, ejecuta migraciones, crea ADMIN y
   arranca la API:

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements-dev.txt
   alembic upgrade head
   python -m app.cli.bootstrap_admin
   uvicorn app.main:app --reload
   ```
3. En otra terminal inicia Vite:

   ```powershell
   cd frontend-rescatalimentos
   npm ci
   npm run dev
   ```

   Vite usa `/api/v1` y proxifica las solicitudes de API e imágenes al backend
   local. La dirección del servidor de desarrollo se muestra al iniciar Vite.

## Pruebas y calidad

Desde `backend`:

```powershell
python -m pytest -q
ruff check app tests
```

Desde `frontend-rescatalimentos`:

```powershell
npm test
npm run lint
npm run build
```

El workflow de GitHub Actions ejecuta pruebas con cobertura, lint y build en
cada pull request y en pushes a `main`/`develop`. Los reportes generados son
`backend/coverage.xml` (Cobertura XML) y
`frontend-rescatalimentos/coverage/lcov.info` (LCOV).

### Ejecutar cobertura local

Desde la raíz del repositorio, en PowerShell:

```powershell
Push-Location backend
$env:DATABASE_URL = "sqlite://"
$env:JWT_SECRET_KEY = "local-test-secret-only-not-for-production-123456"
python -m pip install -r requirements-dev.txt
python -m pytest -q --cov=app --cov-report=term-missing --cov-report=xml:coverage.xml
Remove-Item Env:DATABASE_URL, Env:JWT_SECRET_KEY
Pop-Location

Push-Location frontend-rescatalimentos
npm ci
npm run test:coverage
Pop-Location
```

### Analizar en Sonar

La raíz contiene `sonar-project.properties`, que enlaza los dos reportes. Crea
el proyecto en tu instancia Sonar y copia su clave exacta. Para GitHub Actions,
añade en **Settings → Secrets and variables → Actions**:

- Secret `SONAR_TOKEN`: token de análisis creado en Sonar. No lo guardes en el
  repositorio ni en un archivo.
- Variables `SONAR_HOST_URL` y `SONAR_PROJECT_KEY`: URL base de tu instancia y
  clave exacta del proyecto, tal como aparecen en Sonar.

El job de análisis se omite si falta cualquiera de esos tres valores; el resto
de CI continúa normalmente. Localmente, instala SonarScanner CLI y prepara las
variables solo en la sesión actual de PowerShell. Usa los valores reales de tu
instancia y proyecto; el token se solicita como entrada segura y no se escribe
en un archivo:

```powershell
$env:SONAR_HOST_URL = Read-Host "URL base de tu instancia Sonar"
$env:SONAR_PROJECT_KEY = Read-Host "Clave exacta del proyecto Sonar"
$secureToken = Read-Host "Token de análisis Sonar" -AsSecureString
$tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try {
  $env:SONAR_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
}
try {
  sonar-scanner "-Dsonar.projectKey=$env:SONAR_PROJECT_KEY"
} finally {
  Remove-Item Env:SONAR_HOST_URL, Env:SONAR_PROJECT_KEY, Env:SONAR_TOKEN
  Remove-Variable secureToken, tokenPointer
}
```

Después del análisis, revisa en Sonar el estado del Quality Gate, la cobertura
de líneas/ramas y que los reportes de ambos lenguajes se hayan importado. Las
pruebas y el prototipo local no montado se excluyen deliberadamente del análisis
de cobertura.

## Funciones y límites del MVP

- Los reportes ADMIN se calculan solo con lotes `COMPLETADO` que tengan peso
  recibido y fecha de confirmación persistidos: cantidad, kilogramos
  declarados/recibidos y promedio desde publicación hasta confirmación.
- Las imágenes se pueden proporcionar por URL o subir como JPEG, PNG o WebP de
  hasta 5 MiB. Los archivos se guardan en el volumen de imágenes; SQL conserva
  solamente la referencia en `image_url`.
- La etiqueta de sesión del encabezado refleja la sesión que mantiene el
  frontend y no añade estados de sesión al backend.
- No se incluyen conversión a raciones, ahorro estimado, analítica avanzada,
  alertas push, auditoría inmutable, refresh tokens ni despliegue cloud.
- El código y las pruebas unitarias del frontend incluyen acciones de Sprint 4
  para recojo, entrega y confirmación de recepción. La propuesta conserva un
  estado anterior; todavía falta validar manualmente el ciclo completo desde
  navegador en un entorno integrado.
- La suite del frontend es unitaria; no sustituye pruebas E2E de navegador ni
  una validación de despliegue real.
