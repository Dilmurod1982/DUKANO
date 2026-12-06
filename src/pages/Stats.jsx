// src/pages/Stats.jsx
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Card from "../components/Card";
import { db } from "../firebase/config";
import { collection, getDocs, query, orderBy, limit } from "firebase/firestore";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { formatNumberDisplay } from "../lib/numberFormat";

const TZ = "Asia/Tashkent";

const RANGES = [
  { key: "today", days: 1 },
  { key: "week", days: 7 },
  { key: "month", days: 30 },
  { key: "all", days: Infinity },
  { key: "custom", days: null },
];

// Возвращает YYYY-MM-DD в часовом поясе Asia/Tashkent
function dayKeyTashkent(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  // en-CA даёт формат YYYY-MM-DD
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}

// Начало дня в Asia/Tashkent (в UTC-таймстампе)
function startOfDayTashkent(dateStr) {
  // dateStr = 'YYYY-MM-DD'
  // Ташкент = UTC+5 круглый год (без DST)
  return new Date(`${dateStr}T00:00:00+05:00`).getTime();
}

// Сегодняшний день по Ташкенту в формате YYYY-MM-DD
function todayKeyTashkent() {
  return dayKeyTashkent(new Date().toISOString());
}

export default function Stats() {
  const { t } = useTranslation();
  const [sales, setSales] = useState([]);
  const [batchItemsById, setBatchItemsById] = useState({});
  const [loading, setLoading] = useState(true);

  const [range, setRange] = useState("month");
  const [customDate, setCustomDate] = useState("");
  const [sellerFilter, setSellerFilter] = useState("");
  const [productSearch, setProductSearch] = useState("");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [salesSnap, itemsSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "sales"),
              orderBy("createdAt", "desc"),
              limit(2000)
            )
          ),
          getDocs(query(collection(db, "batchItems"), limit(2000))),
        ]);
        setSales(salesSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        const map = {};
        itemsSnap.docs.forEach((d) => {
          map[d.id] = { id: d.id, ...d.data() };
        });
        setBatchItemsById(map);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Обогащаем продажи данными о закупке и пересчитываем себестоимость/скидку
  const enrichedSales = useMemo(() => {
    return sales.map((s) => {
      const items = (s.items || []).map((it) => {
        const bi = batchItemsById[it.batchItemId] || {};
        const qty = Number(it.qty) || 0;
        const purchasePrice =
          it.purchasePrice != null
            ? Number(it.purchasePrice)
            : Number(bi.purchasePrice) || 0;
        const salePrice =
          it.salePrice != null
            ? Number(it.salePrice)
            : Number(bi.salePrice) || 0;
        const totalBefore =
          it.total != null ? Number(it.total) : qty * salePrice;
        const discountAmount =
          it.discountAmount != null
            ? Number(it.discountAmount)
            : Math.max(
                0,
                totalBefore - (Number(it.discountedTotal) || totalBefore)
              );
        const discountedTotal =
          it.discountedTotal != null
            ? Number(it.discountedTotal)
            : totalBefore - discountAmount;
        const cost = qty * purchasePrice;
        const profit = discountedTotal - cost;
        return {
          ...it,
          qty,
          salePrice,
          purchasePrice,
          total: totalBefore,
          discountAmount,
          discountedTotal,
          cost,
          profit,
        };
      });
      const totalBeforeDiscount = items.reduce((a, x) => a + x.total, 0);
      const totalAmount = items.reduce((a, x) => a + x.discountedTotal, 0);
      const totalCost = items.reduce((a, x) => a + x.cost, 0);
      const discountAmount = items.reduce((a, x) => a + x.discountAmount, 0);
      const profit = totalAmount - totalCost;
      return {
        ...s,
        items,
        totalBeforeDiscount,
        totalAmount,
        totalCost,
        discountAmount,
        profit,
      };
    });
  }, [sales, batchItemsById]);

  const filteredSales = useMemo(() => {
    let result = enrichedSales;

    if (range === "custom") {
      if (customDate) {
        result = result.filter(
          (s) => dayKeyTashkent(s.createdAtIso) === customDate
        );
      }
    } else if (range === "today") {
      const todayKey = todayKeyTashkent();
      result = result.filter(
        (s) => dayKeyTashkent(s.createdAtIso) === todayKey
      );
    } else {
      const days = RANGES.find((r) => r.key === range)?.days;
      if (days !== Infinity && days != null) {
        const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
        result = result.filter((s) => {
          const ts = s.createdAtIso ? new Date(s.createdAtIso).getTime() : 0;
          return ts >= cutoff;
        });
      }
    }

    if (sellerFilter) {
      result = result.filter((s) => s.sellerEmail === sellerFilter);
    }
    return result;
  }, [enrichedSales, range, customDate, sellerFilter]);

  const sellers = useMemo(() => {
    const set = new Set();
    enrichedSales.forEach((s) => {
      if (s.sellerEmail) set.add(s.sellerEmail);
    });
    return Array.from(set).sort();
  }, [enrichedSales]);

  // KPI
  const kpi = useMemo(() => {
    let bought = 0;
    let sold = 0;
    let discount = 0;
    let qty = 0;
    let receipts = 0;
    filteredSales.forEach((s) => {
      sold += Number(s.totalAmount) || 0;
      bought += Number(s.totalCost) || 0;
      discount += Number(s.discountAmount) || 0;
      qty += Number(s.totalQty) || 0;
      receipts += 1;
    });
    const diff = sold - bought;
    const margin = sold > 0 ? (diff / sold) * 100 : 0;
    const avgReceipt = receipts > 0 ? sold / receipts : 0;
    return { bought, sold, discount, diff, margin, qty, receipts, avgReceipt };
  }, [filteredSales]);

  // Таблица по товарам
  const byProduct = useMemo(() => {
    const map = {};
    filteredSales.forEach((s) => {
      (s.items || []).forEach((it) => {
        const name = it.name || "—";
        if (!map[name]) {
          map[name] = {
            name,
            qty: 0,
            bought: 0,
            sold: 0,
            discount: 0,
          };
        }
        map[name].qty += Number(it.qty) || 0;
        map[name].bought += Number(it.cost) || 0;
        map[name].sold += Number(it.discountedTotal) || 0;
        map[name].discount += Number(it.discountAmount) || 0;
      });
    });
    return Object.values(map)
      .map((r) => {
        const diff = r.sold - r.bought;
        const margin = r.sold > 0 ? (diff / r.sold) * 100 : 0;
        const avgBuy = r.qty > 0 ? r.bought / r.qty : 0;
        const avgSell = r.qty > 0 ? r.sold / r.qty : 0;
        return { ...r, diff, margin, avgBuy, avgSell };
      })
      .filter((r) => {
        const s = productSearch.trim().toLowerCase();
        return !s || r.name.toLowerCase().includes(s);
      })
      .sort((a, b) => b.sold - a.sold);
  }, [filteredSales, productSearch]);

  const productTotals = useMemo(() => {
    let bought = 0;
    let sold = 0;
    let discount = 0;
    let qty = 0;
    byProduct.forEach((r) => {
      bought += r.bought;
      sold += r.sold;
      discount += r.discount;
      qty += r.qty;
    });
    const diff = sold - bought;
    const margin = sold > 0 ? (diff / sold) * 100 : 0;
    return { bought, sold, discount, diff, margin, qty };
  }, [byProduct]);

  // По дням (Asia/Tashkent)
  const daily = useMemo(() => {
    const map = {};
    filteredSales.forEach((s) => {
      const day = dayKeyTashkent(s.createdAtIso) || todayKeyTashkent();
      if (!map[day]) map[day] = { date: day, bought: 0, sold: 0, discount: 0 };
      map[day].sold += Number(s.totalAmount) || 0;
      map[day].bought += Number(s.totalCost) || 0;
      map[day].discount += Number(s.discountAmount) || 0;
    });
    return Object.values(map)
      .map((r) => ({ ...r, diff: r.sold - r.bought }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredSales]);

  // По продавцам
  const bySeller = useMemo(() => {
    const map = {};
    filteredSales.forEach((s) => {
      const k = s.sellerEmail || "unknown";
      if (!map[k])
        map[k] = {
          seller: k,
          bought: 0,
          sold: 0,
          discount: 0,
          qty: 0,
          receipts: 0,
        };
      map[k].sold += Number(s.totalAmount) || 0;
      map[k].bought += Number(s.totalCost) || 0;
      map[k].discount += Number(s.discountAmount) || 0;
      map[k].qty += Number(s.totalQty) || 0;
      map[k].receipts += 1;
    });
    return Object.values(map)
      .map((r) => {
        const diff = r.sold - r.bought;
        const margin = r.sold > 0 ? (diff / r.sold) * 100 : 0;
        return { ...r, diff, margin };
      })
      .sort((a, b) => b.sold - a.sold);
  }, [filteredSales]);

  if (loading) return <p className="text-gray-500 text-sm">...</p>;

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">{t("stats")}</h2>

      {/* Фильтры */}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div>
            <label className="block text-xs mb-1">{t("period")}</label>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="input-field"
            >
              {RANGES.map((r) => (
                <option key={r.key} value={r.key}>
                  {t(`range_${r.key}`)}
                </option>
              ))}
            </select>
          </div>

          {range === "custom" && (
            <div>
              <label className="block text-xs mb-1">{t("pickDate")}</label>
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="input-field"
              />
            </div>
          )}

          <div>
            <label className="block text-xs mb-1">{t("seller")}</label>
            <select
              value={sellerFilter}
              onChange={(e) => setSellerFilter(e.target.value)}
              className="input-field"
            >
              <option value="">{t("allSellers")}</option>
              {sellers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs mb-1">{t("productSearch")}</label>
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder={t("searchByName")}
              className="input-field"
            />
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-2">
          {t("timezoneNote")}: Asia/Tashkent (UTC+5)
        </p>
      </Card>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <p className="text-xs text-gray-500">{t("kpiBought")}</p>
          <p className="text-2xl font-bold text-red-500">
            {formatNumberDisplay(kpi.bought)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("kpiSold")}</p>
          <p className="text-2xl font-bold text-green-600">
            {formatNumberDisplay(kpi.sold)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("kpiDiff")}</p>
          <p
            className={`text-2xl font-bold ${
              kpi.diff >= 0 ? "text-green-600" : "text-red-500"
            }`}
          >
            {formatNumberDisplay(kpi.diff)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("kpiDiscount")}</p>
          <p className="text-2xl font-bold text-amber-600">
            {formatNumberDisplay(kpi.discount)}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <p className="text-xs text-gray-500">{t("kpiMargin")}</p>
          <p className="text-lg font-bold text-purple-600">
            {kpi.margin.toFixed(1)}%
          </p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("kpiReceipts")}</p>
          <p className="text-lg font-bold">{kpi.receipts}</p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("kpiQty")}</p>
          <p className="text-lg font-bold">{formatNumberDisplay(kpi.qty)}</p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("kpiAvgReceipt")}</p>
          <p className="text-lg font-bold">
            {formatNumberDisplay(kpi.avgReceipt)}
          </p>
        </Card>
      </div>

      {/* По товарам */}
      <Card>
        <h3 className="font-semibold mb-3">{t("byProductTable")}</h3>
        {byProduct.length === 0 ? (
          <p className="text-sm text-gray-500">{t("statsNoData")}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b border-gray-200 dark:border-gray-800">
                    <th className="py-2 pr-3">{t("name")}</th>
                    <th className="py-2 pr-3 text-right">{t("qty")}</th>
                    <th className="py-2 pr-3 text-right">{t("avgBuy")}</th>
                    <th className="py-2 pr-3 text-right">{t("avgSell")}</th>
                    <th className="py-2 pr-3 text-right">{t("sumBought")}</th>
                    <th className="py-2 pr-3 text-right">{t("sumSold")}</th>
                    <th className="py-2 pr-3 text-right">{t("discount")}</th>
                    <th className="py-2 pr-3 text-right">{t("diff")}</th>
                    <th className="py-2 pr-3 text-right">{t("margin")}</th>
                  </tr>
                </thead>
                <tbody>
                  {byProduct.map((r) => (
                    <tr
                      key={r.name}
                      className="border-b border-gray-100 dark:border-gray-800/50"
                    >
                      <td className="py-2 pr-3 font-medium">{r.name}</td>
                      <td className="py-2 pr-3 text-right">
                        {formatNumberDisplay(r.qty)}
                      </td>
                      <td className="py-2 pr-3 text-right text-red-500">
                        {formatNumberDisplay(r.avgBuy)}
                      </td>
                      <td className="py-2 pr-3 text-right text-green-600">
                        {formatNumberDisplay(r.avgSell)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {formatNumberDisplay(r.bought)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {formatNumberDisplay(r.sold)}
                      </td>
                      <td className="py-2 pr-3 text-right text-amber-600">
                        {formatNumberDisplay(r.discount)}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right font-semibold ${
                          r.diff >= 0 ? "text-green-600" : "text-red-500"
                        }`}
                      >
                        {formatNumberDisplay(r.diff)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {r.margin.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold border-t border-gray-300 dark:border-gray-700">
                    <td className="py-2 pr-3">{t("totals")}</td>
                    <td className="py-2 pr-3 text-right">
                      {formatNumberDisplay(productTotals.qty)}
                    </td>
                    <td className="py-2 pr-3" />
                    <td className="py-2 pr-3" />
                    <td className="py-2 pr-3 text-right text-red-500">
                      {formatNumberDisplay(productTotals.bought)}
                    </td>
                    <td className="py-2 pr-3 text-right text-green-600">
                      {formatNumberDisplay(productTotals.sold)}
                    </td>
                    <td className="py-2 pr-3 text-right text-amber-600">
                      {formatNumberDisplay(productTotals.discount)}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right ${
                        productTotals.diff >= 0
                          ? "text-green-600"
                          : "text-red-500"
                      }`}
                    >
                      {formatNumberDisplay(productTotals.diff)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {productTotals.margin.toFixed(1)}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              {t("statsProductHint")}
            </p>
          </>
        )}
      </Card>

      {/* По дням */}
      <Card>
        <h3 className="font-semibold mb-3">{t("byDayTable")}</h3>
        {daily.length === 0 ? (
          <p className="text-sm text-gray-500">{t("statsNoData")}</p>
        ) : (
          <>
            <div style={{ width: "100%", height: 260 }} className="mb-3">
              <ResponsiveContainer>
                <LineChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatNumberDisplay(v)} />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="bought"
                    name={t("kpiBought")}
                    stroke="#ef4444"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="sold"
                    name={t("kpiSold")}
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="diff"
                    name={t("kpiDiff")}
                    stroke="#3b82f6"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b border-gray-200 dark:border-gray-800">
                    <th className="py-2 pr-3">{t("date")}</th>
                    <th className="py-2 pr-3 text-right">{t("sumBought")}</th>
                    <th className="py-2 pr-3 text-right">{t("sumSold")}</th>
                    <th className="py-2 pr-3 text-right">{t("discount")}</th>
                    <th className="py-2 pr-3 text-right">{t("diff")}</th>
                  </tr>
                </thead>
                <tbody>
                  {daily.map((r) => (
                    <tr
                      key={r.date}
                      className="border-b border-gray-100 dark:border-gray-800/50"
                    >
                      <td className="py-2 pr-3">{r.date}</td>
                      <td className="py-2 pr-3 text-right text-red-500">
                        {formatNumberDisplay(r.bought)}
                      </td>
                      <td className="py-2 pr-3 text-right text-green-600">
                        {formatNumberDisplay(r.sold)}
                      </td>
                      <td className="py-2 pr-3 text-right text-amber-600">
                        {formatNumberDisplay(r.discount)}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right font-semibold ${
                          r.diff >= 0 ? "text-green-600" : "text-red-500"
                        }`}
                      >
                        {formatNumberDisplay(r.diff)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* По продавцам */}
      <Card>
        <h3 className="font-semibold mb-3">{t("bySellerTable")}</h3>
        {bySeller.length === 0 ? (
          <p className="text-sm text-gray-500">{t("statsNoData")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b border-gray-200 dark:border-gray-800">
                  <th className="py-2 pr-3">{t("seller")}</th>
                  <th className="py-2 pr-3 text-right">{t("kpiReceipts")}</th>
                  <th className="py-2 pr-3 text-right">{t("qty")}</th>
                  <th className="py-2 pr-3 text-right">{t("sumBought")}</th>
                  <th className="py-2 pr-3 text-right">{t("sumSold")}</th>
                  <th className="py-2 pr-3 text-right">{t("discount")}</th>
                  <th className="py-2 pr-3 text-right">{t("diff")}</th>
                  <th className="py-2 pr-3 text-right">{t("margin")}</th>
                </tr>
              </thead>
              <tbody>
                {bySeller.map((r) => (
                  <tr
                    key={r.seller}
                    className="border-b border-gray-100 dark:border-gray-800/50"
                  >
                    <td className="py-2 pr-3">{r.seller}</td>
                    <td className="py-2 pr-3 text-right">{r.receipts}</td>
                    <td className="py-2 pr-3 text-right">
                      {formatNumberDisplay(r.qty)}
                    </td>
                    <td className="py-2 pr-3 text-right text-red-500">
                      {formatNumberDisplay(r.bought)}
                    </td>
                    <td className="py-2 pr-3 text-right text-green-600">
                      {formatNumberDisplay(r.sold)}
                    </td>
                    <td className="py-2 pr-3 text-right text-amber-600">
                      {formatNumberDisplay(r.discount)}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-semibold ${
                        r.diff >= 0 ? "text-green-600" : "text-red-500"
                      }`}
                    >
                      {formatNumberDisplay(r.diff)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {r.margin.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
