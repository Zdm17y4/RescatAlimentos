# ADR 001: Arquitectura y patrones

- **Estado:** Aceptado
- **Contexto:** RescatAlimentos implementa una API FastAPI para cuentas, lotes, reservas y coordinación de transporte. La persistencia usa SQLAlchemy y migraciones Alembic.

## Decisión

Se organiza el backend por responsabilidades, siguiendo una separación inspirada en Clean Architecture:

- `app/api/` expone rutas y valida el acceso según actor/rol.
- `app/services.py` coordina casos de uso y reglas del negocio.
- `app/domain/` contiene errores y ciclos de vida independientes de las rutas.
- `app/repositories.py` y `app/unit_of_work.py` encapsulan acceso y transacciones de persistencia.
- `app/db/` define modelos SQLAlchemy; `migrations/` versiona el esquema.

La solución aplica tres patrones:

- **Repository:** interfaces `Protocol` y adaptadores SQLAlchemy centralizan las consultas y operaciones sobre usuarios, lotes, reservas y transporte.
- **Unit of Work:** los servicios reciben una unidad de trabajo que agrupa repositorios y confirma la sesión al terminar correctamente; ante errores, revierte la transacción.
- **State:** `app/domain/states.py` encapsula transiciones válidas de cuentas, lotes y solicitudes de transporte, rechazando transiciones inválidas.

## Consecuencias

Los casos de uso pueden coordinarse sin acoplarse directamente a consultas SQL; las escrituras relacionadas quedan dentro de una unidad transaccional y las reglas de ciclo de vida son explícitas y comprobables. SQLAlchemy continúa siendo el adaptador de persistencia real; no se pretende una independencia total de framework ni una capa de dominio extensa.
