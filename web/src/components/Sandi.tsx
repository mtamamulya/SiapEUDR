"use client";

import { useState } from "react";
import { Eye, EyeOff } from "./ikon";

export function Sandi({ name, label, autoComplete, baru = false }: {
  name: string; label: string; autoComplete: "current-password" | "new-password"; baru?: boolean;
}) {
  const [tampak, setTampak] = useState(false);
  return (
    <div className="k-sandi">
      <label htmlFor={"sandi-" + name}>{label}</label>
      <div>
        <input id={"sandi-" + name} data-sandi name={name} type={tampak ? "text" : "password"} autoComplete={autoComplete} required
          minLength={baru ? 10 : 1} maxLength={128} aria-describedby={baru ? "syarat-" + name : undefined} />
        <button type="button" className="g-icon" aria-label={tampak ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          aria-pressed={tampak} onClick={() => setTampak(!tampak)}>
          {tampak ? <EyeOff size={21} /> : <Eye size={21} />}
        </button>
      </div>
      {baru && <small id={"syarat-" + name}>Minimal 10 karakter.</small>}
    </div>
  );
}
