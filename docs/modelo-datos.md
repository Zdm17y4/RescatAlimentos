# Modelo de datos y reglas de negocio

Los modelos SQLAlchemy están definidos en `backend/app/db/models.py`; las migraciones Alembic versionadas están en `backend/migrations/versions/`. Los identificadores son UUID y las fechas se almacenan con zona horaria. Los estados de dominio se implementan en `backend/app/domain/states.py`.

## Entidades

### `users`

Una cuenta puede ser `DONANTE`, `COMEDOR`, `DRIVER` o `ADMIN`. `email` es único; `password_hash` almacena el hash, no la contraseña. `account_status` es `PENDIENTE`, `ACTIVO` o `RECHAZADO`. `rejection_reason` y `address` son opcionales; `created_at` registra la creación.

### `lots`

Cada lote pertenece a un `donor_id` y contiene categoría, descripción, peso declarado (`weight_kg`), vencimiento, indicador de cadena de frío, dirección de recojo, referencia de imagen y estado (`DISPONIBLE`, `RESERVADO` o `COMPLETADO`). Al confirmar recepción se registran opcionalmente el peso y temperatura recibidos, además de `confirmed_at`. Las imágenes subidas se guardan en almacenamiento de archivos; la tabla conserva su URL/referencia.

### `reservations`

Relaciona un lote con el comedor (`comedor_id`) que lo reservó y guarda `created_at`. La restricción única sobre `lot_id` limita el lote a una reserva. La entidad **no tiene estado propio**: su avance se refleja en el estado del lote y, cuando se solicita transporte, en la solicitud logística asociada.

### `transport_requests`

Asocia una solicitud a una reserva (`reservation_id`) y a su lote (`lot_id`), conservando dirección de recojo y entrega. `status` recorre `DISPONIBLE`, `ASIGNADA`, `RECOGIDA` y `ENTREGADA`. `driver_id` es nulo antes de asignar voluntario; las marcas `assigned_at`, `picked_up_at` y `delivered_at` registran cada hito. Una restricción única por `reservation_id` limita a una solicitud de transporte por reserva.

## Relaciones

```mermaid
erDiagram
    USERS ||--o{ LOTS : publica
    USERS ||--o{ RESERVATIONS : comedor
    USERS o|--o{ TRANSPORT_REQUESTS : driver
    LOTS ||--o| RESERVATIONS : se_reserva
    RESERVATIONS ||--o| TRANSPORT_REQUESTS : puede_generar
    LOTS ||--o{ TRANSPORT_REQUESTS : identifica
```

La relación entre `lots` y `transport_requests` también guarda `lot_id` directamente en la solicitud; la reserva no requiere transporte.

## Reglas y transiciones

- Registro crea cuentas pendientes. Solo ADMIN aprueba o rechaza una cuenta pendiente; el rechazo requiere motivo. Las cuentas procesadas no pueden aprobarse/rechazarse de nuevo. Solo cuentas activas pueden iniciar sesión.
- Un DONANTE crea lotes disponibles y solo puede eliminar sus propios lotes mientras sigan disponibles.
- Un COMEDOR reserva un lote disponible. La transición y la creación de la reserva ocurren en una transacción; el bloqueo de la fila y la restricción única impiden reservar dos veces. El comedor puede pedir transporte al reservar.
- Solo el DRIVER asignado puede actualizar la solicitud después de tomarla. Para confirmar la recepción, solo el comedor titular de la reserva puede hacerlo.
- Un lote reservado solo pasa a completado al confirmar recepción. Si existe una solicitud de transporte, esta debe estar entregada. Si el lote requiere cadena de frío, debe registrarse la temperatura recibida. Se guardan también el peso recibido y la fecha de confirmación.
- Una entrega puede corregirse de `ENTREGADA` a `RECOGIDA` solo mientras el lote siga reservado.

### Estado de cuenta

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE: registro
    PENDIENTE --> ACTIVO: aprobación ADMIN
    PENDIENTE --> RECHAZADO: rechazo ADMIN con motivo
    ACTIVO --> [*]
    RECHAZADO --> [*]
```

### Estado del lote

```mermaid
stateDiagram-v2
    [*] --> DISPONIBLE: publicación por DONANTE
    DISPONIBLE --> RESERVADO: reserva por COMEDOR
    RESERVADO --> COMPLETADO: recepción confirmada
    DISPONIBLE --> [*]: eliminación por su DONANTE
```

La ruta de eliminación solo aplica a lotes disponibles; no es una transición persistida adicional. No se implementa una transición de reversión del lote.

### Estado del transporte

```mermaid
stateDiagram-v2
    [*] --> DISPONIBLE: solicitud al reservar
    DISPONIBLE --> ASIGNADA: DRIVER acepta
    ASIGNADA --> RECOGIDA: DRIVER registra recojo
    RECOGIDA --> ENTREGADA: DRIVER registra entrega
    ENTREGADA --> RECOGIDA: corregir entrega, si lote sigue RESERVADO
```

La solicitud de transporte es opcional; sin ella, el comedor puede confirmar directamente la recepción, sujeto a las demás reglas.
