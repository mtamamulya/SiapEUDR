"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AGENT_LAB, LOCAL_LAB } from "@/lib/api/http-client";
import { redirect } from "next/navigation";
import { createOrder, IS_DEMO_MODE, USE_TEAM } from "@/lib/api";
import { formatDateId, formatIdr, formatKg, PRIORITY_LABEL } from "@/lib/format";
import { convertToKg, parseBudgetIdr, parseOrderText, type WeightUnit } from "@/lib/order-parser";
import { parseOrderFieldErrors, type OrderValidationErrors } from "@/lib/validation";
import { Heading, OrderStatusLabel } from "@/components/workspace/Common";
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ClipboardPaste,
  Eraser,
  FileText,
  PackageOpen,
} from "lucide-react";
import { ApiError, type CreateOrderInput, type Order, type OrderPriority } from "@/lib/types";

const SAMPLE_TEXT =
  "Pesanan DE-01 Arabika grade A 10 ton, anggaran 900 juta, mulai 2026-12-29, tenggat 2027-01-02, prioritas inklusif";

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type FieldErrors = Partial<Record<keyof CreateOrderInput, string>>;

export default function BuatPesananPage() {
  if (AGENT_LAB) redirect("/agen?baru=1#instruksi");
  return <OrderForm />;
}

function OrderForm() {
  const [freeText, setFreeText] = useState("");
  const [parseNotes, setParseNotes] = useState<string[]>([]);

  const [buyerAlias, setBuyerAlias] = useState("");
  const [country, setCountry] = useState("");
  const [commodity, setCommodity] = useState("ARABIKA");
  const [grade, setGrade] = useState("A");
  const [targetRaw, setTargetRaw] = useState("");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("ton");
  const [budgetRaw, setBudgetRaw] = useState("");
  const [startOn, setStartOn] = useState(IS_DEMO_MODE ? "2026-12-29" : "");
  const [dueOn, setDueOn] = useState("");
  const [priority, setPriority] = useState<OrderPriority>("INCLUSIVE");

  const [step, setStep] = useState<"edit" | "confirm" | "done">("edit");
  const [showErrors, setShowErrors] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{
    status: number;
    message: string;
    generalErrors?: string[];
  } | null>(null);
  const [serverFieldErrors, setServerFieldErrors] = useState<OrderValidationErrors>({});
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);

  const targetKg = useMemo(() => convertToKg(targetRaw, weightUnit), [targetRaw, weightUnit]);
  const budgetIdr = useMemo(() => parseBudgetIdr(budgetRaw), [budgetRaw]);

  const fieldErrors = useMemo<FieldErrors>(() => {
    const errors: FieldErrors = {};
    if (!buyerAlias.trim()) {
      errors.buyer_alias = "Kode pembeli wajib diisi (contoh: DE-01).";
    }
    if (!/^[A-Za-z]{2}$/.test(country.trim())) {
      errors.country = "Isi kode negara 2 huruf (contoh: DE).";
    }
    if (!commodity.trim()) {
      errors.commodity = "Komoditas wajib diisi.";
    }
    if (!grade.trim()) {
      errors.grade = "Grade wajib diisi.";
    }
    if (targetKg === null || targetKg <= 0) {
      errors.target_kg = "Masukkan volume lebih dari 0 (kg atau ton).";
    }
    if ((USE_TEAM || budgetRaw.trim() !== "") && (budgetIdr === null || budgetIdr <= 0)) {
      errors.budget_idr = USE_TEAM ? "API koperasi memerlukan anggaran lebih dari 0 rupiah." :
        "Anggaran harus berupa nilai IDR lebih dari 0, atau kosongkan untuk menyimpan draf menunggu klarifikasi.";
    }
    if (!startOn) {
      errors.start_on = "Tanggal mulai wajib diisi.";
    }
    if (!dueOn) {
      errors.due_on = "Tenggat siap wajib diisi.";
    } else if (startOn && dueOn < startOn) {
      errors.due_on = "Tenggat tidak boleh lebih awal dari tanggal mulai.";
    }
    return errors;
  }, [buyerAlias, country, commodity, grade, targetKg, budgetIdr, budgetRaw, startOn, dueOn]);

  const mergedErrors = useMemo<FieldErrors>(
    () => ({ ...fieldErrors, ...serverFieldErrors }),
    [fieldErrors, serverFieldErrors]
  );
  const missingEntries = Object.entries(fieldErrors) as [keyof CreateOrderInput, string][];
  const budgetMissing = budgetRaw.trim() === "";
  const needsClarification = budgetMissing;

  const payload: CreateOrderInput | null =
    missingEntries.length === 0 && targetKg !== null
      ? {
          buyer_alias: buyerAlias.trim().toUpperCase(),
          country: country.trim().toUpperCase(),
          commodity: commodity.trim().toUpperCase(),
          grade: grade.trim().toUpperCase(),
          target_kg: targetKg,
          budget_idr: budgetMissing ? null : budgetIdr,
          start_on: startOn,
          due_on: dueOn,
          priority,
        }
      : null;

  function applyParsedText(sourceText: string) {
    const parsed = parseOrderText(sourceText);
    if (parsed.buyerAlias && parsed.buyerAlias !== buyerAlias.trim().toUpperCase()) {
      setBudgetRaw("");
      setDueOn("");
      setTargetRaw("");
      setGrade(parsed.grade ?? "");
      setCommodity(parsed.commodity ?? "");
      setPriority(parsed.priority ?? "INCLUSIVE");
      setStartOn(parsed.startOn ?? "2026-12-29");
    }
    if (parsed.buyerAlias) setBuyerAlias(parsed.buyerAlias);
    if (parsed.country) setCountry(parsed.country);
    if (parsed.commodity) setCommodity(parsed.commodity);
    if (parsed.grade) setGrade(parsed.grade);
    if (parsed.targetRaw) setTargetRaw(parsed.targetRaw);
    if (parsed.weightUnit) setWeightUnit(parsed.weightUnit);
    if (parsed.budgetRaw) setBudgetRaw(parsed.budgetRaw);
    if (parsed.startOn) setStartOn(parsed.startOn);
    if (parsed.dueOn) setDueOn(parsed.dueOn);
    if (parsed.priority) setPriority(parsed.priority);

    setParseNotes(
      parsed.notes.length > 0
        ? parsed.notes
        : ["Teks telah dibaca. Periksa kolom di bawah dan lengkapi bagian yang masih kosong."],
    );
    setSubmitError(null);
    setStep("edit");
  }

  function fillSampleDE01() {
    setFreeText(SAMPLE_TEXT);
    setBuyerAlias("DE-01");
    setCountry("DE");
    setCommodity("ARABIKA");
    setGrade("A");
    setTargetRaw("10");
    setWeightUnit("ton");
    setBudgetRaw("900000000");
    setStartOn("2026-12-29");
    setDueOn("2027-01-02");
    setPriority("INCLUSIVE");
    setParseNotes(["Contoh DE-01 dimuat. Periksa kembali pembeli, anggaran dan tenggat."]);
    setShowErrors(false);
    setServerFieldErrors({});
    setSubmitError(null);
    setStep("edit");
  }

  function resetForm() {
    setFreeText("");
    setParseNotes([]);
    setBuyerAlias("");
    setCountry("");
    setCommodity("ARABIKA");
    setGrade("A");
    setTargetRaw("");
    setWeightUnit("ton");
    setBudgetRaw("");
    setStartOn("2026-12-29");
    setDueOn("");
    setPriority("INCLUSIVE");
    setShowErrors(false);
    setServerFieldErrors({});
    setSubmitError(null);
    setCreatedOrder(null);
    setIdempotencyKey("");
    setStep("edit");
  }

  function handleReview() {
    setShowErrors(true);
    setServerFieldErrors({});
    setSubmitError(null);
    if (missingEntries.length > 0 || !payload) {
      const first = missingEntries[0]?.[0];
      if (first) document.getElementById(first === "target_kg" ? "target_value" : first)?.focus();
      return;
    }
    setIdempotencyKey(makeIdempotencyKey());
    setStep("confirm");
    window.scrollTo(0, 0);
  }

  async function handleConfirmSubmit() {
    if (!payload || submitting || LOCAL_LAB) return;
    const key = idempotencyKey || makeIdempotencyKey();
    if (!idempotencyKey) setIdempotencyKey(key);

    setSubmitting(true);
    setSubmitError(null);
    try {
      const order = await createOrder(payload, key);
      setServerFieldErrors({});
      setCreatedOrder(order);
      setStep("done");
      window.scrollTo(0, 0);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          // Petakan galat server per kolom dan kembalikan ke formulir tanpa menghapus isian.
          const parsed = parseOrderFieldErrors(err.details);
          setServerFieldErrors(parsed.fields);
          setSubmitError({
            status: 422,
            message: err.message,
            generalErrors: parsed.general,
          });
          setShowErrors(true);
          setStep("edit");
          const firstServerField = Object.keys(parsed.fields)[0] as
            | keyof CreateOrderInput
            | undefined;
          if (firstServerField) {
            requestAnimationFrame(() => {
              document
                .getElementById(
                  firstServerField === "target_kg" ? "target_value" : firstServerField
                )
                ?.focus();
            });
          }
        } else {
          setSubmitError({ status: err.status, message: err.message });
        }
      } else {
        setSubmitError({
          status: 503,
          message: err instanceof Error ? err.message : "Gagal mengirim pesanan. Silakan coba lagi.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const warning = submitError && (
    <div role="alert" className="w-alert">
      <b>
        {submitError.status === 0
          ? "Draf belum dikirim"
          : submitError.status === 409
            ? "Versi pesanan berubah"
            : submitError.status === 422
              ? "Periksa isian (422)"
              : submitError.status === 429 || submitError.status === 503
                ? "Layanan sedang sibuk"
                : "Pesanan belum tersimpan"}
      </b>
      <p>{submitError.message}</p>
      {submitError.generalErrors && submitError.generalErrors.length > 0 && (
        <ul>
          {submitError.generalErrors.map((item, idx) => (
            <li key={idx}>• {item}</li>
          ))}
        </ul>
      )}
    </div>
  );
  const summary = (
    <dl className="g-rows" aria-live="polite">
      <div>
        <dt>Pembeli</dt>
        <dd>
          {buyerAlias.toUpperCase() || "—"} {country && "· " + country.toUpperCase()}
        </dd>
      </div>
      <div>
        <dt>Komoditas</dt>
        <dd>
          {commodity || "—"} · {grade || "—"}
        </dd>
      </div>
      <div>
        <dt>Volume</dt>
        <dd>{targetKg ? formatKg(targetKg) : "—"}</dd>
      </div>
      <div>
        <dt>Anggaran</dt>
        <dd>{budgetIdr ? formatIdr(budgetIdr) : "Belum diisi"}</dd>
      </div>
      <div>
        <dt>Mulai</dt>
        <dd>{startOn ? formatDateId(startOn) : "—"}</dd>
      </div>
      <div>
        <dt>Tenggat</dt>
        <dd>{dueOn ? formatDateId(dueOn) : "—"}</dd>
      </div>
      <div>
        <dt>Strategi</dt>
        <dd>{PRIORITY_LABEL[priority].split(" (")[0]}</dd>
      </div>
    </dl>
  );
  if (step === "done" && createdOrder) {
    return (
      <div className="workspace">
        <section className="g-panel w-receipt">
          <BadgeCheck className="w-ok" size={38} />
          <h1>Draf tersimpan</h1>
          <div className="g-flex">
            <strong>
              {createdOrder.buyer_alias} · Versi {createdOrder.order_version}
            </strong>
            <OrderStatusLabel status={createdOrder.status} />
          </div>
          {summary}
          {IS_DEMO_MODE && (
            <p className="w-alert">
              Draf simulasi hanya tersimpan di tab ini sampai halaman dimuat ulang.
            </p>
          )}
          <div className="g-actions">
            <button className="g-btn" onClick={resetForm}>
              Buat pesanan lain
            </button>
            <Link href={"/?order=" + encodeURIComponent(createdOrder.id)} className="g-btn g-primary">
              Buka ringkasan <ArrowRight />
            </Link>
          </div>
          <Link className="g-link" href="/pesanan">
            Semua pesanan
          </Link>
        </section>
      </div>
    );
  }
  if (step === "confirm" && payload)
    return (
      <div className="workspace">
        <section className="g-panel w-receipt">
          <h1>Konfirmasi pesanan</h1>
          <p>Periksa hasil konversi dan jadwal sebelum menyimpan pesanan.</p>
          {summary}
          {budgetMissing && <p className="w-alert">Pesanan akan menunggu klarifikasi anggaran.</p>}
          <details>
            <summary>Data teknis pesanan</summary>
            <pre>{JSON.stringify(payload, null, 2)}</pre>
            <p>Idempotency-Key · {idempotencyKey}</p>
          </details>
          {warning}
          <div className="g-actions">
            <button
              className="g-btn"
              disabled={submitting}
              onClick={() => {
                setSubmitError(null);
                setStep("edit");
              }}
            >
              Kembali ubah
            </button>
            <button className="g-btn g-primary" disabled={submitting || LOCAL_LAB} onClick={handleConfirmSubmit}>
              {LOCAL_LAB ? "Lab hanya baca" : submitting
                ? "Menyimpan…"
                : submitError && [429, 503].includes(submitError.status)
                  ? "Coba lagi"
                  : "Konfirmasi & buat pesanan"}
            </button>
          </div>
        </section>
      </div>
    );

  function field(
    id: keyof CreateOrderInput,
    title: string,
    value: string,
    set: (v: string) => void,
    placeholder = "",
    type = "text",
  ) {
    const err = showErrors && mergedErrors[id];
    const htmlId = id === "target_kg" ? "target_value" : id;
    return (
      <div>
        <label className="w-label" htmlFor={htmlId}>
          {title}
        </label>
        <input
          id={htmlId}
          type={type}
          value={value}
          className="w-input"
          autoComplete="off"
          maxLength={id === "country" ? 2 : undefined}
          inputMode={id === "target_kg" ? "decimal" : undefined}
          aria-required={id !== "budget_idr"}
          aria-invalid={!!err}
          aria-describedby={err ? "err-" + id : undefined}
          onChange={(e) => {
            set(e.target.value);
            if (serverFieldErrors[id]) {
              setServerFieldErrors((prev) => {
                const next = { ...prev };
                delete next[id];
                return next;
              });
            }
          }}
          placeholder={placeholder}
        />
        {err && (
          <p className="w-invalid" id={"err-" + id}>
            {err}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="workspace">
      <Heading
        title="Buat pesanan"
        subtitle="Isi formulir atau salin permintaan pembeli."
        back={["/pesanan", "Pesanan"]}
        actions={
          <button className="g-btn" onClick={resetForm}>
            <Eraser />
            Kosongkan
          </button>
        }
      />
      {LOCAL_LAB && <p className="w-alert">Lab sintetis hanya baca. Draf dapat ditinjau tanpa disimpan.</p>}
      {warning}
      <form
        className="w-formgrid"
        onSubmit={(e) => {
          e.preventDefault();
          handleReview();
        }}
        noValidate
      >
        <div className="g-panel w-formfields">
          <section>
            <header className="g-flex">
              <h2>
                <ClipboardPaste size={19} />
                Isi cepat
              </h2>
              {IS_DEMO_MODE && <button type="button" onClick={fillSampleDE01} className="g-link">
                Isi contoh DE-01
              </button>}
            </header>
            <textarea
              id="order-free-text"
              aria-label="Isi cepat dari teks pesanan"
              className="w-input"
              rows={3}
              placeholder={IS_DEMO_MODE ? SAMPLE_TEXT : "Masukkan ringkasan pesanan tanpa data pribadi."}
              value={freeText}
              onChange={(e) => {
                setFreeText(e.target.value);
                setParseNotes([]);
              }}
            />
            <div className="w-readtext">
              <div aria-live="polite">
                {parseNotes.map((note) => (
                  <p key={note}>{note}</p>
                ))}
              </div>
              <button
                type="button"
                className="g-btn"
                onClick={() => applyParsedText(freeText)}
                disabled={!freeText.trim()}
              >
                Baca teks ke formulir <ArrowRight />
              </button>
            </div>
          </section>
          <section>
            <h2>
              <PackageOpen size={20} />
              Detail pesanan
            </h2>
            <div className="w-fields">
              {field("buyer_alias", "Kode pembeli", buyerAlias, setBuyerAlias, "DE-01")}
              {field("country", "Kode negara", country, setCountry, "DE")}
              {field("commodity", "Komoditas", commodity, setCommodity, "Arabika")}
              {field("grade", "Mutu", grade, setGrade, "A")}
              {field("target_kg", "Target volume", targetRaw, setTargetRaw, "10")}
              <div>
                <label className="w-label" htmlFor="weight_unit">
                  Satuan
                </label>
                <select
                  className="w-input"
                  id="weight_unit"
                  value={weightUnit}
                  onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
                >
                  <option value="ton">Ton (1.000 kg)</option>
                  <option value="kg">Kilogram</option>
                </select>
              </div>
              {field("budget_idr", USE_TEAM ? "Anggaran" : "Anggaran (opsional)", budgetRaw, setBudgetRaw, "Rp 900 juta")}
              <div>
                <label htmlFor="priority" className="w-label">
                  Strategi
                </label>
                <select
                  className="w-input"
                  id="priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as OrderPriority)}
                >
                  {(["INCLUSIVE", "BALANCED", "FAST"] as const).map((p) => (
                    <option value={p} key={p}>
                      {PRIORITY_LABEL[p].split(" (")[0]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>
          <section>
            <h2>
              <CalendarDays size={19} />
              Jadwal
            </h2>
            <div className="w-fields">
              {field("start_on", "Tanggal mulai", startOn, setStartOn, "", "date")}
              {field("due_on", "Tenggat siap", dueOn, setDueOn, "", "date")}
            </div>
          </section>
        </div>
        <aside className="g-panel w-live">
          <header>
            <FileText size={21} />
            <h2>Ringkasan pesanan</h2>
          </header>
          {summary}
          {missingEntries.length > 0 ? (
            <p className="w-alert">{missingEntries.length} kolom perlu dilengkapi.</p>
          ) : needsClarification ? (
            <p className="w-alert">Anggaran kosong. Draf akan menunggu klarifikasi.</p>
          ) : (
            <p className="w-note">
              <BadgeCheck size={17} />
              Siap untuk dikonfirmasi.
            </p>
          )}
          <button className="g-btn g-primary" type="submit">
            Tinjau konfirmasi <ArrowRight />
          </button>
        </aside>
      </form>
    </div>
  );
}
