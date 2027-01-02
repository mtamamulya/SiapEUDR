"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { ShieldAlert, Clock, Ban, RefreshCcw, Upload, CheckCircle2 } from "lucide-react";
import {
  readCaseByToken,
  replyCaseByToken,
  uploadCaseEvidenceByToken,
  type Task,
} from "@/lib/api/team";
import { USE_TEAM } from "@/lib/api";
import { formatDateId, formatKg } from "@/lib/format";
import { sanitizeTokenError, validatePinInputs } from "@/lib/validation";
import { ApiError } from "@/lib/types";

type AccessViewState =
  | { kind: "loading" }
  | { kind: "needs_token"; error?: string }
  | { kind: "active"; task: Task }
  | { kind: "expired"; message: string }
  | { kind: "revoked"; message: string }
  | { kind: "denied"; message: string }
  | { kind: "error"; status: number; message: string };

const EVIDENCE_STATUS_ID: Record<Task["evidence"][number]["status"], string> = {
  PENDING: "Menunggu tinjauan pengurus",
  ACCEPTED: "Diterima pengurus",
  REJECTED: "Dikembalikan untuk perbaikan",
};

function readInitialToken(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash.replace(/^#/, "");
  const hashParams = new URLSearchParams(hash);
  const fromHash = hashParams.get("token")?.trim() ?? "";
  if (fromHash) return fromHash;

  // Fallback jika tautan memakai query string; bersihkan dari bilah alamat agar tidak bocor di referer.
  const searchParams = new URLSearchParams(window.location.search);
  const fromQuery = searchParams.get("token")?.trim() ?? "";
  if (fromQuery) {
    searchParams.delete("token");
    const nextSearch = searchParams.toString();
    const cleanUrl =
      window.location.pathname +
      (nextSearch ? `?${nextSearch}` : "") +
      `#token=${encodeURIComponent(fromQuery)}`;
    window.history.replaceState(null, "", cleanUrl);
    return fromQuery;
  }
  return "";
}

function classifyAccessError(err: unknown): AccessViewState {
  if (err instanceof ApiError) {
    const code = (err.code ?? "").toUpperCase();
    const msg = sanitizeTokenError(err.message);
    if (code.includes("EXPIRED")) {
      return {
        kind: "expired",
        message: "Masa berlaku tautan respons ini telah habis. Minta tautan baru kepada pengurus koperasi.",
      };
    }
    if (code.includes("REVOKED")) {
      return {
        kind: "revoked",
        message: "Tautan respons ini sudah dicabut oleh pengurus koperasi.",
      };
    }
    if (err.status === 401 || err.status === 403 || err.status === 404) {
      return {
        kind: "denied",
        message:
          "Tautan tidak valid, sudah kedaluwarsa, telah dicabut, atau tidak berlaku untuk kasus ini. Tidak ada data kasus yang ditampilkan.",
      };
    }
    return {
      kind: "error",
      status: err.status,
      message: msg,
    };
  }
  return {
    kind: "error",
    status: 503,
    message: "Gagal menghubungi layanan koperasi. Periksa koneksi Anda lalu coba lagi.",
  };
}

export default function FarmerResponse() {
  const params = useParams<{ itemId: string }>();
  const itemId = typeof params?.itemId === "string" ? decodeURIComponent(params.itemId) : "";

  const [token, setToken] = useState("");
  const [manualToken, setManualToken] = useState("");
  const [view, setView] = useState<AccessViewState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  const [selectedLot, setSelectedLot] = useState("");
  const [replyText, setReplyText] = useState("");
  const [lonRaw, setLonRaw] = useState("");
  const [latRaw, setLatRaw] = useState("");
  const [pinError, setPinError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [retryAction, setRetryAction] = useState<{
    status: number;
    label: string;
    run: () => Promise<void>;
  } | null>(null);
  const pendingKeys = useRef(new Map<string, string>());

  const loadCase = useCallback(
    async (activeToken: string, signal?: AbortSignal) => {
      if (!USE_TEAM) {
        setView({
          kind: "error",
          status: 503,
          message:
            "Halaman respons satu kasus memerlukan koneksi ke server tim (mode API aktif).",
        });
        return;
      }
      if (!activeToken) {
        setView({ kind: "needs_token" });
        return;
      }
      setView({ kind: "loading" });
      try {
        const task = await readCaseByToken(itemId, activeToken, signal);
        if (signal?.aborted) return;
        setSelectedLot((prev) =>
          prev && task.lot_ids.includes(prev) ? prev : (task.lot_ids[0] ?? "")
        );
        setView({ kind: "active", task });
      } catch (err) {
        if (signal?.aborted) return;
        setView(classifyAccessError(err));
      }
    },
    [itemId]
  );

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    async function boot() {
      const initial = readInitialToken();
      await Promise.resolve();
      if (cancelled || controller.signal.aborted) return;
      setToken(initial);
      await loadCase(initial, controller.signal);
    }
    void boot();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [loadCase, attempt]);

  async function runWrite(label: string, fn: (key: string) => Promise<void>) {
    if (busy) return;
    const key = pendingKeys.current.get(label) ?? crypto.randomUUID();
    pendingKeys.current.set(label, key);
    setBusy(true);
    setActionNotice("");
    setRetryAction(null);
    try {
      await fn(key);
      pendingKeys.current.delete(label);
      await loadCase(token);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 429 || err.status === 503)) {
        setRetryAction({
          status: err.status,
          label,
          run: () => runWrite(label, fn),
        });
        setActionNotice(
          `Layanan sedang tertunda (${err.status}). Tidak ada pengiriman ulang otomatis. ${sanitizeTokenError(err.message)}`
        );
      } else if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)) {
        setView(classifyAccessError(err));
      } else {
        setActionNotice(
          err instanceof Error
            ? sanitizeTokenError(err.message)
            : "Tindakan belum berhasil. Silakan coba lagi."
        );
      }
    } finally {
      setBusy(false);
    }
  }

  if (view.kind === "loading") {
    return (
      <section className="g-panel g-empty" role="status">
        <p>Memeriksa tautan satu kasus…</p>
      </section>
    );
  }

  if (view.kind === "needs_token") {
    return (
      <div className="workspace">
        <section className="g-panel w-team-login">
          <header className="g-heading w-heading">
            <div>
              <h1>Respons satu kasus</h1>
              <p>Masukkan kode tautan yang diberikan oleh pengurus koperasi.</p>
            </div>
          </header>
          <form
            className="w-team-form"
            onSubmit={(e) => {
              e.preventDefault();
              const nextToken = manualToken.trim();
              if (!nextToken) return;
              setToken(nextToken);
              void loadCase(nextToken);
            }}
          >
            <label>
              Token akses kasus
              <input
                type="password"
                className="w-input"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                required
                autoComplete="off"
                placeholder="Tempel token akses dari pengurus"
              />
            </label>
            {view.error && (
              <p role="alert" className="w-invalid">
                {view.error}
              </p>
            )}
            <button type="submit" className="g-btn g-primary">
              Buka kasus
            </button>
          </form>
        </section>
      </div>
    );
  }

  if (view.kind === "expired" || view.kind === "revoked" || view.kind === "denied") {
    const Icon =
      view.kind === "expired" ? Clock : view.kind === "revoked" ? Ban : ShieldAlert;
    const heading =
      view.kind === "expired"
        ? "Tautan kedaluwarsa"
        : view.kind === "revoked"
          ? "Tautan dicabut"
          : "Akses tidak berlaku";
    return (
      <div className="workspace">
        <section className="g-panel g-empty" role="alert">
          <Icon size={32} aria-hidden />
          <h1>{heading}</h1>
          <p>{view.message}</p>
          <button
            type="button"
            className="g-btn"
            onClick={() => setView({ kind: "needs_token" })}
          >
            Masukkan token lain
          </button>
        </section>
      </div>
    );
  }

  if (view.kind === "error") {
    return (
      <div className="workspace">
        <section className="g-panel g-empty" role="alert">
          <h1>Belum dapat membuka kasus</h1>
          <p>
            {view.message}
            {view.status ? ` (kode ${view.status})` : ""}
          </p>
          <button
            type="button"
            className="g-btn g-primary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            <RefreshCcw size={16} aria-hidden />
            Coba lagi
          </button>
        </section>
      </div>
    );
  }

  const { task } = view;
  const activeLotId = selectedLot || task.lot_ids[0] || "";

  return (
    <div className="workspace">
      <header className="g-heading w-heading">
        <div>
          <h1>Respons bukti asal</h1>
          <p>Tautan terbatas untuk satu kasus saja. Tidak memberi akses ke data koperasi lain.</p>
        </div>
      </header>

      <section className="g-panel w-team-form">
        <header>
          <h2>Petani {task.farmer_code}</h2>
          <p className="tabular-nums">
            Potensi {formatKg(task.potential_kg)} · Batas waktu{" "}
            {formatDateId(task.due_on)} ·{" "}
            {task.lot_ids.length} lot terkait
          </p>
        </header>

        <p className="w-alert">
          Silakan kirim klarifikasi lokasi kebun atau unggah bukti asal (PDF, PNG,
          atau JPEG maksimal 5 MB). Bukti yang diunggah tetap{" "}
          <strong>menunggu tinjauan pengurus</strong> dan tidak otomatis mengubah
          stok siap.
        </p>

        {task.latest_reply && (
          <section className="rounded-xl bg-[var(--g-pale)] p-4 w-team-form">
            <strong>Tanggapan terakhir tersimpan</strong>
            <p className="[overflow-wrap:anywhere]">{task.latest_reply.text}</p>
            {task.latest_reply.pin && (
              <p className="text-xs w-muted tabular-nums">
                Pin pembanding: bujur {task.latest_reply.pin.lon}, lintang{" "}
                {task.latest_reply.pin.lat} (tidak mengubah poligon asli).
              </p>
            )}
            <div className="text-sm text-[var(--g-ink)]">
              <p>
                <strong>Hasil pemeriksaan server:</strong>{" "}
                {task.latest_reply.analysis.summary}
              </p>
              {task.latest_reply.analysis.question && (
                <p className="mt-1 font-medium text-[#89541a]">
                  Pertanyaan klarifikasi: {task.latest_reply.analysis.question}
                </p>
              )}
              {task.latest_reply.analysis.flag_old_pin && (
                <p className="mt-1 text-xs text-[#89541a]">
                  Pin lama ditandai untuk ditinjau. Batas poligon kebun asli tidak diubah.
                </p>
              )}
            </div>
          </section>
        )}

        {actionNotice && (
          <div className="w-alert w-team-form" role="status">
            <p>{actionNotice}</p>
            {retryAction && (
              <button
                type="button"
                className="g-btn g-primary"
                disabled={busy}
                onClick={() => void retryAction.run()}
              >
                {busy ? "Mengirim ulang…" : "Lanjutkan dengan kunci yang sama"}
              </button>
            )}
          </div>
        )}

        {task.lot_ids.length > 1 && (
          <label>
            Pilih lot
            <select
              className="w-input"
              value={activeLotId}
              disabled={busy}
              onChange={(e) => setSelectedLot(e.target.value)}
            >
              {task.lot_ids.map((id) => (
                <option key={id} value={id}>
                  Lot {id}
                </option>
              ))}
            </select>
          </label>
        )}

        <form
          className="w-team-form"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = replyText.trim();
            if (!trimmed) return;
            const pinResult = validatePinInputs(lonRaw, latRaw);
            if (pinResult.error) {
              setPinError(pinResult.error);
              return;
            }
            setPinError("");
            const label = JSON.stringify([
              "farmer-reply",
              task.id,
              activeLotId,
              trimmed,
              pinResult.pin ?? null,
            ]);
            void runWrite(label, async (key) => {
              await replyCaseByToken(
                task.id,
                token,
                activeLotId,
                trimmed,
                key,
                pinResult.pin
              );
              setReplyText("");
              setLonRaw("");
              setLatRaw("");
              setActionNotice("Balasan tersimpan dan siap ditinjau.");
            });
          }}
        >
          <label>
            Balasan klarifikasi
            <textarea
              className="w-input"
              rows={3}
              required
              maxLength={2000}
              disabled={busy}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Contoh: Titik kemarin tempat jemur, kebun saya di seberang sungai."
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Bujur / lon (opsional)
              <input
                type="text"
                inputMode="decimal"
                className="w-input tabular-nums"
                placeholder="96.8010"
                disabled={busy}
                value={lonRaw}
                aria-invalid={Boolean(pinError)}
                aria-describedby={pinError ? "farmer-pin-err" : "farmer-pin-note"}
                onChange={(e) => {
                  setLonRaw(e.target.value);
                  if (pinError) setPinError("");
                }}
              />
            </label>
            <label>
              Lintang / lat (opsional)
              <input
                type="text"
                inputMode="decimal"
                className="w-input tabular-nums"
                placeholder="4.6210"
                disabled={busy}
                value={latRaw}
                aria-invalid={Boolean(pinError)}
                aria-describedby={pinError ? "farmer-pin-err" : "farmer-pin-note"}
                onChange={(e) => {
                  setLatRaw(e.target.value);
                  if (pinError) setPinError("");
                }}
              />
            </label>
          </div>
          <p id="farmer-pin-note" className="text-xs w-muted">
            Pin bersifat opsional untuk pembanding lokasi dan tidak mengubah batas
            poligon kebun asli.
          </p>
          {pinError && (
            <p id="farmer-pin-err" role="alert" className="w-invalid">
              {pinError}
            </p>
          )}
          <button type="submit" className="g-btn g-primary" disabled={busy}>
            {busy ? "Menyimpan…" : "Kirim balasan"}
          </button>
        </form>

        <form
          className="w-team-form border-t border-[var(--g-rule)] pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            data.set("lot_id", activeLotId);
            const file = data.get("file");
            if (!(file instanceof File) || !file.size) return;
            const label = JSON.stringify([
              "farmer-evidence",
              task.id,
              activeLotId,
              file.name,
              file.size,
              file.lastModified,
            ]);
            void runWrite(label, async (key) => {
              await uploadCaseEvidenceByToken(task.id, token, data, key);
              form.reset();
              setActionNotice(
                "Bukti berhasil diunggah. Status bukti tetap menunggu tinjauan pengurus."
              );
            });
          }}
        >
          <label>
            Unggah bukti asal (PDF, PNG, atau JPEG · maks. 5 MB)
            <input
              type="file"
              name="file"
              required
              disabled={busy}
              accept=".pdf,.png,.jpg,.jpeg"
            />
          </label>
          <button type="submit" className="g-btn" disabled={busy}>
            <Upload size={16} aria-hidden />
            {busy ? "Mengunggah…" : "Unggah bukti"}
          </button>
        </form>

        {task.evidence.length > 0 && (
          <section className="w-team-form border-t border-[var(--g-rule)] pt-4">
            <h3 className="text-sm font-semibold">Status bukti yang dikirim</h3>
            <ul>
              {task.evidence.map((proof) => (
                <li key={proof.id} className="text-sm">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <CheckCircle2 size={15} aria-hidden />
                    {proof.filename}
                  </span>{" "}
                  · {EVIDENCE_STATUS_ID[proof.status]}
                  {proof.review_reason ? ` — ${proof.review_reason}` : ""}
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    </div>
  );
}
