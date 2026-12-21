import {useMoney} from './branding.tsx';
import type {ReportRow} from '../shared/reports.ts';

export function CollectionsChart({rows}:{rows:ReportRow[]}){
  const money=useMoney();
  const periods=rows.slice(0,7).reverse().map(row=>({
    period:String(row.period),
    amount:Number(row.net_collections_paise),
  }));
  const maximum=Math.max(0,...periods.map(({amount})=>Math.abs(amount)));
  if(!maximum)return null;
  const hasRefundPeriod=periods.some(({amount})=>amount<0);
  return <section className="collections-chart no-print" aria-labelledby="collections-chart-title">
    <h2 id="collections-chart-title">Net collections by period</h2>
    <p>Receipts less refunds{rows.length>periods.length?' · latest 7 periods with activity':''}</p>
    <ul className={hasRefundPeriod?'with-refunds':undefined}>
      {periods.map(({period,amount})=><li key={period}>
        <span>{period}</span>
        <div className="chart-track" aria-hidden="true">
          <div className="chart-bar" data-negative={amount<0||undefined} style={{width:`${Math.abs(amount)/maximum*(hasRefundPeriod?50:100)}%`}}/>
        </div>
        <strong>{money(amount)}</strong>
      </li>)}
    </ul>
  </section>;
}
