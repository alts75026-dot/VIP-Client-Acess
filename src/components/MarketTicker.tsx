import React, { useEffect, useState } from 'react';

interface TickerItem {
  sym: string;
  price: number;
  change: string;
  up: boolean;
  format: (val: number) => string;
}

export const MarketTicker: React.FC = () => {
  const [tickers, setTickers] = useState<TickerItem[]>([
    { sym: 'GOLD', price: 2335.50, change: '+0.15%', up: true, format: (v) => v.toFixed(2) },
    { sym: 'BTC/USD', price: 67000.00, change: '+0.00%', up: true, format: (v) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    { sym: 'EUR/USD', price: 1.0842, change: '-0.02%', up: false, format: (v) => v.toFixed(4) },
    { sym: 'S&P 500', price: 5430.00, change: '+0.45%', up: true, format: (v) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    { sym: 'OIL/WTI', price: 80.50, change: '-0.12%', up: false, format: (v) => v.toFixed(2) },
    { sym: 'ETH/USD', price: 3500.00, change: '+0.00%', up: true, format: (v) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    { sym: 'GBP/USD', price: 1.2734, change: '+0.05%', up: true, format: (v) => v.toFixed(4) },
    { sym: 'NASDAQ', price: 19700.00, change: '+0.65%', up: true, format: (v) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
  ]);

  useEffect(() => {
    // 1. Fetch live Forex rates from free open Exchange Rate API on mount
    const fetchForex = async () => {
      try {
        const res = await fetch('https://open.er-api.com/v6/latest/USD');
        const data = await res.json();
        if (data && data.rates) {
          const eurRate = data.rates.EUR ? 1 / data.rates.EUR : 1.0842;
          const gbpRate = data.rates.GBP ? 1 / data.rates.GBP : 1.2734;

          setTickers((prev) =>
            prev.map((t) => {
              if (t.sym === 'EUR/USD') return { ...t, price: eurRate };
              if (t.sym === 'GBP/USD') return { ...t, price: gbpRate };
              return t;
            })
          );
        }
      } catch (err) {
        console.warn('Failed to fetch live forex rates, using fallback:', err);
      }
    };

    fetchForex();

    // 2. Connect to CoinCap WebSocket for 100% live crypto prices (Free, no API key)
    const socket = new WebSocket('wss://ws.coincap.io/prices?assets=bitcoin,ethereum');

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setTickers((prev) =>
          prev.map((t) => {
            if (t.sym === 'BTC/USD' && data.bitcoin) {
              const nextPrice = parseFloat(data.bitcoin);
              const diff = nextPrice - t.price;
              return {
                ...t,
                price: nextPrice,
                change: `${diff >= 0 ? '+' : ''}${((diff / t.price) * 100).toFixed(3)}%`,
                up: diff >= 0,
              };
            }
            if (t.sym === 'ETH/USD' && data.ethereum) {
              const nextPrice = parseFloat(data.ethereum);
              const diff = nextPrice - t.price;
              return {
                ...t,
                price: nextPrice,
                change: `${diff >= 0 ? '+' : ''}${((diff / t.price) * 100).toFixed(3)}%`,
                up: diff >= 0,
              };
            }
            return t;
          })
        );
      } catch (err) {
        console.error('WebSocket error parsing crypto:', err);
      }
    };

    // 3. Tick other non-crypto assets locally to show movement
    const timer = setInterval(() => {
      setTickers((prev) =>
        prev.map((t) => {
          if (t.sym === 'BTC/USD' || t.sym === 'ETH/USD') return t; // Handled by WebSocket

          const delta = (Math.random() - 0.5) * (t.price * 0.0003);
          const newPrice = t.price + delta;
          const isUp = delta >= 0;
          const pct = ((delta / t.price) * 100).toFixed(2);
          return {
            ...t,
            price: newPrice,
            change: `${isUp ? '+' : ''}${pct}%`,
            up: isUp,
          };
        })
      );
    }, 3000);

    return () => {
      socket.close();
      clearInterval(timer);
    };
  }, []);

  const renderItems = () =>
    tickers.map((t, idx) => (
      <div className="tick-item" key={`${t.sym}-${idx}`}>
        <span className="tick-sym">{t.sym}</span>
        <span className="tick-price">{t.format(t.price)}</span>
        <span className={t.up ? 'tick-up' : 'tick-down'}>
          {t.up ? '▲' : '▼'} {t.change}
        </span>
      </div>
    ));

  return (
    <div className="ticker-bar">
      <div className="ticker-inner">
        {renderItems()}
        {renderItems()} {/* duplicate for infinite marquee effect */}
      </div>
    </div>
  );
};
