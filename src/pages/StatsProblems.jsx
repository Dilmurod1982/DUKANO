// src/pages/StatsProblems.jsx
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Card from "../components/Card";
import { db } from "../firebase/config";
import { collection, getDocs, query, orderBy, limit } from "firebase/firestore";
import { formatNumberDisplay } from "../lib/numberFormat";

export default function StatsProblems() {
  const { t } = useTranslation();
  const [sales, setSales] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [salesSnap, itemsSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "sales"),
              orderBy("createdAt", "desc"),
              limit(500)
            )
          ),
          getDocs(query(collection(db, "batchItems"), limit(500))),
        ]);
        setSales(salesSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setItems(itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const insights = useMemo(() => {
    const list = [];

    // 1. Нет продаж за последние 7 дней
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recent = sales.filter((s) => {
      const ts = s.createdAtIso ? new Date(s.createdAtIso).getTime() : 0;
      return ts >= weekAgo;
    });
    if (sales.length > 0 && recent.length === 0) {
      list.push({
        level: "error",
        title: t("insightNoSalesWeek"),
        text: t("insightNoSalesWeekText"),
      });
    }

    // 2. Товары с нулевым остатком
    const outOfStock = items.filter((i) => (Number(i.remainingQty) || 0) <= 0);
    if (outOfStock.length > 0) {
      list.push({
        level: "warning",
        title: t("insightOutOfStock"),
        text: t("insightOutOfStockText", { count: outOfStock.length }),
      });
    }

    // 3. Продавец с максимальной выручкой
    const bySeller = {};
    sales.forEach((s) => {
      const k = s.sellerEmail || "unknown";
      bySeller[k] = (bySeller[k] || 0) + (Number(s.totalAmount) || 0);
    });
    const best = Object.entries(bySeller).sort((a, b) => b[1] - a[1])[0];
    if (best && sales.length > 0) {
      list.push({
        level: "info",
        title: t("insightBestSeller"),
        text: t("insightBestSellerText", {
          seller: best[0],
          total: formatNumberDisplay(best[1]),
        }),
      });
    }

    // 4. Падение продаж (сравнение последних 7 дней с предыдущими 7)
    const prevWeek = sales.filter((s) => {
      const ts = s.createdAtIso ? new Date(s.createdAtIso).getTime() : 0;
      return ts >= weekAgo - 7 * 24 * 60 * 60 * 1000 && ts < weekAgo;
    });
    const recentSum = recent.reduce(
      (s, x) => s + (Number(x.totalAmount) || 0),
      0
    );
    const prevSum = prevWeek.reduce(
      (s, x) => s + (Number(x.totalAmount) || 0),
      0
    );
    if (prevSum > 0 && recentSum < prevSum * 0.8) {
      list.push({
        level: "warning",
        title: t("insightSalesDrop"),
        text: t("insightSalesDropText", {
          prev: formatNumberDisplay(prevSum),
          recent: formatNumberDisplay(recentSum),
        }),
      });
    }

    return list;
  }, [sales, items, t]);

  if (loading) return <p className="text-gray-500 text-sm">...</p>;

  const color = {
    error:
      "border-red-300 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300",
    warning:
      "border-amber-300 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300",
    info: "border-blue-300 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300",
  };

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="font-semibold mb-1">{t("statsInsights")}</h3>
        <p className="text-xs text-gray-500 mb-3">{t("statsInsightsHint")}</p>

        {insights.length === 0 ? (
          <p className="text-sm text-green-600">{t("statsNoProblems")}</p>
        ) : (
          <ul className="space-y-2">
            {insights.map((ins, idx) => (
              <li
                key={idx}
                className={`border rounded-lg p-3 text-sm ${
                  color[ins.level] || color.info
                }`}
              >
                <div className="font-semibold mb-1">{ins.title}</div>
                <div>{ins.text}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
