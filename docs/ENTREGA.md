# RescatAlimentos — documentación de entrega

## Índice

- [Cómo levantar el proyecto](./levantar-local.md)
- [Modelo de datos y estados](./modelo-datos.md)
- [ADR 001: arquitectura y patrones](./adr/001-arquitectura-y-patrones.md)
- [Capturas por flujo](#evidencia-por-flujo)

## Stack tecnológico

- **Backend:** Python 3.13 (imagen Docker y CI), FastAPI, SQLAlchemy 2, Alembic y JWT.
- **Frontend:** React 19 y Vite 8, con JavaScript y React Router.
- **Persistencia:** PostgreSQL 17 en Docker y como base de datos recomendada para ejecución local. SQLite se emplea en pruebas y puede usarse en desarrollo.
- **Ejecución y entrega:** Docker Compose, Nginx y GitHub Actions. CI comprueba backend con Ruff y pytest/cobertura; frontend con ESLint, Vitest/cobertura y build. El análisis Sonar es opcional.

## Actores

- **DONANTE:** publica y administra sus lotes disponibles.
- **COMEDOR:** consulta lotes disponibles, reserva y confirma la recepción de los suyos.
- **DRIVER:** toma solicitudes de transporte y registra recojo y entrega.
- **ADMIN:** revisa cuentas pendientes, aprueba o rechaza registros y consulta reportes operativos.

Las cuentas registradas quedan `PENDIENTE`; solo una cuenta `ACTIVO` puede iniciar sesión. El primer ADMIN se crea mediante el comando de bootstrap, no desde el registro público.

## Evidencia por flujo

- [Flujo A](./flujo-a/README.md)
- [Flujo B](./flujo-b/README.md)
- [Flujo C](./flujo-c/README.md)
- [Flujo D](./flujo-d/README.md)
