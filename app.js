(function () {
  'use strict';

  const Engine = window.ScreenCleanEngine;

  const SAMPLES = {
    finviz: `\uFEFFNo.,Ticker,Company,Sector,Industry,Country,Market Cap,P/E,Price,Change,Volume
1,NVDA,"NVIDIA Corporation",Technology,Semiconductors,USA,3.42T,52.14,139.80,2.45%,"218,450,120"
2,MSFT,"Microsoft Corp.",Technology,Software - Infrastructure,USA,3.18T,34.80,428.15,-0.62%,"18,220,400"
3,AMD,"Advanced Micro Devices, Inc.",Technology,Semiconductors,USA,215.4B,118.2,132.40,1.18%,"41,090,000"
4,NVDA,"NVIDIA Corporation",Technology,Semiconductors,USA,3.42T,52.14,139.80,2.45%,"218,450,120"
5,PLTR,"Palantir Technologies Inc.",Technology,Software - Infrastructure,USA,168.9B,-,74.22,4.10%,"67,810,500"
6,,"Broken Row Missing Ticker",Technology,Software,USA,1.2B,15.0,12.50,0.50%,"100,000"
`,
    messari: `Asset,Symbol,Category,Price USD,24h Change,Reported Marketcap,Real Volume 24h
Bitcoin,BTC,Currency,"$98,420.50",+1.84%,1.94T,42.8B
Ethereum,ETH,Smart Contract Platform,"$3,510.12",-0.75%,422.6B,19.4B
Solana,SOL,Smart Contract Platform,$214.80,+5.12%,102.1B,6.2B
Chainlink,LINK,DeFi,$24.35,N/A,15.3B,980.5M
Arbitrum,ARB,Layer 2,$0.92,-2.10%,3.8B,410.2M
`,
    generic: `Order ID;Customer Name ;Email Address;Order Total;Status
1001; Alice Tremblay ;alice@example.com;49.00;paid
1002; Bob Gagnon ;bob@example.com;19.00;paid
1002; Bob Gagnon ;bob@example.com;19.00;paid
1003; Clara Roy ;N/A;0;refunded
;;;;
1004; David Chen ;david@example.com;129.50;paid
`
  };

  let lastResult = null;
  let loadedFilename = 'cleaned_export';

  const el = {
    dropzone: document.getElementById('dropzone'),
    fileInput: document.getElementById('file-input'),
    fileMeta: document.getElementById('file-meta'),
    rawInput: document.getElementById('raw-input'),
    loadFinviz: document.getElementById('load-finviz'),
    loadMessari: document.getElementById('load-messari'),
    loadGeneric: document.getElementById('load-generic'),
    presetBadge: document.getElementById('preset-badge'),
    statusBadge: document.getElementById('status-badge'),
    optMode: document.getElementById('opt-mode'),
    optSource: document.getElementById('opt-source'),
    optSnapshot: document.getElementById('opt-snapshot'),
    optCurrency: document.getElementById('opt-currency'),
    optDedupe: document.getElementById('opt-dedupe'),
    optDelimiter: document.getElementById('opt-delimiter'),
    optFilterCol: document.getElementById('opt-filter-col'),
    optFilterOp: document.getElementById('opt-filter-op'),
    optFilterVal: document.getElementById('opt-filter-val'),
    optExpandSuffixes: document.getElementById('opt-expand-suffixes'),
    optKeepExtras: document.getElementById('opt-keep-extras'),
    optQuarantine: document.getElementById('opt-quarantine'),
    optDropEmpty: document.getElementById('opt-drop-empty'),
    runClean: document.getElementById('run-clean'),
    downloadCsv: document.getElementById('download-csv'),
    downloadReport: document.getElementById('download-report'),
    copyCsv: document.getElementById('copy-csv'),
    mIn: document.getElementById('m-in'),
    mOut: document.getElementById('m-out'),
    mDf: document.getElementById('m-df'),
    mQ: document.getElementById('m-q'),
    mW: document.getElementById('m-w'),
    mE: document.getElementById('m-e'),
    issuesBox: document.getElementById('issues-box'),
    statsStrip: document.getElementById('stats-strip'),
    table: document.getElementById('preview-table')
  };

  function updateColumnSelectors(headers) {
    const prevDedupe = el.optDedupe.value;
    const prevFilter = el.optFilterCol.value;

    el.optDedupe.innerHTML = '<option value="">Off (Keep all rows)</option><option value="__full_row__">Exact full row</option>';
    el.optFilterCol.innerHTML = '<option value="">No filter</option>';

    headers.forEach((h) => {
      const o1 = document.createElement('option');
      o1.value = h;
      o1.textContent = h;
      el.optDedupe.appendChild(o1);

      const o2 = document.createElement('option');
      o2.value = h;
      o2.textContent = h;
      el.optFilterCol.appendChild(o2);
    });

    if (headers.includes(prevDedupe) || prevDedupe === '__full_row__' || prevDedupe === '') {
      el.optDedupe.value = prevDedupe;
    }
    if (headers.includes(prevFilter) || prevFilter === '') {
      el.optFilterCol.value = prevFilter;
    }
  }

  function run() {
    const raw = el.rawInput.value;
    const result = Engine.processCsv(raw, {
      mode: el.optMode.value,
      sourceLabel: el.optSource.value,
      snapshotAt: el.optSnapshot.value,
      currencyDefault: el.optCurrency.value,
      delimiter: el.optDelimiter.value,
      expandSuffixes: el.optExpandSuffixes.checked,
      keepExtras: el.optKeepExtras.checked,
      quarantineInvalid: el.optQuarantine.checked,
      dropEmptyRows: el.optDropEmpty.checked,
      dedupeBy: el.optDedupe.value,
      filterColumn: el.optFilterCol.value,
      filterOperator: el.optFilterOp.value,
      filterValue: el.optFilterVal.value
    });

    lastResult = result;
    const r = result.report;

    el.presetBadge.textContent = `PRESET: ${r.detectedPreset.toUpperCase()} · DELIM: ${r.delimiter === '\t' ? 'TAB' : `"${r.delimiter}"`}`;

    el.statusBadge.className = 'badge';
    if (r.status === 'ok') {
      el.statusBadge.textContent = 'CLEAN · VERIFIED';
      el.statusBadge.classList.add('badge-ok');
    } else if (r.status === 'ok_with_warnings' || r.status === 'partial_quarantined') {
      el.statusBadge.textContent = r.status === 'partial_quarantined' ? 'CLEAN WITH QUARANTINE' : 'CLEAN WITH WARNINGS';
      el.statusBadge.classList.add('badge-warn');
    } else {
      el.statusBadge.textContent = 'BLOCKED · ERRORS';
      el.statusBadge.classList.add('badge-err');
    }

    el.mIn.textContent = String(r.inputDataRows);
    el.mOut.textContent = String(r.outputRows);
    el.mDf.textContent = `${r.dedupedRows} / ${r.filteredOutRows}`;
    el.mQ.textContent = String(r.quarantinedRows);
    el.mW.textContent = String(r.warnings.length);
    el.mE.textContent = String(r.errors.length);

    if (result.headers.length > 0) {
      updateColumnSelectors(result.headers);
    }

    renderIssues(r);
    renderStats(result);
    renderTable(result.headers, result.rows);

    const hasCsv = Boolean(result.csv && result.rows.length > 0);
    el.downloadCsv.disabled = !hasCsv;
    el.copyCsv.disabled = !hasCsv;
    el.downloadReport.disabled = false;
  }

  function renderIssues(report) {
    const lines = [];
    for (const e of report.errors) {
      lines.push(`<div class="issue-err">[ERROR row ${e.row}${e.column ? ' · ' + escapeHtml(e.column) : ''}] ${escapeHtml(e.message)}</div>`);
    }
    for (const w of report.warnings) {
      lines.push(`<div class="issue-warn">[WARN row ${w.row}${w.column ? ' · ' + escapeHtml(w.column) : ''}] ${escapeHtml(w.message)}</div>`);
    }
    if (lines.length === 0) {
      el.issuesBox.classList.add('hidden');
      el.issuesBox.innerHTML = '';
    } else {
      el.issuesBox.classList.remove('hidden');
      el.issuesBox.innerHTML = lines.join('');
    }
  }

  function renderStats(result) {
    const numericCandidates = ['price', 'change_pct', 'volume', 'market_cap', 'order_total'];
    const chips = [];
    for (const col of result.headers) {
      if (numericCandidates.includes(col)) {
        const s = Engine.summarizeNumericColumn(result.rows, col);
        if (s) {
          chips.push(
            `<span class="stat-chip">${escapeHtml(col)}: n=${s.count} · min=${formatNum(s.min)} · med=${formatNum(s.median)} · max=${formatNum(s.max)}</span>`
          );
        }
      }
    }
    if (chips.length === 0) {
      el.statsStrip.classList.add('hidden');
      el.statsStrip.innerHTML = '';
    } else {
      el.statsStrip.classList.remove('hidden');
      el.statsStrip.innerHTML = chips.join('');
    }
  }

  function renderTable(headers, rows) {
    const thead = el.table.querySelector('thead');
    const tbody = el.table.querySelector('tbody');

    if (!headers || headers.length === 0) {
      thead.innerHTML = '';
      tbody.innerHTML = '<tr><td class="empty-cell">No output produced. Inspect validation errors above.</td></tr>';
      return;
    }

    thead.innerHTML = '<tr>' + headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('') + '</tr>';

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td class="empty-cell" colspan="${headers.length}">0 rows after cleaning/filtering.</td></tr>`;
      return;
    }

    const preview = rows.slice(0, 200);
    tbody.innerHTML = preview.map((row) =>
      '<tr>' + headers.map((h) => `<td>${escapeHtml(row[h] == null ? '' : row[h])}</td>`).join('') + '</tr>'
    ).join('');

    if (rows.length > 200) {
      tbody.innerHTML += `<tr><td class="empty-cell" colspan="${headers.length}">Showing first 200 of ${rows.length} clean rows. Download CSV for full dataset.</td></tr>`;
    }
  }

  function formatNum(n) {
    if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(2) + 'K';
    return Number.isInteger(n) ? String(n) : n.toFixed(2);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function loadFile(file) {
    if (!file) return;
    loadedFilename = file.name.replace(/\.[^.]+$/, '') || 'cleaned_export';
    el.fileMeta.textContent = `Loaded: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    const reader = new FileReader();
    reader.onload = () => {
      el.rawInput.value = String(reader.result || '');
      run();
    };
    reader.readAsText(file);
  }

  el.dropzone.addEventListener('click', () => el.fileInput.click());
  el.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      el.fileInput.click();
    }
  });
  el.fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) loadFile(e.target.files[0]);
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropzone.classList.remove('dragover');
    });
  });
  el.dropzone.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
      loadFile(e.dataTransfer.files[0]);
    }
  });

  el.loadFinviz.addEventListener('click', () => {
    loadedFilename = 'finviz_sample';
    el.optMode.value = 'screener';
    el.optSource.value = 'finviz';
    el.optCurrency.value = 'USD';
    el.optDedupe.value = 'symbol';
    el.rawInput.value = SAMPLES.finviz;
    el.fileMeta.textContent = 'Loaded synthetic Finviz sample (includes UTF-8 BOM, duplicate NVDA, K/M/B/T caps, and 1 malformed row).';
    run();
  });

  el.loadMessari.addEventListener('click', () => {
    loadedFilename = 'messari_sample';
    el.optMode.value = 'screener';
    el.optSource.value = 'messari';
    el.optCurrency.value = 'USD';
    el.optDedupe.value = '';
    el.rawInput.value = SAMPLES.messari;
    el.fileMeta.textContent = 'Loaded synthetic Messari crypto screener sample.';
    run();
  });

  el.loadGeneric.addEventListener('click', () => {
    loadedFilename = 'messy_orders_sample';
    el.optMode.value = 'generic';
    el.optSource.value = '';
    el.optDedupe.value = '__full_row__';
    el.rawInput.value = SAMPLES.generic;
    el.fileMeta.textContent = 'Loaded semicolon-delimited messy CSV sample (includes blank row, whitespace, and duplicate row).';
    run();
  });

  el.runClean.addEventListener('click', run);

  el.downloadCsv.addEventListener('click', () => {
    if (!lastResult || !lastResult.csv) return;
    downloadFile(`${loadedFilename}_clean.csv`, lastResult.csv, 'text/csv;charset=utf-8');
  });

  el.downloadReport.addEventListener('click', () => {
    if (!lastResult) return;
    downloadFile(
      `${loadedFilename}_validation_report.json`,
      JSON.stringify({ report: lastResult.report, quarantined: lastResult.quarantined }, null, 2),
      'application/json;charset=utf-8'
    );
  });

  el.copyCsv.addEventListener('click', async () => {
    if (!lastResult || !lastResult.csv) return;
    try {
      await navigator.clipboard.writeText(lastResult.csv);
      const old = el.copyCsv.textContent;
      el.copyCsv.textContent = 'Copied!';
      setTimeout(() => { el.copyCsv.textContent = old; }, 1200);
    } catch (_) {
      el.copyCsv.textContent = 'Copy Failed';
    }
  });

  // Auto-load Finviz sample on first open so users see live value immediately
  el.loadFinviz.click();
})();
