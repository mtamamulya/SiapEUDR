"""Bahasa di lab Gayo. Gemini hanya membaca data sintetis atas permintaan eksplisit."""
import re
from time import perf_counter
from typing import Literal
from urllib.error import HTTPError

from fastapi import HTTPException

from agent import a01, pilot
from agent.a02 import draft
from api.agent_draft import present, read_instruction

Engine = Literal["local", "gemini"]

# Pengaman tambahan. Pengguna tetap hanya boleh memasukkan data sintetis.
PRIVATE = re.compile(
    r"@|https?://|(?:AIza|AQ\.)[A-Za-z0-9_.-]{12,}|(?:\+62|0062|08)(?:[ -]?\d){7,}"
    r"|\b\d{12,}\b|(?<!\d)[-+]?\d{1,3}[.,]\d{3,}\s*[,; ]\s*[-+]?\d{1,3}[.,]\d{3,}"
    r"|\b(?:nik|no\.?\s*(?:hp|wa|telepon)|alamat\s+rumah|nomor\s+rekening)\b", re.I)


def settings():
    try:
        key, model = a01.config()
    except (OSError, UnicodeError):
        return "", ""
    if (not key or any(ch.isspace() for ch in key) or not key.isascii()
            or not re.fullmatch(r"gemini-[A-Za-z0-9.-]{1,64}(?:,gemini-[A-Za-z0-9.-]{1,64}){0,2}", model)):
        return "", ""
    return key, model


def credentials(text):
    key, model = settings()
    if not key:
        raise HTTPException(503, "Gemini belum dikonfigurasi. Periksa agent/.env di server lab.")
    if PRIVATE.search(text) or key in text:
        raise HTTPException(422, "Hapus kontak, tautan, koordinat dan data pribadi. Gunakan contoh sintetis.")
    return key, model


def failure(code):
    if code in ("HTTP_400", "HTTP_401", "HTTP_403", "HTTP_404"):
        return "Gemini menolak permintaan. Periksa kunci, akses, dan model di server."
    if code in ("HTTP_429", "HTTP_500", "HTTP_503", "TIMEOUT"):
        return "Layanan Gemini sedang penuh. Coba lagi sebentar, atau pilih Aturan lokal."
    return "Respons Gemini tidak dapat digunakan. Tinjau masukan sebelum mencoba lagi."


def guard(key):
    def clean(text):
        if PRIVATE.search(text) or key in text:
            raise ValueError("Keluaran di luar batas lab")
        return text
    return clean


def think(text, work):
    """Jalankan agen Gemini. Kegagalan tidak mengubah sesi."""
    key, model = credentials(text)
    try:
        return work(pilot.Gemini(key, model, guard(key)))
    except HTTPError as exc:
        raise HTTPException(502, failure(f"HTTP_{exc.code}")) from None
    except (OSError, TimeoutError):
        raise HTTPException(504, failure("TIMEOUT")) from None
    except (AttributeError, KeyError, IndexError, TypeError, ValueError):
        raise HTTPException(502, "Gemini belum menemukan rencana yang sah. Coba lagi, atau pilih Aturan lokal.") from None


def parse_instruction(text, engine):
    start = perf_counter()
    text = text.strip()
    if not text:
        raise HTTPException(422, "Masukkan instruksi pesanan.")
    metrics = {"attempts": 0}
    model = None
    if engine == "local":
        result = read_instruction(text)
    else:
        key, model = credentials(text)
        if a01.requests_decision(text):
            raise HTTPException(422, "Tuliskan rincian pesanan saja. Persetujuan diberikan melalui panel pengurus.")
        try:
            fields = draft.extract(text, key, model, grounded=True, metrics=metrics)
            # Jangan mengambil salah satu jumlah, anggaran, atau pembeli yang bertentangan.
            for field, pattern in (
                ("quantity", r"(?<![\w.,-])\d[\d.,]*\s*(?:kg|ton)\b"),
                ("budget", r"\brp\s*\d+(?:[.,]\d+)*(?:\s*(?:ribu|juta|miliar))?\b"),
                ("buyer_alias", r"\b[a-z]{2,6}-\d{1,6}\b"),
                ("country", r"\b(?:jerman|belanda|prancis|italia)\b"),
                ("commodity", r"\b(?:arabika|robusta)\b"),
                ("grade", r"\b(?:mutu|grade)\s+([a-z0-9]+)\b"),
            ):
                if len(set(re.findall(pattern, text.lower()))) > 1:
                    fields[field] = ""
            for field, value in read_instruction(text)["values"].items():
                if not value or not fields.get(field):
                    continue
                # Bila pembacaan tanggal/negara/mutu yang eksplisit berbeda, minta klarifikasi.
                if field in ("start_on","due_on","country","grade","commodity") and value.upper() != fields[field].upper():
                    fields[field] = ""
            if any(PRIVATE.search(value) or key in value for value in fields.values()):
                raise ValueError("Isian di luar batas lab")
            result = present({name: fields.get(name, "") for name in draft.FIELDS})
        except HTTPError as exc:
            raise HTTPException(502, failure(f"HTTP_{exc.code}")) from None
        except (OSError, TimeoutError):
            raise HTTPException(504, failure("TIMEOUT")) from None
        except (AttributeError, KeyError, IndexError, TypeError, ValueError):
            raise HTTPException(502, failure("INVALID_RESPONSE")) from None
    return dict(**result, engine=engine, model=metrics.get("model"), attempts=metrics["attempts"],
                duration_ms=round(1000 * (perf_counter() - start)),
                questions=[draft.FIELDS[name] for name in result["missing"]])


def inspect(row, info, key, model, metrics):
    """A01 tetap memeriksa tindakan model sebelum draf diperlihatkan ke pengurus."""
    if key:
        proposal = a01.inspect_reply(row, info, key, model, metrics)
        for field in ("summary", "question"):
            if PRIVATE.search(proposal[field]) or key in proposal[field]:
                raise ValueError("Keluaran di luar batas lab")
        return proposal
    suggestion = dict(action="CLARIFY", flag_old_pin=False,
                      summary="Aturan lokal belum dapat memastikan lokasi. Minta petugas meninjau balasan.",
                      question="")
    if info["mentions_prior_point"] or info.get("pin_dalam_poligon") is False:
        suggestion.update(action="CONFIRM_PIN", flag_old_pin=True,
                          summary="Penanda perlu dikonfirmasi.",
                          question="Apakah titik sebelumnya menunjukkan kebun tempat kopi tumbuh?")
    elif any(term in row["balasan"].lower() for term in ("sungai", "kebun", "pohon", "lokasi", "pin ")):
        suggestion.update(action="REQUEST_LOCATION", summary="Lokasi belum disertai pin atau batas kebun.",
                          question="Boleh berikan pin atau batas kebun tempat kopi tumbuh?")
    return suggestion
