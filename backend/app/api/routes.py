from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.api.dependencies import (
    AuthenticatedActor,
    require_role,
)
from app.db.models import LotStatus, UserRole
from app.domain.errors import ResourceConflictError
from app.image_storage import ImageUploadError, store_image
from app.schemas import (
    ConfirmarRecepcionRequest,
    ComedorReservaRead,
    LoteCreate,
    LoteRead,
    ReservaCreate,
    ReservaRead,
    SolicitudTransporteRead,
)
from app.services import LoteService, TransporteService
from app.unit_of_work import UnitOfWork, get_unit_of_work

router = APIRouter(prefix="/api/v1")
UowDependency = Annotated[UnitOfWork, Depends(get_unit_of_work)]


@router.post(
    "/lotes",
    response_model=LoteRead,
    status_code=status.HTTP_201_CREATED,
    tags=["Lotes"],
)
def crear_lote(
    data: LoteCreate,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DONANTE))],
) -> LoteRead:
    return LoteService(uow).crear(data, actor.user_id)


@router.post(
    "/lotes/imagen",
    response_model=LoteRead,
    status_code=status.HTTP_201_CREATED,
    tags=["Lotes"],
)
def crear_lote_con_imagen(
    request: Request,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DONANTE))],
    image_file: UploadFile = File(...),
    category: str = Form(...),
    description: str = Form(...),
    weight_kg: str = Form(...),
    expires_at: str = Form(...),
    requires_cold_chain: bool = Form(False),
    pickup_address: str = Form(...),
    image_url: str | None = Form(None),
) -> LoteRead:
    if image_url and image_url.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Proporciona una URL o sube un archivo, no ambos.",
        )
    try:
        data = LoteCreate.model_validate(
            {
                "category": category,
                "description": description,
                "weight_kg": weight_kg,
                "expires_at": expires_at,
                "requires_cold_chain": requires_cold_chain,
                "pickup_address": pickup_address,
            }
        )
    except ValidationError as error:
        raise RequestValidationError(
            error.errors(include_context=False)
        ) from error

    try:
        image_path, image_url = store_image(
            image_file, request.app.state.uploads_directory
        )
    except ImageUploadError as error:
        raise HTTPException(
            status_code=error.status_code, detail=str(error)
        ) from error

    data = data.model_copy(update={"image_url": image_url})
    try:
        return LoteService(uow).crear(data, actor.user_id)
    except (ResourceConflictError, SQLAlchemyError):
        image_path.unlink(missing_ok=True)
        raise


@router.get(
    "/lotes/mis-publicaciones",
    response_model=list[LoteRead],
    tags=["Lotes"],
)
def listar_publicaciones_donante(
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DONANTE))],
) -> list[LoteRead]:
    return LoteService(uow).listar_publicaciones_donante(actor.user_id)


@router.get("/lotes", response_model=list[LoteRead], tags=["Lotes"])
def listar_lotes(
    uow: UowDependency,
    _: Annotated[AuthenticatedActor, Depends(require_role(UserRole.COMEDOR))],
    estado: LotStatus = Query(default=LotStatus.DISPONIBLE),
) -> list[LoteRead]:
    return LoteService(uow).listar(estado)


@router.get(
    "/lotes/mis-reservas",
    response_model=list[ComedorReservaRead],
    tags=["Reservas"],
)
def listar_reservas_comedor(
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.COMEDOR))],
) -> list[ComedorReservaRead]:
    return LoteService(uow).listar_reservas_comedor(actor.user_id)


@router.get("/lotes/{lote_id}", response_model=LoteRead, tags=["Lotes"])
def obtener_lote(
    lote_id: UUID,
    uow: UowDependency,
    _: Annotated[AuthenticatedActor, Depends(require_role(UserRole.COMEDOR))],
) -> LoteRead:
    return LoteService(uow).obtener(lote_id)


@router.delete(
    "/lotes/{lote_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["Lotes"],
)
def eliminar_lote(
    lote_id: UUID,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DONANTE))],
) -> None:
    LoteService(uow).eliminar_publicacion(lote_id, actor.user_id)


@router.post(
    "/lotes/{lote_id}/confirmar-recepcion",
    response_model=LoteRead,
    tags=["Lotes"],
)
def confirmar_recepcion(
    lote_id: UUID,
    data: ConfirmarRecepcionRequest,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.COMEDOR))],
) -> LoteRead:
    return LoteService(uow).confirmar_recepcion(
        lote_id, actor.user_id, data
    )


@router.post(
    "/lotes/{lote_id}/reservas",
    response_model=ReservaRead,
    status_code=status.HTTP_201_CREATED,
    tags=["Reservas"],
)
def reservar_lote(
    lote_id: UUID,
    data: ReservaCreate,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.COMEDOR))],
) -> ReservaRead:
    return LoteService(uow).reservar(lote_id, actor.user_id, data)


@router.get(
    "/transporte/solicitudes",
    response_model=list[SolicitudTransporteRead],
    tags=["Transporte"],
)
def listar_solicitudes_transporte(
    uow: UowDependency,
    _: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DRIVER))],
    disponibles: bool = Query(default=True),
) -> list[SolicitudTransporteRead]:
    return TransporteService(uow).listar(disponibles)


@router.post(
    "/transporte/solicitudes/{solicitud_id}/aceptacion",
    response_model=SolicitudTransporteRead,
    tags=["Transporte"],
)
def aceptar_solicitud_transporte(
    solicitud_id: UUID,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DRIVER))],
) -> SolicitudTransporteRead:
    return TransporteService(uow).aceptar(solicitud_id, actor.user_id)


@router.post(
    "/transporte/solicitudes/{solicitud_id}/recoger",
    response_model=SolicitudTransporteRead,
    tags=["Transporte"],
)
def recoger_solicitud_transporte(
    solicitud_id: UUID,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DRIVER))],
) -> SolicitudTransporteRead:
    return TransporteService(uow).recoger(solicitud_id, actor.user_id)


@router.post(
    "/transporte/solicitudes/{solicitud_id}/entregar",
    response_model=SolicitudTransporteRead,
    tags=["Transporte"],
)
def entregar_solicitud_transporte(
    solicitud_id: UUID,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DRIVER))],
) -> SolicitudTransporteRead:
    return TransporteService(uow).entregar(solicitud_id, actor.user_id)


@router.post(
    "/transporte/solicitudes/{solicitud_id}/corregir-entrega",
    response_model=SolicitudTransporteRead,
    tags=["Transporte"],
)
def corregir_entrega_solicitud_transporte(
    solicitud_id: UUID,
    uow: UowDependency,
    actor: Annotated[AuthenticatedActor, Depends(require_role(UserRole.DRIVER))],
) -> SolicitudTransporteRead:
    return TransporteService(uow).corregir_entrega(solicitud_id, actor.user_id)
