import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChartNoAxesColumn, ChartPie, ChevronDown, MapPin, PackageOpen } from "lucide-react";
import { STOCK_GROUPS } from "@/lib/stock-labels";
import { formatIdr, formatDateId, PRIORITY_LABEL } from "@/lib/format";
import type { LotItem, StockGroup, StockSummary, Order } from "@/lib/types";
import { coffee, destination, labels, quantity } from "./shared";

export function StockPanel({ stock, lots }: { stock: StockSummary; lots: LotItem[] }) {
  const [active, highlight] = useState<StockGroup>();
  const [bars, setBars] = useState(false);
  const amount = active ? stock[active] : stock.total;
  const percent = (g: StockGroup) => (stock.total ? (stock[g] * 100) / stock.total : 0);
  const rated = STOCK_GROUPS.map((g) => ({
    g,
    count: lots.filter((l) => l.group === g).length,
    value: percent(g),
  }));
  return (
    <section className="g-panel g-stock" aria-labelledby="stock-title">
      <header className="g-flex g-pad">
        <h2 id="stock-title">Komposisi stok</h2>
        <div className="g-chart-mode" role="group" aria-label="Tampilan komposisi">
          <button
            aria-label="Diagram donat"
            title="Diagram donat"
            aria-pressed={!bars}
            onClick={() => {
              setBars(false);
              highlight(undefined);
            }}
          >
            <ChartPie size={17} />
          </button>
          <button
            aria-label="Diagram batang"
            title="Diagram batang"
            aria-pressed={bars}
            onClick={() => {
              setBars(true);
              highlight(undefined);
            }}
          >
            <ChartNoAxesColumn size={18} />
          </button>
        </div>
      </header>
      <div className={"g-plot" + (bars ? " g-bars" : "")}>
        {!bars && (
          <div className="g-ring" aria-hidden>
            <svg viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="51" strokeWidth="13" stroke="var(--g-pale)" fill="none" />
              {rated.map(({ g, value }, idx) => {
                const before = rated.slice(0, idx).reduce((sum, item) => sum + item.value, 0);
                const gap = value === 100 ? 0 : Math.min(value * 0.4, 0.75);
                return (
                  value > 0 && (
                    <circle
                      key={g}
                      cx="60"
                      cy="60"
                      r="51"
                      pathLength="100"
                      strokeDasharray={value - gap + " " + (100 - value + gap)}
                      strokeDashoffset={-before - gap / 2}
                      transform="rotate(-90 60 60)"
                      fill="none"
                      data-group={g}
                      stroke="var(--tone)"
                      strokeWidth={active === g ? 16 : 14}
                      opacity={!active || active === g ? 1 : 0.35}
                      onPointerEnter={() => highlight(g)}
                      onPointerLeave={() => highlight(undefined)}
                    />
                  )
                );
              })}
            </svg>
            <div>
              <span>{active ? labels[active] : "Total stok"}</span>
              <strong>{quantity(amount)}</strong>
              <small>{active ? "kg · " + Math.round(percent(active)) + "%" : "kg"}</small>
            </div>
          </div>
        )}
        <div className="g-key">
          {rated.map(({ g, value, count }) => (
            <Link
              key={g}
              data-group={g}
              href={"/stok?group=" + g}
              onMouseEnter={() => highlight(g)}
              onMouseLeave={() => highlight(undefined)}
              onFocus={() => highlight(g)}
              onBlur={() => highlight(undefined)}
              aria-label={
                labels[g] +
                ", " +
                quantity(stock[g]) +
                " kg, " +
                Math.round(value) +
                "%, " +
                count +
                " lot. Buka stok."
              }
            >
              <div className="g-keyrow">
                <span>
                  <i />
                  {labels[g]}
                </span>
                <b>
                  {quantity(stock[g])} <em>kg</em>
                </b>
                {bars && <small>{Math.round(value)}%</small>}
              </div>
              {bars && (
                <div className="g-stick">
                  <div style={{ width: value + "%" }} />
                </div>
              )}
            </Link>
          ))}
        </div>
      </div>
      <footer className="g-inventory g-flex">
        <span>
          <PackageOpen size={17} />
          {lots.length} lot <i /> {new Set(lots.map((l) => l.plot_code)).size} kebun
        </span>
        <Link href="/stok" className="g-link">
          Lihat stok
          <ArrowRight size={16} />
        </Link>
      </footer>
    </section>
  );
}

export function OrderPanel({ order, onSelect }: { order: Order; onSelect: () => void }) {
  return (
    <section className="g-panel g-order" aria-label="Rincian pesanan aktif">
      <header className="g-pad g-flex">
        <h2>Detail pesanan</h2>
        <button
          className="g-flat"
          onClick={onSelect}
          aria-label={"Pilih pesanan aktif, saat ini " + order.buyer_alias}
        >
          {order.buyer_alias} <ChevronDown size={15} />
        </button>
      </header>
      <DestinationMap country={order.country} />
      <dl className="g-rows">
        <div>
          <dt>Komoditas</dt>
          <dd>{coffee(order)}</dd>
        </div>
        <div>
          <dt>Anggaran</dt>
          <dd>{order.budget_idr == null ? "Belum tersedia" : formatIdr(order.budget_idr)}</dd>
        </div>
        <div>
          <dt>Strategi</dt>
          <dd>{PRIORITY_LABEL[order.priority].split(" (")[0]}</dd>
        </div>
        <div>
          <dt>Tenggat</dt>
          <dd>{formatDateId(order.due_on)}</dd>
        </div>
      </dl>
      <Link className="g-link g-view" href="/pesanan">
        Semua pesanan <ArrowRight size={16} />
      </Link>
    </section>
  );
}

export function DestinationMap({ country }: { country: string }) {
  const name = destination(country);
  return country === "DE" ? (
    <div
      className="g-map"
      role="img"
      aria-label="Asal kopi Gayo, Indonesia. Tujuan pesanan Jerman. Ilustrasi geografis."
    >
      <svg viewBox="0 0 420 172" fill="none" aria-hidden>
        <path d="M309.5 132 Q228 -5 93.5 36.5" stroke="#fff" strokeWidth="4" />
        <path
          d="M309.5 132 Q228 -5 93.5 36.5"
          stroke="var(--g-green)"
          strokeWidth="1.9"
          strokeDasharray="4 4.6"
          strokeLinecap="round"
        />
        <g transform="translate(215 39) rotate(-156)">
          <path
            d="M-8-6 10 0-8 6-5.8 0Z"
            fill="var(--g-green)"
            stroke="white"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </g>
        {[
          [93.5, 36.5],
          [309.5, 132],
        ].map(([x, y], idx) => (
          <g key={x}>
            <circle cx={x} cy={y} r="12.5" fill={idx ? "#07614a" : "#c57716"} opacity=".16" />
            <circle
              cx={x}
              cy={y}
              r="6.5"
              fill={idx ? "#07614a" : "#c57716"}
              stroke="white"
              strokeWidth="2.5"
            />
          </g>
        ))}
      </svg>
      <span className="g-target">Jerman</span>
      <span className="g-origin">Gayo</span>
    </div>
  ) : (
    <div className="g-other">
      <MapPin size={23} />
      Gayo <ArrowRight size={16} />
      {name}
    </div>
  );
}
