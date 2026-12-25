'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('./engine.js');

test('parses UTF-8 BOM, quoted commas, and escaped quotes', () => {
  const csv = '\uFEFFTicker,Company,Price,Volume\nNVDA,"NVIDIA, ""AI"" Corp",139.80,"218,450,120"\n';
  const res = Engine.processCsv(csv, { mode: 'screener', sourceLabel: 'finviz' });
  assert.equal(res.report.status, 'ok');
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].symbol, 'NVDA');
  assert.equal(res.rows[0].name, 'NVIDIA, "AI" Corp');
  assert.equal(res.rows[0].price, '139.80');
  assert.equal(res.rows[0].volume, '218450120');
  assert.equal(res.rows[0].source_row, '2');
});

test('auto-detects Finviz preset, expands K/M/B/T suffixes, preserves extras, dedupes, and quarantines bad row', () => {
  const csv = [
    'No.,Ticker,Company,Sector,Market Cap,P/E,Price,Change,Volume',
    '1,NVDA,"NVIDIA Corporation",Technology,3.42T,52.14,139.80,2.45%,"218,450,120"',
    '2,NVDA,"NVIDIA Corporation",Technology,3.42T,52.14,139.80,2.45%,"218,450,120"',
    '3,PLTR,"Palantir",Technology,168.9B,-,74.22,4.10%,"67,810,500"',
    '4,,"Missing Symbol",Technology,1.2B,15,12.50,0.5%,100000'
  ].join('\n');

  const res = Engine.processCsv(csv, {
    mode: 'screener',
    expandSuffixes: true,
    keepExtras: true,
    quarantineInvalid: true,
    dedupeBy: 'symbol'
  });

  assert.equal(res.report.detectedPreset, 'finviz');
  assert.equal(res.report.status, 'partial_quarantined');
  assert.equal(res.report.quarantinedRows, 1);
  assert.equal(res.report.dedupedRows, 1);
  assert.equal(res.rows.length, 2);
  assert.equal(res.rows[0].market_cap, '3420000000000');
  assert.equal(res.rows[1].extra_p_e, '');
  assert.equal(res.rows[1].extra_no, '3');
});

test('auto-detects Messari preset and extracts explicit USD currency from Price USD header', () => {
  const csv = [
    'Asset,Symbol,Category,Price USD,24h Change,Reported Marketcap,Real Volume 24h',
    'Bitcoin,btc,Currency,$98,420.50,+1.84%,1.94T,42.8B',
    'Chainlink,LINK,DeFi,$24.35,N/A,15.3B,980.5M'
  ].join('\n');

  // Note: unquoted $98,420.50 has a comma inside -> malformed row test vs quoted version
  const badRes = Engine.processCsv(csv, { mode: 'screener', quarantineInvalid: false });
  assert.equal(badRes.report.status, 'error');
  assert.ok(badRes.report.errors.some((e) => e.row === 2));

  const validCsv = [
    'Asset,Symbol,Category,Price USD,24h Change,Reported Marketcap,Real Volume 24h',
    'Bitcoin,btc,Currency,"$98,420.50",+1.84%,1.94T,42.8B',
    'Chainlink,LINK,DeFi,$24.35,N/A,15.3B,980.5M'
  ].join('\n');

  const okRes = Engine.processCsv(validCsv, { mode: 'screener', expandSuffixes: true });
  assert.equal(okRes.report.detectedPreset, 'messari');
  assert.equal(okRes.report.status, 'ok');
  assert.equal(okRes.rows[0].symbol, 'BTC');
  assert.equal(okRes.rows[0].price, '98420.50');
  assert.equal(okRes.rows[0].currency, 'USD');
  assert.equal(okRes.rows[0].change_pct, '1.84');
  assert.equal(okRes.rows[1].volume, '980500000');
  assert.equal(okRes.rows[1].change_pct, '');
});

test('halts on ambiguous canonical alias collision', () => {
  const csv = 'Ticker,Symbol,Price\nNVDA,NVDA,139.80\n';
  const res = Engine.processCsv(csv, { mode: 'screener' });
  assert.equal(res.report.status, 'error');
  assert.ok(res.report.errors[0].message.includes('Ambiguous alias collision'));
  assert.equal(res.csv, '');
});

test('generic mode handles semicolon delimiter, blank rows, dedupe, and numeric filter', () => {
  const csv = [
    'Order ID;Customer Name ;Order Total;Status',
    '1001; Alice ;49.00;paid',
    '1002; Bob ;19.00;paid',
    '1002; Bob ;19.00;paid',
    ';;;',
    '1003; Clara ;129.50;paid'
  ].join('\n');

  const res = Engine.processCsv(csv, {
    mode: 'generic',
    dropEmptyRows: true,
    dedupeBy: '__full_row__',
    filterColumn: 'order_total',
    filterOperator: 'gte',
    filterValue: '40'
  });

  assert.equal(res.report.delimiter, ';');
  assert.equal(res.report.droppedEmptyRows, 1);
  assert.equal(res.report.dedupedRows, 1);
  assert.equal(res.report.filteredOutRows, 1);
  assert.equal(res.rows.length, 2);
  assert.deepEqual(res.headers, ['order_id', 'customer_name', 'order_total', 'status']);
  assert.equal(res.rows[0].customer_name, 'Alice');
  assert.equal(res.rows[1].order_total, '129.50');
});

test('round-trips serialized CSV cleanly', () => {
  const csv = 'Ticker,Company,Price\nAMD,"Advanced Micro Devices, Inc.",132.40\n';
  const res = Engine.processCsv(csv, { mode: 'screener', sourceLabel: 'finviz' });
  const reparsed = Engine.parseCsv(res.csv, ',');
  assert.equal(reparsed.ok, true);
  assert.equal(reparsed.rows.length, 2);
  assert.equal(reparsed.rows[1].cells[4], 'Advanced Micro Devices, Inc.');
});
