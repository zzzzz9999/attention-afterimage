// 注意力残影 (Attention Afterimage)
// 纯本地计算，不依赖任何网络请求或第三方库。
//
// 核心心理学模型（启发式估算，非精确测量）：
// 上一个任务的"残影强度" residue 由三个因素决定：
//   1. completion（上一任务完成度）：完成度越低，残留的未竟事务感越强
//   2. duration（上一任务持续时长）：投入时间越长，惯性越大，越难立刻抽离
//   3. switchGap（与再上一次切换的间隔）：短时间内频繁切换会叠加残影，产生"注意力债务"
//
// residue(i) = (100 - completion(i-1)) * 0.6
//            + min(duration(i-1), 60) * 0.4
//            + overlapPenalty
// 其中 overlapPenalty 在连续快速切换时进一步放大残影，模拟"注意力债务累积"效应。

(function () {
  const logInput = document.getElementById("logInput");
  const analyzeBtn = document.getElementById("analyzeBtn");
  const demoBtn = document.getElementById("demoBtn");
  const resultSection = document.getElementById("resultSection");
  const chartEl = document.getElementById("chart");
  const verdictEl = document.getElementById("verdict");

  const DEMO_LOG = `45 写周报 60
10 回消息 100
30 开会 40
20 写代码 30
15 刷手机 100
50 写代码 80`;

  function parseLog(text) {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const tasks = [];
    for (const line of lines) {
      const match = line.match(/^(\d+(?:\.\d+)?)\s+(.+?)\s+(\d{1,3})$/);
      if (!match) continue;
      const duration = parseFloat(match[1]);
      const name = match[2].trim();
      const completion = Math.max(0, Math.min(100, parseInt(match[3], 10)));
      if (!name || isNaN(duration)) continue;
      tasks.push({ duration, name, completion });
    }
    return tasks;
  }

  function computeResidue(tasks) {
    return tasks.map((task, idx) => {
      if (idx === 0) {
        return { ...task, residue: 0 };
      }
      const prev = tasks[idx - 1];
      const incompleteFactor = (100 - prev.completion) * 0.6;
      const durationFactor = Math.min(prev.duration, 60) * 0.4;
      // 快速切换惩罚：上一件事时长很短（<15分钟）且完成度不高，说明是被打断的，残影加成
      const overlapPenalty = prev.duration < 15 && prev.completion < 80 ? 15 : 0;
      const rawResidue = incompleteFactor + durationFactor + overlapPenalty;
      const residue = Math.max(0, Math.min(100, Math.round(rawResidue)));
      return { ...task, residue };
    });
  }

  function renderChart(tasks) {
    chartEl.innerHTML = "";
    const maxVal = 100;
    tasks.forEach((task) => {
      const group = document.createElement("div");
      group.className = "bar-group";

      const stack = document.createElement("div");
      stack.className = "bar-group__stack";
      stack.style.height = "180px";

      const workHeight = Math.max(6, (task.completion / maxVal) * 140);
      const residueHeight = Math.max(0, (task.residue / maxVal) * 140);

      const workBar = document.createElement("div");
      workBar.className = "bar";
      workBar.style.height = `${workHeight}px`;
      workBar.title = `完成度 ${task.completion}%`;

      const residueBar = document.createElement("div");
      residueBar.className = "bar bar--residue";
      residueBar.style.height = `${residueHeight}px`;
      residueBar.title = `残影强度 ${task.residue}`;

      stack.appendChild(workBar);
      if (task.residue > 0) {
        stack.appendChild(residueBar);
      }

      const label = document.createElement("div");
      label.className = "bar-group__label";
      label.textContent = task.name;

      const value = document.createElement("div");
      value.className = "bar-group__value";
      value.textContent = task.residue > 0 ? `残影 ${task.residue}` : "起点任务";

      group.appendChild(stack);
      group.appendChild(label);
      group.appendChild(value);
      chartEl.appendChild(group);
    });
  }

  function renderVerdict(tasks) {
    const withResidue = tasks.filter((t) => t.residue > 0);
    if (withResidue.length === 0) {
      verdictEl.textContent = "至少需要两条任务记录才能分析残影，先补一条试试。";
      return;
    }
    const worst = withResidue.reduce((a, b) => (b.residue > a.residue ? b : a));
    const totalResidue = withResidue.reduce((sum, t) => sum + t.residue, 0);
    const avgResidue = Math.round(totalResidue / withResidue.length);

    let comment;
    if (worst.residue >= 60) {
      comment = "这次切换几乎是「硬切」——上一件事完全没收尾就换了下一件，残影拖得很长。";
    } else if (worst.residue >= 30) {
      comment = "属于中等残影，大脑还留了一部分注意力在上一件事上没归位。";
    } else {
      comment = "整体切换比较干净，残影不算严重，说明你收尾习惯还不错。";
    }

    verdictEl.innerHTML = `
      <div><strong>今日最长残影：</strong>切到「${worst.name}」之前的那次切换，残影强度 ${worst.residue}/100。</div>
      <div style="margin-top:6px;"><strong>平均残影强度：</strong>${avgResidue}/100</div>
      <div style="margin-top:6px; color: var(--muted);">${comment} 下次可以尝试：切换前花 30 秒写下"这件事卡在哪一步"，能明显缩短残影时间。</div>
    `;
  }

  function analyze() {
    const tasks = parseLog(logInput.value);
    if (tasks.length < 2) {
      resultSection.hidden = false;
      chartEl.innerHTML = "";
      verdictEl.textContent = "请至少输入两条任务记录（每行：时长 任务名 完成度），才能看到切换之间的残影。";
      resultSection.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const withResidue = computeResidue(tasks);
    resultSection.hidden = false;
    renderChart(withResidue);
    renderVerdict(withResidue);
    resultSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  analyzeBtn.addEventListener("click", analyze);
  demoBtn.addEventListener("click", () => {
    logInput.value = DEMO_LOG;
    analyze();
  });
})();
