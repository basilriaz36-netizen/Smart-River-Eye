"""Recover image members from a damaged/incomplete ZIP by walking local headers.

Handles Info-ZIP bit-3 entries (sizes in a trailing data descriptor) by
inflate-streaming until the deflate stream ends, then consuming PK\\x07\\x08.
"""

from __future__ import annotations

import struct
import time
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "train.zip"
OUT = ROOT / "data"
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".tif", ".tiff")


def inflate_raw(handle, max_comp: int = 80_000_000) -> bytes:
    decompressor = zlib.decompressobj(-15)
    parts: list[bytes] = []
    start = handle.tell()
    while handle.tell() - start < max_comp:
        chunk = handle.read(65536)
        if not chunk:
            break
        parts.append(decompressor.decompress(chunk))
        if decompressor.eof:
            handle.seek(handle.tell() - len(decompressor.unused_data))
            break
    else:
        raise RuntimeError("deflate stream exceeded max_comp")
    return b"".join(parts)


def consume_data_descriptor(handle) -> None:
    cur = handle.tell()
    sig = handle.read(4)
    if sig == b"PK\x07\x08":
        # Prefer ZIP64 descriptor (crc + 2x uint64) used by this archive.
        handle.read(4 + 8 + 8)
        return
    handle.seek(cur)
    # Unsigned descriptor without signature — try 12-byte then 20-byte.
    handle.read(12)


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"missing {SRC}")
    print(f"recovering from {SRC} size={SRC.stat().st_size}", flush=True)
    t0 = time.time()
    extracted = skipped = errors = 0
    data_size = SRC.stat().st_size
    pos = 0

    with SRC.open("rb") as handle:
        while pos + 30 < data_size:
            handle.seek(pos)
            sig = handle.read(4)
            if sig != b"PK\x03\x04":
                window = handle.read(65536)
                idx = window.find(b"PK\x03\x04")
                if idx < 0:
                    pos += 4 + len(window)
                    continue
                pos = pos + 4 + idx
                continue

            header = handle.read(26)
            if len(header) < 26:
                break
            (
                _ver,
                flags,
                method,
                _mtime,
                _mdate,
                _crc,
                comp_size,
                _uncomp_size,
                name_len,
                extra_len,
            ) = struct.unpack("<HHHHHIIIHH", header)
            name_s = handle.read(name_len).decode("utf-8", "replace")
            handle.read(extra_len)
            data_start = handle.tell()
            bit3 = bool(flags & 0x08)

            if (
                name_s.endswith("/")
                or name_s.startswith("__MACOSX")
                or ".DS_Store" in name_s
            ):
                skipped += 1
                pos = data_start + (1 if bit3 else max(comp_size, 0))
                continue

            try:
                if method == 8 and (bit3 or comp_size == 0):
                    raw = inflate_raw(handle)
                    consume_data_descriptor(handle)
                elif method == 8:
                    payload = handle.read(comp_size)
                    raw = zlib.decompress(payload, -15)
                elif method == 0 and not bit3:
                    raw = handle.read(comp_size)
                else:
                    skipped += 1
                    pos = data_start + 1
                    continue
            except Exception:
                errors += 1
                pos = data_start + 1
                continue

            next_pos = handle.tell()
            if name_s.startswith("train/") and name_s.lower().endswith(IMAGE_EXTS) and raw[:4] in {
                b"\x89PNG",
                b"\xff\xd8\xff\xe0",
                b"\xff\xd8\xff\xe1",
                b"II*\x00",
                b"MM\x00*",
            }:
                dest = OUT / name_s
                dest.parent.mkdir(parents=True, exist_ok=True)
                if not dest.exists() or dest.stat().st_size != len(raw):
                    dest.write_bytes(raw)
                extracted += 1
                if extracted % 1000 == 0:
                    print(
                        f"extracted={extracted} skipped={skipped} errors={errors} pos={next_pos}",
                        flush=True,
                    )
            else:
                skipped += 1
            pos = next_pos

    print(
        f"DONE extracted={extracted} skipped={skipped} errors={errors} "
        f"in {round(time.time() - t0, 1)}s",
        flush=True,
    )
    if extracted > 100:
        (OUT / ".train.zip.ok").write_text(f"recovered {extracted}\n", encoding="utf-8")


if __name__ == "__main__":
    main()
