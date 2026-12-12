from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": (".jpg", lambda content: content.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda content: content.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (
        ".webp",
        lambda content: (
            len(content) >= 12
            and content[:4] == b"RIFF"
            and content[8:12] == b"WEBP"
        ),
    ),
}


class ImageUploadError(Exception):
    def __init__(self, message: str, status_code: int) -> None:
        super().__init__(message)
        self.status_code = status_code


def store_image(upload: UploadFile, directory: Path) -> tuple[Path, str]:
    image_type = upload.content_type
    if image_type not in ALLOWED_IMAGE_TYPES:
        raise ImageUploadError(
            "Formato de imagen no permitido. Usa JPEG, PNG o WebP.", 415
        )
    if upload.size is not None and upload.size > MAX_IMAGE_SIZE_BYTES:
        raise ImageUploadError("La imagen supera el máximo de 5 MiB.", 413)

    content = upload.file.read(MAX_IMAGE_SIZE_BYTES + 1)
    if len(content) > MAX_IMAGE_SIZE_BYTES:
        raise ImageUploadError("La imagen supera el máximo de 5 MiB.", 413)

    extension, matches_signature = ALLOWED_IMAGE_TYPES[image_type]
    if not matches_signature(content):
        raise ImageUploadError(
            "El contenido no coincide con un archivo JPEG, PNG o WebP válido.",
            415,
        )

    filename = f"{uuid4().hex}{extension}"
    destination = directory / filename
    destination.write_bytes(content)
    return destination, f"/uploads/{filename}"
