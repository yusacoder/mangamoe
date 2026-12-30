"use client";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { badges, reportTypes } from "@/lib/staff";
import type { Person } from "@/lib/model";

export function StaffBadge({
  person,
  full = false,
}: {
  person?: Pick<Person, "role" | "duties">;
  full?: boolean;
}) {
  const [open, toggle] = useState("");
  const list = person?.role === "Kurucu" ? ["owner"] : person?.duties || [];
  if (!list.length) return full ? <small>Üye</small> : null;
  return (
    <>
      {list.map((k) => {
        const b = badges[k];
        if (!b) return null;
        return (
          <button
            key={k}
            type="button"
            aria-label={b[0] + " · " + b[2]}
            onClick={() => toggle(open === k ? "" : k)}
            onMouseEnter={() => toggle(k)}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) toggle(k);
            }}
            onMouseLeave={() => toggle("")}
            onBlur={() => toggle("")}
            style={{
              display: "inline-flex",
              position: "relative",
              alignItems: "center",
              gap: 4,
              color: b[1],
              background: full ? b[1] + "14" : "transparent",
              border: "0",
              borderRadius: 6,
              padding: full ? "5px 8px" : "3px",
              fontSize: 12,
              minHeight: 23,
            }}
          >
            <ShieldCheck size={15} />
            {full && b[0]}
            {open === k && (
              <span
                role="tooltip"
                style={{
                  position: "absolute",
                  zIndex: 15,
                  left: "50%",
                  transform: "translateX(-50%)",
                  bottom: "100%",
                  width: 172,
                  whiteSpace: "normal",
                  background: "#171320",
                  padding: 8,
                  borderRadius: 8,
                  boxShadow: "0 4px 12px #0006",
                }}
              >
                {b[0]} · {b[2]}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}
export function ReportButton({ send }: { send: (reason: string) => void }) {
  const [show, set] = useState(false);
  return show ? (
    <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
      <select
        aria-label="Şikâyet kategorisi"
        defaultValue=""
        onChange={(e) => {
          const type = e.target.value;
          if (!type) return;
          const note = prompt(type + " · Açıklama (isteğe bağlı)");
          if (note !== null)
            send(
              (type + (note.trim() ? " · " + note.trim() : "")).slice(0, 1000),
            );
          set(false);
        }}
      >
        <option value="" disabled>
          Kategori seç
        </option>
        {reportTypes.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <button type="button" onClick={() => set(false)}>
        Vazgeç
      </button>
    </span>
  ) : (
    <button type="button" onClick={() => set(true)}>
      Şikâyet et
    </button>
  );
}
