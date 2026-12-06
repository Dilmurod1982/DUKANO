// src/pages/StatsSales.jsx
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Card from "../components/Card";
import { db } from "../firebase/config";
import { collection, getDocs, query, orderBy, limit } from "firebase/firestore";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { formatNumberDisplay } from "../lib/numberFormat";

export default function StatsSales() {
  const { t } = useTranslation();
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const q = query(
          collection(db, "sales"),
          orderBy("createdAt", "desc"),
          limit(500)
        );
        const snap = await getDocs(q);
        setSales(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const bySeller = useMemo(() => {
    const map = {};
    sales.forEach((s) => {
      const key = s.sellerEmail || "unknown";
      if (!map[key]) map[key] = { seller: key, total: 0, qty: 0, count: 0 };
      map[key].total += Number(s.totalAmount) || 0;
      map[key].qty += Number(s.totalQty) || 0;
      map[key].count += 1;
    });
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [sales]);

  if (loading) return <p className="text-gray-500 text-sm">...</p>;

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-semibold mb-3">{t("statsSalesBySeller")}</h3>
        {bySeller.length === 0 ? (
          <p className="text-sm text-gray-500">{t("statsNoData")}</p>
        ) : (
          <div style={{ width: "100%", height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={bySeller}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="seller" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatNumberDisplay(v)} />
                <Legend />
                <Bar dataKey="total" name={t("statsRevenue")} fill="#10b981" />
                <Bar dataKey="qty" name={t("statsQty")} fill="#3b82f6" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <h3 className="font-semibold mb-3">{t("statsSellerTable")}</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left border-b border-gray-200 dark:border-gray-800">
              <th className="py-2 pr-3">{t("seller")}</th>
              <th className="py-2 pr-3 text-right">{t("statsReceipts")}</th>
              <th className="py-2 pr-3 text-right">{t("statsQty")}</th>
              <th className="py-2 pr-3 text-right">{t("statsRevenue")}</th>
            </tr>
          </thead>
          <tbody>
            {bySeller.map((r) => (
              <tr
                key={r.seller}
                className="border-b border-gray-100 dark:border-gray-800/50"
              >
                <td className="py-2 pr-3">{r.seller}</td>
                <td className="py-2 pr-3 text-right">{r.count}</td>
                <td className="py-2 pr-3 text-right">
                  {formatNumberDisplay(r.qty)}
                </td>
                <td className="py-2 pr-3 text-right">
                  {formatNumberDisplay(r.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
