// popup.js

/* global chrome */

document.addEventListener('DOMContentLoaded', () => {
  const summaryDiv = document.getElementById('summary');
  const dailyTableBody = document.querySelector('#dailyTable tbody');
  const eventTableBody = document.querySelector('#eventTable tbody');
  const canvas = document.getElementById('chartCanvas');
  const ctx = canvas.getContext('2d');

  //  parse dd.mm.yyyy
  function parseDateString(ds) {
    const [d, m, y] = ds.split('.').map((v) => parseInt(v, 10));
    return new Date(y, m - 1, d);
  }

  // l
  chrome.storage.local.get(['events', 'boardHistory'], (data) => {
    const events = data.events || [];
    const boardHistory = data.boardHistory || {};
    if (events.length === 0) {
      const names = Object.keys(boardHistory);
      if (names.length === 0) {
        summaryDiv.textContent = 'No data yet. Visit your boards page and click “Count Pins” to start tracking your activity.';
      } else {
        // d
        let baselineTotal = 0;
        const listItems = names.map((name) => {
          const cnt = boardHistory[name];
          baselineTotal += cnt;
          return `<li>${name}: ${cnt}</li>`;
        });
        summaryDiv.innerHTML =
          `<strong>Baseline captured:</strong> ${baselineTotal} pins across ${names.length} boards.<br>` +
          'Once you add or remove pins, click “Count Pins” again to record the changes.<br>' +
          '<ul style="padding-left: 16px; margin: 4px 0; font-size: 12px;">' + listItems.join('') + '</ul>';
      }
      return;
    }

    // c
    let totalAdded = 0;
    let totalRemoved = 0;
    let totalAddedPublic = 0;
    let totalAddedSecret = 0;
    let totalRemovedPublic = 0;
    let totalRemovedSecret = 0;

    events.forEach((ev) => {
      if (ev.diff > 0) {
        totalAdded += ev.diff;
        if (ev.secret) {
          totalAddedSecret += ev.diff;
        } else {
          totalAddedPublic += ev.diff;
        }
      } else if (ev.diff < 0) {
        const abs = Math.abs(ev.diff);
        totalRemoved += abs;
        if (ev.secret) {
          totalRemovedSecret += abs;
        } else {
          totalRemovedPublic += abs;
        }
      }
    });
    summaryDiv.innerHTML =
      `<strong>Total added:</strong> ${totalAdded} images (Public: ${totalAddedPublic}, Secret: ${totalAddedSecret})<br>` +
      `<strong>Total removed:</strong> ${totalRemoved} images (Public: ${totalRemovedPublic}, Secret: ${totalRemovedSecret})`;

    const dailyData = {};
    events.forEach((ev) => {
      const date = ev.date;
      if (!dailyData[date]) {
        dailyData[date] = { added: 0, removed: 0 };
      }
      if (ev.diff > 0) {
        dailyData[date].added += ev.diff;
      } else if (ev.diff < 0) {
        dailyData[date].removed += Math.abs(ev.diff);
      }
    });
    const sortedDates = Object.keys(dailyData).sort((a, b) => parseDateString(a) - parseDateString(b));
    dailyTableBody.innerHTML = '';
    sortedDates.forEach((date, idx) => {
      const dayNum = idx + 1;
      const { added, removed } = dailyData[date];
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${dayNum}</td><td>${date}</td><td>${added}</td><td>${removed}</td>`;
      dailyTableBody.appendChild(tr);
    });

    eventTableBody.innerHTML = '';
    const sortedEvents = events.slice().sort((a, b) => b.timestamp - a.timestamp);
    sortedEvents.forEach((ev) => {
      const evDate = parseDateString(ev.date);
      const evTime = new Date(ev.timestamp);
      // time
      const timeString = evTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
      const changeStr = ev.diff > 0 ? `+${ev.diff}` : `${ev.diff}`;
      const typeStr = ev.secret ? 'Secret' : 'Public';
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${ev.date}</td><td>${timeString}</td><td>${ev.boardName}</td><td>${changeStr}</td><td>${typeStr}</td>`;
      eventTableBody.appendChild(tr);
    });

    // bar chart of daily added /removed counts
    const chartWidth = canvas.width;
    const chartHeight = canvas.height;
    ctx.clearRect(0, 0, chartWidth, chartHeight);

    const numDays = sortedDates.length;
    if (numDays === 0) {
      return;
    }
    // Compute maximum absolute value for scaling
    let maxVal = 0;
    sortedDates.forEach((date) => {
      const valAdded = dailyData[date].added;
      const valRemoved = dailyData[date].removed;
      maxVal = Math.max(maxVal, valAdded, valRemoved);
    });
    // Avoid division by zero
    if (maxVal === 0) {
      maxVal = 1;
    }
    // Define padding and bar dimensions
    const paddingTop = 10;
    const paddingBottom = 20;
    const barAreaHeight = chartHeight - paddingTop - paddingBottom;
    const barWidth = chartWidth / numDays * 0.5;
    const step = chartWidth / numDays;

    // Draw baseline
    const baselineY = paddingTop + barAreaHeight;
    ctx.beginPath();
    ctx.moveTo(0, baselineY);
    ctx.lineTo(chartWidth, baselineY);
    ctx.strokeStyle = '#ccc';
    ctx.lineWidth = 1;
    ctx.stroke();

    sortedDates.forEach((date, idx) => {
      const x = idx * step + (step - barWidth) / 2;
      // Draw added bar upwards
      const addedVal = dailyData[date].added;
      const addedHeight = (addedVal / maxVal) * barAreaHeight;
      if (addedVal > 0) {
        ctx.fillStyle = '#E60023';
        ctx.fillRect(x, baselineY - addedHeight, barWidth, addedHeight);
      }
      // Draw removed bar downwards (in grey) from baseline
      const removedVal = dailyData[date].removed;
      const removedHeight = (removedVal / maxVal) * barAreaHeight;
      if (removedVal > 0) {
        ctx.fillStyle = '#999999';
        ctx.fillRect(x, baselineY, barWidth, removedHeight);
      }
      // Draw day number label below the bars
      ctx.fillStyle = '#333';
      ctx.font = '10px sans-serif';
      const label = idx + 1;
      const labelX = x + barWidth / 2;
      const labelY = baselineY + 12;
      ctx.textAlign = 'center';
      ctx.fillText(label, labelX, labelY);
    });
  });
});