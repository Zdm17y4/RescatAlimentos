# Cobertura y análisis con SonarQube Cloud

RescatAlimentos incorpora pruebas automatizadas con cobertura para el backend Python/FastAPI y el frontend React/Vite, además de análisis estático mediante SonarQube Cloud. La configuración de integración continua y Sonar ya está implementada, y el análisis del proyecto ya se ejecutó con **Quality Gate: Passed**.

## 1. Cobertura medida

Resultados de las ejecuciones locales de `pytest` y Vitest:

| Capa | Cobertura | Pruebas |
|---|---:|---:|
| Backend (Python / FastAPI) | 90% total de coverage.py (incluye ramas) | 45 aprobadas |
| Frontend (React / Vite) | 89.9% de líneas (87.97% sentencias) | 47 aprobadas |

El reporte backend se obtuvo con `branch = True` en `backend/.coveragerc`; el total de 90% considera también la cobertura de ramas. Vitest reportó además 79.91% de ramas y 91.46% de funciones en el frontend.

### Cómo se generan

Desde `backend/`, el comando local solicitado genera el resumen de terminal:

```bash
python -m pytest -q --cov=app --cov-report=term-missing
```

Para generar también el XML que consume Sonar, como hace CI:

```bash
python -m pytest -q --cov=app --cov-report=term-missing --cov-report=xml:coverage.xml
```

Desde `frontend-rescatalimentos/`, se ejecuta:

```bash
npm run test:coverage
```

Vitest usa el proveedor V8, muestra el resumen en terminal y escribe LCOV en `coverage/lcov.info`.

## 2. Sonar

La configuración raíz `sonar-project.properties` establece:

- Clave de proyecto: `MateoTorresFuero_RescatAlimentos`.
- Organización: `mateotorresfuero`.
- Fuentes: `backend/app` y `frontend-rescatalimentos/src`.
- Pruebas: `backend/tests` y `frontend-rescatalimentos/src`, con inclusiones `**/*test*.py`, `**/*.test.js` y `**/*.test.jsx`.
- Exclusiones: `**/node_modules/**`, `**/migrations/**`, `**/dist/**` y `**/coverage/**`.
- Reportes: Python en `backend/coverage.xml` y JavaScript en `frontend-rescatalimentos/coverage/lcov.info`.

La CI genera ambos reportes antes del escaneo. En `ci.yml`, el trabajo `sonar` depende de que terminen los trabajos backend y frontend. No hay un workflow separado `sonar.yml` en el repositorio.

| Archivo | Función |
|---|---|
| `sonar-project.properties` | Clave, organización, fuentes, pruebas, exclusiones y rutas de los reportes. |
| `.github/workflows/ci.yml` | Ejecuta pruebas y cobertura de ambas capas; después genera los reportes y llama a SonarQube Scan Action v5. |
| `backend/.coveragerc` | Activa cobertura de ramas, limita la fuente a `app` y excluye pruebas y cachés. |
| `frontend-rescatalimentos/vite.config.js` | Configura Vitest, V8, reportes `text`/`lcov`, archivos incluidos y excluidos, y umbrales de 50% para sentencias y líneas. |

### Activación en GitHub Actions y SonarQube Cloud

El trabajo de Sonar se activa cuando están configurados los tres valores siguientes:

- `SONAR_TOKEN`: secreto de GitHub Actions con el token de análisis.
- `SONAR_HOST_URL`: variable de Actions con la URL del servicio SonarQube Cloud.
- `SONAR_PROJECT_KEY`: variable de Actions con la clave `MateoTorresFuero_RescatAlimentos`.

Si falta alguno, el propio workflow omite el análisis y emite una notificación; las pruebas backend y frontend siguen formando parte de CI. El escaneo usa la clave de proyecto configurada en la variable y `sonar-project.properties` de la raíz.

### Ejecución local con SonarScanner o Docker

Desde la raíz del repositorio, con los reportes ya generados y `SONAR_HOST_URL` y `SONAR_TOKEN` definidos en el entorno, el SonarScanner CLI lee la configuración raíz:

```bash
sonar-scanner
```

También se puede usar la imagen oficial del scanner. En PowerShell, desde la raíz:

```powershell
docker run --rm -e SONAR_TOKEN -e SONAR_HOST_URL -v "${PWD}:/usr/src" sonarsource/sonar-scanner-cli
```

## 3. Qué mide Sonar en este proyecto

- **Deuda técnica y *code smells*** en el código Python/FastAPI y JavaScript/React.
- **Duplicación** en las rutas, servicios, componentes y utilidades analizadas.
- **Complejidad por función**, especialmente en los flujos de lotes, reservas, transporte y autenticación.
- **Cobertura por archivo**, importada desde `backend/coverage.xml` y `frontend-rescatalimentos/coverage/lcov.info`.
- **Hallazgos de seguridad** que las reglas estáticas puedan detectar en consultas y persistencia con SQLAlchemy, autenticación JWT y Argon2, manejo de archivos y secretos. El análisis estático ayuda a señalar riesgos potenciales; no sustituye una revisión de seguridad ni garantiza detectar todos los problemas.

## 4. Estado

- Las pruebas con cobertura están implementadas en backend y frontend; las ejecuciones locales documentadas aprobaron todas las pruebas.
- `sonar-project.properties` está versionado en la raíz y configura las rutas de fuentes y reportes consumidas por CI.
- El análisis de SonarQube Cloud ya fue ejecutado con **Quality Gate: Passed**.
- La referencia del proyecto en SonarQube Cloud es la clave `MateoTorresFuero_RescatAlimentos`, definida en `sonar-project.properties`; ese archivo no contiene una URL directa del proyecto.
