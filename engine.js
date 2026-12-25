(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScreenCleanEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CANONICAL_COLUMNS = [
    'source',
    'snapshot_at',
    'asset_type',
    'symbol',
    'name',
    'price',
    'currency',
    'change_pct',
    'volume',
    'market_cap',
    'source_row'
  ];

  const NULL_MARKERS = new Set([
    '',
    '-',
    '--',
    'n/a',
    'na',
    'null',
    'none',
    'nan',
    '#n/a',
    '#na',
    'undefined'
  ]);

  const ALIAS_TABLE = {
    symbol: [
      'symbol', 'ticker', 'asset symbol', 'coin', 'token', 'stock', 'code', 'pair'
    ],
    name: [
      'name', 'company', 'asset name', 'asset', 'project', 'company name', 'security', 'title'
    ],
    price: [
      'price', 'last', 'last price', 'close', 'price usd', 'current price', 'spot price', 'usd price'
    ],
    currency: [
      'currency', 'ccy', 'quote currency', 'base currency'
    ],
    change_pct: [
      'change', 'change pct', 'change percent', 'change %', '24h change', 'change 24h',
      '24h %', '1d change', 'perf day', 'return 24h', 'pct change', 'percent change'
    ],
    volume: [
      'volume', 'vol', '24h volume', 'volume 24h', 'real volume 24h', 'reported volume 24h',
      'trading volume', 'avg volume', 'volume usd'
    ],
    market_cap: [
      'market cap', 'marketcap', 'mkt cap', 'mcap', 'circulating marketcap',
      'reported marketcap', 'current marketcap', 'market capitalization', 'cap'
    ],
    asset_type: [
      'asset type', 'type', 'category', 'sector', 'instrument', 'class'
    ]
  };

  function stripBom(text) {
    if (typeof text !== 'string') return '';
    return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  }

  function normalizeHeaderKey(header) {
    return String(header || '')
      .trim()
      .toLowerCase()
      .replace(/[()[\]]/g, ' ')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function toSnakeCase(header) {
    const cleaned = String(header || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return cleaned || 'col';
  }

  function detectDelimiter(rawText) {
    const text = stripBom(rawText);
    const sampleLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 10);
    if (sampleLines.length === 0) return { delimiter: ',', ambiguous: false, candidates: [] };

    const candidates = [',', ';', '\t', '|'];
    const scored = candidates.map((delim) => {
      const counts = sampleLines.map((line) => countUnquotedDelimiter(line, delim));
      const first = counts[0];
      if (first === 0) return { delim, score: 0, consistent: false, first };
      const consistent = counts.every((c) => c === first);
      const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
      const score = (consistent ? 100 : 10) + avg;
      return { delim, score, consistent, first };
    }).filter((c) => c.score > 0).sort((a, b) => b.score - a.score);

    if (scored.length === 0) {
      return { delimiter: ',', ambiguous: false, candidates: [] };
    }
    const ambiguous = scored.length > 1 && scored[0].consistent && scored[1].consistent && Math.abs(scored[0].first - scored[1].first) === 0;
    return {
      delimiter: scored[0].delim,
      ambiguous,
      candidates: scored.map((s) => s.delim)
    };
  }

  function countUnquotedDelimiter(line, delim) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        count++;
      }
    }
    return count;
  }

  function parseCsv(rawText, forcedDelimiter) {
    const cleanText = stripBom(rawText);
    const detection = forcedDelimiter ? { delimiter: forcedDelimiter, ambiguous: false, candidates: [forcedDelimiter] } : detectDelimiter(cleanText);
    const delim = detection.delimiter;

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    let rowStartLine = 1;
    let lineNum = 1;

    for (let i = 0; i < cleanText.length; i++) {
      const ch = cleanText[i];
      if (inQuotes) {
        if (ch === '"') {
          if (cleanText[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          if (ch === '\n') lineNum++;
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(field);
          field = '';
        } else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && cleanText[i + 1] === '\n') {
            i++;
          }
          row.push(field);
          rows.push({ cells: row, sourceRow: rowStartLine });
          row = [];
          field = '';
          lineNum++;
          rowStartLine = lineNum;
        } else {
          field += ch;
        }
      }
    }

    if (inQuotes) {
      return {
        ok: false,
        error: 'Unclosed quote detected while parsing CSV.',
        delimiter: delim,
        rows: []
      };
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push({ cells: row, sourceRow: rowStartLine });
    }

    // Drop trailing completely empty line caused by final newline
    while (rows.length > 0 && rows[rows.length - 1].cells.every((c) => c.trim() === '')) {
      rows.pop();
    }

    return {
      ok: true,
      delimiter: delim,
      ambiguousDelimiter: detection.ambiguous,
      delimiterCandidates: detection.candidates,
      rows
    };
  }

  function isNullMarker(value) {
    return NULL_MARKERS.has(String(value == null ? '' : value).trim().toLowerCase());
  }

  function parseCompactNumber(rawValue, options) {
    const opts = options || {};
    const trimmed = String(rawValue == null ? '' : rawValue).trim();
    if (isNullMarker(trimmed)) {
      return { value: '', valid: true, warning: null };
    }

    let s = trimmed;
    let isPercent = false;
    if (s.endsWith('%')) {
      isPercent = true;
      s = s.slice(0, -1).trim();
    }

    // Strip leading currency symbols ($, €, £, ¥, CA$, US$) only when explicitly enabled
    let currencyFound = '';
    const currencyMatch = s.match(/^(CA\$|US\$|\$|€|£|¥)\s*/i);
    if (currencyMatch) {
      currencyFound = currencyMatch[1].toUpperCase();
      s = s.slice(currencyMatch[0].length).trim();
    }

    // Detect suffix (K, M, B, T)
    let multiplier = 1;
    const suffixMatch = s.match(/^([+-]?\d[\d,]*(?:\.\d+)?)\s*([KMBT])$/i);
    if (suffixMatch) {
      if (opts.expandSuffixes) {
        const suffix = suffixMatch[2].toUpperCase();
        if (suffix === 'K') multiplier = 1e3;
        else if (suffix === 'M') multiplier = 1e6;
        else if (suffix === 'B') multiplier = 1e9;
        else if (suffix === 'T') multiplier = 1e12;
        s = suffixMatch[1];
      } else {
        return {
          value: trimmed,
          valid: true,
          currencyFound,
          warning: `Preserved suffixed number "${trimmed}" (enable Expand K/M/B/T Suffixes to convert).`
        };
      }
    }

    // Unambiguous thousands separator stripping: 1,234 or 1,234.56
    if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) {
      s = s.replace(/,/g, '');
    }

    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) {
      return {
        value: trimmed,
        valid: false,
        currencyFound,
        warning: `Invalid numeric value "${trimmed}" preserved as-is.`
      };
    }

    const num = Number(s) * multiplier;
    if (!Number.isFinite(num)) {
      return {
        value: trimmed,
        valid: false,
        currencyFound,
        warning: `Non-finite numeric value "${trimmed}".`
      };
    }

    // Preserve clean string representation without scientific notation when reasonable
    const out = multiplier === 1 ? s.replace(/^\+/, '') : (Number.isInteger(num) ? String(num) : String(Number(num.toFixed(6))));
    return {
      value: out,
      numeric: num,
      valid: true,
      isPercent,
      currencyFound,
      warning: null
    };
  }

  function detectPreset(headers) {
    const normalized = headers.map(normalizeHeaderKey);
    const set = new Set(normalized);
    if (set.has('ticker') && (set.has('company') || set.has('p/e') || set.has('market cap')) && (set.has('sector') || set.has('industry') || set.has('change'))) {
      return 'finviz';
    }
    if ((set.has('symbol') || set.has('asset')) && (set.has('reported marketcap') || set.has('real volume 24h') || set.has('circulating marketcap') || set.has('24h change') || set.has('price usd'))) {
      return 'messari';
    }
    return 'generic';
  }

  function mapCanonicalHeaders(rawHeaders) {
    const canonicalByIndex = {};
    const mappedToCanonical = {};
    const collisions = [];
    const unknownHeaders = [];

    const lookup = {};
    for (const [canon, aliases] of Object.entries(ALIAS_TABLE)) {
      for (const alias of aliases) {
        lookup[normalizeHeaderKey(alias)] = canon;
      }
    }

    rawHeaders.forEach((rawHeader, idx) => {
      const norm = normalizeHeaderKey(rawHeader);
      const canon = lookup[norm];
      if (canon) {
        if (mappedToCanonical[canon] !== undefined) {
          collisions.push({
            canonical: canon,
            firstHeader: rawHeaders[mappedToCanonical[canon]],
            secondHeader: rawHeader
          });
        } else {
          mappedToCanonical[canon] = idx;
          canonicalByIndex[idx] = canon;
        }
      } else {
        unknownHeaders.push({ index: idx, header: rawHeader, snake: toSnakeCase(rawHeader) });
      }
    });

    return {
      canonicalByIndex,
      mappedToCanonical,
      collisions,
      unknownHeaders
    };
  }

  function compareValue(cellValue, operator, targetValue) {
    const raw = String(cellValue == null ? '' : cellValue).trim();
    const target = String(targetValue == null ? '' : targetValue).trim();
    if (!operator || operator === 'none' || target === '') return true;

    const aNum = Number(raw);
    const bNum = Number(target);
    const bothNumeric = raw !== '' && target !== '' && Number.isFinite(aNum) && Number.isFinite(bNum);

    switch (operator) {
      case 'eq':
        return bothNumeric ? aNum === bNum : raw.toLowerCase() === target.toLowerCase();
      case 'neq':
        return bothNumeric ? aNum !== bNum : raw.toLowerCase() !== target.toLowerCase();
      case 'contains':
        return raw.toLowerCase().includes(target.toLowerCase());
      case 'gt':
        return bothNumeric && aNum > bNum;
      case 'gte':
        return bothNumeric && aNum >= bNum;
      case 'lt':
        return bothNumeric && aNum < bNum;
      case 'lte':
        return bothNumeric && aNum <= bNum;
      default:
        return true;
    }
  }

  function escapeCsvCell(value, delimiter) {
    const d = delimiter || ',';
    const str = String(value == null ? '' : value);
    if (str.includes('"') || str.includes(d) || str.includes('\n') || str.includes('\r')) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function serializeCsv(headers, rows, delimiter) {
    const d = delimiter || ',';
    const lines = [headers.map((h) => escapeCsvCell(h, d)).join(d)];
    for (const row of rows) {
      lines.push(headers.map((h) => escapeCsvCell(row[h], d)).join(d));
    }
    return lines.join('\n') + '\n';
  }

  function processCsv(rawText, userOptions) {
    const opts = Object.assign({
      mode: 'screener', // 'screener' | 'generic'
      sourceLabel: '',
      snapshotAt: '',
      assetTypeDefault: '',
      currencyDefault: '',
      delimiter: '',
      expandSuffixes: true,
      keepExtras: true,
      dropEmptyRows: true,
      trimWhitespace: true,
      normalizeHeaders: true,
      dedupeBy: '', // column name or '__full_row__'
      filterColumn: '',
      filterOperator: 'none',
      filterValue: '',
      quarantineInvalid: false
    }, userOptions || {});

    const report = {
      status: 'ok',
      mode: opts.mode,
      detectedPreset: 'generic',
      delimiter: ',',
      inputDataRows: 0,
      outputRows: 0,
      droppedEmptyRows: 0,
      dedupedRows: 0,
      filteredOutRows: 0,
      quarantinedRows: 0,
      detectedHeaders: [],
      outputHeaders: [],
      mappedColumns: {},
      unrecognizedColumns: [],
      duplicateSymbols: [],
      warnings: [],
      errors: []
    };

    if (!rawText || !String(rawText).trim()) {
      report.status = 'error';
      report.errors.push({ row: 0, column: '', message: 'Input CSV is empty.' });
      return { headers: [], rows: [], quarantined: [], csv: '', report };
    }

    const parsed = parseCsv(rawText, opts.delimiter || undefined);
    if (!parsed.ok) {
      report.status = 'error';
      report.errors.push({ row: 0, column: '', message: parsed.error });
      return { headers: [], rows: [], quarantined: [], csv: '', report };
    }

    report.delimiter = parsed.delimiter;
    if (parsed.ambiguousDelimiter) {
      report.warnings.push({
        row: 1,
        column: '',
        message: `Ambiguous delimiter candidates detected (${parsed.delimiterCandidates.join(' ')}). Selected "${parsed.delimiter}".`
      });
    }

    if (parsed.rows.length === 0) {
      report.status = 'error';
      report.errors.push({ row: 0, column: '', message: 'No header row found.' });
      return { headers: [], rows: [], quarantined: [], csv: '', report };
    }

    const rawHeaders = parsed.rows[0].cells.map((h) => String(h || '').trim());
    report.detectedHeaders = rawHeaders;
    report.detectedPreset = detectPreset(rawHeaders);

    const dataRows = parsed.rows.slice(1);
    report.inputDataRows = dataRows.length;

    if (dataRows.length === 0) {
      report.warnings.push({ row: 1, column: '', message: 'Header parsed cleanly, but file contains 0 data rows.' });
    }

    const sourceLabel = opts.sourceLabel.trim() || (report.detectedPreset !== 'generic' ? report.detectedPreset : '');
    if (opts.mode === 'screener' && !sourceLabel) {
      report.warnings.push({ row: 1, column: 'source', message: 'Source label not provided; leaving source blank.' });
    }

    if (opts.mode === 'screener') {
      const mapping = mapCanonicalHeaders(rawHeaders);
      report.mappedColumns = Object.fromEntries(
        Object.entries(mapping.mappedToCanonical).map(([canon, idx]) => [canon, rawHeaders[idx]])
      );
      report.unrecognizedColumns = mapping.unknownHeaders.map((u) => u.header);

      if (mapping.collisions.length > 0) {
        report.status = 'error';
        for (const c of mapping.collisions) {
          report.errors.push({
            row: 1,
            column: c.canonical,
            message: `Ambiguous alias collision for "${c.canonical}": both "${c.firstHeader}" and "${c.secondHeader}" match.`
          });
        }
        return { headers: [], rows: [], quarantined: [], csv: '', report };
      }

      if (mapping.mappedToCanonical.symbol === undefined) {
        report.status = 'error';
        report.errors.push({
          row: 1,
          column: 'symbol',
          message: 'Required column "symbol" (or alias like Ticker) was not found. Switch to Generic CSV mode for non-financial tables.'
        });
        return { headers: [], rows: [], quarantined: [], csv: '', report };
      }

      const extraCols = opts.keepExtras ? mapping.unknownHeaders.map((u) => ({
        index: u.index,
        outName: 'extra_' + u.snake,
        rawHeader: u.header
      })) : [];

      const outputHeaders = CANONICAL_COLUMNS.concat(extraCols.map((e) => e.outName));
      report.outputHeaders = outputHeaders;

      const accepted = [];
      const quarantined = [];
      const symbolCounts = {};

      for (const entry of dataRows) {
        const cells = entry.cells;
        const rowNum = entry.sourceRow;
        const isEmpty = cells.every((c) => String(c || '').trim() === '');
        if (isEmpty) {
          if (opts.dropEmptyRows) {
            report.droppedEmptyRows++;
            continue;
          }
        }

        if (cells.length !== rawHeaders.length) {
          const err = {
            row: rowNum,
            column: '',
            message: `Row has ${cells.length} cells, expected ${rawHeaders.length} matching header.`
          };
          report.errors.push(err);
          if (opts.quarantineInvalid) {
            report.quarantinedRows++;
            quarantined.push({ source_row: rowNum, reason: err.message, raw: cells.join(parsed.delimiter) });
            continue;
          }
          continue;
        }

        const getMapped = (canon) => {
          const idx = mapping.mappedToCanonical[canon];
          if (idx === undefined) return '';
          const v = cells[idx];
          return opts.trimWhitespace ? String(v == null ? '' : v).trim() : String(v == null ? '' : v);
        };

        const rawSymbol = getMapped('symbol');
        const symbol = isNullMarker(rawSymbol) ? '' : rawSymbol.toUpperCase();
        if (!symbol) {
          const err = { row: rowNum, column: 'symbol', message: 'Blank or null symbol on data row.' };
          report.errors.push(err);
          if (opts.quarantineInvalid) {
            report.quarantinedRows++;
            quarantined.push({ source_row: rowNum, reason: err.message, raw: cells.join(parsed.delimiter) });
            continue;
          }
          continue;
        }

        const rawName = getMapped('name');
        const name = isNullMarker(rawName) ? '' : rawName;

        const priceRes = parseCompactNumber(getMapped('price'), { expandSuffixes: opts.expandSuffixes });
        if (!priceRes.valid) {
          report.warnings.push({ row: rowNum, column: 'price', message: priceRes.warning });
        } else if (priceRes.value === '') {
          report.warnings.push({ row: rowNum, column: 'price', message: 'Blank price value.' });
        }

        const changeRes = parseCompactNumber(getMapped('change_pct'), { expandSuffixes: opts.expandSuffixes });
        if (!changeRes.valid || changeRes.warning) {
          report.warnings.push({ row: rowNum, column: 'change_pct', message: changeRes.warning });
        }

        const volRes = parseCompactNumber(getMapped('volume'), { expandSuffixes: opts.expandSuffixes });
        if (!volRes.valid || volRes.warning) {
          report.warnings.push({ row: rowNum, column: 'volume', message: volRes.warning });
        }

        const mcapRes = parseCompactNumber(getMapped('market_cap'), { expandSuffixes: opts.expandSuffixes });
        if (!mcapRes.valid || mcapRes.warning) {
          report.warnings.push({ row: rowNum, column: 'market_cap', message: mcapRes.warning });
        }

        let currency = getMapped('currency');
        if (isNullMarker(currency)) currency = '';
        if (!currency && opts.currencyDefault) currency = opts.currencyDefault.trim().toUpperCase();
        if (!currency && priceRes.currencyFound === '$') {
          // Do not guess USD vs CAD silently unless header explicitly stated USD
          const priceHeaderNorm = normalizeHeaderKey(rawHeaders[mapping.mappedToCanonical.price] || '');
          if (priceHeaderNorm.includes('usd')) currency = 'USD';
        } else if (!currency && priceRes.currencyFound === 'US$') {
          currency = 'USD';
        } else if (!currency && priceRes.currencyFound === 'CA$') {
          currency = 'CAD';
        }

        let assetType = getMapped('asset_type');
        if (isNullMarker(assetType)) assetType = '';
        if (!assetType && opts.assetTypeDefault) assetType = opts.assetTypeDefault.trim();

        const outRow = {
          source: sourceLabel,
          snapshot_at: opts.snapshotAt.trim(),
          asset_type: assetType,
          symbol,
          name,
          price: priceRes.value,
          currency,
          change_pct: changeRes.value,
          volume: volRes.value,
          market_cap: mcapRes.value,
          source_row: String(rowNum)
        };

        for (const extra of extraCols) {
          const val = cells[extra.index];
          const trimmed = opts.trimWhitespace ? String(val == null ? '' : val).trim() : String(val == null ? '' : val);
          outRow[extra.outName] = isNullMarker(trimmed) ? '' : trimmed;
        }

        symbolCounts[symbol] = (symbolCounts[symbol] || 0) + 1;
        accepted.push(outRow);
      }

      for (const [sym, count] of Object.entries(symbolCounts)) {
        if (count > 1) {
          report.duplicateSymbols.push({ symbol: sym, count });
          report.warnings.push({
            row: 0,
            column: 'symbol',
            message: `Duplicate symbol "${sym}" appears ${count} times.`
          });
        }
      }

      if (report.errors.length > 0 && !opts.quarantineInvalid) {
        report.status = 'error';
        return { headers: outputHeaders, rows: [], quarantined, csv: '', report };
      }

      const post = applyDedupeAndFilter(accepted, outputHeaders, opts, report);
      report.outputRows = post.length;
      if (report.errors.length > 0 && opts.quarantineInvalid) {
        report.status = 'partial_quarantined';
      } else if (report.warnings.length > 0) {
        report.status = 'ok_with_warnings';
      }

      return {
        headers: outputHeaders,
        rows: post,
        quarantined,
        csv: serializeCsv(outputHeaders, post, ','),
        report
      };
    }

    // Generic CSV cleaning mode
    const usedNames = {};
    const outputHeaders = rawHeaders.map((h) => {
      let base = opts.normalizeHeaders ? toSnakeCase(h) : h;
      if (usedNames[base]) {
        usedNames[base]++;
        base = `${base}_${usedNames[base]}`;
      } else {
        usedNames[base] = 1;
      }
      return base;
    });
    report.outputHeaders = outputHeaders;

    const accepted = [];
    const quarantined = [];

    for (const entry of dataRows) {
      const cells = entry.cells;
      const rowNum = entry.sourceRow;
      if (opts.dropEmptyRows && cells.every((c) => String(c || '').trim() === '')) {
        report.droppedEmptyRows++;
        continue;
      }
      if (cells.length !== rawHeaders.length) {
        const err = {
          row: rowNum,
          column: '',
          message: `Row has ${cells.length} cells, expected ${rawHeaders.length}.`
        };
        report.errors.push(err);
        if (opts.quarantineInvalid) {
          report.quarantinedRows++;
          quarantined.push({ source_row: rowNum, reason: err.message, raw: cells.join(parsed.delimiter) });
        }
        continue;
      }

      const outRow = {};
      outputHeaders.forEach((col, i) => {
        const raw = cells[i];
        const trimmed = opts.trimWhitespace ? String(raw == null ? '' : raw).trim() : String(raw == null ? '' : raw);
        outRow[col] = isNullMarker(trimmed) ? '' : trimmed;
      });
      accepted.push(outRow);
    }

    if (report.errors.length > 0 && !opts.quarantineInvalid) {
      report.status = 'error';
      return { headers: outputHeaders, rows: [], quarantined, csv: '', report };
    }

    const post = applyDedupeAndFilter(accepted, outputHeaders, opts, report);
    report.outputRows = post.length;
    if (report.errors.length > 0 && opts.quarantineInvalid) {
      report.status = 'partial_quarantined';
    } else if (report.warnings.length > 0) {
      report.status = 'ok_with_warnings';
    }

    return {
      headers: outputHeaders,
      rows: post,
      quarantined,
      csv: serializeCsv(outputHeaders, post, ','),
      report
    };
  }

  function applyDedupeAndFilter(rows, headers, opts, report) {
    let result = rows.slice();

    if (opts.dedupeBy) {
      const seen = new Set();
      const kept = [];
      for (const r of result) {
        const key = opts.dedupeBy === '__full_row__'
          ? headers.map((h) => String(r[h] || '')).join('\u0001')
          : String(r[opts.dedupeBy] || '').toLowerCase();
        if (seen.has(key)) {
          report.dedupedRows++;
        } else {
          seen.add(key);
          kept.push(r);
        }
      }
      result = kept;
    }

    if (opts.filterColumn && opts.filterOperator && opts.filterOperator !== 'none' && opts.filterValue !== '') {
      const kept = [];
      for (const r of result) {
        if (compareValue(r[opts.filterColumn], opts.filterOperator, opts.filterValue)) {
          kept.push(r);
        } else {
          report.filteredOutRows++;
        }
      }
      result = kept;
    }

    return result;
  }

  function summarizeNumericColumn(rows, column) {
    const nums = [];
    for (const r of rows) {
      const raw = String(r[column] == null ? '' : r[column]).trim();
      if (raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n)) nums.push(n);
      }
    }
    if (nums.length === 0) return null;
    nums.sort((a, b) => a - b);
    const sum = nums.reduce((a, b) => a + b, 0);
    const mid = Math.floor(nums.length / 2);
    const median = nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
    return {
      count: nums.length,
      min: nums[0],
      max: nums[nums.length - 1],
      sum,
      mean: sum / nums.length,
      median
    };
  }

  return {
    CANONICAL_COLUMNS,
    ALIAS_TABLE,
    stripBom,
    normalizeHeaderKey,
    toSnakeCase,
    detectDelimiter,
    parseCsv,
    parseCompactNumber,
    detectPreset,
    mapCanonicalHeaders,
    processCsv,
    serializeCsv,
    summarizeNumericColumn
  };
});
