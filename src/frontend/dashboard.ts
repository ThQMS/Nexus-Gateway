import type { FastifyInstance } from 'fastify';

const dashboardHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Node API Gateway</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #101418;
        --panel: #181f26;
        --panel-strong: #202a33;
        --text: #eef3f7;
        --muted: #9baab6;
        --line: #2f3b46;
        --green: #32d583;
        --red: #f97066;
        --blue: #61a5fa;
        --yellow: #fdb022;
      }

      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        min-height: 100vh;
        background: var(--bg);
        color: var(--text);
        font-family:
          Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
          sans-serif;
      }

      main {
        width: min(1120px, calc(100% - 32px));
        margin: 0 auto;
        padding: 32px 0;
      }

      header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 20px;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--line);
      }

      h1 {
        margin: 0;
        font-size: 32px;
        line-height: 1.1;
      }

      p {
        margin: 8px 0 0;
        color: var(--muted);
        line-height: 1.6;
      }

      button,
      a {
        min-height: 40px;
        color: var(--text);
      }

      button {
        border: 1px solid var(--line);
        border-radius: 6px;
        background: var(--panel-strong);
        padding: 0 14px;
        cursor: pointer;
        font-weight: 600;
      }

      button:hover,
      a:hover {
        border-color: var(--blue);
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 16px;
        margin-top: 24px;
      }

      .panel {
        border: 1px solid var(--line);
        border-radius: 8px;
        background: var(--panel);
        padding: 18px;
      }

      .panel h2 {
        margin: 0 0 12px;
        font-size: 13px;
        color: var(--muted);
        font-weight: 700;
        text-transform: uppercase;
      }

      .value {
        display: block;
        min-height: 36px;
        font-size: 28px;
        line-height: 1.2;
        font-weight: 750;
      }

      .status {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        border-radius: 999px;
        padding: 6px 10px;
        background: var(--panel-strong);
        color: var(--muted);
        font-weight: 700;
      }

      .dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: var(--yellow);
      }

      .healthy .dot {
        background: var(--green);
      }

      .unhealthy .dot {
        background: var(--red);
      }

      .links {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        margin-top: 16px;
      }

      .links a {
        display: flex;
        align-items: center;
        justify-content: space-between;
        border: 1px solid var(--line);
        border-radius: 8px;
        background: var(--panel);
        padding: 14px 16px;
        text-decoration: none;
        font-weight: 650;
      }

      .wide {
        grid-column: span 2;
      }

      code {
        display: block;
        min-height: 156px;
        overflow: auto;
        white-space: pre-wrap;
        color: #d6e4ee;
        font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
        font-size: 13px;
        line-height: 1.6;
      }

      @media (max-width: 860px) {
        header {
          display: block;
        }

        header button {
          margin-top: 16px;
        }

        .grid,
        .links {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @media (max-width: 560px) {
        main {
          width: min(100% - 24px, 1120px);
          padding: 20px 0;
        }

        .grid,
        .links {
          grid-template-columns: 1fr;
        }

        .wide {
          grid-column: span 1;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        <div>
          <h1>Node API Gateway</h1>
          <p>Operational overview for the local gateway stack.</p>
        </div>
        <button id="refresh" type="button">Refresh</button>
      </header>

      <section class="grid" aria-label="Gateway summary">
        <article class="panel">
          <h2>Status</h2>
          <span id="status" class="status"><span class="dot"></span>Loading</span>
        </article>
        <article class="panel">
          <h2>Version</h2>
          <span id="version" class="value">-</span>
        </article>
        <article class="panel">
          <h2>Uptime</h2>
          <span id="uptime" class="value">-</span>
        </article>
        <article class="panel">
          <h2>Total Requests</h2>
          <span id="requests" class="value">-</span>
        </article>
      </section>

      <nav class="links" aria-label="Service links">
        <a href="/health">Health <span>/health</span></a>
        <a href="/metrics">Metrics <span>/metrics</span></a>
        <a href="http://localhost:9090">Prometheus <span>:9090</span></a>
        <a href="http://localhost:3001">Grafana <span>:3001</span></a>
      </nav>

      <section class="grid" aria-label="Details">
        <article class="panel wide">
          <h2>Health Response</h2>
          <code id="health-json">Loading...</code>
        </article>
        <article class="panel wide">
          <h2>Prometheus Snapshot</h2>
          <code id="metrics-text">Loading...</code>
        </article>
      </section>
    </main>

    <script>
      const statusEl = document.querySelector("#status");
      const versionEl = document.querySelector("#version");
      const uptimeEl = document.querySelector("#uptime");
      const requestsEl = document.querySelector("#requests");
      const healthJsonEl = document.querySelector("#health-json");
      const metricsTextEl = document.querySelector("#metrics-text");
      const refreshButton = document.querySelector("#refresh");

      const formatUptime = (seconds) => {
        const total = Math.max(0, Math.floor(Number(seconds) || 0));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const remainingSeconds = total % 60;

        return [hours, minutes, remainingSeconds]
          .map((part) => String(part).padStart(2, "0"))
          .join(":");
      };

      const sumGatewayRequests = (metrics) =>
        metrics
          .split("\\n")
          .filter((line) => line.startsWith("gateway_requests_total{"))
          .reduce((total, line) => {
            const value = Number(line.trim().split(/\\s+/).at(-1));
            return Number.isFinite(value) ? total + value : total;
          }, 0);

      const loadDashboard = async () => {
        statusEl.className = "status";
        statusEl.innerHTML = '<span class="dot"></span>Loading';

        try {
          const [healthResponse, metricsResponse] = await Promise.all([
            fetch("/health"),
            fetch("/metrics")
          ]);
          const health = await healthResponse.json();
          const metrics = await metricsResponse.text();
          const healthy = healthResponse.ok && health.status === "healthy";

          statusEl.className = "status " + (healthy ? "healthy" : "unhealthy");
          statusEl.innerHTML =
            '<span class="dot"></span>' + (healthy ? "Healthy" : "Unhealthy");
          versionEl.textContent = health.version ?? "-";
          uptimeEl.textContent = formatUptime(health.uptime);
          requestsEl.textContent = String(sumGatewayRequests(metrics));
          healthJsonEl.textContent = JSON.stringify(health, null, 2);
          metricsTextEl.textContent = metrics
            .split("\\n")
            .filter((line) => line.startsWith("gateway_"))
            .slice(0, 24)
            .join("\\n");
        } catch (error) {
          statusEl.className = "status unhealthy";
          statusEl.innerHTML = '<span class="dot"></span>Error';
          healthJsonEl.textContent = error instanceof Error ? error.message : String(error);
          metricsTextEl.textContent = "Unable to load metrics.";
        }
      };

      refreshButton.addEventListener("click", loadDashboard);
      void loadDashboard();
    </script>
  </body>
</html>`;

export const registerDashboard = (app: FastifyInstance): void => {
  app.get('/', async (_request, reply) =>
    reply.type('text/html; charset=utf-8').send(dashboardHtml)
  );
};
