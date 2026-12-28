import fs from "fs";
import path from "path";

const CONFIG = {
  grid: {
    sizeCell: 16,
    sizeDot: 12,
    borderRadius: 2,
    paddingX: 8,
    paddingY: 8,
  },
  animation: {
    minDuration: 3.8,
    maxDuration: 5.8,
    maxDelay: 4.8,
  },
  themes: {
    dark: {
      bg: "#090d0a",
      ce: "#0d1117",
      cb: "#161b22",
      flashPhosphor: "#39ff6a",
      c1: "#0e4429",
      c2: "#006d32",
      c3: "#26a641",
      c4: "#39d353",
      legendColor: "rgba(57, 211, 83, 0.72)",
    },
    light: {
      bg: "#ffffff",
      ce: "#ebedf0",
      cb: "#e1e4e8",
      flashPhosphor: "#00802b",
      c1: "#9be9a8",
      c2: "#40c463",
      c3: "#30a14e",
      c4: "#216e39",
      legendColor: "#24292e",
    },
  },
};

function seededRandom(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

async function getContributionData(username, token) {
  if (!token) {
    const res = await fetch(`https://github-contributions-api.jogruber.de/v4/${username}?y=last`);
    if (!res.ok) throw new Error(`Public contributions API error: ${res.status}`);
    const data = await res.json();
    const days = [];
    const contribs = data.contributions || [];
    for (let i = 0; i < contribs.length; i++) {
      const c = contribs[i];
      const dt = new Date(c.date + "T00:00:00Z");
      const x = Math.floor(i / 7);
      const y = dt.getUTCDay();
      days.push({ x, y, date: c.date, count: c.count, level: c.level });
    }
    return days;
  }

  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            weeks {
              contributionDays {
                contributionCount
                contributionLevel
                weekday
                date
              }
            }
          }
        }
      }
    }
  `;

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "matrix-svg-contrib-generator",
    },
    body: JSON.stringify({ query, variables: { login: username } }),
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL error: ${response.status} ${response.statusText}`);
  }

  const json = await response.json();
  if (json.errors) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const weeks = json.data.user.contributionsCollection.contributionCalendar.weeks;
  const days = [];
  weeks.forEach((week, x) => {
    week.contributionDays.forEach((day) => {
      days.push({
        x,
        y: day.weekday,
        date: day.date,
        count: day.contributionCount,
        level: LEVEL_MAP[day.contributionLevel] ?? 0,
      });
    });
  });
  return days;
}

function generateMatrixV2Svg(days, theme) {
  const { sizeCell, sizeDot, borderRadius, paddingX, paddingY } = CONFIG.grid;
  const { minDuration, maxDuration, maxDelay } = CONFIG.animation;

  const maxCol = Math.max(...days.map((d) => d.x), 52) + 1;
  const maxRow = 7;

  const offsetX = 18;
  const offsetY = 18;
  const margin = (sizeCell - sizeDot) / 2;

  const width = maxCol * sizeCell + paddingX * 2 + offsetX;
  const height = maxRow * sizeCell + paddingY * 2 + offsetY;
  const viewBox = `-${paddingX} -${paddingY} ${width} ${height}`;

  const colParams = [];
  for (let c = 0; c < maxCol; c++) {
    const rDelay = seededRandom(c * 1337 + 42) * maxDelay;
    const rDur = minDuration + seededRandom(c * 7331 + 19) * (maxDuration - minDuration);
    colParams[c] = { delay: rDelay, duration: rDur };
  }

  const dayNames = ["S", "M", "T", "W", "T", "F", "S"];
  const dayLabelsSvg = dayNames
    .map((name, y) => {
      const yPos = offsetY + y * sizeCell + margin + 9;
      return `<text class="legend-text" x="4" y="${yPos}">${name}</text>`;
    })
    .join("\n    ");

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let lastMonth = -1;
  const monthLabels = [];
  for (let c = 0; c < maxCol; c++) {
    const firstDay = days.find((d) => d.x === c && d.y === 0) || days.find((d) => d.x === c);
    if (firstDay?.date) {
      const monthIndex = new Date(firstDay.date).getMonth();
      if (monthIndex !== lastMonth) {
        monthLabels.push({ x: c, name: monthNames[monthIndex] });
        lastMonth = monthIndex;
      }
    }
  }
  const monthLabelsSvg = monthLabels
    .map(({ x, name }) => `<text class="legend-text" x="${offsetX + x * sizeCell + margin}" y="12">${name}</text>`)
    .join("\n    ");

  const palette = CONFIG.themes[theme];

  const styles = `
    :root {
      --bg: ${palette.bg};
      --ce: ${palette.ce};
      --cb: ${palette.cb};
      --flash-phosphor: ${palette.flashPhosphor};
      --c1: ${palette.c1};
      --c2: ${palette.c2};
      --c3: ${palette.c3};
      --c4: ${palette.c4};
      --legend-color: ${palette.legendColor};
    }

    rect.cell {
      shape-rendering: geometricPrecision;
      stroke-width: 1px;
      stroke: var(--cb);
      fill: var(--ce);
      width: ${sizeDot}px;
      height: ${sizeDot}px;
      rx: ${borderRadius}px;
      ry: ${borderRadius}px;
    }

    .legend-text {
      font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
      font-size: 9px;
      font-weight: 700;
      fill: var(--legend-color);
      letter-spacing: 0.3px;
    }

    @keyframes matrixContrib1 {
      0%, 100% { fill: var(--c1); filter: none; }
      18% { fill: var(--flash-phosphor); filter: drop-shadow(0 0 2px var(--flash-phosphor)); }
      48% { fill: var(--c1); filter: none; }
    }
    @keyframes matrixContrib2 {
      0%, 100% { fill: var(--c2); filter: none; }
      18% { fill: var(--flash-phosphor); filter: drop-shadow(0 0 3px var(--flash-phosphor)); }
      48% { fill: var(--c2); filter: none; }
    }
    @keyframes matrixContrib3 {
      0%, 100% { fill: var(--c3); filter: none; }
      18% { fill: var(--flash-phosphor); filter: drop-shadow(0 0 4px var(--flash-phosphor)); }
      48% { fill: var(--c3); filter: none; }
    }
    @keyframes matrixContrib4 {
      0%, 100% { fill: var(--c4); filter: drop-shadow(0 0 1px var(--c4)); }
      18% { fill: var(--flash-phosphor); filter: drop-shadow(0 0 5px var(--flash-phosphor)); }
      48% { fill: var(--c4); filter: drop-shadow(0 0 1px var(--c4)); }
    }

    .contrib-1 { fill: var(--c1); animation-name: matrixContrib1; animation-iteration-count: infinite; animation-timing-function: ease-in-out; }
    .contrib-2 { fill: var(--c2); animation-name: matrixContrib2; animation-iteration-count: infinite; animation-timing-function: ease-in-out; }
    .contrib-3 { fill: var(--c3); animation-name: matrixContrib3; animation-iteration-count: infinite; animation-timing-function: ease-in-out; }
    .contrib-4 { fill: var(--c4); animation-name: matrixContrib4; animation-iteration-count: infinite; animation-timing-function: ease-in-out; }
  `;

  const rects = days.map((day) => {
    const xPos = offsetX + day.x * sizeCell + margin;
    const yPos = offsetY + day.y * sizeCell + margin;
    if (day.level === 0) {
      return `<rect class="cell" x="${xPos}" y="${yPos}" />`;
    }
    const param = colParams[day.x] || { delay: 0, duration: 4.5 };
    const rowOffset = (day.y / maxRow) * (param.duration * 0.45);
    const hitTime = (param.delay + rowOffset).toFixed(2);
    const durationStr = param.duration.toFixed(2);
    return `<rect class="cell contrib-${day.level}" x="${xPos}" y="${yPos}" style="animation-duration: ${durationStr}s; animation-delay: ${hitTime}s;" />`;
  });

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}">
  <desc>Matrix Rain Contribution Graph V2 (contributed days animated)</desc>
  <style>
    ${styles}
  </style>
  <rect x="-${paddingX}" y="-${paddingY}" width="${width}" height="${height}" fill="var(--bg)" rx="6" />
  <g class="legends">${monthLabelsSvg}
    ${dayLabelsSvg}
  </g>
  <g class="cells">
    ${rects.join("\n    ")}
  </g>
</svg>
  `.trim();
}

async function main() {
  const username = process.env.GITHUB_USERNAME || "Balakumaran28";
  const token = process.env.GITHUB_TOKEN;
  const days = await getContributionData(username, token);

  const distDir = path.join(process.cwd(), "dist");
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, "matrix-rain-v2-dark.svg"), generateMatrixV2Svg(days, "dark"));
  fs.writeFileSync(path.join(distDir, "matrix-rain-v2-light.svg"), generateMatrixV2Svg(days, "light"));
  console.log(`Generated V2 Matrix SVGs for ${username} (${days.length} days).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
