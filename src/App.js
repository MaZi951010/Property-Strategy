import { useState, useMemo, useEffect } from "react";

// ─── CONSTANTS ───────────────────────────────────────────────────────────────
const TAX_RATE = 0.19;
const TENANT_DISCOUNT = 0.30;
const DEFAULT_ALLOWANCE = 400000;
const ALLOWANCE_RESET_YEARS = 10;

// ─── INITIAL DATA ────────────────────────────────────────────────────────────
const initialFamily = [
  { id: "S", name: "S", parentId: null, spouseId: null, relation: "Cousin of K & C" },
  { id: "K", name: "K", parentId: null, spouseId: null, relation: "Brother of C" },
  { id: "C", name: "C", parentId: null, spouseId: null, relation: "Brother of K" },
  { id: "M", name: "M", parentId: "S", spouseId: null, relation: "Only child of S" },
  { id: "J", name: "J", parentId: "K", spouseId: null, relation: "Daughter of K" },
  { id: "Y", name: "Y", parentId: "C", spouseId: null, relation: "Son of C" },
  { id: "R", name: "R", parentId: "C", spouseId: null, relation: "Daughter of C" },
];

const initialGiftHistory = [];

const initialProperties = [
  {
    id: "R", value: 2500000, monthlyRent: 5800, yearlyCosts: 13000, tenantCount: 5,
    ownership: [{ ownerId: "S", percent: 50 }, { ownerId: "K", percent: 25 }, { ownerId: "C", percent: 25 }],
    repairs: [
      { id: 1, description: "Flat", cost: 100000, urgency: "now" },
      { id: 2, description: "Heating", cost: 100000, urgency: "now" },
      { id: 3, description: "Roof", cost: 500000, urgency: "now" },
    ],
  },
  {
    id: "S", value: 3000000, monthlyRent: 5500, yearlyCosts: 13000, tenantCount: 7,
    ownership: [{ ownerId: "S", percent: 100 }],
    repairs: [
      { id: 1, description: "Front yard", cost: 100000, urgency: "now" },
      { id: 2, description: "Flat", cost: 70000, urgency: "now" },
      { id: 3, description: "Heating", cost: 100000, urgency: "now" },
      { id: 4, description: "Roof", cost: 250000, urgency: "now" },
    ],
  },
  {
    id: "G", value: 0, monthlyRent: 0, yearlyCosts: 0, tenantCount: 0,
    ownership: [{ ownerId: "K", percent: 50 }, { ownerId: "C", percent: 50 }],
    repairs: [],
  },
  {
    id: "L1", value: 550000, monthlyRent: 0, yearlyCosts: 0, tenantCount: 1,
    ownership: [{ ownerId: "S", percent: 50 }, { ownerId: "K", percent: 25 }, { ownerId: "C", percent: 25 }],
    repairs: [],
  },
  {
    id: "L2", value: 600000, monthlyRent: 0, yearlyCosts: 0, tenantCount: 2,
    ownership: [{ ownerId: "S", percent: 50 }, { ownerId: "K", percent: 25 }, { ownerId: "C", percent: 25 }],
    repairs: [],
  },
];

// ─── FAMILY HELPERS ──────────────────────────────────────────────────────────
function getGeneration(personId, family) {
  const person = family.find((p) => p.id === personId);
  if (!person) return 0;
  if (!person.parentId) return 1;
  return 1 + getGeneration(person.parentId, family);
}

function getChildren(personId, family) {
  return family.filter((p) => p.parentId === personId);
}

function getSpouse(personId, family) {
  const person = family.find((p) => p.id === personId);
  if (!person || !person.spouseId) return null;
  return family.find((p) => p.id === person.spouseId);
}

function getPropertyGroupLabel(property, family) {
  const owners = property.ownership.map((o) => o.ownerId).sort().join(", ");
  return owners || "No owners";
}

function canCombineProperties(prop1, prop2) {
  if (!prop1 || !prop2) return false;
  const owners1 = new Set(prop1.ownership.map((o) => o.ownerId));
  const owners2 = new Set(prop2.ownership.map((o) => o.ownerId));
  const sharedOwners = [...owners1].filter((o) => owners2.has(o));
  if (sharedOwners.length === 0) return false;
  const isSolo1 = prop1.ownership.length === 1;
  const isSolo2 = prop2.ownership.length === 1;
  if (isSolo1 !== isSolo2) {
    if (isSolo1) return owners2.has(prop1.ownership[0].ownerId);
    else return owners1.has(prop2.ownership[0].ownerId);
  }
  return true;
}

// ─── GIFT HISTORY HELPERS ────────────────────────────────────────────────────
function getMostRecentGift(personId, giftHistory) {
  const received = giftHistory.filter((g) => g.toId === personId);
  if (received.length === 0) return null;
  return received.reduce((latest, g) => (g.yearsAgo < latest.yearsAgo ? g : latest));
}

function isAllowanceAvailable(personId, giftHistory) {
  const recent = getMostRecentGift(personId, giftHistory);
  if (!recent) return true;
  return recent.yearsAgo >= ALLOWANCE_RESET_YEARS;
}

function getRemainingAllowance(personId, giftHistory, fullAllowance) {
  const recent = getMostRecentGift(personId, giftHistory);
  if (!recent || recent.yearsAgo >= ALLOWANCE_RESET_YEARS) return fullAllowance;
  return Math.max(0, fullAllowance - recent.allowanceUsed);
}

// ─── TRANSFER CALCULATION ────────────────────────────────────────────────────
function calcTransfer(ownerId, properties, family, giftHistory, allowance) {
  const children = getChildren(ownerId, family);
  if (children.length === 0) return { totalEstate: 0, transferNow: [], waitForAllowanceReset: [] };

  let totalEstate = 0;
  properties.forEach((p) => {
    const share = (p.ownership.find((o) => o.ownerId === ownerId)?.percent || 0) / 100;
    totalEstate += p.value * share;
  });

  const grossPerChild = totalEstate / children.length;

  const transferNow = children.map((child) => {
    const allowanceAvail = isAllowanceAvailable(child.id, giftHistory);
    const remainingAllowance = getRemainingAllowance(child.id, giftHistory, allowance);
    const allowanceUsed = Math.min(remainingAllowance, grossPerChild);
    const taxableBase = Math.max(0, grossPerChild - allowanceUsed);
    const tax = taxableBase * TAX_RATE;
    const netReceived = grossPerChild - tax;
    return { childId: child.id, grossPerChild, allowanceAvailable: allowanceAvail, allowanceUsed, taxableBase, tax, netReceived, remainingAllowance };
  });

  const waitForAllowanceReset = children.map((child) => {
    const allowanceUsed = Math.min(allowance, grossPerChild);
    const taxableBase = Math.max(0, grossPerChild - allowanceUsed);
    const tax = taxableBase * TAX_RATE;
    const netReceived = grossPerChild - tax;
    return { childId: child.id, grossPerChild, allowanceAvailable: true, allowanceUsed, taxableBase, tax, netReceived, remainingAllowance: allowance };
  });

  return { totalEstate, transferNow, waitForAllowanceReset };
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const fmt = (n) => "€" + Math.round(n).toLocaleString("de-DE");
const repairTotal = (p) => p.repairs.reduce((s, r) => s + r.cost, 0);
const annualIncome = (p) => p.monthlyRent * 12 - p.yearlyCosts;
const healthRatio = (p) => (p.value > 0 ? repairTotal(p) / p.value : 0);
const saleWithTenants = (p) => (p.tenantCount > 0 ? p.value * (1 - TENANT_DISCOUNT) : p.value);

// ─── SCENARIO ENGINE ─────────────────────────────────────────────────────────
function generateScenarios(properties, family, giftHistory, buyoutPerTenant, allowance) {
  const scenarios = [];
  const byId = Object.fromEntries(properties.map((p) => [p.id, p]));

  // ── Per-property: Hold / Sell ──
  properties.forEach((p) => {
    const repairs = repairTotal(p);
    const income = annualIncome(p);
    const breakEven = income > 0 ? repairs / income : Infinity;
    const group = getPropertyGroupLabel(p, family);

    scenarios.push({
      id: `hold_${p.id}`, group,
      title: `Hold ${p.id} — repair & rent`,
      description: `Pay ${fmt(repairs)} in repairs. Net income ${fmt(income)}/yr. Break-even: ${breakEven === Infinity ? "never" : breakEven.toFixed(1) + " yrs"}.`,
      steps: [
        { label: "Repair cost", value: -repairs },
        { label: "Annual income", value: income },
        { label: "Break-even", value: breakEven === Infinity ? "—" : breakEven.toFixed(1) + " yrs" },
      ],
      net: -repairs, tag: "hold", involved: [p.id],
    });

    if (p.value > 0) {
      const disc = saleWithTenants(p);
      scenarios.push({
        id: `sell_disc_${p.id}`, group,
        title: `Sell ${p.id} with tenants`,
        description: `Sell at 30% tenant discount. Lose ${fmt(income)}/yr rental income.`,
        steps: [
          { label: "Full value", value: p.value },
          { label: "Tenant discount (30%)", value: -(p.value * TENANT_DISCOUNT) },
          { label: "Sale proceeds", value: disc },
        ],
        net: disc, tag: "sell", involved: [p.id],
      });
    }

    if (p.tenantCount > 0 && p.value > 0) {
      const buyout = p.tenantCount * buyoutPerTenant;
      scenarios.push({
        id: `sell_buyout_${p.id}`, group,
        title: `Sell ${p.id} after tenant buyout`,
        description: `Buy out ${p.tenantCount} tenant(s), sell at full value.`,
        steps: [
          { label: "Buyout cost", value: -buyout },
          { label: "Sale at full value", value: p.value },
          { label: "Net proceeds", value: p.value - buyout },
        ],
        net: p.value - buyout, tag: "sell", involved: [p.id],
      });
    }
  });

  // ── CROSS-PROPERTY ──
  properties.forEach((source) => {
    properties.forEach((target) => {
      if (source.id === target.id || source.value === 0) return;
      const tRepairs = repairTotal(target);
      if (tRepairs === 0) return;
      if (!canCombineProperties(source, target)) return;

      const buyout = source.tenantCount * buyoutPerTenant;
      const proceeds = source.value - buyout;
      const surplus = proceeds - tRepairs;

      scenarios.push({
        id: `sell_${source.id}_fund_${target.id}`, group: getPropertyGroupLabel(source, family),
        title: `Sell ${source.id} → fund ${target.id} repairs`,
        description: `Buy out tenants, sell at full value, apply to ${target.id} repairs.`,
        steps: [
          { label: `${source.id} buyout`, value: -buyout },
          { label: `${source.id} sale`, value: source.value },
          { label: `${target.id} repairs`, value: -tRepairs },
          { label: "Surplus / Deficit", value: surplus },
        ],
        net: surplus, tag: surplus >= 0 ? "combo" : "warning", involved: [source.id, target.id],
      });
    });
  });

  // ── L1 + L2 → R ──
  const L1 = byId["L1"], L2 = byId["L2"], R = byId["R"];
  if (L1 && L2 && R && (L1.value > 0 || L2.value > 0)) {
    if (canCombineProperties(L1, R) && canCombineProperties(L2, R)) {
      const l1Buyout = L1.tenantCount * buyoutPerTenant;
      const l2Buyout = L2.tenantCount * buyoutPerTenant;
      const totalProceeds = (L1.value - l1Buyout) + (L2.value - l2Buyout);
      const rRepairs = repairTotal(R);
      const surplus = totalProceeds - rRepairs;

      scenarios.push({
        id: "sell_L1L2_fund_R", group: getPropertyGroupLabel(L1, family),
        title: "Sell L1 + L2 → fund R repairs",
        description: `Consolidation strategy: sell both L1 & L2, use proceeds for R repairs.`,
        steps: [
          { label: "L1 buyout", value: -l1Buyout },
          { label: "L1 sale", value: L1.value },
          { label: "L2 buyout", value: -l2Buyout },
          { label: "L2 sale", value: L2.value },
          { label: "Total available", value: totalProceeds },
          { label: "R repairs", value: -rRepairs },
          { label: "Surplus / Deficit", value: surplus },
        ],
        net: surplus, tag: surplus >= 0 ? "combo" : "warning", involved: ["L1", "L2", "R"], highlight: true,
      });
    }
  }

  // ── GIFTING scenarios ──
  family.filter((p) => !p.parentId).forEach((owner) => {
    const { totalEstate, transferNow, waitForAllowanceReset } = calcTransfer(owner.id, properties, family, giftHistory, allowance);
    if (totalEstate === 0) return;

    const taxNow = transferNow.reduce((s, c) => s + c.tax, 0);
    const taxWait = waitForAllowanceReset.reduce((s, c) => s + c.tax, 0);
    const savingsByWaiting = taxNow - taxWait;

    const stepsNow = [{ label: `${owner.id}'s estate`, value: totalEstate }, { label: "Action", value: "Gift now (while alive)" }];
    transferNow.forEach((c) => {
      const status = c.allowanceAvailable ? "" : ` ⚠️ (${fmt(c.remainingAllowance)} left)`;
      stepsNow.push({ label: `${c.childId}${status} — Gross gift`, value: c.grossPerChild });
      stepsNow.push({ label: `${c.childId} — Allowance`, value: -c.allowanceUsed });
      stepsNow.push({ label: `${c.childId} — Tax (19%)`, value: -c.tax });
      stepsNow.push({ label: `${c.childId} — Net received`, value: c.netReceived });
    });
    stepsNow.push({ label: "Total gifting tax", value: -taxNow });

    scenarios.push({
      id: `gift_now_${owner.id}`, group: getPropertyGroupLabel(properties.find((p) => p.ownership.find((o) => o.ownerId === owner.id)) || properties[0], family),
      title: `Gift from ${owner.id} — transfer now`,
      description: `${owner.id} gifts ${fmt(totalEstate)} to children now while alive. Total tax: ${fmt(taxNow)}.`,
      steps: stepsNow, net: -taxNow, tag: "gift", involved: properties.filter((p) => p.ownership.find((o) => o.ownerId === owner.id)).map((p) => p.id),
    });

    if (savingsByWaiting > 0) {
      const stepsWait = [{ label: `${owner.id}'s estate`, value: totalEstate }, { label: "Action", value: "Gift in 10+ years (wait for allowance reset)" }];
      waitForAllowanceReset.forEach((c) => {
        stepsWait.push({ label: `${c.childId} — Gross gift`, value: c.grossPerChild });
        stepsWait.push({ label: `${c.childId} — Allowance (reset)`, value: -c.allowanceUsed });
        stepsWait.push({ label: `${c.childId} — Tax (19%)`, value: -c.tax });
        stepsWait.push({ label: `${c.childId} — Net received`, value: c.netReceived });
      });
      stepsWait.push({ label: "Total gifting tax", value: -taxWait });
      stepsWait.push({ label: `💰 Tax savings by waiting`, value: savingsByWaiting });

      scenarios.push({
        id: `gift_wait_${owner.id}`, group: getPropertyGroupLabel(properties.find((p) => p.ownership.find((o) => o.ownerId === owner.id)) || properties[0], family),
        title: `Gift from ${owner.id} — wait for allowance reset`,
        description: `Wait 10+ years so all children have full allowance available. Save ${fmt(savingsByWaiting)} in tax.`,
        steps: stepsWait, net: -taxWait, tag: "gift", involved: properties.filter((p) => p.ownership.find((o) => o.ownerId === owner.id)).map((p) => p.id),
        highlight: savingsByWaiting > 50000,
      });
    }
  });

  // ── INHERITANCE scenarios ──
  family.filter((p) => !p.parentId).forEach((owner) => {
    const { totalEstate, transferNow, waitForAllowanceReset } = calcTransfer(owner.id, properties, family, giftHistory, allowance);
    if (totalEstate === 0) return;

    const taxNow = transferNow.reduce((s, c) => s + c.tax, 0);
    const taxWait = waitForAllowanceReset.reduce((s, c) => s + c.tax, 0);

    const stepsDeathNow = [
      { label: `${owner.id}'s estate`, value: totalEstate },
      { label: "Trigger", value: "Inheritance (after death)" },
    ];
    transferNow.forEach((c) => {
      const status = c.allowanceAvailable ? "" : ` ⚠️ (${fmt(c.remainingAllowance)} left)`;
      stepsDeathNow.push({ label: `${c.childId}${status} — Gross inheritance`, value: c.grossPerChild });
      stepsDeathNow.push({ label: `${c.childId} — Allowance`, value: -c.allowanceUsed });
      stepsDeathNow.push({ label: `${c.childId} — Tax (19%)`, value: -c.tax });
      stepsDeathNow.push({ label: `${c.childId} — Net received`, value: c.netReceived });
    });
    stepsDeathNow.push({ label: "Total inheritance tax", value: -taxNow });

    scenarios.push({
      id: `inherit_now_${owner.id}`, group: getPropertyGroupLabel(properties.find((p) => p.ownership.find((o) => o.ownerId === owner.id)) || properties[0], family),
      title: `Inheritance from ${owner.id} — if death occurs now`,
      description: `Unavoidable scenario: ${owner.id} passes away, estate transfers to children. Total tax: ${fmt(taxNow)}.`,
      steps: stepsDeathNow, net: -taxNow, tag: "inherit", involved: properties.filter((p) => p.ownership.find((o) => o.ownerId === owner.id)).map((p) => p.id),
      unavoidable: true,
    });

    if (taxWait < taxNow) {
      const stepsDeathLater = [
        { label: `${owner.id}'s estate`, value: totalEstate },
        { label: "Trigger", value: "Inheritance (after 10+ years)" },
      ];
      waitForAllowanceReset.forEach((c) => {
        stepsDeathLater.push({ label: `${c.childId} — Gross inheritance`, value: c.grossPerChild });
        stepsDeathLater.push({ label: `${c.childId} — Allowance (reset)`, value: -c.allowanceUsed });
        stepsDeathLater.push({ label: `${c.childId} — Tax (19%)`, value: -c.tax });
        stepsDeathLater.push({ label: `${c.childId} — Net received`, value: c.netReceived });
      });
      stepsDeathLater.push({ label: "Total inheritance tax", value: -taxWait });

      scenarios.push({
        id: `inherit_later_${owner.id}`, group: getPropertyGroupLabel(properties.find((p) => p.ownership.find((o) => o.ownerId === owner.id)) || properties[0], family),
        title: `Inheritance from ${owner.id} — if death occurs later (10+ yrs)`,
        description: `Unavoidable scenario: if ${owner.id} passes in 10+ years, all children will have full allowance available. Total tax: ${fmt(taxWait)}.`,
        steps: stepsDeathLater, net: -taxWait, tag: "inherit", involved: properties.filter((p) => p.ownership.find((o) => o.ownerId === owner.id)).map((p) => p.id),
        unavoidable: true,
      });
    }
  });

  return scenarios;
}

// ─── STYLE CONSTANTS & UI ────────────────────────────────────────────────────
const TAG = {
  hold:    { bg: "#1e3a5f", color: "#7dd3fc", label: "Hold" },
  sell:    { bg: "#3b1f2b", color: "#f9a8d4", label: "Sell" },
  combo:   { bg: "#1f3b2b", color: "#6ee7b7", label: "Sell → Fund" },
  warning: { bg: "#3b2f1f", color: "#fcd34d", label: "Warning" },
  gift:    { bg: "#2b3a1f", color: "#a3e635", label: "Gifting" },
  inherit: { bg: "#2b1f3b", color: "#c4b5fd", label: "Inheritance" },
};

const inputBase = { background: "#1a1a2e", border: "1px solid #2a2a4a", borderRadius: 6, color: "#e2e8f0", padding: "6px 10px", fontSize: 13, outline: "none", width: "100%" };

function NumInput({ value, onChange, style, placeholder }) {
  return <input type="number" value={value === 0 ? "" : value} placeholder={placeholder || "0"} onChange={(e) => onChange(Number(e.target.value) || 0)} style={{ ...inputBase, ...style }} />;
}
function TextInput({ value, onChange, style, placeholder }) {
  return <input type="text" value={value} placeholder={placeholder || ""} onChange={(e) => onChange(e.target.value)} style={{ ...inputBase, ...style }} />;
}
function SelectInput({ value, onChange, options, style }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ ...inputBase, ...style }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
function Btn({ children, onClick, style, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{ background: "#2a2a4a", border: "1px solid #3a3a5a", borderRadius: 6, color: "#c4b5fd", padding: "5px 12px", fontSize: 12, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.4 : 1, ...style }}>
      {children}
    </button>
  );
}

// ─── GIFT HISTORY MANAGER ────────────────────────────────────────────────────
function GiftHistoryManager({ family, giftHistory, allowance, onSave }) {
  const [local, setLocal] = useState([...giftHistory]);
  const [editingId, setEditingId] = useState(null);

  const addGift = () => {
    const newId = `gift_${Date.now()}`;
    setLocal([...local, { id: newId, fromId: "", toId: "", value: 0, yearsAgo: 0, allowanceUsed: 0, taxPaid: 0 }]);
    setEditingId(newId);
  };

  const updateGift = (id, key, val) => {
    setLocal((gifts) => gifts.map((g) => {
      if (g.id !== id) return g;
      const updated = { ...g, [key]: val };
      
      if (key === "value" || key === "yearsAgo") {
        const allowanceToUse = Math.min(allowance, updated.value);
        updated.allowanceUsed = allowanceToUse;
        const taxableBase = Math.max(0, updated.value - allowanceToUse);
        updated.taxPaid = taxableBase * TAX_RATE;
      }
      
      return updated;
    }));
  };

  const removeGift = (id) => {
    setLocal((gifts) => gifts.filter((g) => g.id !== id));
    setEditingId(null);
  };

  const editing = editingId ? local.find((g) => g.id === editingId) : null;

  return (
    <div style={{ background: "#16162a", border: "1px solid #2a2a4a", borderRadius: 12, padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "#e2e8f0" }}>Past Gifts / Inheritance History</span>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn onClick={addGift} style={{ background: "#2b3a1f", color: "#a3e635" }}>+ Record Past Gift</Btn>
          <Btn onClick={() => onSave(local)} style={{ background: "#1f3b2b", color: "#6ee7b7" }}>Save History</Btn>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10, marginBottom: 16 }}>
        {local.map((g) => {
          const from = family.find((f) => f.id === g.fromId);
          const to = family.find((f) => f.id === g.toId);
          const allowanceStatus = g.yearsAgo >= ALLOWANCE_RESET_YEARS ? "✓ Reset" : `⚠️ ${ALLOWANCE_RESET_YEARS - g.yearsAgo} yrs left`;
          
          return (
            <div key={g.id} onClick={() => setEditingId(g.id)} style={{
              background: editingId === g.id ? "#1e1e3a" : "#16162a",
              border: `1px solid ${editingId === g.id ? "#a3e635" : "#2a2a4a"}`,
              borderRadius: 8, padding: 12, cursor: "pointer", transition: "all 0.2s",
            }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#a3e635", marginBottom: 4 }}>
                {from?.name || "?"} → {to?.name || "?"}
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>Value: {fmt(g.value)}</div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>{g.yearsAgo} years ago</div>
              <div style={{ fontSize: 11, color: "#fbbf24", marginTop: 4 }}>{allowanceStatus}</div>
            </div>
          );
        })}
      </div>

      {editing && (
        <div style={{ background: "#1e1e3a", borderRadius: 8, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0" }}>Editing Gift Record</span>
            <Btn onClick={() => removeGift(editing.id)} style={{ background: "#3b1f2b", color: "#f87171" }}>Delete</Btn>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: "#64748b" }}>From (Giver)</label>
              <SelectInput
                value={editing.fromId}
                onChange={(v) => updateGift(editing.id, "fromId", v)}
                options={[
                  { value: "", label: "Select..." },
                  ...family.map((f) => ({ value: f.id, label: `${f.name} (Gen ${getGeneration(f.id, family)})` })),
                ]}
              />
            </div>
            <div>
              <label style={{ fontSize: 11, color: "#64748b" }}>To (Recipient)</label>
              <SelectInput
                value={editing.toId}
                onChange={(v) => updateGift(editing.id, "toId", v)}
                options={[
                  { value: "", label: "Select..." },
                  ...family.map((f) => ({ value: f.id, label: `${f.name} (Gen ${getGeneration(f.id, family)})` })),
                ]}
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: "#64748b" }}>Gift Value (€)</label>
              <NumInput value={editing.value} onChange={(v) => updateGift(editing.id, "value", v)} />
            </div>
            <div>
              <label style={{ fontSize: 11, color: "#64748b" }}>Years Ago</label>
              <NumInput value={editing.yearsAgo} onChange={(v) => updateGift(editing.id, "yearsAgo", v)} />
            </div>
          </div>

          <div style={{ background: "#16162a", borderRadius: 6, padding: 10, marginTop: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "#a3e635", marginBottom: 6 }}>Auto-calculated:</div>
            <div style={{ fontSize: 12, color: "#94a3b8", display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
              <span>Allowance used:</span>
              <span style={{ color: "#fbbf24" }}>{fmt(editing.allowanceUsed)}</span>
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
              <span>Tax paid (19%):</span>
              <span style={{ color: "#f87171" }}>{fmt(editing.taxPaid)}</span>
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", display: "flex", justifyContent: "space-between" }}>
              <span>Allowance status:</span>
              <span style={{ color: editing.yearsAgo >= ALLOWANCE_RESET_YEARS ? "#34d399" : "#fbbf24" }}>
                {editing.yearsAgo >= ALLOWANCE_RESET_YEARS ? "✓ Reset (available)" : `⚠️ ${ALLOWANCE_RESET_YEARS - editing.yearsAgo} yrs until reset`}
              </span>
            </div>
          </div>
        </div>
      )}

      {local.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px 20px", color: "#64748b" }}>
          <div style={{ fontSize: 14, marginBottom: 8 }}>No past gifts recorded</div>
          <div style={{ fontSize: 12 }}>Click "+ Record Past Gift" to track gifts/inheritances that already happened</div>
        </div>
      )}
    </div>
  );
}

// ─── FAMILY TREE VISUAL ──────────────────────────────────────────────────────
function FamilyTreeVisual({ family, onEdit }) {
  const roots = family.filter((p) => !p.parentId);
  
  return (
    <div>
      <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "flex-start" }}>
        {roots.map((root) => {
          const children = getChildren(root.id, family);
          const spouse = getSpouse(root.id, family);
          
          return (
            <div key={root.id} style={{ background: "#161625", border: "1px solid #2a2a4a", borderRadius: 10, padding: 14, minWidth: 160 }}>
              <div style={{ textAlign: "center" }}>
                {/* Root person + spouse */}
                <div style={{ display: "flex", gap: 8, justifyContent: "center", alignItems: "center", marginBottom: 6 }}>
                  <div style={{ background: "#1e3a5f", color: "#7dd3fc", borderRadius: 20, padding: "4px 14px", fontSize: 14, fontWeight: 700, cursor: "pointer" }} onClick={() => onEdit(root.id)}>
                    {root.name}
                  </div>
                  {spouse && (
                    <>
                      <span style={{ fontSize: 12, color: "#64748b" }}>💍</span>
                      <div style={{ background: "#1e3a5f", color: "#7dd3fc", borderRadius: 20, padding: "4px 14px", fontSize: 14, fontWeight: 700, cursor: "pointer" }} onClick={() => onEdit(spouse.id)}>
                        {spouse.name}
                      </div>
                    </>
                  )}
                </div>
                <div style={{ fontSize: 10, color: "#64748b", marginBottom: 6 }}>{root.relation || "Gen 1"}</div>
                
                {children.length > 0 && (
                  <>
                    <div style={{ width: 1, height: 14, background: "#2a2a4a", margin: "0 auto" }} />
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
                      {children.map((child) => {
                        const childSpouse = getSpouse(child.id, family);
                        return (
                          <div key={child.id} style={{ textAlign: "center" }}>
                            <div style={{ display: "flex", gap: 4, alignItems: "center", justifyContent: "center" }}>
                              <div style={{ background: "#2b1f3b", color: "#c4b5fd", borderRadius: 16, padding: "3px 10px", fontSize: 12, cursor: "pointer" }} onClick={() => onEdit(child.id)}>
                                {child.name}
                              </div>
                              {childSpouse && (
                                <>
                                  <span style={{ fontSize: 9, color: "#64748b" }}>💍</span>
                                  <div style={{ background: "#2b1f3b", color: "#c4b5fd", borderRadius: 16, padding: "3px 10px", fontSize: 12, cursor: "pointer" }} onClick={() => onEdit(childSpouse.id)}>
                                    {childSpouse.name}
                                  </div>
                                </>
                              )}
                            </div>
                            <div style={{ fontSize: 9, color: "#64748b" }}>{child.relation || `Gen ${getGeneration(child.id, family)}`}</div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── FAMILY EDITOR ───────────────────────────────────────────────────────────
function FamilyEditor({ family, onSave }) {
  const [local, setLocal] = useState([...family]);
  const [editingId, setEditingId] = useState(null);

  const addPerson = () => {
    const newId = `P${Date.now().toString(36).slice(-3).toUpperCase()}`;
    setLocal([...local, { id: newId, name: newId, parentId: null, spouseId: null, relation: "" }]);
    setEditingId(newId);
  };

  const updatePerson = (id, key, val) => {
    setLocal((f) => f.map((p) => {
      if (p.id === id) {
        const updated = { ...p, [key]: val };
        
        // If setting a spouse, also update the spouse's spouseId (bidirectional)
        if (key === "spouseId" && val) {
          return updated;
        }
        return updated;
      }
      
      // Update bidirectional spouse link
      if (key === "spouseId" && p.id === val) {
        return { ...p, spouseId: id };
      }
      
      // If removing spouse link, also remove from the other side
      if (key === "spouseId" && !val && p.spouseId === id) {
        return { ...p, spouseId: null };
      }
      
      return p;
    }));
  };
  
  const removePerson = (id) => {
    setLocal((f) => f.filter((p) => p.id !== id).map((p) => {
      // Remove parent link if this person was a parent
      if (p.parentId === id) return { ...p, parentId: null };
      // Remove spouse link if this person was a spouse
      if (p.spouseId === id) return { ...p, spouseId: null };
      return p;
    }));
    setEditingId(null);
  };

  const editing = editingId ? local.find((p) => p.id === editingId) : null;

  return (
    <div style={{ background: "#16162a", border: "1px solid #2a2a4a", borderRadius: 12, padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "#e2e8f0" }}>Family Members</span>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn onClick={addPerson} style={{ background: "#1e3a5f", color: "#7dd3fc" }}>+ Add Person</Btn>
          <Btn onClick={() => onSave(local)} style={{ background: "#1f3b2b", color: "#6ee7b7" }}>Save Family</Btn>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10, marginBottom: 16 }}>
        {local.map((p) => {
          const gen = getGeneration(p.id, local);
          const children = getChildren(p.id, local);
          const spouse = getSpouse(p.id, local);
          
          return (
            <div key={p.id} onClick={() => setEditingId(p.id)} style={{
              background: editingId === p.id ? "#1e1e3a" : "#16162a",
              border: `1px solid ${editingId === p.id ? "#c4b5fd" : "#2a2a4a"}`,
              borderRadius: 8, padding: 10, cursor: "pointer", transition: "all 0.2s",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0" }}>{p.name}</div>
                {spouse && <span style={{ fontSize: 12, color: "#c4b5fd" }}>💍 {spouse.name}</span>}
              </div>
              <div style={{ fontSize: 11, color: "#64748b" }}>Gen {gen}</div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{p.relation || "—"}</div>
              {children.length > 0 && <div style={{ fontSize: 10, color: "#c4b5fd", marginTop: 4 }}>Children: {children.map((c) => c.name).join(", ")}</div>}
            </div>
          );
        })}
      </div>

      {editing && (
        <div style={{ background: "#1e1e3a", borderRadius: 8, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0" }}>Editing: {editing.name}</span>
            <Btn onClick={() => removePerson(editing.id)} style={{ background: "#3b1f2b", color: "#f87171" }}>Delete</Btn>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: "#64748b" }}>Name / ID</label>
              <TextInput value={editing.name} onChange={(v) => updatePerson(editing.id, "name", v)} />
            </div>
            <div>
              <label style={{ fontSize: 11, color: "#64748b" }}>Parent</label>
              <SelectInput
                value={editing.parentId || ""}
                onChange={(v) => updatePerson(editing.id, "parentId", v || null)}
                options={[
                  { value: "", label: "None (Gen 1)" },
                  ...local.filter((p) => p.id !== editing.id && p.id !== editing.spouseId).map((p) => ({ value: p.id, label: `${p.name} (Gen ${getGeneration(p.id, local)})` })),
                ]}
              />
            </div>
          </div>

          <div style={{ marginBottom: 10 }}>
            <label style={{ fontSize: 11, color: "#64748b" }}>Spouse / Partner 💍</label>
            <SelectInput
              value={editing.spouseId || ""}
              onChange={(v) => updatePerson(editing.id, "spouseId", v || null)}
              options={[
                { value: "", label: "None" },
                ...local.filter((p) => p.id !== editing.id && p.id !== editing.parentId && !getChildren(editing.id, local).find((c) => c.id === p.id)).map((p) => ({ value: p.id, label: `${p.name} (Gen ${getGeneration(p.id, local)})` })),
              ]}
            />
          </div>

          <div>
            <label style={{ fontSize: 11, color: "#64748b" }}>Relationship / Role</label>
            <TextInput value={editing.relation} onChange={(v) => updatePerson(editing.id, "relation", v)} placeholder="e.g., Brother, Daughter, Wife of X..." />
          </div>
        </div>
      )}
    </div>
  );
}

// [PropertyCard, Stat, EditPanel, ScenarioCard, ComparePanel, OwnerBreakdown components remain the same - included in full file]

function PropertyCard({ property, family, onEdit }) {
  const repairs = repairTotal(property);
  const income = annualIncome(property);
  const ratio = healthRatio(property);
  const healthColor = ratio > 0.4 ? "#f87171" : ratio > 0.2 ? "#fbbf24" : property.value > 0 ? "#34d399" : "#64748b";

  return (
    <div style={{ background: "linear-gradient(145deg, #16162a, #1e1e3a)", border: "1px solid #2a2a4a", borderRadius: 12, padding: 18, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: healthColor, boxShadow: `0 0 10px ${healthColor}33` }} />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 22, fontWeight: 700, color: "#e2e8f0", letterSpacing: 2 }}>{property.id}</span>
          <span style={{ fontSize: 10, color: "#64748b", background: "#1a1a2e", padding: "2px 8px", borderRadius: 10 }}>{getPropertyGroupLabel(property, family)}</span>
        </div>
        <Btn onClick={() => onEdit(property.id)} style={{ fontSize: 11 }}>Edit</Btn>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
        <Stat label="Market Value" value={fmt(property.value)} />
        <Stat label="Total Repairs" value={fmt(repairs)} color="#f87171" />
        <Stat label="Annual Income" value={fmt(income)} color={income >= 0 ? "#34d399" : "#f87171"} />
        <Stat label="Net Value" value={fmt(property.value - repairs)} color={(property.value - repairs) >= 0 ? "#34d399" : "#f87171"} />
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 10, color: "#64748b" }}>Owners:</span>
        {property.ownership.map((o) => {
          const gen = getGeneration(o.ownerId, family);
          return (
            <span key={o.ownerId} style={{ background: gen === 1 ? "#1e3a5f" : gen === 2 ? "#2b1f3b" : "#3b2510", color: gen === 1 ? "#7dd3fc" : gen === 2 ? "#c4b5fd" : "#fb923c", padding: "2px 8px", borderRadius: 10, fontSize: 11 }}>
              {o.ownerId} {o.percent}% (G{gen})
            </span>
          );
        })}
      </div>
      <div style={{ marginTop: 8, display: "flex", gap: 14 }}>
        <span style={{ fontSize: 11, color: "#64748b" }}>👥 {property.tenantCount} tenant{property.tenantCount !== 1 ? "s" : ""}</span>
        <span style={{ fontSize: 11, color: "#64748b" }}>💰 {fmt(property.monthlyRent)}/mo</span>
      </div>
    </div>
  );
}

function Stat({ label, value, color }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.8 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 600, color: color || "#e2e8f0", marginTop: 1 }}>{value}</div>
    </div>
  );
}

function EditPanel({ property, family, onSave, onDelete }) {
  const [local, setLocal] = useState({ ...property, repairs: property.repairs.map((r) => ({ ...r })), ownership: property.ownership.map((o) => ({ ...o })) });
  const set = (k, v) => setLocal((p) => ({ ...p, [k]: v }));

  const addRepair = () => setLocal((p) => ({ ...p, repairs: [...p.repairs, { id: Date.now(), description: "", cost: 0, urgency: "now" }] }));
  const removeRepair = (id) => setLocal((p) => ({ ...p, repairs: p.repairs.filter((r) => r.id !== id) }));
  const updateRepair = (id, k, v) => setLocal((p) => ({ ...p, repairs: p.repairs.map((r) => (r.id === id ? { ...r, [k]: v } : r)) }));

  const addOwnership = () => {
    const avail = family.filter((f) => !local.ownership.find((o) => o.ownerId === f.id));
    if (avail.length === 0) return;
    setLocal((p) => ({ ...p, ownership: [...p.ownership, { ownerId: avail[0].id, percent: 0 }] }));
  };
  const removeOwnership = (ownerId) => setLocal((p) => ({ ...p, ownership: p.ownership.filter((o) => o.ownerId !== ownerId) }));
  const updateOwnership = (ownerId, pct) => setLocal((p) => ({ ...p, ownership: p.ownership.map((o) => (o.ownerId === ownerId ? { ...o, percent: pct } : o)) }));

  const owTotal = local.ownership.reduce((s, o) => s + o.percent, 0);

  return (
    <div style={{ background: "#16162a", border: "1px solid #2a2a4a", borderRadius: 12, padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <span style={{ fontSize: 18, fontWeight: 700, color: "#e2e8f0" }}>Edit: {local.id}</span>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn onClick={() => onSave(local)} style={{ background: "#1e3a5f", color: "#7dd3fc" }}>Save</Btn>
          <Btn onClick={() => onDelete(local.id)} style={{ background: "#3b1f2b", color: "#f87171" }}>Delete</Btn>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 10, marginBottom: 18 }}>
        {[["value", "Market Value (€)"], ["monthlyRent", "Monthly Rent (€)"], ["yearlyCosts", "Yearly Costs (€)"], ["tenantCount", "Tenant Count"]].map(([k, label]) => (
          <div key={k}>
            <label style={{ fontSize: 11, color: "#64748b" }}>{label}</label>
            <NumInput value={local[k]} onChange={(v) => set(k, v)} />
          </div>
        ))}
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontSize: 13, color: "#7dd3fc", fontWeight: 600 }}>Ownership (any generation)</span>
          <span style={{ fontSize: 11, color: owTotal === 100 ? "#34d399" : "#f87171" }}>{owTotal}% / 100%</span>
        </div>
        {local.ownership.map((o) => {
          const gen = getGeneration(o.ownerId, family);
          const children = getChildren(o.ownerId, family);
          return (
            <div key={o.ownerId} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
              <span style={{ width: 60, fontSize: 13, fontWeight: 600, color: gen === 1 ? "#7dd3fc" : gen === 2 ? "#c4b5fd" : "#fb923c" }}>
                {o.ownerId} (G{gen})
              </span>
              <NumInput value={o.percent} onChange={(v) => updateOwnership(o.ownerId, v)} style={{ width: 70 }} />
              <span style={{ fontSize: 11, color: "#64748b" }}>%</span>
              {children.length > 0 && <span style={{ fontSize: 11, color: "#c4b5fd" }}>→ {children.map((c) => c.name).join(", ")}</span>}
              <Btn onClick={() => removeOwnership(o.ownerId)} style={{ fontSize: 10, padding: "2px 6px" }}>✕</Btn>
            </div>
          );
        })}
        <Btn onClick={addOwnership}>+ Add Owner</Btn>
      </div>

      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontSize: 13, color: "#f87171", fontWeight: 600 }}>Repairs</span>
          <span style={{ fontSize: 12, color: "#f87171" }}>{fmt(local.repairs.reduce((s, r) => s + r.cost, 0))} total</span>
        </div>
        {local.repairs.map((r) => (
          <div key={r.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 5 }}>
            <TextInput value={r.description} onChange={(v) => updateRepair(r.id, "description", v)} placeholder="Description" style={{ flex: 1 }} />
            <NumInput value={r.cost} onChange={(v) => updateRepair(r.id, "cost", v)} style={{ width: 110 }} />
            <SelectInput value={r.urgency} onChange={(v) => updateRepair(r.id, "urgency", v)} options={[{ value: "now", label: "Now" }, { value: "1yr", label: "1 yr" }, { value: "3yr", label: "3 yr" }, { value: "5yr", label: "5 yr" }]} style={{ width: 70 }} />
            <Btn onClick={() => removeRepair(r.id)} style={{ fontSize: 10, padding: "2px 6px" }}>✕</Btn>
          </div>
        ))}
        <Btn onClick={addRepair}>+ Add Repair</Btn>
      </div>
    </div>
  );
}

function ScenarioCard({ scenario, selected, onSelect }) {
  const ts = TAG[scenario.tag];

  return (
    <div
      onClick={() => onSelect(scenario.id)}
      style={{
        background: selected ? "#1e1e3a" : scenario.highlight ? "#1a2a1a" : scenario.unavoidable ? "#1a1a2e" : "#16162a",
        border: `1px solid ${selected ? "#c4b5fd" : scenario.highlight ? "#6ee7b7" : scenario.unavoidable ? "#fbbf24" : "#2a2a4a"}`,
        borderRadius: 10, padding: 14, cursor: "pointer", transition: "all 0.2s", position: "relative",
      }}
    >
      {scenario.highlight && (
        <div style={{ position: "absolute", top: 8, right: 8, background: "#1f3b2b", color: "#6ee7b7", fontSize: 9, padding: "2px 7px", borderRadius: 8, textTransform: "uppercase", letterSpacing: 0.8 }}>⭐ Key</div>
      )}
      {scenario.unavoidable && (
        <div style={{ position: "absolute", top: 8, right: 8, background: "#3b2f1f", color: "#fbbf24", fontSize: 9, padding: "2px 7px", borderRadius: 8, textTransform: "uppercase", letterSpacing: 0.8 }}>⚠️ Unavoidable</div>
      )}
      <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
        <span style={{ background: ts.bg, color: ts.color, fontSize: 10, padding: "2px 8px", borderRadius: 10, textTransform: "uppercase", letterSpacing: 0.5 }}>{ts.label}</span>
        <span style={{ fontSize: 10, color: "#64748b", background: "#1a1a2e", padding: "2px 8px", borderRadius: 10 }}>{scenario.group}</span>
      </div>
      <div style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0", marginBottom: 4 }}>{scenario.title}</div>
      <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 10, lineHeight: 1.4 }}>{scenario.description}</div>

      <div style={{ borderTop: "1px solid #2a2a4a", paddingTop: 8 }}>
        {scenario.steps.map((step, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "2px 0" }}>
            <span style={{ color: "#94a3b8" }}>{step.label}</span>
            <span style={{
              color: typeof step.value === "number" ? (step.value >= 0 ? "#34d399" : "#f87171") : "#e2e8f0",
              fontWeight: i === scenario.steps.length - 1 ? 700 : 500,
            }}>
              {typeof step.value === "number" ? fmt(step.value) : step.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ComparePanel({ scenarios, selectedIds, onClear }) {
  if (selectedIds.length < 2) return null;
  const selected = selectedIds.map((id) => scenarios.find((s) => s.id === id)).filter(Boolean);
  const best = selected.reduce((a, b) => (a.net > b.net ? a : b));

  return (
    <div style={{ marginTop: 24, background: "#16162a", border: "1px solid #2a2a4a", borderRadius: 12, padding: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "#e2e8f0" }}>Comparing {selected.length} Scenarios</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "#34d399" }}>Best: <strong>{best.title}</strong> ({fmt(best.net)})</span>
          <Btn onClick={onClear}>Clear</Btn>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(selected.length, 3)}, 1fr)`, gap: 12 }}>
        {selected.map((s) => {
          const isBest = s.id === best.id;
          return (
            <div key={s.id} style={{ background: isBest ? "#1a2a1a" : "#1e1e3a", borderRadius: 8, padding: 14, border: isBest ? "1px solid #6ee7b7" : "1px solid transparent" }}>
              {isBest && <div style={{ fontSize: 10, color: "#6ee7b7", fontWeight: 700, marginBottom: 4 }}>★ BEST</div>}
              <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0", marginBottom: 4 }}>{s.title}</div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 8 }}>{s.description}</div>
              {s.steps.slice(0, 5).map((step, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "1px 0" }}>
                  <span style={{ color: "#64748b" }}>{step.label}</span>
                  <span style={{ color: typeof step.value === "number" ? (step.value >= 0 ? "#34d399" : "#f87171") : "#e2e8f0", fontWeight: 400 }}>
                    {typeof step.value === "number" ? fmt(step.value) : step.value}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OwnerBreakdown({ properties, family, giftHistory, allowance }) {
  const allOwners = Array.from(new Set(properties.flatMap((p) => p.ownership.map((o) => o.ownerId))));
  const metrics = ["Value", "Repairs", "Net Value", "Annual Income"];

  const calc = (ownerId, metric) => {
    let total = 0;
    properties.forEach((p) => {
      const share = (p.ownership.find((o) => o.ownerId === ownerId)?.percent || 0) / 100;
      if (metric === "Value") total += p.value * share;
      else if (metric === "Repairs") total += repairTotal(p) * share;
      else if (metric === "Net Value") total += (p.value - repairTotal(p)) * share;
      else if (metric === "Annual Income") total += annualIncome(p) * share;
    });
    return total;
  };

  const metricColor = (metric, val) => {
    if (metric === "Repairs") return "#f87171";
    if (metric === "Net Value" || metric === "Annual Income") return val >= 0 ? "#34d399" : "#f87171";
    return "#e2e8f0";
  };

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, color: "#e2e8f0" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #2a2a4a" }}>
            <th style={{ textAlign: "left", padding: "10px 14px", color: "#64748b", fontWeight: 500 }}>Owner</th>
            {allOwners.map((id) => {
              const gen = getGeneration(id, family);
              const recent = getMostRecentGift(id, giftHistory);
              const spouse = getSpouse(id, family);
              return (
                <th key={id} style={{ textAlign: "right", padding: "10px 14px" }}>
                  <div style={{ color: gen === 1 ? "#7dd3fc" : gen === 2 ? "#c4b5fd" : "#fb923c", fontWeight: 700 }}>
                    {id} {spouse && `💍 ${spouse.name}`}
                  </div>
                  <div style={{ fontSize: 10, color: "#64748b" }}>Gen {gen}</div>
                  {recent && (
                    <div style={{ fontSize: 9, color: recent.yearsAgo >= ALLOWANCE_RESET_YEARS ? "#34d399" : "#fbbf24" }}>
                      {recent.yearsAgo >= ALLOWANCE_RESET_YEARS ? "✓" : `⚠️${ALLOWANCE_RESET_YEARS - recent.yearsAgo}y`}
                    </div>
                  )}
                </th>
              );
            })}
            <th style={{ textAlign: "right", padding: "10px 14px", color: "#64748b", fontSize: 12 }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => (
            <tr key={m} style={{ borderBottom: "1px solid #1e1e3a" }}>
              <td style={{ padding: "9px 14px", color: "#94a3b8" }}>{m}</td>
              {allOwners.map((id) => {
                const val = calc(id, m);
                return <td key={id} style={{ textAlign: "right", padding: "9px 14px", color: metricColor(m, val), fontWeight: 500 }}>{fmt(val)}</td>;
              })}
              <td style={{ textAlign: "right", padding: "9px 14px", fontWeight: 700, color: "#e2e8f0" }}>
                {fmt(allOwners.reduce((s, id) => s + calc(id, m), 0))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ marginTop: 28 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: "#c4b5fd", marginBottom: 14 }}>Transfer Scenarios (considering past gifts)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
          {family.filter((p) => !p.parentId).map((owner) => {
            const { totalEstate, transferNow, waitForAllowanceReset } = calcTransfer(owner.id, properties, family, giftHistory, allowance);
            if (totalEstate === 0) return null;

            const taxNow = transferNow.reduce((s, c) => s + c.tax, 0);
            const taxWait = waitForAllowanceReset.reduce((s, c) => s + c.tax, 0);
            const savings = taxNow - taxWait;
            const spouse = getSpouse(owner.id, family);

            return (
              <div key={owner.id} style={{ background: "#1e1e3a", borderRadius: 10, padding: 16, borderLeft: "3px solid #7dd3fc" }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#7dd3fc", marginBottom: 10 }}>
                  {owner.name} {spouse && `💍 ${spouse.name}`}
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 12 }}>Estate: {fmt(totalEstate)}</div>

                <div style={{ background: "#1a2a1a", borderRadius: 6, padding: 10, marginBottom: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#a3e635", marginBottom: 6 }}>🎁 Gifting (active strategy)</div>
                  <div style={{ fontSize: 11, color: "#64748b", marginBottom: 4 }}>Transfer now while alive</div>
                  {transferNow.map((c) => (
                    <div key={c.childId} style={{ marginBottom: 4 }}>
                      <div style={{ fontSize: 11, color: c.allowanceAvailable ? "#c4b5fd" : "#fbbf24" }}>
                        {c.childId} {c.allowanceAvailable ? "✓" : `⚠️ (${fmt(c.remainingAllowance)} left)`}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>Tax: {fmt(c.tax)} | Net: {fmt(c.netReceived)}</div>
                    </div>
                  ))}
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#f87171", marginTop: 6 }}>Total tax: {fmt(taxNow)}</div>
                  {savings > 0 && <div style={{ fontSize: 11, color: "#fbbf24", marginTop: 4 }}>💡 Save {fmt(savings)} by waiting 10 yrs</div>}
                </div>

                <div style={{ background: "#16162a", borderRadius: 6, padding: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#c4b5fd", marginBottom: 6 }}>⚠️ Inheritance (unavoidable)</div>
                  <div style={{ fontSize: 11, color: "#64748b", marginBottom: 4 }}>If death occurs now, same tax applies</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#f87171" }}>Total tax: {fmt(taxNow)}</div>
                  {taxWait < taxNow && (
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                      If death occurs in 10+ yrs: {fmt(taxWait)} (all allowances reset)
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── MAIN APP ────────────────────────────────────────────────────────────────
export default function App() {
  // Load from localStorage or use defaults
  const [properties, setProperties] = useState(() => {
    const saved = localStorage.getItem('propertyStrategy_properties');
    return saved ? JSON.parse(saved) : initialProperties;
  });
  
  const [family, setFamily] = useState(() => {
    const saved = localStorage.getItem('propertyStrategy_family');
    return saved ? JSON.parse(saved) : initialFamily;
  });
  
  const [giftHistory, setGiftHistory] = useState(() => {
    const saved = localStorage.getItem('propertyStrategy_giftHistory');
    return saved ? JSON.parse(saved) : initialGiftHistory;
  });
  
  const [editingPropertyId, setEditingPropertyId] = useState(null);
  const [buyoutPerTenant, setBuyoutPerTenant] = useState(() => {
    const saved = localStorage.getItem('propertyStrategy_buyoutPerTenant');
    return saved ? JSON.parse(saved) : 15000;
  });
  
  const [allowance, setAllowance] = useState(() => {
    const saved = localStorage.getItem('propertyStrategy_allowance');
    return saved ? JSON.parse(saved) : DEFAULT_ALLOWANCE;
  });
  
  const [selectedScenarios, setSelectedScenarios] = useState([]);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [scenarioFilter, setScenarioFilter] = useState("all");
  const [editingFamily, setEditingFamily] = useState(false);

  // Auto-save to localStorage whenever data changes
  useEffect(() => {
    localStorage.setItem('propertyStrategy_properties', JSON.stringify(properties));
  }, [properties]);

  useEffect(() => {
    localStorage.setItem('propertyStrategy_family', JSON.stringify(family));
  }, [family]);

  useEffect(() => {
    localStorage.setItem('propertyStrategy_giftHistory', JSON.stringify(giftHistory));
  }, [giftHistory]);

  useEffect(() => {
    localStorage.setItem('propertyStrategy_buyoutPerTenant', JSON.stringify(buyoutPerTenant));
  }, [buyoutPerTenant]);

  useEffect(() => {
    localStorage.setItem('propertyStrategy_allowance', JSON.stringify(allowance));
  }, [allowance]);

  const scenarios = useMemo(() => generateScenarios(properties, family, giftHistory, buyoutPerTenant, allowance), [properties, family, giftHistory, buyoutPerTenant, allowance]);

  const filteredScenarios = useMemo(() => {
    if (scenarioFilter === "all") return scenarios;
    return scenarios.filter((s) => s.tag === scenarioFilter);
  }, [scenarios, scenarioFilter]);

  const saveProperty = (updated) => { setProperties((ps) => ps.map((p) => (p.id === updated.id ? updated : p))); setEditingPropertyId(null); };
  const deleteProperty = (id) => { setProperties((ps) => ps.filter((p) => p.id !== id)); setEditingPropertyId(null); };
  const addProperty = () => {
    const newId = `P${Date.now().toString(36).slice(-3).toUpperCase()}`;
    setProperties((ps) => [...ps, { id: newId, value: 0, monthlyRent: 0, yearlyCosts: 0, tenantCount: 0, ownership: [], repairs: [] }]);
    setEditingPropertyId(newId);
  };
  const toggleScenario = (id) => setSelectedScenarios((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const tabs = [
    { id: "dashboard", label: "Dashboard" },
    { id: "family", label: "Family" },
    { id: "history", label: "Gift History" },
    { id: "scenarios", label: "Scenarios" },
    { id: "breakdown", label: "Owner Breakdown" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#0f0f1a", color: "#e2e8f0", fontFamily: "'Segoe UI', sans-serif", padding: 24 }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, background: "linear-gradient(135deg, #7dd3fc, #c4b5fd)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
            Family Property Strategy
          </h1>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn onClick={addProperty} style={{ background: "#1e3a5f", color: "#7dd3fc", padding: "7px 14px", fontSize: 13 }}>+ Add Property</Btn>
            <Btn 
              onClick={() => {
                if (window.confirm("Reset all data to defaults? This cannot be undone.")) {
                  localStorage.clear();
                  window.location.reload();
                }
              }} 
              style={{ background: "#3b1f2b", color: "#f87171", padding: "7px 14px", fontSize: 13 }}
            >
              Reset Data
            </Btn>
          </div>
        </div>

        <div style={{ display: "flex", gap: 2, marginBottom: 20, borderBottom: "1px solid #2a2a4a" }}>
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
              background: "none", border: "none", color: activeTab === t.id ? "#c4b5fd" : "#64748b",
              fontSize: 14, fontWeight: activeTab === t.id ? 600 : 400, padding: "10px 18px", cursor: "pointer",
              borderBottom: activeTab === t.id ? "2px solid #c4b5fd" : "2px solid transparent", marginBottom: -1, transition: "all 0.2s",
            }}>{t.label}</button>
          ))}
        </div>

        {activeTab === "dashboard" && (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
              {properties.map((p) =>
                editingPropertyId === p.id
                  ? <div key={p.id} style={{ gridColumn: "1 / -1" }}><EditPanel property={p} family={family} onSave={saveProperty} onDelete={deleteProperty} /></div>
                  : <PropertyCard key={p.id} property={p} family={family} onEdit={setEditingPropertyId} />
              )}
            </div>

            <div style={{ background: "linear-gradient(135deg, #16162a, #1e1e3a)", border: "1px solid #2a2a4a", borderRadius: 12, padding: 18, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 16, marginTop: 16 }}>
              <Stat label="Portfolio Value" value={fmt(properties.reduce((s, p) => s + p.value, 0))} />
              <Stat label="Total Repairs" value={fmt(properties.reduce((s, p) => s + repairTotal(p), 0))} color="#f87171" />
              <Stat label="Annual Income" value={fmt(properties.reduce((s, p) => s + annualIncome(p), 0))} color="#34d399" />
              <Stat label="Total Tenants" value={properties.reduce((s, p) => s + p.tenantCount, 0).toString()} />
            </div>
          </div>
        )}

        {activeTab === "family" && (
          <div>
            {editingFamily ? (
              <FamilyEditor family={family} onSave={(updated) => { setFamily(updated); setEditingFamily(false); }} />
            ) : (
              <div style={{ background: "#16162a", border: "1px solid #2a2a4a", borderRadius: 12, padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: "#e2e8f0" }}>Family Structure</span>
                  <Btn onClick={() => setEditingFamily(true)} style={{ background: "#1e3a5f", color: "#7dd3fc" }}>Edit Family</Btn>
                </div>
                <FamilyTreeVisual family={family} onEdit={(id) => { setEditingFamily(true); }} />

                <div style={{ marginTop: 20, background: "#1e1e3a", borderRadius: 8, padding: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#fbbf24", marginBottom: 6 }}>Tax & Allowance Rules</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.8 }}>
                    • <strong>Gifting (active):</strong> Transfer property while alive. 19% tax on value above €400k allowance per recipient.<br />
                    • <strong>Inheritance (unavoidable):</strong> Same 19% tax applies when owner dies. Same allowance applies.<br />
                    • <strong>Allowance reset:</strong> Each person gets €400k tax-free every 10 years.<br />
                    • <strong>Spouses:</strong> Track married couples. Spouses shown with 💍 symbol.
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <GiftHistoryManager family={family} giftHistory={giftHistory} allowance={allowance} onSave={(updated) => setGiftHistory(updated)} />
        )}

        {activeTab === "scenarios" && (
          <div>
            <div style={{ background: "#16162a", border: "1px solid #2a2a4a", borderRadius: 12, padding: 16, marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", marginBottom: 12 }}>
                <span style={{ fontSize: 13, color: "#94a3b8", whiteSpace: "nowrap" }}>Tenant buyout:</span>
                <input type="range" min={5000} max={100000} step={1000} value={buyoutPerTenant} onChange={(e) => setBuyoutPerTenant(Number(e.target.value))} style={{ flex: 1, minWidth: 140, accentColor: "#c4b5fd" }} />
                <span style={{ fontSize: 17, fontWeight: 700, color: "#c4b5fd", minWidth: 95, textAlign: "right" }}>{fmt(buyoutPerTenant)}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: "#94a3b8", whiteSpace: "nowrap" }}>Tax allowance:</span>
                <input type="range" min={0} max={800000} step={10000} value={allowance} onChange={(e) => setAllowance(Number(e.target.value))} style={{ flex: 1, minWidth: 140, accentColor: "#fbbf24" }} />
                <span style={{ fontSize: 17, fontWeight: 700, color: "#fbbf24", minWidth: 95, textAlign: "right" }}>{fmt(allowance)}</span>
              </div>
            </div>

            <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
              {[
                { key: "all", label: "All" },
                { key: "hold", label: "Hold" },
                { key: "sell", label: "Sell" },
                { key: "combo", label: "Sell→Fund" },
                { key: "gift", label: "Gifting" },
                { key: "inherit", label: "Inheritance" },
              ].map((f) => {
                const ts = TAG[f.key] || { bg: "#2a2a4a", color: "#e2e8f0" };
                return (
                  <button key={f.key} onClick={() => setScenarioFilter(f.key)} style={{
                    background: scenarioFilter === f.key ? ts.bg : "#16162a",
                    border: `1px solid ${scenarioFilter === f.key ? ts.color : "#2a2a4a"}`,
                    color: scenarioFilter === f.key ? ts.color : "#64748b",
                    padding: "4px 12px", borderRadius: 16, fontSize: 12, cursor: "pointer", transition: "all 0.2s",
                  }}>{f.label}</button>
                );
              })}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12 }}>
              {[...filteredScenarios.filter((s) => s.highlight), ...filteredScenarios.filter((s) => !s.highlight)].map((s) => (
                <ScenarioCard key={s.id} scenario={s} selected={selectedScenarios.includes(s.id)} onSelect={toggleScenario} />
              ))}
            </div>

            <ComparePanel scenarios={scenarios} selectedIds={selectedScenarios} onClear={() => setSelectedScenarios([])} />
          </div>
        )}

        {activeTab === "breakdown" && (
          <div style={{ background: "#16162a", border: "1px solid #2a2a4a", borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, background: "#1e1e3a", borderRadius: 8, padding: "10px 14px" }}>
              <span style={{ fontSize: 13, color: "#94a3b8" }}>Tax allowance per recipient:</span>
              <input type="range" min={0} max={800000} step={10000} value={allowance} onChange={(e) => setAllowance(Number(e.target.value))} style={{ flex: 1, accentColor: "#fbbf24" }} />
              <span style={{ fontSize: 16, fontWeight: 700, color: "#fbbf24" }}>{fmt(allowance)}</span>
            </div>
            <OwnerBreakdown properties={properties} family={family} giftHistory={giftHistory} allowance={allowance} />
          </div>
        )}
      </div>
    </div>
  );
}
