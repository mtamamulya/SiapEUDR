"""Proyeksi stok sintetis ke tipe C02."""

def inventory(lots, allocated=()):
    items = []
    summary = dict(total=0, ready=0, missing=0, held=0, allocated=0)
    for lot in lots:
        code = lot["lot_code"]
        if lot["reserved_ref"] or code in allocated:
            group = "allocated"
        elif (lot["geo_status"] != "CLEAR" or lot["risk_flag"] != "CLEAR"
              or not lot["physically_separate"]):
            group = "held"
        elif lot["evidence_state"] == "MISSING":
            group = "missing"
        elif lot["evidence_state"] == "COMPLETE":
            group = "ready"
        else:
            raise ValueError("Status bukti di luar fixture")
        summary[group] += lot["kg"]
        summary["total"] += lot["kg"]
        items.append(dict(id=lot["lot_id"], lot_code=code, plot_code=lot["plot_id"],
                          farmer_code=lot["farmer_id"], weight_kg=lot["kg"], group=group,
                          geo_status=lot["geo_status"], evidence_status=lot["evidence_state"],
                          ready_on=lot["ready_on"],
                          hold_reason="Tinjau data sintetis K03" if group=="held" else None))
    return dict(summary=summary, items=items)
