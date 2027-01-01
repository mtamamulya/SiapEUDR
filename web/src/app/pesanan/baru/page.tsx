"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { createOrder, IS_DEMO_MODE } from "@/lib/api";
import {
  formatDateId,
  formatIdr,
  formatKg,
  ORDER_STATUS_LABEL,
  PRIORITY_LABEL,
} from "@/lib/format";
import {
  convertToKg,
  parseBudgetIdr,
  parseOrderText,
  type WeightUnit,
} from "@/lib/order-parser";
import { ORDER_STATUS_META } from "@/lib/stock-labels";
import {
  ApiError,
  type CreateOrderInput,
  type Order,
  type OrderPriority,
} from "@/lib/types";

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
  const [freeText, setFreeText] = useState("");
  const [parseNotes, setParseNotes] = useState<string[]>([]);

  const [buyerAlias, setBuyerAlias] = useState("");
  const [country, setCountry] = useState("");
  const [commodity, setCommodity] = useState("ARABIKA");
  const [grade, setGrade] = useState("A");
  const [targetRaw, setTargetRaw] = useState("");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("ton");
  const [budgetRaw, setBudgetRaw] = useState("");
  const [startOn, setStartOn] = useState("2026-12-29");
  const [dueOn, setDueOn] = useState("");
  const [priority, setPriority] = useState<OrderPriority>("INCLUSIVE");

  const [step, setStep] = useState<"edit" | "confirm" | "done">("edit");
  const [showErrors, setShowErrors] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{
    status: number;
    message: string;
  } | null>(null);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);

  const targetKg = useMemo(
    () => convertToKg(targetRaw, weightUnit),
    [targetRaw, weightUnit]
  );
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
    if (budgetRaw.trim() !== "" && (budgetIdr === null || budgetIdr <= 0)) {
      errors.budget_idr =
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
  }, [
    buyerAlias,
    country,
    commodity,
    grade,
    targetKg,
    budgetIdr,
    budgetRaw,
    startOn,
    dueOn,
  ]);

  const missingEntries = Object.entries(fieldErrors) as [
    keyof CreateOrderInput,
    string,
  ][];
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
        : [
            "Teks telah dibaca. Periksa kolom di bawah dan lengkapi bagian yang masih kosong.",
          ]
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
    setParseNotes([
      "Contoh DE-01 diisikan: 10 ton = 10.000 kg dan anggaran Rp 900.000.000. Coba hapus anggaran atau ubah satuan untuk uji T02.",
    ]);
    setShowErrors(false);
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
    setSubmitError(null);
    setCreatedOrder(null);
    setIdempotencyKey("");
    setStep("edit");
  }

  function handleReview() {
    setShowErrors(true);
    setSubmitError(null);
    if (missingEntries.length > 0 || !payload) {
      return;
    }
    setIdempotencyKey(makeIdempotencyKey());
    setStep("confirm");
  }

  async function handleConfirmSubmit() {
    if (!payload) return;
    const key = idempotencyKey || makeIdempotencyKey();
    if (!idempotencyKey) setIdempotencyKey(key);

    setSubmitting(true);
    setSubmitError(null);
    try {
      const order = await createOrder(payload, key);
      setCreatedOrder(order);
      setStep("done");
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError({ status: err.status, message: err.message });
        if (err.status === 422) {
          // Kembalikan ke formulir tanpa menghapus isian.
          setShowErrors(true);
          setStep("edit");
        }
      } else {
        setSubmitError({
          status: 503,
          message:
            err instanceof Error
              ? err.message
              : "Gagal mengirim pesanan. Silakan coba lagi.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  function inputClass(hasError: boolean): string {
    return `mt-1.5 w-full rounded-xl border bg-[#F8F9FB] px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] transition focus:bg-white focus-visible:outline-none focus-visible:ring-2 ${
      hasError
        ? "border-[#B91C1C] focus-visible:ring-[#B91C1C]"
        : "border-slate-200 focus-visible:ring-[#1F4A3A]"
    }`;
  }

  if (step === "done" && createdOrder) {
    const statusMeta = ORDER_STATUS_META[createdOrder.status];
    return (
      <div className="space-y-5">
        <section className="rounded-2xl bg-white p-6 shadow-card sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F1] px-2.5 py-1 text-xs font-semibold text-[#166534]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[#1F4A3A]"
              />
              Draf tersimpan
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
              />
              {ORDER_STATUS_LABEL[createdOrder.status]}
            </span>
          </div>

          <h1 className="mt-3 text-2xl font-bold text-[#0F172A]">
            {createdOrder.buyer_alias} ({createdOrder.country})
          </h1>
          <p className="mt-1.5 text-sm text-[#475569] tabular-nums">
            Target {formatKg(createdOrder.target_kg)} · Anggaran{" "}
            {createdOrder.budget_idr === null
              ? "Belum tersedia"
              : formatIdr(createdOrder.budget_idr)}{" "}
            · Tenggat {formatDateId(createdOrder.due_on)} · Versi{" "}
            {createdOrder.order_version}
          </p>

          {IS_DEMO_MODE && (
            <p className="mt-4 rounded-xl bg-[#FDF5E8] p-3.5 text-xs text-[#9A5B13]">
              Mode simulasi aktif: draf ini tersimpan sementara di memori
              browser lokal (akan kembali ke awal jika halaman dimuat ulang
              penuh). Pemeriksaan agen dijalankan pada tahap C03 setelah API
              tersambung.
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/"
              className="rounded-xl bg-[#1F4A3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17392C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2"
            >
              Kembali ke Ringkasan
            </Link>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl bg-[#F5F6F8] px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#E9ECEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              Buat pesanan lain
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header transparan */}
      <header className="flex flex-wrap items-end justify-between gap-4 bg-transparent">
        <div>
          <Link
            href="/"
            className="inline-flex items-center text-xs font-semibold text-[#1F4A3A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
          >
            ← Kembali ke Ringkasan
          </Link>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">
            Buat pesanan
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Masukkan teks singkat atau isi formulir. Pesanan baru diproses
            setelah seluruh kolom lengkap dan dikonfirmasi.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
            needsClarification
              ? "bg-[#FDF5E8] text-[#9A5B13]"
              : "bg-[#ECF7F1] text-[#166534]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              needsClarification ? "bg-[#C67D24]" : "bg-[#1F4A3A]"
            }`}
          />
          {needsClarification
            ? missingEntries.length > 0
              ? "Lengkapi kolom wajib"
              : "Menunggu klarifikasi · draf tanpa anggaran"
            : "Siap dikonfirmasi"}
        </span>
      </header>

      {/* Kotak teks bebas */}
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="order-free-text"
            className="text-sm font-bold text-[#0F172A]"
          >
            Isi cepat dari teks pesanan (opsional)
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={fillSampleDE01}
              className="rounded-xl bg-[#EEF4F1] px-3 py-1.5 text-xs font-semibold text-[#1F4A3A] transition hover:bg-[#e1ede7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              Isi contoh DE-01
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl bg-[#F5F6F8] px-3 py-1.5 text-xs font-semibold text-[#475569] transition hover:bg-[#E9ECEF] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              Kosongkan
            </button>
          </div>
        </div>

        <textarea
          id="order-free-text"
          rows={2}
          value={freeText}
          onChange={(e) => setFreeText(e.target.value)}
          placeholder="Contoh: Pesanan DE-01 Arabika grade A 10 ton, anggaran 900 juta, tenggat 2027-01-02, prioritas inklusif"
          className="mt-3 w-full rounded-xl border border-slate-200 bg-[#F8F9FB] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
        />

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => applyParsedText(freeText)}
            className="rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1E293B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          >
            Baca teks ke formulir
          </button>
          <span className="text-xs text-[#64748B]">
            Mendukung satuan ton / kg serta nominal juta / miliar (mis. 900
            juta).
          </span>
        </div>

        {parseNotes.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-xl bg-[#F8F9FB] p-3.5 text-xs text-[#475569]">
            {parseNotes.map((note, idx) => (
              <li key={idx}>• {note}</li>
            ))}
          </ul>
        )}
      </section>

      {/* Banner error submit (409 / 422 / 429 / 503) */}
      {submitError && (
        <section
          role="alert"
          className="rounded-2xl bg-[#FCEEEE] p-5 text-sm text-[#9E352A] shadow-card"
        >
          <p className="font-bold text-[#0F172A]">
            {submitError.status === 0
              ? "Draf tidak dikirim ke server"
              : submitError.status === 409
                ? "Konflik versi (409)"
                : submitError.status === 422
                  ? "Masukan belum valid (422)"
                  : submitError.status === 429 || submitError.status === 503
                    ? `Layanan sedang tertunda (${submitError.status})`
                    : `Gagal menyimpan (${submitError.status})`}
          </p>
          <p className="mt-1">{submitError.message}</p>
          {(submitError.status === 429 || submitError.status === 503) && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmSubmit}
              className="mt-3 rounded-xl bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#991B1B] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              {submitting
                ? "Mengirim ulang..."
                : "Lanjutkan dengan kunci yang sama"}
            </button>
          )}
        </section>
      )}

      {/* Formulir atau Panel Konfirmasi */}
      {step === "edit" ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <section className="space-y-4 rounded-2xl bg-white p-5 shadow-card sm:p-6 lg:col-span-2">
            <h2 className="text-base font-bold text-[#0F172A]">
              Detail pesanan
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="buyer_alias"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Kode pembeli *
                </label>
                <input
                  id="buyer_alias"
                  type="text"
                  value={buyerAlias}
                  onChange={(e) => setBuyerAlias(e.target.value)}
                  placeholder="DE-01"
                  aria-invalid={showErrors && Boolean(fieldErrors.buyer_alias)}
                  aria-describedby="err-buyer-alias"
                  className={inputClass(
                    showErrors && Boolean(fieldErrors.buyer_alias)
                  )}
                />
                {showErrors && fieldErrors.buyer_alias && (
                  <p id="err-buyer-alias" className="mt-1 text-xs text-[#9E352A]">
                    {fieldErrors.buyer_alias}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="country"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Kode negara (2 huruf) *
                </label>
                <input
                  id="country"
                  type="text"
                  maxLength={2}
                  value={country}
                  onChange={(e) => setCountry(e.target.value.toUpperCase())}
                  placeholder="DE"
                  aria-invalid={showErrors && Boolean(fieldErrors.country)}
                  aria-describedby="err-country"
                  className={inputClass(
                    showErrors && Boolean(fieldErrors.country)
                  )}
                />
                {showErrors && fieldErrors.country && (
                  <p id="err-country" className="mt-1 text-xs text-[#9E352A]">
                    {fieldErrors.country}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="commodity"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Komoditas *
                </label>
                <input
                  id="commodity"
                  type="text"
                  value={commodity}
                  onChange={(e) => setCommodity(e.target.value)}
                  aria-invalid={showErrors && Boolean(fieldErrors.commodity)}
                  className={inputClass(
                    showErrors && Boolean(fieldErrors.commodity)
                  )}
                />
              </div>

              <div>
                <label
                  htmlFor="grade"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Grade *
                </label>
                <input
                  id="grade"
                  type="text"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  aria-invalid={showErrors && Boolean(fieldErrors.grade)}
                  className={inputClass(
                    showErrors && Boolean(fieldErrors.grade)
                  )}
                />
              </div>
            </div>

            {/* Volume + konversi satuan */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="target_value"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Target volume *
                </label>
                <input
                  id="target_value"
                  type="text"
                  inputMode="decimal"
                  value={targetRaw}
                  onChange={(e) => setTargetRaw(e.target.value)}
                  placeholder={weightUnit === "ton" ? "10" : "10000"}
                  aria-invalid={showErrors && Boolean(fieldErrors.target_kg)}
                  aria-describedby="err-target-kg"
                  className={`${inputClass(
                    showErrors && Boolean(fieldErrors.target_kg)
                  )} tabular-nums`}
                />
                {showErrors && fieldErrors.target_kg && (
                  <p id="err-target-kg" className="mt-1 text-xs text-[#9E352A]">
                    {fieldErrors.target_kg}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="weight_unit"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Satuan
                </label>
                <select
                  id="weight_unit"
                  value={weightUnit}
                  onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
                  className={inputClass(false)}
                >
                  <option value="ton">ton (× 1.000 kg)</option>
                  <option value="kg">kg</option>
                </select>
              </div>
            </div>

            {/* Anggaran */}
            <div>
              <label
                htmlFor="budget_idr"
                className="block text-xs font-semibold text-[#475569]"
              >
                Anggaran (IDR, opsional untuk draf klarifikasi)
              </label>
              <input
                id="budget_idr"
                type="text"
                value={budgetRaw}
                onChange={(e) => setBudgetRaw(e.target.value)}
                placeholder="900000000 atau 900 juta"
                aria-invalid={showErrors && Boolean(fieldErrors.budget_idr)}
                aria-describedby="err-budget-idr"
                className={`${inputClass(
                  showErrors && Boolean(fieldErrors.budget_idr)
                )} tabular-nums`}
              />
              <p className="mt-1.5 text-xs text-[#64748B]">
                Kosongkan untuk membuat draf berstatus WAITING_DATA. Draf lokal
                hanya disimpan di fixture simulasi; dukungan API server belum
                dikonfirmasi.
              </p>
              {showErrors && fieldErrors.budget_idr && (
                <p id="err-budget-idr" className="mt-1 text-xs text-[#9E352A]">
                  {fieldErrors.budget_idr}
                </p>
              )}
            </div>

            {/* Tanggal & prioritas */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="start_on"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Mulai *
                </label>
                <input
                  id="start_on"
                  type="date"
                  value={startOn}
                  onChange={(e) => setStartOn(e.target.value)}
                  aria-invalid={showErrors && Boolean(fieldErrors.start_on)}
                  className={`${inputClass(
                    showErrors && Boolean(fieldErrors.start_on)
                  )} tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor="due_on"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Tenggat siap *
                </label>
                <input
                  id="due_on"
                  type="date"
                  value={dueOn}
                  onChange={(e) => setDueOn(e.target.value)}
                  aria-invalid={showErrors && Boolean(fieldErrors.due_on)}
                  aria-describedby="err-due-on"
                  className={`${inputClass(
                    showErrors && Boolean(fieldErrors.due_on)
                  )} tabular-nums`}
                />
                {showErrors && fieldErrors.due_on && (
                  <p id="err-due-on" className="mt-1 text-xs text-[#9E352A]">
                    {fieldErrors.due_on}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="priority"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Prioritas strategi
                </label>
                <select
                  id="priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as OrderPriority)}
                  className={inputClass(false)}
                >
                  <option value="INCLUSIVE">{PRIORITY_LABEL.INCLUSIVE}</option>
                  <option value="BALANCED">{PRIORITY_LABEL.BALANCED}</option>
                  <option value="FAST">{PRIORITY_LABEL.FAST}</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#EEF0F3] pt-4">
              <button
                type="button"
                onClick={handleReview}
                className="rounded-xl bg-[#1F4A3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17392C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2"
              >
                Tinjau konfirmasi
              </button>
            </div>
          </section>

          {/* Ringkasan konversi langsung & daftar kolom kurang */}
          <aside className="space-y-5">
            <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
              <h2 className="text-sm font-bold text-[#0F172A]">
                Hasil konversi langsung
              </h2>
              <dl className="mt-3 divide-y divide-[#EEF0F3] text-sm">
                <div className="py-3 first:pt-1">
                  <dt className="text-xs text-[#64748B]">
                    Target berat (ke kontrak kg)
                  </dt>
                  <dd className="mt-0.5 text-base font-bold text-[#0F172A] tabular-nums">
                    {targetKg !== null ? (
                      <>
                        {targetRaw.trim()} {weightUnit} = {formatKg(targetKg)}
                      </>
                    ) : (
                      <span className="font-medium text-[#64748B]">
                        Belum tersedia
                      </span>
                    )}
                  </dd>
                </div>

                <div className="py-3">
                  <dt className="text-xs text-[#64748B]">
                    Anggaran (ke kontrak IDR)
                  </dt>
                  <dd className="mt-0.5 text-base font-bold text-[#0F172A] tabular-nums">
                    {budgetIdr !== null ? (
                      formatIdr(budgetIdr)
                    ) : (
                      <span className="font-semibold text-[#9A5B13]">
                        Belum tersedia
                      </span>
                    )}
                  </dd>
                </div>

                <div className="py-3 last:pb-0">
                  <dt className="text-xs text-[#64748B]">Rentang tanggal</dt>
                  <dd className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                    {startOn ? formatDateId(startOn) : "Belum tersedia"} s.d.{" "}
                    {dueOn ? formatDateId(dueOn) : "Belum tersedia"}
                  </dd>
                </div>
              </dl>
            </section>

            {(needsClarification || missingEntries.length > 0) && (
              <section
                aria-live="polite"
                className="rounded-2xl bg-[#FDF5E8] p-5 text-xs text-[#9A5B13]"
              >
                <div className="flex items-center gap-2 font-bold tabular-nums">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-[#C67D24]"
                  />
                  Klarifikasi diperlukan ({missingEntries.length})
                </div>
                <ul className="mt-2.5 space-y-1.5">
                  {budgetMissing && (
                    <li>
                      • Anggaran belum tersedia; draf akan menunggu klarifikasi.
                    </li>
                  )}
                  {missingEntries.map(([field, msg]) => (
                    <li key={field}>• {msg}</li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      ) : (
        /* Tahap konfirmasi sebelum membuat pesanan */
        payload && (
          <section className="space-y-5 rounded-2xl bg-white p-6 shadow-card sm:p-7">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4F1] px-2.5 py-1 text-xs font-semibold text-[#1F4A3A]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[#1F4A3A]"
                />
                Langkah akhir · Konfirmasi draf
              </span>
              <h2 className="mt-2.5 text-xl font-bold text-[#0F172A]">
                Periksa ulang sebelum dijalankan
              </h2>
              <p className="mt-1 text-sm text-[#64748B]">
                Pastikan hasil konversi volume dan anggaran sudah sesuai dengan
                permintaan pembeli.
              </p>
            </div>

            <dl className="grid gap-x-6 gap-y-4 rounded-xl bg-[#F8F9FB] p-5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-[#64748B]">Pembeli</dt>
                <dd className="mt-0.5 font-semibold text-[#0F172A]">
                  {payload.buyer_alias} ({payload.country})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Komoditas &amp; Grade</dt>
                <dd className="mt-0.5 font-semibold text-[#0F172A]">
                  {payload.commodity} · Grade {payload.grade}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Target (konversi kg)</dt>
                <dd className="mt-0.5 font-bold text-[#1F4A3A] tabular-nums">
                  {formatKg(payload.target_kg)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Anggaran</dt>
                <dd className="mt-0.5 font-bold text-[#0F172A] tabular-nums">
                  {payload.budget_idr === null
                    ? "Belum tersedia — draf WAITING_DATA"
                    : formatIdr(payload.budget_idr)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Jadwal</dt>
                <dd className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                  {formatDateId(payload.start_on)} –{" "}
                  {formatDateId(payload.due_on)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Prioritas</dt>
                <dd className="mt-0.5 font-semibold text-[#0F172A]">
                  {PRIORITY_LABEL[payload.priority]}
                </dd>
              </div>
            </dl>

            <details className="rounded-xl bg-[#F8F9FB] p-4 text-xs">
              <summary className="cursor-pointer font-semibold text-[#475569] hover:text-[#0F172A]">
                Lihat payload kontrak POST /v1/orders
              </summary>
              <pre className="mt-3 overflow-x-auto rounded-xl bg-[#0F172A] p-4 font-sans text-xs leading-relaxed text-slate-100 tabular-nums">
                {JSON.stringify(payload, null, 2)}
              </pre>
            </details>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF0F3] pt-4">
              <p className="text-xs text-[#64748B] tabular-nums">
                Idempotency-Key: <span className="font-semibold text-[#475569]">{idempotencyKey}</span>
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setSubmitError(null);
                    setStep("edit");
                  }}
                  className="rounded-xl bg-[#F5F6F8] px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#E9ECEF] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
                >
                  Kembali ubah
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmSubmit}
                  className="rounded-xl bg-[#1F4A3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17392C] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2"
                >
                  {submitting
                    ? "Menyimpan draf..."
                    : "Konfirmasi & buat pesanan"}
                </button>
              </div>
            </div>
          </section>
        )
      )}
    </div>
  );
}
