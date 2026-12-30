import React from 'react';

export function Kpis({ items, id }: { items: [string, React.ReactNode][]; id?: string }) {
  return (
    <div className="kpis" id={id}>
      {items.map(([k, v]) => (
        <div className="kpi" key={k}><span>{k}</span><b>{v}</b></div>
      ))}
    </div>
  );
}

export function Empty({ title, text }: { title: string; text: string }) {
  return <div className="empty"><b>{title}</b>{text}</div>;
}

export function CompareBars({ rows }: { rows: { label: string; value: number; max: number; best: boolean; current?: boolean }[] }) {
  return (
    <div>
      {rows.map(r => (
        <div className="cb" key={r.label}>
          <span>{r.label}{r.current ? ' ◂' : ''}</span>
          <div className="tr"><div className="fl" style={{ width: `${r.max ? (r.value / r.max) * 100 : 0}%`, background: r.best ? 'var(--ac)' : 'var(--mu)' }} /></div>
          <span>{typeof r.value === 'number' && !Number.isInteger(r.value) ? r.value.toFixed(2) : r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Msg({ text, bad }: { text: string; bad?: boolean }) {
  if (!text) return <p className="msg" role="status" />;
  return <p className={`msg ${bad ? 'err' : 'ok'}`} role="status">{text}</p>;
}
