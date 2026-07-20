// =====================================================================
      // EMBEDDED SCRIPT: creative design with searchable timelines
      // =====================================================================
      (function() {
        // ---------- GLOBALS ----------
        let pipWindow = null;
        let ws = null;
        let reconnectAttempts = 0;
        let isConnected = false;
        let timerSeconds = 0;
        let timerInterval = null;
        let connectionCheckInterval = null;
        let clockInterval = null;
        
        // BTC Data
        let currentPrice = 0;
        let priceHistory = [];
        let highPrice = 0;
        let lowPrice = Infinity;
        let volume24h = 0;
        let tradeCounter = 0;
        let timelineEntries = [];

        // Chart instances
        let priceChartInstance = null;
        let chartPrices = new Array(30).fill(0);
        let chartVolumes = new Array(30).fill(0);
        let pendingPrice = 0;
        let pendingVolume = 0;
        let chartUpdateInterval = null;
        let hasPendingUpdate = false;

        // ---------- CONNECTION STATUS ----------
        function updateConnectionStatus(doc) {
          const statusBar = doc.getElementById('connectionStatus');
          if (!statusBar) return;
          const statusDot = doc.getElementById('statusDot');
          const statusText = doc.getElementById('statusText');
          const retryBtn = doc.getElementById('retryBtn');

          if (isConnected) {
            statusDot.className = 'status-dot online';
            statusText.textContent = 'Connected to Binance';
            retryBtn.style.display = 'none';
          } else {
            statusDot.className = 'status-dot offline';
            statusText.textContent = 'Disconnected from Binance';
            retryBtn.style.display = 'inline-block';
          }
        }

        // ---------- CLOCK ----------
        function startClock(doc) {
          if (clockInterval) clearInterval(clockInterval);
          function updateClock() {
            const now = new Date();
            const timeStr = now.toLocaleTimeString('en-US', { hour12: false });
            const dateStr = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            const el = doc.getElementById('dateTimeText');
            if (el) el.textContent = `${dateStr} ${timeStr}`;
          }
          updateClock();
          clockInterval = setInterval(updateClock, 1000);
        }

        // ---------- FORMAT HELPERS ----------
        function formatPrice(price) {
          return '$' + price.toFixed(2);
        }
        function formatVolume(volume) {
          if (volume >= 1000000000) return (volume / 1000000000).toFixed(2) + 'B';
          if (volume >= 1000000) return (volume / 1000000).toFixed(2) + 'M';
          if (volume >= 1000) return (volume / 1000).toFixed(2) + 'K';
          return volume.toFixed(2);
        }

        // ---------- CHART INIT ----------
        function initCharts(doc) {
          const priceCtx = doc.getElementById('priceChart').getContext('2d');
          priceChartInstance = new Chart(priceCtx, {
            type: 'line',
            data: {
              labels: Array.from({length: 30}, (_, i) => i + 1),
              datasets: [{
                label: 'BTC Price',
                borderColor: '#e60000',
                backgroundColor: 'rgba(59,130,246,0.08)',
                fill: true,
                tension: 0.3,
                pointRadius: 1,
                borderWidth: 2,
                data: chartPrices
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              animation: { duration: 0 },
              plugins: { 
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    label: function(context) {
                      return '$' + context.parsed.y.toFixed(2);
                    }
                  }
                }
              },
              scales: { 
                y: { 
                  beginAtZero: false,
                  grid: { color: '#f1f5f9' },
                  ticks: { font: { size: 7 }, callback: v => '$' + v.toFixed(0) }
                },
                x: { display: false }
              }
            }
          });
        }

        // ---------- THROTTLED CHART UPDATE ----------
        function scheduleChartUpdate(price, volume) {
          pendingPrice = price;
          pendingVolume += volume;
          hasPendingUpdate = true;
        }

        function processChartUpdate(doc) {
          if (!hasPendingUpdate) return;
          chartPrices.shift();
          chartPrices.push(pendingPrice);
          chartVolumes.shift();
          chartVolumes.push(pendingVolume);
          if (priceChartInstance) {
            priceChartInstance.data.datasets[0].data = chartPrices;
            priceChartInstance.update('none');
          }
          pendingVolume = 0;
          hasPendingUpdate = false;
        }

        // ---------- BINANCE WS ----------
        function initBinanceWS(doc) {
          if (ws) { try { ws.close(); ws = null; } catch(e) {} }
          ws = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@trade');

          ws.onopen = function() {
            isConnected = true;
            reconnectAttempts = 0;
            updateConnectionStatus(doc);
          };

          ws.onmessage = function(event) {
            try {
              const data = JSON.parse(event.data);
              if (data && data.p && data.q) {
                const price = parseFloat(data.p);
                const quantity = parseFloat(data.q) || 0;
                if (!isNaN(price) && price > 0) {
                  currentPrice = price;
                  priceHistory.push(price);
                  if (priceHistory.length > 100) priceHistory.shift();
                  if (price > highPrice) highPrice = price;
                  if (price < lowPrice) lowPrice = price;
                  const usdtVolume = quantity * price;
                  volume24h += usdtVolume;
                  if (volume24h > 1000000000) volume24h = volume24h % 1000000000;
                  tradeCounter++;
                  setTimeout(() => { tradeCounter--; }, 60000);
                  scheduleChartUpdate(price, quantity);
                  const now = new Date();
                  const timeStr = now.toLocaleTimeString();
                  const direction = price > (priceHistory[priceHistory.length - 2] || price) ? 'up' : 'down';
                  timelineEntries.unshift({ time: timeStr, price: price, direction: direction, quantity: quantity });
                  if (timelineEntries.length > 20) timelineEntries.pop();
                  updateUI(doc);
                }
              }
            } catch (err) {}
          };

          ws.onerror = function() {
            isConnected = false;
            updateConnectionStatus(doc);
          };

          ws.onclose = function(event) {
            isConnected = false;
            updateConnectionStatus(doc);
            if (!event.wasClean) {
              const delay = Math.min(3000 * Math.pow(1.5, reconnectAttempts), 30000);
              reconnectAttempts++;
              setTimeout(() => {
                if (doc && doc.getElementById('dashboard').style.display !== 'none') {
                  initBinanceWS(doc);
                }
              }, delay);
            }
          };
        }

        // ---------- UPDATE UI (timelines + tags) ----------
        function updateUI(doc) {
          // Update Knowledgeable timeline
          const kTimeline = doc.getElementById('knowledgeTimeline');
          if (kTimeline && timelineEntries.length > 0) {
            let html = '';
            timelineEntries.slice(0, 10).forEach(entry => {
              const dir = entry.direction === 'up' ? '▲' : '▼';
              const cls = entry.direction === 'up' ? 'direction-up' : 'direction-down';
              html += `<div class="timeline-item"><span class="time">${entry.time}</span><span class="value">BTC ${formatPrice(entry.price)} <span class="${cls}">${dir}</span></span></div>`;
            });
            kTimeline.innerHTML = html;
          }

          // Update Intuitive timeline (simulated signals)
          const iTimeline = doc.getElementById('intentTimeline');
          if (iTimeline) {
            const signals = ['Buy signal', 'RSI 62', 'Support $65k', 'Momentum high', 'Sentiment bullish'];
            const dirs = ['up', 'down', 'up', 'up', 'up'];
            const now = new Date();
            let html = '';
            for (let i = 0; i < 10; i++) {
              const time = new Date(now - i * 15000);
              const tStr = time.toLocaleTimeString();
              const dir = dirs[i % dirs.length];
              const cls = dir === 'up' ? 'direction-up' : 'direction-down';
              const arrow = dir === 'up' ? '▲' : '▼';
              html += `<div class="timeline-item"><span class="time">${tStr}</span><span class="value">${signals[i % signals.length]} <span class="${cls}">${arrow}</span></span></div>`;
            }
            iTimeline.innerHTML = html;
          }

          // Update Knowledgeable tags (BTC price)
          const tags = doc.querySelectorAll('#knowledgeTags .badge');
          if (tags.length > 0 && currentPrice > 0) {
            tags[0].innerHTML = `<i class="bi bi-currency-bitcoin"></i> BTC ${formatPrice(currentPrice)}`;
          }

          // Update chart stats
          const highEl = doc.getElementById('highPrice');
          if (highEl && highPrice > 0) highEl.textContent = formatPrice(highPrice);
          const lowEl = doc.getElementById('lowPrice');
          if (lowEl && lowPrice < Infinity) lowEl.textContent = formatPrice(lowPrice);
          const volEl = doc.getElementById('btcVolume');
          if (volEl && volume24h > 0) volEl.textContent = formatVolume(volume24h);
        }

        // ---------- SEARCH FILTERS ----------
        function setupSearch(doc) {
          // Knowledge search
          const kSearch = doc.getElementById('knowledgeSearch');
          if (kSearch) {
            kSearch.addEventListener('input', function() {
              const q = this.value.toLowerCase().trim();
              const items = doc.querySelectorAll('#knowledgeTags .badge');
              let visible = 0;
              items.forEach(el => {
                const txt = el.textContent.toLowerCase();
                if (txt.includes(q)) {
                  el.style.display = 'inline-flex';
                  visible++;
                } else {
                  el.style.display = 'none';
                }
              });
            });
          }

          // Intent search
          const iSearch = doc.getElementById('intentSearch');
          if (iSearch) {
            iSearch.addEventListener('input', function() {
              const q = this.value.toLowerCase().trim();
              const items = doc.querySelectorAll('#intentTags .badge');
              items.forEach(el => {
                const txt = el.textContent.toLowerCase();
                if (txt.includes(q)) {
                  el.style.display = 'inline-flex';
                } else {
                  el.style.display = 'none';
                }
              });
            });
          }
        }

        // ---------- TITLE BAR CONTROLS ----------
        function setupTitlebar(doc) {
          const closeBtn = doc.getElementById('closeBtn');
          const minBtn = doc.getElementById('minimizeBtn');
          if (closeBtn) closeBtn.addEventListener('click', () => { if (pipWindow) pipWindow.close(); });
          if (minBtn) {
            minBtn.addEventListener('click', function() {
              if (pipWindow) {
                const w = pipWindow.innerWidth || 480;
                const h = pipWindow.innerHeight || 720;
                pipWindow.resizeTo(200, 80);
                setTimeout(() => pipWindow.resizeTo(w, h), 700);
              }
            });
          }
        }

        // ---------- INTERNET CHECK ----------
        function checkInternetConnection(doc) {
          fetch('https://api.binance.com/api/v3/ping', { method: 'HEAD', mode: 'cors', cache: 'no-cache' })
            .then(() => {
              if (!ws || ws.readyState !== WebSocket.OPEN) initBinanceWS(doc);
            })
            .catch(() => {
              if (ws && ws.readyState === WebSocket.OPEN) { try { ws.close(); } catch(e) {} ws = null; }
              isConnected = false;
              updateConnectionStatus(doc);
            });
        }

        // ---------- DASHBOARD INIT ----------
        function initDashboard(doc, isPiP = false) {
          const dashboard = doc.getElementById('dashboard');
          if (!dashboard) return;
          if (isPiP) {
            doc.body.classList.add('pip-mode');
            setupTitlebar(doc);
            startClock(doc);
          }
          dashboard.style.display = 'block';
          initCharts(doc);
          initBinanceWS(doc);
          chartUpdateInterval = setInterval(() => processChartUpdate(doc), 2000);
          setupSearch(doc);

          const retryBtn = doc.getElementById('retryBtn');
          if (retryBtn) retryBtn.addEventListener('click', () => initBinanceWS(doc));

          if (doc._connectionCheckInterval) clearInterval(doc._connectionCheckInterval);
          doc._connectionCheckInterval = setInterval(() => checkInternetConnection(doc), 30000);
          setTimeout(() => checkInternetConnection(doc), 3000);

          // Initial timeline update
          setTimeout(() => updateUI(doc), 500);
        }

        // ---------- OPEN PiP ----------
        async function openPiP() {
          if (!('documentPictureInPicture' in window)) {
            alert('Document Picture-in-Picture is not supported in this browser.');
            return;
          }
          try {
            pipWindow = await window.documentPictureInPicture.requestWindow({
              width: 480,
              height: 780
            });
            pipWindow.document.head.innerHTML = document.head.innerHTML;
            const meta = pipWindow.document.createElement('meta');
            meta.name = 'viewport';
            meta.content = 'width=device-width, initial-scale=1.0';
            pipWindow.document.head.appendChild(meta);

            const original = document.getElementById('dashboard');
            if (!original) return;
            const cloned = original.cloneNode(true);
            cloned.id = 'dashboard';
            pipWindow.document.body.appendChild(cloned);

            initDashboard(pipWindow.document, true);

            if (!window._activeDocs) window._activeDocs = new Set();
            window._activeDocs.add(pipWindow.document);

            pipWindow.addEventListener('pagehide', () => {
              const doc = pipWindow.document;
              if (doc._connectionCheckInterval) clearInterval(doc._connectionCheckInterval);
              if (clockInterval) { clearInterval(clockInterval); clockInterval = null; }
              if (chartUpdateInterval) { clearInterval(chartUpdateInterval); chartUpdateInterval = null; }
              if (priceChartInstance) { priceChartInstance.destroy(); priceChartInstance = null; }
              if (window._activeDocs) window._activeDocs.delete(doc);
              if (window._activeDocs && window._activeDocs.size === 0) {
                if (ws) { try { ws.close(); } catch(e) {} ws = null; }
              }
              pipWindow = null;
            });

          } catch (err) {
            console.warn('PiP error:', err);
            alert('Could not open PiP window. See console for details.');
          }
        }

        // ---------- MAIN ----------
        document.addEventListener('DOMContentLoaded', function() {
          document.getElementById('openPiPBtn').addEventListener('click', openPiP);
          document.getElementById('openPiPBtnAlt').addEventListener('click', openPiP);
          console.log('✨ Creative PiP with searchable timelines + datetime');
        });

        window.openPiP = openPiP;
      })();