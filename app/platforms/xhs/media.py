"""Local media preflight shared by both XHS publishing channels."""
from __future__ import annotations

import os
import stat
import tempfile
from collections.abc import Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path


MAX_IMAGES = 18
# Project resource budgets, not claims about the platform's upload limits.
MAX_IMAGE_BYTES = 32 * 1024 * 1024
MAX_VIDEO_BYTES = 1024 * 1024 * 1024
MAX_IMAGE_BATCH_BYTES = 256 * 1024 * 1024
COPY_CHUNK_BYTES = 1024 * 1024


@dataclass(frozen=True)
class MediaFile:
    """A private, disk-backed snapshot owned by one publishing operation."""
    path: Path
    size: int


def validate_media_size(media_type: str, size: int, total: int) -> None:
    single = MAX_VIDEO_BYTES if media_type == "video" else MAX_IMAGE_BYTES
    batch = MAX_VIDEO_BYTES if media_type == "video" else MAX_IMAGE_BATCH_BYTES
    if size <= 0:
        raise ValueError("Media file is empty; publish not submitted this time")
    if size > single or total > batch:
        raise ValueError(
            f"Media exceeds this project's resource limit: single file {single // (1024 * 1024)} MiB, whole "
            f"group {batch // (1024 * 1024)} MiB; please reduce the file size and resubmit")


def media_size(source: bytes | bytearray | MediaFile) -> int:
    if isinstance(source, MediaFile):
        info = source.path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_size != source.size:
            raise ValueError("Media snapshot has changed; publish not submitted this time")
        return source.size
    if isinstance(source, (bytes, bytearray)):
        return len(source)
    raise ValueError("Media content is empty or has an invalid format")


def validate_media_count(media_type: str, count: int) -> None:
    if not isinstance(media_type, str) or media_type not in {"image", "images", "video"}:
        raise ValueError("Xiaohongshu publish media type must be image, images, or video")
    if media_type == "video":
        if count != 1:
            raise ValueError("Xiaohongshu video publishing requires selecting exactly 1 video file")
    elif not 1 <= count <= MAX_IMAGES:
        raise ValueError(f"Xiaohongshu image-text publishing for this project supports 1–{MAX_IMAGES} images. Please adjust and resubmit")


def validate_publish_files(media_type: str, files: Sequence[str]) -> list[str]:
    """Validate the whole selection without dropping, sorting or truncating it."""
    if not isinstance(files, Sequence) or isinstance(files, (str, bytes)):
        raise ValueError("Media files must be a list of paths")
    validate_media_count(media_type, len(files))
    paths = []
    total = 0
    for index, raw in enumerate(files, 1):
        if not isinstance(raw, (str, os.PathLike)) or not raw:
            raise ValueError(f"No. {index} media file paths are empty or invalid; please reselect")
        try:
            path = Path(raw)
            info = path.stat()
            if not stat.S_ISREG(info.st_mode) or info.st_size <= 0:
                raise ValueError("not a nonempty regular file")
            # Check readability without loading every image/video into memory.
            with path.open("rb") as stream:
                if not stream.read(1):
                    raise ValueError("empty file")
        except (OSError, TypeError, ValueError) as exc:
            raise ValueError(
                f"No. {index} media files are missing, empty, or unreadable; please reselect. This post was not submitted") from exc
        total += info.st_size
        validate_media_size(media_type, info.st_size, total)
        paths.append(str(path))
    return paths


@contextmanager
def snapshot_publish_files(media_type: str, files: Sequence[str], *, check_active):
    """Freeze ALL files before network I/O, using bounded memory and disk space.

    Snapshots survive source edits/deletion after copying, and are removed on
    success, error or cancellation only after the publishing worker has exited.
    """
    check_active()
    paths = validate_publish_files(media_type, files)
    with tempfile.TemporaryDirectory(prefix="creatorhub-xhs-media-") as root:
        snapshots = []
        total = 0
        for index, raw in enumerate(paths):
            check_active()
            path = Path(raw)
            target = Path(root) / f"{index}{path.suffix}"
            size = 0
            with path.open("rb") as src, target.open("wb") as dst:
                before = os.fstat(src.fileno())
                if not stat.S_ISREG(before.st_mode):
                    raise ValueError("Media file type has changed; publish not submitted this time")
                validate_media_size(media_type, before.st_size, total + before.st_size)
                while True:
                    check_active()
                    chunk = src.read(COPY_CHUNK_BYTES)
                    if not chunk:
                        break
                    size += len(chunk)
                    validate_media_size(media_type, size, total + size)
                    dst.write(chunk)
                after = os.fstat(src.fileno())
            # Detect a changing/truncated source instead of uploading a mixed copy.
            if (size != before.st_size or size != after.st_size
                    or before.st_mtime_ns != after.st_mtime_ns):
                raise ValueError("Media file changed while being read; publish not submitted this time")
            validate_media_size(media_type, size, total + size)
            total += size
            snapshots.append(MediaFile(target, size))
        check_active()
        yield snapshots
