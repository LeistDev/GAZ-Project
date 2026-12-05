/* Счёт и метрики смены. */
function plural(number, one, few, many) {
  const mod10 = number % 10;
  const mod100 = number % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function hitPoints({ reactionMs, travelMs, streak }) {
  const speed = Math.max(0, Math.min(1, (travelMs - reactionMs) / travelMs));
  const base = 100 + Math.round(speed * 60);
  const multiplier = Math.min(1 + Math.floor(streak / 4) * 0.2, 2);
  return Math.round(base * multiplier);
}

export function computeMetrics(stats) {
  const decisions = stats.hits + stats.misses + stats.falseAlarms;
  const accuracy = decisions ? Math.round((stats.hits / decisions) * 100) : 0;
  const avgRt = stats.rtCount ? Math.round(stats.rtSum / stats.rtCount) : 0;

  const switchDecisions = stats.swHits + stats.swMiss + stats.swFA;
  const switching =
    switchDecisions >= 2
      ? Math.round((stats.swHits / switchDecisions) * 100)
      : null;

  return { accuracy, avgRt, switching };
}

export function buildSession({ mode, stats, score, level, completedRounds, date = new Date() }) {
  const metrics = computeMetrics(stats);
  return {
    id: `${date.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    modeId: mode.id,
    modeTitle: mode.title,
    date: date.toISOString(),
    score,
    level,
    rounds: completedRounds,
    hits: stats.hits,
    misses: stats.misses,
    falseAlarms: stats.falseAlarms,
    bestStreak: stats.bestStreak,
    avgRt: metrics.avgRt,
    accuracy: metrics.accuracy,
    switching: metrics.switching,
  };
}

export function recommendationFor({ accuracy, avgRt, switching, misses, falseAlarms }) {
  if (falseAlarms >= 4 && falseAlarms > misses) {
    return "Слишком много ложных нажатий. Перед тапом сверяйтесь с правилом: лучше пропустить сомнительную деталь, чем ударить не ту.";
  }
  if (misses >= 4 && misses >= falseAlarms) {
    return "Часть целей уходит с ленты. Сканируйте её слева направо и нажимайте на цель, как только она появилась.";
  }
  if (accuracy > 0 && accuracy < 80) {
    return "Сначала точность, потом скорость. Один спокойный раунд без ложных нажатий полезнее, чем гонка за очками.";
  }
  if (switching !== null && switching < 75) {
    return "После смены правила теряется точность. В момент смены сделайте паузу на полсекунды и перечитайте новое условие.";
  }
  if (avgRt > 0 && avgRt > 900) {
    return "Реакция замедленная. Попробуйте вести взгляд по ленте заранее, не дожидаясь, пока деталь окажется по центру.";
  }
  if (accuracy >= 90 && switching !== null && switching >= 85) {
    return "Ровная работа: точность и переключение держатся. Попробуйте «Испытание» — там темп выше, а правило меняется чаще.";
  }
  return "Ритм стабильный. Следующая цель — удержать точность выше 85% и не терять серию при смене правила.";
}

export function metricRows(session) {
  const accuracy = session.accuracy;
  const switching = session.switching;
  const rtBar = session.avgRt
    ? Math.max(6, Math.min(100, Math.round(100 - (session.avgRt - 250) / 7)))
    : 0;

  return [
    {
      label: "Точность",
      value: `${accuracy}%`,
      bar: accuracy,
      hint: `${session.hits} ${plural(session.hits, "попадание", "попадания", "попаданий")} · ${
        session.misses + session.falseAlarms
      } ${plural(session.misses + session.falseAlarms, "ошибка", "ошибки", "ошибок")}`,
    },
    {
      label: "Реакция",
      value: session.avgRt ? `${session.avgRt} мс` : "—",
      bar: rtBar,
      hint: "среднее время от появления детали до нажатия",
    },
    {
      label: "Переключение",
      value: switching === null ? "—" : `${switching}%`,
      bar: switching === null ? 0 : switching,
      hint:
        switching === null
          ? "мало решений сразу после смены правила"
          : "точность в первые секунды после смены правила",
    },
    {
      label: "Лучшая серия",
      value: `×${session.bestStreak}`,
      bar: Math.min(100, session.bestStreak * 5),
      hint: "попаданий подряд без ошибок",
    },
  ];
}