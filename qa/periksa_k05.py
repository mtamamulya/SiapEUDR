"""Pemeriksaan offline berkas dan catatan verifikasi tim. Tidak mengunggah apa pun."""
import json
from pathlib import Path
import re
from subprocess import run, SubprocessError
from urllib.parse import urlsplit

from PIL import Image
from pypdf import PdfReader

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
LIMIT = {"proposal":10, "poster":5, "orisinalitas":2}
SUFFIX = {"proposal":"Proposal", "poster":"Poster", "orisinalitas":"Orisinalitas"}
HOSTS = {"repo":{"github.com", "gitlab.com"},
         "video":{"youtube.com","youtu.be","drive.google.com"}}
CHECKS = {
    "proposal":"sampul_dan_identitas isi_dan_versi_aktual layar_dan_keterangan riwayat_proyek",
    "poster":"identitas_fitur_dan_ui qr_dipindai_tanpa_login",
    "orisinalitas":"identitas_nim_dan_tanggal riwayat_dan_deklarasi_ai tanda_tangan_dan_meterai",
    "repo":"publik readme_sembilan_bagian tanpa_rahasia uji_dari_salinan_baru",
    "aplikasi":"sesi_bersih akun_demo alur_agen_dan_izin masa_aktif",
    "video":"satu_pengambilan aksi_agen_nyata_dan_izin bisa_ditonton masa_aktif",
}


def file_issues(name, item, prefix):
    path=ROOT/item["file"]
    if not path.is_file():
        return ["Berkas belum tersedia"]
    errors=[]
    if path.stem != prefix+SUFFIX[name]:
        errors.append("Nama berkas belum mengikuti format panitia")
    if path.stat().st_size>LIMIT[name]*1_000_000:
        errors.append("Ukuran di atas batas aman MB desimal")
    if name=="poster":
        with Image.open(path) as im:
            if (im.format,path.suffix.lower()) not in {("PNG",".png"),("JPEG",".jpg")} or im.size!=(1080,1350):
                errors.append("Gunakan JPG atau PNG potret 1080 x 1350")
            im.verify()
    else:
        if path.suffix.lower()!=".pdf":
            errors.append("Gunakan PDF")
        reader=PdfReader(path)
        if reader.is_encrypted or not reader.pages:
            return errors+["PDF terkunci atau kosong"]
        if name=="proposal":
            main,refs,extra=(item[k] for k in ("isi_halaman","pustaka_halaman","lampiran_halaman"))
            if not (1<=main<=10 and refs==1 and 1<=extra<=5 and len(reader.pages)==1+main+refs+extra):
                errors.append("Periksa pembagian halaman isi, pustaka dan lampiran")
            if any(abs(float(p.mediabox.width)-595)>2 or abs(float(p.mediabox.height)-842)>2
                   or p.rotation%180 for p in reader.pages):
                errors.append("Proposal harus A4 potret")
            if not 3<=item["jumlah_layar_asli"]<=6:
                errors.append("Perlu 3–6 tangkapan layar aplikasi berjalan")
            cover=reader.pages[0].extract_text()
            if "NAMA TIM" in cover or "Nama Ketua Tim" in cover:
                errors.append("Identitas di sampul masih sementara")
        elif any(not str(f.get("/V") or "").strip() or "[" in str(f.get("/V"))
                 for f in (reader.get_fields() or {}).values()):
            errors.append("Masih ada kolom surat kosong atau contoh")
    return errors


def video_issues(path):
    if not path.is_file():
        return ["Belum ada salinan rekaman lokal untuk diperiksa"]
    p=run(["ffprobe","-v","error","-protocol_whitelist","file","-select_streams","v:0",
           "-show_entries","stream=width,height,duration:format=duration","-of","json",str(path)],
          capture_output=True,timeout=20,check=True)
    data=json.loads(p.stdout)
    v=data["streams"][0]
    duration=float(v.get("duration") or data["format"]["duration"])
    errors=[]
    if not 90<=duration<=180:
        errors.append(f"Durasi {duration:.2f} detik di luar 90–180")
    if min(v["width"],v["height"])<720 or max(v["width"],v["height"])<1280:
        errors.append("Resolusi di bawah 720p")
    return errors


def review(cfg):
    result={}
    versions=[cfg["commit"].get(k,"").strip() for k in ("repo","aplikasi","video")]
    match=bool(versions[0]) and len(set(versions))==1
    for name,required in CHECKS.items():
        item=cfg[name]
        issues=[]
        try:
            if name in LIMIT:
                if not cfg["nama_tim"].strip() or not cfg["nama_ketua"].strip():
                    issues.append("Nama tim dan ketua belum diisi")
                prefix=f'SoftDev_{cfg["nama_tim"]}_{cfg["nama_ketua"]}_'
                issues.extend(file_issues(name,item,prefix))
            else:
                url=urlsplit(item["url"].strip())
                host=(url.hostname or "").lower().removeprefix("www.")
                if (url.scheme not in {"https","http"} or not host or url.username or
                    (name in HOSTS and (host not in HOSTS[name] or not url.path.strip("/")))):
                    issues.append("Tautan kosong atau formatnya tidak sesuai")
                if not match:
                    issues.append("Versi repo, aplikasi dan video belum dicocokkan")
                if name=="video":
                    issues.extend(video_issues(ROOT/item["file"]))
        except (ValueError, OSError, IndexError, KeyError, SubprocessError, TypeError) as e:
            issues.append(f"Gagal membaca berkas atau metadata ({type(e).__name__})")
        except Exception as e:
            # Pembaca gambar dan PDF mempunyai kelas galat khusus.
            issues.append(f"Berkas tidak dapat diverifikasi ({type(e).__name__})")
        pending=[k for k in required.split() if item.get("cek",{}).get(k) is not True]
        if not item.get("bukti","").strip():
            pending.append("catatan_bukti")
        result[name]={"kendala":issues,"cek_manual_tersisa":pending,
                      "lengkap_menurut_catatan":not issues and not pending}
    return result


if __name__=="__main__":
    config = BASE/"pengumpulan-k05.json"
    if not config.exists():
        config.write_bytes((BASE/"templates"/config.name).read_bytes())
    result=review(json.loads(config.read_text(encoding="utf-8-sig")))
    (BASE/"status-k05.json").write_text(json.dumps(result,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    for name,r in result.items():
        print(name, "Lengkap menurut catatan" if r["lengkap_menurut_catatan"] else "Perlu dilengkapi",
              len(r["kendala"]), "kendala,", len(r["cek_manual_tersisa"]), "cek manual")
    if not all(r["lengkap_menurut_catatan"] for r in result.values()):
        raise SystemExit(1)
