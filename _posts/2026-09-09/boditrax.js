/* Boditrax Reader - parses a Boditrax CSV account export entirely in the browser
   and charts every metric it contains over time. */
(function () {
  'use strict';

  var DAY = 86400000;
  var YEAR = 365.25 * DAY;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ------------------------------------------------------------- catalogue */

  // dec = decimals shown, better = which direction is an improvement.
  var METRICS = {
    BoditraxScore: { label: 'Boditrax score', unit: '', group: 'scores', better: 'up', dec: 0 },
    MuscleScore: { label: 'Muscle score', unit: '', group: 'scores', better: 'up', dec: 0 },
    BmrScore: { label: 'BMR score', unit: '', group: 'scores', better: 'up', dec: 0 },
    LegMuscleScore: { label: 'Leg muscle score', unit: '', group: 'scores', better: 'up', dec: 0 },
    MetabolicAge: { label: 'Metabolic age', unit: 'yrs', group: 'scores', better: 'down', dec: 0 },
    Age: { label: 'Age', unit: 'yrs', group: 'scores', better: null, dec: 0 },

    BodyWeight: { label: 'Body weight', unit: 'kg', group: 'composition', better: null, dec: 1 },
    BodyMassIndex: { label: 'BMI', unit: 'kg/m²', group: 'composition', better: 'down', dec: 1 },
    BodyFatPercent: {
      label: 'Body fat',
      unit: '%',
      group: 'composition',
      better: 'down',
      dec: 1,
      derived: true,
    },
    FatMass: { label: 'Fat mass', unit: 'kg', group: 'composition', better: 'down', dec: 1 },
    FatFreeMass: { label: 'Fat-free mass', unit: 'kg', group: 'composition', better: 'up', dec: 1 },
    MuscleMass: { label: 'Muscle mass', unit: 'kg', group: 'composition', better: 'up', dec: 1 },
    MuscleMassPercent: {
      label: 'Muscle mass',
      unit: '%',
      group: 'composition',
      better: 'up',
      dec: 1,
      derived: true,
    },
    BoneMass: { label: 'Bone mass', unit: 'kg', group: 'composition', better: 'up', dec: 1 },
    VisceralFatRating: {
      label: 'Visceral fat rating',
      unit: '',
      group: 'composition',
      better: 'down',
      dec: 0,
    },
    Height: { label: 'Height', unit: 'cm', group: 'composition', better: null, dec: 0 },

    WaterMass: { label: 'Total body water', unit: 'kg', group: 'water', better: null, dec: 1 },
    IntraCellularWaterMass: {
      label: 'Intracellular water',
      unit: 'kg',
      group: 'water',
      better: 'up',
      dec: 1,
    },
    ExtraCellularWaterMass: {
      label: 'Extracellular water',
      unit: 'kg',
      group: 'water',
      better: null,
      dec: 1,
    },

    TrunkMuscleMass: { label: 'Trunk muscle', unit: 'kg', group: 'muscle', better: 'up', dec: 1 },
    LeftArmMuscleMass: {
      label: 'Left arm muscle',
      unit: 'kg',
      group: 'muscle',
      better: 'up',
      dec: 1,
    },
    RightArmMuscleMass: {
      label: 'Right arm muscle',
      unit: 'kg',
      group: 'muscle',
      better: 'up',
      dec: 1,
    },
    LeftLegMuscleMass: {
      label: 'Left leg muscle',
      unit: 'kg',
      group: 'muscle',
      better: 'up',
      dec: 1,
    },
    RightLegMuscleMass: {
      label: 'Right leg muscle',
      unit: 'kg',
      group: 'muscle',
      better: 'up',
      dec: 1,
    },

    TrunkFatMass: { label: 'Trunk fat', unit: 'kg', group: 'fat', better: 'down', dec: 1 },
    LeftArmFatMass: { label: 'Left arm fat', unit: 'kg', group: 'fat', better: 'down', dec: 1 },
    RightArmFatMass: { label: 'Right arm fat', unit: 'kg', group: 'fat', better: 'down', dec: 1 },
    LeftLegFatMass: { label: 'Left leg fat', unit: 'kg', group: 'fat', better: 'down', dec: 1 },
    RightLegFatMass: { label: 'Right leg fat', unit: 'kg', group: 'fat', better: 'down', dec: 1 },

    BasalMetabolicRatekJ: {
      label: 'Basal metabolic rate',
      unit: 'kJ',
      group: 'metabolic',
      better: 'up',
      dec: 0,
    },
    SarcopeniaSMI: {
      label: 'Skeletal muscle index',
      unit: 'kg/m²',
      group: 'metabolic',
      better: 'up',
      dec: 1,
    },
    SarcopeniaASMBW: {
      label: 'Appendicular muscle / body weight',
      unit: '',
      group: 'metabolic',
      better: 'up',
      dec: 2,
    },

    PhaseAngleLeftArm: {
      label: 'Phase angle, left arm',
      unit: '°',
      group: 'phase',
      better: null,
      dec: 1,
    },
    PhaseAngleRightArm: {
      label: 'Phase angle, right arm',
      unit: '°',
      group: 'phase',
      better: null,
      dec: 1,
    },
    PhaseAngleLeftLeg: {
      label: 'Phase angle, left leg',
      unit: '°',
      group: 'phase',
      better: null,
      dec: 1,
    },
    PhaseAngleRightLeg: {
      label: 'Phase angle, right leg',
      unit: '°',
      group: 'phase',
      better: null,
      dec: 1,
    },
    PhaseAngleRightLegLeftLeg: {
      label: 'Phase angle, right leg / left leg',
      unit: '°',
      group: 'phase',
      better: null,
      dec: 1,
    },
    PhaseAngleLeftLegLeftArm: {
      label: 'Phase angle, left leg / left arm',
      unit: '°',
      group: 'phase',
      better: null,
      dec: 1,
    },
  };

  // Tiles shown for the most recent scan in the selected range.
  var TILES = [
    'BoditraxScore',
    'BodyWeight',
    'BodyFatPercent',
    'MuscleMass',
    'BodyMassIndex',
    'VisceralFatRating',
    'MetabolicAge',
    'BasalMetabolicRatekJ',
  ];

  // Declaration order in METRICS is the display order inside a group.
  var METRIC_ORDER = {};
  Object.keys(METRICS).forEach(function (k, i) {
    METRIC_ORDER[k] = i;
  });

  function catalogueOrder(keys) {
    return keys.slice().sort(function (a, b) {
      var oa = METRIC_ORDER[a] == null ? 1e6 : METRIC_ORDER[a];
      var ob = METRIC_ORDER[b] == null ? 1e6 : METRIC_ORDER[b];
      return oa - ob || a.localeCompare(b);
    });
  }

  function meta(key) {
    if (METRICS[key]) return METRICS[key];
    // Unknown metric from a newer export: still chart it.
    METRICS[key] = {
      label: key.replace(/([a-z0-9])([A-Z])/g, '$1 $2'),
      unit: '',
      group: 'other',
      better: null,
      dec: 1,
    };
    return METRICS[key];
  }

  /* ------------------------------------------------------------ csv parsing */

  function splitCsvLine(line) {
    var out = [];
    var cur = '';
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else quoted = false;
        } else cur += ch;
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else cur += ch;
    }
    out.push(cur);
    return out.map(function (s) {
      return s.trim();
    });
  }

  // The export is a stack of sections: a one-column title line, a header line,
  // then rows. Parsing it generically keeps unknown sections from breaking us.
  function splitSections(text) {
    var lines = text.split(/\r\n|\n|\r/);
    var sections = [];
    var current = null;
    for (var i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      var cells = splitCsvLine(lines[i]);
      var isTitle = cells.length === 1 || (cells.length > 1 && cells.slice(1).join('') === '');
      if (isTitle) {
        current = { name: cells[0], header: null, rows: [] };
        sections.push(current);
      } else if (!current) {
        continue;
      } else if (!current.header) {
        current.header = cells;
      } else {
        current.rows.push(cells);
      }
    }
    return sections;
  }

  function parseDate(raw) {
    var s = (raw || '').trim();
    var m = s.match(
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i,
    );
    if (m) {
      var h = m[4] ? parseInt(m[4], 10) : 0;
      var ap = (m[7] || '').toUpperCase();
      if (ap === 'PM' && h < 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
      return new Date(+m[3], +m[1] - 1, +m[2], h, +(m[5] || 0), +(m[6] || 0));
    }
    m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) {
      var mon = MONTHS.indexOf(m[2][0].toUpperCase() + m[2].slice(1, 3).toLowerCase());
      if (mon >= 0) return new Date(+m[3], mon, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    }
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function findSection(sections, name) {
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].name.toLowerCase() === name) return sections[i];
    }
    return null;
  }

  function parseExport(text) {
    var sections = splitSections(text);
    var scanSection = findSection(sections, 'user scan details');
    if (!scanSection || !scanSection.rows.length) {
      throw new Error(
        'No "User Scan Details" rows found. Is this a Boditrax account export (BoditraxAccount_*.csv)?',
      );
    }

    var byDate = {};
    var scans = [];
    for (var i = 0; i < scanSection.rows.length; i++) {
      var row = scanSection.rows[i];
      var key = row[0];
      var value = parseFloat(row[1]);
      var date = parseDate(row[2]);
      if (!key || !date || isNaN(value)) continue;
      var stamp = date.getTime();
      var scan = byDate[stamp];
      if (!scan) {
        scan = byDate[stamp] = { ts: stamp, date: date, metrics: {} };
        scans.push(scan);
      }
      scan.metrics[key] = value;
    }
    if (!scans.length) throw new Error('The scan section is present but contains no usable rows.');

    scans.sort(function (a, b) {
      return a.ts - b.ts;
    });

    // Derived percentages - the export only gives absolute masses.
    scans.forEach(function (s) {
      var w = s.metrics.BodyWeight;
      if (w > 0) {
        if (s.metrics.FatMass != null) s.metrics.BodyFatPercent = (s.metrics.FatMass / w) * 100;
        if (s.metrics.MuscleMass != null)
          s.metrics.MuscleMassPercent = (s.metrics.MuscleMass / w) * 100;
      }
    });

    // Metric keys, ordered by the catalogue then by first appearance.
    var seen = {};
    var keys = [];
    scans.forEach(function (s) {
      Object.keys(s.metrics).forEach(function (k) {
        if (!seen[k]) {
          seen[k] = true;
          keys.push(k);
        }
      });
    });

    var user = null;
    var userSection = findSection(sections, 'user details');
    if (userSection && userSection.rows.length) {
      var r = userSection.rows[0];
      // Header says "FirstName LastName" but the rows carry them as two fields.
      user = {
        email: r[0] || '',
        name: r.slice(1, Math.max(2, r.length - 2)).join(' '),
        dob: parseDate(r[r.length - 2]),
        gender: r[r.length - 1] || '',
      };
    }

    var physique = null;
    var physSection = findSection(sections, 'user physique details');
    if (physSection && physSection.rows.length) {
      physique = {};
      physSection.header.forEach(function (h, idx) {
        physique[h] = physSection.rows[0][idx];
      });
    }

    var logins = [];
    var loginSection = findSection(sections, 'user login details');
    if (loginSection) {
      loginSection.rows.forEach(function (r) {
        var d = parseDate(r[r.length - 1]);
        if (d) logins.push({ user: r[0], ip: r[1], date: d });
      });
      logins.sort(function (a, b) {
        return b.date - a.date;
      });
    }

    return {
      scans: scans,
      keys: keys,
      user: user,
      physique: physique,
      logins: logins,
    };
  }

  /* --------------------------------------------------------------- helpers */

  function fmtNum(v, dec) {
    if (v == null || isNaN(v)) return '–';
    return v.toFixed(dec == null ? 1 : dec);
  }

  // "24.0%" but "94.0 kg" - only word-like units take a space.
  function unitSep(unit) {
    return unit === '%' || unit === '°' ? '' : ' ';
  }

  function unitSpan(unit) {
    if (!unit) return '';
    return (
      '<span class="bt-unit' + (unitSep(unit) ? '' : ' is-tight') + '">' + esc(unit) + '</span>'
    );
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function fmtShortDate(ts) {
    var d = new Date(ts);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + " '" + String(d.getFullYear()).slice(2);
  }

  function fmtMonthShort(ts) {
    var d = new Date(ts);
    return MONTHS[d.getMonth()] + " '" + String(d.getFullYear()).slice(2);
  }

  // Axis ticks: up to `dec` decimals, but no trailing zeros ("100", not "100.0").
  function fmtTick(v, dec) {
    return String(parseFloat(v.toFixed(Math.abs(v) >= 1000 ? 0 : dec)));
  }

  function fmtMonthYear(ts) {
    var d = new Date(ts);
    return MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function hexToRgba(hex, alpha) {
    var h = hex.replace('#', '').trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return (
      'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')'
    );
  }

  function el(tag, className, html) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function colors() {
    var cs = getComputedStyle(document.getElementById('bt-app'));
    var v = function (name) {
      return cs.getPropertyValue(name).trim();
    };
    return {
      surface: v('--surface'),
      plane: v('--plane'),
      ink: v('--ink'),
      ink2: v('--ink-2'),
      muted: v('--ink-muted'),
      grid: v('--grid'),
      axis: v('--axis'),
      hairline: v('--hairline'),
      series: [v('--series-1'), v('--series-2'), v('--series-3'), v('--series-4'), v('--series-5')],
    };
  }

  /* ------------------------------------------------------- chart plumbing */

  var registry = [];

  function mount(canvas, build) {
    var entry = { canvas: canvas, build: build, chart: null };
    entry.chart = build(canvas, colors());
    registry.push(entry);
    return entry.chart;
  }

  function destroyCharts() {
    registry.forEach(function (e) {
      if (e.chart) e.chart.destroy();
    });
    registry = [];
  }

  function resizeCharts(root) {
    registry.forEach(function (e) {
      if (e.chart && (!root || root.contains(e.canvas))) e.chart.resize();
    });
  }

  function rethemeCharts() {
    var c = colors();
    registry.forEach(function (e) {
      if (e.chart) e.chart.destroy();
      e.chart = e.build(e.canvas, c);
    });
  }

  var crosshairPlugin = {
    id: 'btCrosshair',
    afterDatasetsDraw: function (chart, args, opts) {
      var active = chart.getActiveElements();
      if (!active.length || !opts || !opts.color) return;
      var ctx = chart.ctx;
      var area = chart.chartArea;
      var x = active[0].element.x;
      ctx.save();
      ctx.beginPath();
      ctx.lineWidth = 1;
      ctx.strokeStyle = opts.color;
      ctx.moveTo(x, area.top);
      ctx.lineTo(x, area.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };

  // Selective direct labels: the endpoint of each series, pushed apart so
  // nothing overlaps and nothing is clipped by the canvas edge.
  var ENDPOINT_MIN_WIDTH = 520;

  var endpointPlugin = {
    id: 'btEndpoints',
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts || !opts.enabled || chart.width < ENDPOINT_MIN_WIDTH) return;
      var ctx = chart.ctx;
      var area = chart.chartArea;
      var items = [];
      chart.data.datasets.forEach(function (ds, i) {
        var m = chart.getDatasetMeta(i);
        if (m.hidden) return;
        for (var p = m.data.length - 1; p >= 0; p--) {
          var pt = m.data[p];
          if (pt && !pt.skip && isFinite(pt.y)) {
            items.push({ y: pt.y, label: ds.label, color: ds.borderColor });
            break;
          }
        }
      });
      if (!items.length) return;

      items.sort(function (a, b) {
        return a.y - b.y;
      });
      var gap = 15;
      for (var i = 1; i < items.length; i++) {
        if (items[i].y - items[i - 1].y < gap) items[i].y = items[i - 1].y + gap;
      }
      var overflow = items[items.length - 1].y - area.bottom;
      if (overflow > 0) {
        items.forEach(function (it) {
          it.y -= overflow;
        });
      }
      if (items[0].y < area.top) return; // no room: legend and tooltip carry it

      var x = area.right + 7;
      var room = chart.width - x - 4;
      ctx.save();
      ctx.font = '11px ' + (opts.font || 'sans-serif');
      ctx.textBaseline = 'middle';
      items.forEach(function (it) {
        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.arc(x + 3, it.y, 3, 0, Math.PI * 2);
        ctx.fill();
        var text = it.label;
        while (text.length > 3 && ctx.measureText(text).width > room - 14) {
          text = text.slice(0, -1);
        }
        if (text !== it.label) text = text.slice(0, -1) + '…';
        ctx.fillStyle = opts.textColor;
        ctx.fillText(text, x + 10, it.y);
      });
      ctx.restore();
    },
  };

  function buildTimeTicks(min, max) {
    var out = [];
    var span = Math.max(max - min, DAY);
    if (span > 2.5 * YEAR) {
      var y0 = new Date(min).getFullYear();
      var y1 = new Date(max).getFullYear();
      var step = Math.max(1, Math.ceil((y1 - y0 + 1) / 7));
      for (var y = y0; y <= y1 + 1; y += step) {
        out.push({ v: new Date(y, 0, 1).getTime(), l: String(y) });
      }
    } else {
      var monthStep = span > 1.2 * YEAR ? 3 : span > 200 * DAY ? 2 : 1;
      var d = new Date(min);
      d.setHours(0, 0, 0, 0);
      d.setDate(1);
      d.setMonth(Math.floor(d.getMonth() / monthStep) * monthStep);
      for (var t = d.getTime(); t <= max + DAY; ) {
        out.push({ v: t, l: fmtMonthYear(t) });
        var nd = new Date(t);
        nd.setMonth(nd.getMonth() + monthStep);
        t = nd.getTime();
      }
    }
    var inRange = out.filter(function (o) {
      return o.v >= min && o.v <= max;
    });
    if (inRange.length >= 2) return inRange;
    return [
      { v: min, l: fmtMonthYear(min) },
      { v: max, l: fmtMonthYear(max) },
    ];
  }

  function timeScale(minTs, maxTs, c, showLabels) {
    var pad = Math.max((maxTs - minTs) * 0.03, 3 * DAY);
    var ticks = buildTimeTicks(minTs, maxTs);
    var labels = {};
    ticks.forEach(function (t) {
      labels[t.v] = t.l;
    });
    return {
      type: 'linear',
      min: minTs - pad,
      max: maxTs + pad,
      grid: { display: false, drawTicks: false },
      border: { color: c.axis, width: 1 },
      afterBuildTicks: function (scale) {
        scale.ticks = ticks.map(function (t) {
          return { value: t.v };
        });
      },
      ticks: {
        display: showLabels !== false,
        color: c.muted,
        font: { size: 11 },
        padding: 6,
        // Let Chart.js thin the year labels out when the plot is narrow.
        autoSkip: true,
        maxRotation: 0,
        callback: function (value) {
          return labels[value] || '';
        },
      },
    };
  }

  // Round tick values strictly inside [min, max]; Chart.js would otherwise
  // either widen the axis to the outer tick or label the padded bound itself.
  function niceTicks(min, max, count) {
    var raw = (max - min) / count;
    if (!(raw > 0)) return [min];
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    var out = [];
    for (var t = Math.ceil(min / step) * step; t <= max + step * 1e-9; t += step) {
      out.push(parseFloat(t.toPrecision(12)));
    }
    return out;
  }

  function valueScale(c, dec, extra) {
    var scale = {
      // Lines read as a trend, so the axis frames the data rather than zero.
      // bounds:'data' stops Chart.js widening the range out to the outer tick,
      // which otherwise turns a 13-98 kg span into a 0-150 axis.
      beginAtZero: false,
      bounds: 'data',
      grid: { color: c.grid, drawTicks: false, lineWidth: 1 },
      border: { display: false },
      afterBuildTicks: function (s) {
        s.ticks = niceTicks(s.min, s.max, 4).map(function (v) {
          return { value: v };
        });
      },
      ticks: {
        color: c.muted,
        font: { size: 11 },
        padding: 8,
        autoSkip: false,
        callback: function (v) {
          return fmtTick(v, dec);
        },
      },
    };
    if (extra)
      Object.keys(extra).forEach(function (k) {
        scale[k] = extra[k];
      });
    return scale;
  }

  function tooltipCfg(c, unit) {
    return {
      backgroundColor: c.surface,
      titleColor: c.ink,
      bodyColor: c.ink2,
      borderColor: c.axis,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 4,
      usePointStyle: true,
      boxPadding: 4,
      filter: function (item) {
        return item.parsed.y != null;
      },
      callbacks: {
        title: function (items) {
          return fmtDate(items[0].parsed.x);
        },
        label: function (ctx) {
          var m = ctx.dataset.btMeta || { dec: 1, unit: unit || '' };
          return (
            ' ' +
            ctx.dataset.label +
            ': ' +
            fmtNum(ctx.parsed.y, m.dec) +
            (m.unit ? ' ' + m.unit : '')
          );
        },
      },
    };
  }

  function legendCfg(c) {
    return {
      display: true,
      position: 'top',
      align: 'start',
      labels: {
        color: c.ink2,
        boxWidth: 8,
        boxHeight: 8,
        usePointStyle: true,
        pointStyle: 'circle',
        font: { size: 12 },
        padding: 14,
      },
    };
  }

  function seriesData(scans, key) {
    return scans.map(function (s) {
      return { x: s.ts, y: s.metrics[key] == null ? null : s.metrics[key] };
    });
  }

  function lineDataset(scans, key, color, c, opts) {
    var m = meta(key);
    var o = opts || {};
    return {
      label: o.label || m.label,
      btMeta: m,
      data: seriesData(scans, key),
      borderColor: color,
      backgroundColor: o.fill ? hexToRgba(color, o.area == null ? 0.75 : o.area) : color,
      borderWidth: 2,
      // A 2px surface ring keeps overlapping markers legible.
      pointRadius: 3,
      pointHoverRadius: 5,
      pointBackgroundColor: color,
      pointBorderColor: c.surface,
      pointBorderWidth: 2,
      tension: 0,
      spanGaps: true,
      fill: o.fill ? (o.fill === true ? 'origin' : o.fill) : false,
    };
  }

  // 8% of headroom either side so endpoint markers are never clipped.
  function paddedBounds(datasets) {
    var min = Infinity;
    var max = -Infinity;
    datasets.forEach(function (ds) {
      ds.data.forEach(function (p) {
        if (p.y == null) return;
        if (p.y < min) min = p.y;
        if (p.y > max) max = p.y;
      });
    });
    if (!isFinite(min)) return null;
    var pad = max === min ? Math.abs(min) * 0.05 || 1 : (max - min) * 0.08;
    return { min: min - pad, max: max + pad };
  }

  function lineChart(canvas, c, cfg) {
    var minTs = cfg.minTs;
    var maxTs = cfg.maxTs;
    var y = valueScale(c, cfg.dec, cfg.yExtra);
    if (!cfg.yExtra || !cfg.yExtra.stacked) {
      var b = paddedBounds(cfg.datasets);
      if (b) {
        y.min = b.min;
        y.max = b.max;
      }
    }
    return new Chart(canvas, {
      type: 'line',
      data: { datasets: cfg.datasets },
      plugins: [crosshairPlugin, endpointPlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        // Endpoint labels need a right gutter, but on a phone that gutter would
        // eat half the plot - so both it and the labels turn off below 520px.
        layout: {
          padding: function (ctx) {
            var gutter = cfg.endpoints && ctx.chart.width >= ENDPOINT_MIN_WIDTH;
            return { top: 6, right: gutter ? 104 : 8, bottom: 0, left: 0 };
          },
        },
        interaction: { mode: 'index', intersect: false, axis: 'x' },
        scales: {
          x: timeScale(minTs, maxTs, c, cfg.showXLabels),
          y: y,
        },
        plugins: {
          legend: cfg.datasets.length > 1 ? legendCfg(c) : { display: false },
          tooltip: tooltipCfg(c, cfg.unit),
          btCrosshair: { color: c.axis },
          btEndpoints: {
            enabled: !!cfg.endpoints,
            textColor: c.ink2,
            font: getComputedStyle(document.body).fontFamily,
          },
        },
      },
    });
  }

  /* -------------------------------------------------------------- rendering */

  var state = {
    data: null,
    range: 'all',
    open: { headline: true, composition: true, scores: true },
  };

  var dropzone = document.getElementById('bt-drop');
  var fileInput = document.getElementById('bt-file');
  var errorBox = document.getElementById('bt-error');
  var report = document.getElementById('bt-report');

  function filteredScans() {
    var all = state.data.scans;
    if (state.range === 'all') return all;
    // Anchored on the latest scan so an old export still shows something.
    var cutoff = all[all.length - 1].ts - state.range * YEAR;
    var out = all.filter(function (s) {
      return s.ts >= cutoff;
    });
    return out.length >= 2 ? out : all.slice(-2);
  }

  function card(title, sub, latestHtml, tall) {
    var wrap = el('div', 'bt-card');
    var head = el('div', 'bt-card-head');
    head.appendChild(el('h3', 'bt-card-title', esc(title)));
    if (latestHtml) head.appendChild(el('span', 'bt-card-latest', latestHtml));
    wrap.appendChild(head);
    if (sub) wrap.appendChild(el('p', 'bt-card-sub', esc(sub)));
    var plot = el('div', 'bt-plot' + (tall ? ' is-tall' : ''));
    var canvas = document.createElement('canvas');
    plot.appendChild(canvas);
    wrap.appendChild(plot);
    return { node: wrap, canvas: canvas };
  }

  function deltaHtml(key, scans) {
    var m = meta(key);
    var points = scans.filter(function (s) {
      return s.metrics[key] != null;
    });
    if (points.length < 2) return '';
    var first = points[0];
    var diff = points[points.length - 1].metrics[key] - first.metrics[key];
    var when = esc(fmtMonthShort(first.ts));
    var cls = 'bt-delta';
    if (Math.abs(diff) < Math.pow(10, -(m.dec + 1))) {
      return '<span class="' + cls + '">same as ' + when + '</span>';
    }
    if (m.better) {
      var good = (diff > 0 && m.better === 'up') || (diff < 0 && m.better === 'down');
      cls += good ? ' is-good' : ' is-bad';
    }
    // Arrow plus a signed number, so the direction never rests on colour alone.
    return (
      '<span class="' +
      cls +
      '">' +
      (diff > 0 ? '▲' : '▼') +
      ' ' +
      fmtNum(Math.abs(diff), m.dec) +
      (m.unit ? unitSep(m.unit) + esc(m.unit) : '') +
      ' since ' +
      when +
      '</span>'
    );
  }

  function latestHtml(key, scans) {
    var m = meta(key);
    for (var i = scans.length - 1; i >= 0; i--) {
      if (scans[i].metrics[key] != null) {
        return esc(fmtNum(scans[i].metrics[key], m.dec)) + unitSpan(m.unit);
      }
    }
    return '';
  }

  function renderProfile(data) {
    var bits = [];
    if (data.user) {
      if (data.user.name) bits.push('<b>' + esc(data.user.name) + '</b>');
      if (data.user.gender) bits.push(esc(data.user.gender));
      if (data.user.dob) {
        var age = Math.floor((Date.now() - data.user.dob.getTime()) / YEAR);
        bits.push('born ' + esc(fmtDate(data.user.dob.getTime())) + ' (' + age + ')');
      }
    }
    if (data.physique && data.physique.Height) bits.push(esc(data.physique.Height) + ' cm');
    var first = data.scans[0].ts;
    var last = data.scans[data.scans.length - 1].ts;
    bits.push('<b>' + data.scans.length + '</b> scans');
    bits.push(esc(fmtDate(first)) + ' → ' + esc(fmtDate(last)));
    bits.push('<b>' + data.keys.length + '</b> metrics');
    var node = el('div', 'bt-profile');
    node.innerHTML = bits
      .map(function (b) {
        return '<span>' + b + '</span>';
      })
      .join('');
    return node;
  }

  function renderFilters(data, scans) {
    var row = el('div', 'bt-filters');
    row.appendChild(el('span', 'bt-filters-label', 'Range'));
    var span = (data.scans[data.scans.length - 1].ts - data.scans[0].ts) / YEAR;
    var presets = [{ v: 'all', l: 'All ' + Math.round(span) + ' years' }];
    [10, 5, 2, 1].forEach(function (y) {
      if (span > y) presets.push({ v: y, l: 'Last ' + y + (y === 1 ? ' year' : ' years') });
    });
    presets.forEach(function (p) {
      var b = el('button', 'bt-range', esc(p.l));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(state.range === p.v));
      b.addEventListener('click', function () {
        state.range = p.v;
        renderReport();
      });
      row.appendChild(b);
    });
    row.appendChild(
      el('span', 'bt-count', scans.length + ' of ' + data.scans.length + ' scans shown'),
    );
    return row;
  }

  function renderTiles(scans) {
    var grid = el('div', 'bt-tiles');
    var any = false;
    TILES.forEach(function (key) {
      var latest = null;
      for (var i = scans.length - 1; i >= 0; i--) {
        if (scans[i].metrics[key] != null) {
          latest = scans[i].metrics[key];
          break;
        }
      }
      if (latest == null) return;
      any = true;
      var m = meta(key);
      var tile = el('div', 'bt-tile');
      tile.innerHTML =
        '<span class="bt-tile-label">' +
        esc(m.label) +
        '</span>' +
        '<span class="bt-tile-value">' +
        esc(fmtNum(latest, m.dec)) +
        unitSpan(m.unit) +
        '</span>' +
        deltaHtml(key, scans);
      grid.appendChild(tile);
    });
    return any ? grid : null;
  }

  function metricCard(container, scans, key) {
    var m = meta(key);
    var points = scans.filter(function (s) {
      return s.metrics[key] != null;
    });
    if (!points.length) return;
    var minTs = scans[0].ts;
    var maxTs = scans[scans.length - 1].ts;
    var c = card(m.label, null, latestHtml(key, scans));
    c.node.querySelector('.bt-card-head').insertAdjacentHTML('afterend', deltaHtml(key, scans));
    container.appendChild(c.node);
    mount(c.canvas, function (canvas, cc) {
      return lineChart(canvas, cc, {
        minTs: minTs,
        maxTs: maxTs,
        dec: m.dec,
        unit: m.unit,
        datasets: [lineDataset(scans, key, cc.series[0], cc, { fill: true, area: 0.1 })],
      });
    });
  }

  function stackedCard(container, scans, spec) {
    var present = spec.keys.filter(function (k) {
      return scans.some(function (s) {
        return s.metrics[k] != null;
      });
    });
    if (present.length < 2) return;
    var minTs = scans[0].ts;
    var maxTs = scans[scans.length - 1].ts;
    var c = card(spec.title, spec.sub, null, true);
    container.appendChild(c.node);
    // Headroom so the top of the stack is not flush against the plot edge.
    var stackMax = 0;
    scans.forEach(function (s) {
      var total = 0;
      present.forEach(function (k) {
        if (s.metrics[k] != null) total += s.metrics[k];
      });
      if (total > stackMax) stackMax = total;
    });

    mount(c.canvas, function (canvas, cc) {
      var datasets = present.map(function (k, i) {
        var color = cc.series[spec.slots[spec.keys.indexOf(k)]];
        var ds = lineDataset(scans, k, color, cc, { fill: true, area: 0.7 });
        // 2px surface gap between stacked fills, no border ring around them.
        ds.borderColor = cc.surface;
        ds.borderWidth = 2;
        ds.pointRadius = 0;
        ds.pointHoverRadius = 4;
        ds.pointBackgroundColor = color;
        ds.fill = i === 0 ? 'origin' : '-1';
        return ds;
      });
      return lineChart(canvas, cc, {
        minTs: minTs,
        maxTs: maxTs,
        dec: 1,
        unit: 'kg',
        datasets: datasets,
        yExtra: {
          stacked: true,
          beginAtZero: true,
          min: 0,
          max: stackMax * 1.06,
        },
      });
    });
  }

  function multiCard(container, scans, spec) {
    var present = spec.keys.filter(function (k) {
      return scans.some(function (s) {
        return s.metrics[k] != null;
      });
    });
    if (present.length < 2) return;
    var minTs = scans[0].ts;
    var maxTs = scans[scans.length - 1].ts;
    var c = card(spec.title, spec.sub, null, true);
    container.appendChild(c.node);
    mount(c.canvas, function (canvas, cc) {
      var datasets = present.map(function (k) {
        var slot = spec.slots[spec.keys.indexOf(k)];
        return lineDataset(scans, k, cc.series[slot], cc, {
          label: spec.labels && spec.labels[k],
        });
      });
      return lineChart(canvas, cc, {
        minTs: minTs,
        maxTs: maxTs,
        dec: spec.dec == null ? 1 : spec.dec,
        unit: spec.unit,
        datasets: datasets,
        endpoints: true,
      });
    });
  }

  var BALANCE_ROWS = [
    {
      label: 'Arm muscle',
      left: 'LeftArmMuscleMass',
      right: 'RightArmMuscleMass',
    },
    {
      label: 'Leg muscle',
      left: 'LeftLegMuscleMass',
      right: 'RightLegMuscleMass',
    },
    { label: 'Arm fat', left: 'LeftArmFatMass', right: 'RightArmFatMass' },
    { label: 'Leg fat', left: 'LeftLegFatMass', right: 'RightLegFatMass' },
  ];

  function balanceCard(container, scans) {
    var last = null;
    for (var i = scans.length - 1; i >= 0 && !last; i--) {
      if (scans[i].metrics.LeftArmMuscleMass != null) last = scans[i];
    }
    if (!last) return;
    var rows = BALANCE_ROWS.filter(function (r) {
      return last.metrics[r.left] != null && last.metrics[r.right] != null;
    });
    if (!rows.length) return;

    var c = card('Left vs right, latest scan', fmtDate(last.ts));
    container.appendChild(c.node);
    mount(c.canvas, function (canvas, cc) {
      return new Chart(canvas, {
        type: 'bar',
        data: {
          labels: rows.map(function (r) {
            return r.label;
          }),
          datasets: [
            { key: 'left', label: 'Left', slot: 0 },
            { key: 'right', label: 'Right', slot: 1 },
          ].map(function (side) {
            return {
              label: side.label,
              data: rows.map(function (r) {
                return last.metrics[r[side.key]];
              }),
              backgroundColor: cc.series[side.slot],
              borderRadius: 4,
              borderSkipped: 'start',
              // Thin marks, with a surface gap between the pair and its neighbours.
              categoryPercentage: 0.56,
              barPercentage: 0.78,
              maxBarThickness: 16,
            };
          }),
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          layout: { padding: { top: 4, right: 8 } },
          interaction: { mode: 'nearest', intersect: true },
          scales: {
            x: {
              beginAtZero: true,
              grid: { color: cc.grid, drawTicks: false, lineWidth: 1 },
              border: { display: false },
              ticks: {
                color: cc.muted,
                font: { size: 11 },
                padding: 6,
                callback: function (v) {
                  return v + ' kg';
                },
              },
            },
            y: {
              grid: { display: false, drawTicks: false },
              border: { color: cc.axis, width: 1 },
              ticks: { color: cc.ink2, font: { size: 12 }, padding: 6 },
            },
          },
          plugins: {
            legend: legendCfg(cc),
            tooltip: {
              backgroundColor: cc.surface,
              titleColor: cc.ink,
              bodyColor: cc.ink2,
              borderColor: cc.axis,
              borderWidth: 1,
              padding: 10,
              cornerRadius: 4,
              usePointStyle: true,
              callbacks: {
                label: function (ctx) {
                  return ' ' + ctx.dataset.label + ': ' + fmtNum(ctx.parsed.x, 1) + ' kg';
                },
              },
            },
          },
        },
      });
    });
  }

  /* ------------------------------------------------------------- sections */

  var SECTIONS = [
    {
      id: 'composition',
      title: 'Body composition',
      sub: 'weight, fat, muscle and bone',
      group: 'composition',
      extras: [
        {
          kind: 'stacked',
          title: 'What the scale weight is made of',
          sub: 'Fat, muscle and bone mass stacked - together they add up to body weight.',
          keys: ['FatMass', 'MuscleMass', 'BoneMass'],
          slots: [1, 2, 3],
        },
      ],
    },
    {
      id: 'scores',
      title: 'Scores',
      sub: 'Boditrax ratings and ages',
      group: 'scores',
    },
    {
      id: 'water',
      title: 'Body water',
      sub: 'hydration split',
      group: 'water',
      extras: [
        {
          kind: 'stacked',
          title: 'Intracellular vs extracellular water',
          sub: 'The two compartments stacked - together they make up total body water.',
          keys: ['IntraCellularWaterMass', 'ExtraCellularWaterMass'],
          slots: [0, 4],
        },
      ],
    },
    {
      id: 'muscle',
      title: 'Segmental muscle mass',
      sub: 'per limb and trunk',
      group: 'muscle',
      extras: [
        { kind: 'balance' },
        {
          kind: 'multi',
          title: 'Limb muscle mass over time',
          sub: 'Trunk is charted separately below - it is several times larger and would flatten the limbs.',
          keys: [
            'LeftArmMuscleMass',
            'RightArmMuscleMass',
            'LeftLegMuscleMass',
            'RightLegMuscleMass',
          ],
          labels: {
            LeftArmMuscleMass: 'L arm',
            RightArmMuscleMass: 'R arm',
            LeftLegMuscleMass: 'L leg',
            RightLegMuscleMass: 'R leg',
          },
          slots: [0, 1, 2, 3],
          unit: 'kg',
        },
      ],
    },
    {
      id: 'fat',
      title: 'Segmental fat mass',
      sub: 'per limb and trunk',
      group: 'fat',
      extras: [
        {
          kind: 'multi',
          title: 'Limb fat mass over time',
          sub: 'Trunk is charted separately below.',
          keys: ['LeftArmFatMass', 'RightArmFatMass', 'LeftLegFatMass', 'RightLegFatMass'],
          labels: {
            LeftArmFatMass: 'L arm',
            RightArmFatMass: 'R arm',
            LeftLegFatMass: 'L leg',
            RightLegFatMass: 'R leg',
          },
          slots: [0, 1, 2, 3],
          unit: 'kg',
        },
      ],
    },
    {
      id: 'metabolic',
      title: 'Metabolism & muscle indices',
      sub: 'BMR and sarcopenia markers',
      group: 'metabolic',
    },
    {
      id: 'phase',
      title: 'Phase angle',
      sub: 'bioimpedance cell quality',
      group: 'phase',
      extras: [
        {
          kind: 'multi',
          title: 'Phase angle by segment',
          keys: [
            'PhaseAngleLeftArm',
            'PhaseAngleRightArm',
            'PhaseAngleLeftLeg',
            'PhaseAngleRightLeg',
          ],
          labels: {
            PhaseAngleLeftArm: 'L arm',
            PhaseAngleRightArm: 'R arm',
            PhaseAngleLeftLeg: 'L leg',
            PhaseAngleRightLeg: 'R leg',
          },
          slots: [0, 1, 2, 3],
          unit: '°',
        },
      ],
    },
    {
      id: 'other',
      title: 'Other metrics',
      sub: 'anything else in the export',
      group: 'other',
    },
  ];

  // `parent` is passed in and the section is attached before any chart is
  // built: Chart.js skips its first update for a canvas that is not yet in the
  // document, and never recovers on its own.
  function renderSection(spec, scans, keys, parent) {
    var groupKeys = catalogueOrder(
      keys.filter(function (k) {
        return meta(k).group === spec.group;
      }),
    );
    var extras = spec.extras || [];
    if (!groupKeys.length && !extras.length) return;

    var details = el('details', 'bt-section');
    details.open = !!state.open[spec.id];
    var summary = el(
      'summary',
      null,
      esc(spec.title) +
        (spec.sub ? '<span class="bt-section-sub">' + esc(spec.sub) + '</span>' : ''),
    );
    details.appendChild(summary);
    details.addEventListener('toggle', function () {
      state.open[spec.id] = details.open;
      // A canvas inside a closed <details> lays out at zero size; nudge it back.
      if (details.open) resizeCharts(details);
    });

    var body = el('div');
    details.appendChild(body);
    parent.appendChild(details);

    extras.forEach(function (extra) {
      if (extra.kind === 'stacked') stackedCard(body, scans, extra);
      else if (extra.kind === 'multi') multiCard(body, scans, extra);
      else if (extra.kind === 'balance') balanceCard(body, scans);
    });

    if (groupKeys.length) {
      var grid = el('div', 'bt-grid');
      body.appendChild(grid);
      groupKeys.forEach(function (k) {
        metricCard(grid, scans, k);
      });
      if (!grid.children.length) body.removeChild(grid);
    }
  }

  function renderTable(scans, keys) {
    var details = el('details', 'bt-section');
    details.open = !!state.open.table;
    details.appendChild(
      el(
        'summary',
        null,
        'All values' +
          '<span class="bt-section-sub">' +
          keys.length +
          ' metrics × ' +
          scans.length +
          ' scans</span>',
      ),
    );
    details.addEventListener('toggle', function () {
      state.open.table = details.open;
    });

    var head =
      '<tr><th scope="col">Metric</th>' +
      scans
        .map(function (s) {
          return '<th scope="col">' + esc(fmtShortDate(s.ts)) + '</th>';
        })
        .join('') +
      '</tr>';
    var body = catalogueOrder(keys)
      .map(function (k) {
        var m = meta(k);
        return (
          '<tr><th scope="row">' +
          esc(m.label + (m.unit ? ' (' + m.unit + ')' : '')) +
          '</th>' +
          scans
            .map(function (s) {
              return (
                '<td>' + (s.metrics[k] == null ? '–' : esc(fmtNum(s.metrics[k], m.dec))) + '</td>'
              );
            })
            .join('') +
          '</tr>'
        );
      })
      .join('');

    var wrap = el('div', 'bt-table-wrap');
    wrap.innerHTML = '<table><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
    details.appendChild(wrap);
    return details;
  }

  function renderLogins(data) {
    if (!data.logins.length) return null;
    var details = el('details', 'bt-section');
    details.open = !!state.open.logins;
    details.appendChild(
      el(
        'summary',
        null,
        'Account & login history' +
          '<span class="bt-section-sub">' +
          data.logins.length +
          ' sign-ins</span>',
      ),
    );
    details.addEventListener('toggle', function () {
      state.open.logins = details.open;
    });
    var rows = data.logins
      .map(function (l) {
        return (
          '<tr><th scope="row">' +
          esc(fmtDate(l.date.getTime())) +
          '</th><td>' +
          esc(l.user) +
          '</td><td>' +
          esc(l.ip) +
          '</td></tr>'
        );
      })
      .join('');
    var wrap = el('div', 'bt-table-wrap');
    wrap.innerHTML =
      '<table><thead><tr><th scope="col">Date</th><th scope="col">Account</th>' +
      '<th scope="col">IP address</th></tr></thead><tbody>' +
      rows +
      '</tbody></table>';
    details.appendChild(wrap);
    return details;
  }

  function renderReport() {
    destroyCharts();
    report.innerHTML = '';
    // Unhide before building: a canvas in a display:none subtree lays out at
    // zero size and Chart.js draws nothing into it.
    report.hidden = false;
    var data = state.data;
    var scans = filteredScans();
    var keys = data.keys.filter(function (k) {
      return scans.some(function (s) {
        return s.metrics[k] != null;
      });
    });

    report.appendChild(renderProfile(data));
    report.appendChild(renderFilters(data, scans));

    var tiles = renderTiles(scans);
    if (tiles) report.appendChild(tiles);

    var minTs = scans[0].ts;
    var maxTs = scans[scans.length - 1].ts;
    var headline = ['BodyWeight', 'FatMass', 'MuscleMass'].filter(function (k) {
      return keys.indexOf(k) >= 0;
    });
    if (headline.length >= 2) {
      var hc = card(
        'Weight, fat and muscle',
        'All three in kilograms on one axis, so the split between them is directly comparable.',
        null,
        true,
      );
      report.appendChild(hc.node);
      mount(hc.canvas, function (canvas, cc) {
        return lineChart(canvas, cc, {
          minTs: minTs,
          maxTs: maxTs,
          dec: 1,
          unit: 'kg',
          endpoints: true,
          datasets: headline.map(function (k, i) {
            return lineDataset(scans, k, cc.series[i], cc);
          }),
        });
      });
    }

    SECTIONS.forEach(function (spec) {
      renderSection(spec, scans, keys, report);
    });

    report.appendChild(renderTable(scans, keys));
    var logins = renderLogins(data);
    if (logins) report.appendChild(logins);

    resizeCharts();
    dropzone.classList.add('is-compact');
    dropzone.querySelector('.dropzone-title').textContent = 'Load another export';
    dropzone.querySelector('.dropzone-sub').textContent = '';
  }

  /* -------------------------------------------------------------- file i/o */

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  }

  function handleFile(file) {
    if (!file) return;
    errorBox.hidden = true;
    var reader = new FileReader();
    reader.onerror = function () {
      showError('Could not read that file.');
    };
    reader.onload = function () {
      try {
        state.data = parseExport(String(reader.result));
        state.range = 'all';
        renderReport();
        report.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        report.hidden = true;
        showError(err.message || 'Could not parse that file.');
      }
    };
    reader.readAsText(file);
  }

  dropzone.addEventListener('click', function () {
    fileInput.click();
  });
  dropzone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', function () {
    handleFile(fileInput.files[0]);
    fileInput.value = '';
  });

  ['dragenter', 'dragover'].forEach(function (type) {
    dropzone.addEventListener(type, function (e) {
      e.preventDefault();
      dropzone.classList.add('is-dragging');
    });
  });
  ['dragleave', 'dragend'].forEach(function (type) {
    dropzone.addEventListener(type, function () {
      dropzone.classList.remove('is-dragging');
    });
  });
  dropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    dropzone.classList.remove('is-dragging');
    handleFile(e.dataTransfer.files[0]);
  });
  // Dropping anywhere but the zone should not navigate away from the page.
  ['dragover', 'drop'].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (!dropzone.contains(e.target)) e.preventDefault();
    });
  });

  var scheme = window.matchMedia('(prefers-color-scheme: dark)');
  var onScheme = function () {
    if (registry.length) rethemeCharts();
  };
  if (scheme.addEventListener) scheme.addEventListener('change', onScheme);
  else if (scheme.addListener) scheme.addListener(onScheme);
})();
