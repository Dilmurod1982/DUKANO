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
  BarChart,
  Bar,
  Legend,
} from "recharts";
import { formatNumberDisplay } from "../lib/numberFormat";

export default function Stats() {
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

  const summary = useMemo(() => {
    let total = 0;
    let qty = 0;
    const byDay = {};
    sales.forEach((s) => {
      total += Number(s.totalAmount) || 0;
      qty += Number(s.totalQty) || 0;
      const iso = s.createdAtIso || new Date().toISOString();
      const day = iso.slice(0, 10);
      byDay[day] = (byDay[day] || 0) + (Number(s.totalAmount) || 0);
    });
    const daily = Object.entries(byDay)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, amount]) => ({ date, amount }));
    return { total, qty, count: sales.length, daily };
  }, [sales]);

  if (loading) return <p className="text-gray-500 text-sm">...</p>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <p className="text-xs text-gray-500">{t("statsTotalRevenue")}</p>
          <p className="text-xl font-bold text-green-600">
            {formatNumberDisplay(summary.total)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("statsTotalQty")}</p>
          <p className="text-xl font-bold">
            {formatNumberDisplay(summary.qty)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("statsReceipts")}</p>
          <p className="text-xl font-bold">{summary.count}</p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">{t("statsAvgReceipt")}</p>
          <p className="text-xl font-bold">
            {formatNumberDisplay(
              summary.count ? summary.total / summary.count : 0
            )}
          </p>
        </Card>
      </div>

      <Card>
        <h3 className="font-semibold mb-3">{t("statsRevenueByDay")}</h3>
        {summary.daily.length === 0 ? (
          <p className="text-sm text-gray-500">{t("statsNoData")}</p>
        ) : (
          <div style={{ width: "100%", height: 280 }}>
            <ResponsiveContainer>
              <LineChart data={summary.daily}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatNumberDisplay(v)} />
                <Line
                  type="monotone"
                  dataKey="amount"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
