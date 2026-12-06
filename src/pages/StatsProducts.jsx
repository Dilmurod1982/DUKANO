// src/pages/StatsProducts.jsx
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
} from "recharts";
import { formatNumberDisplay } from "../lib/numberFormat";

export default function StatsProducts() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [itemsSnap, salesSnap] = await Promise.all([
          getDocs(query(collection(db, "batchItems"), limit(500))),
          getDocs(
            query(
              collection(db, "sales"),
              orderBy("createdAt", "desc"),
              limit(500)
            )
          ),
        ]);
        setItems(itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setSales(salesSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const topProducts = useMemo(() => {
    const map = {};
    sales.forEach((s) => {
      (s.items || []).forEach((it) => {
        const key = it.name;
        if (!map[key]) map[key] = { name: key, qty: 0, total: 0 };
        map[key].qty += Number(it.qty) || 0;
        map[key].total += Number(it.total) || 0;
      });
    });
    return Object.values(map)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);
  }, [sales]);

  const lowStock = useMemo(() => {
    return items
      .filter((i) => (Number(i.remainingQty) || 0) <= 0)
      .map((i) => ({
        name: i.name,
        barcode: i.barcode,
        qty: Number(i.remainingQty) || 0,
      }))
      .slice(0, 50);
  }, [items]);

  if (loading) return <p className="text-gray-500 text-sm">...</p>;

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-semibold mb-3">{t("statsTopProducts")}</h3>
        {topProducts.length === 0 ? (
          <p className="text-sm text-gray-500">{t("statsNoData")}</p>
        ) : (
          <div style={{ width: "100%", height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={topProducts} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={120}
                  tick={{ fontSize: 10 }}
                />
                <Tooltip formatter={(v) => formatNumberDisplay(v)} />
                <Bar dataKey="qty" name={t("statsQty")} fill="#8b5cf6" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <h3 className="font-semibold mb-3">
          {t("statsOutOfStock")}{" "}
          <span className="text-xs text-gray-500 font-normal">
            ({lowStock.length})
          </span>
        </h3>
        {lowStock.length === 0 ? (
          <p className="text-sm text-green-600">{t("statsAllInStock")}</p>
        ) : (
          <ul className="divide-y divide-gray-200 dark:divide-gray-800">
            {lowStock.map((i) => (
              <li
                key={i.barcode || i.name}
                className="py-2 flex items-center justify-between text-sm"
              >
                <div>
                  <div className="font-medium">{i.name}</div>
                  <div className="text-xs text-gray-500 font-mono">
                    {i.barcode || "—"}
                  </div>
                </div>
                <span className="text-red-500 font-semibold">
                  {formatNumberDisplay(i.qty)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
