/* Сборка сессии, метрики результата и рекомендация.
   Метрики — про память: объём, точность. Время ответа — вторично. */

export function volumeLabel(exerciseId, volume) {
  if (volume === null || volume === undefined) return "—";
  if (exerciseId === "partiya") return `${volume}-back`;
  if (exerciseId === "sborka") return `${volume} ${spanWord(volume)}`;
  if (exerciseId === "raskladka") return `${volume} ${positionWord(volume)}`;
  return String(volume);
}

export function volumeUnit(exerciseId) {
  if (exerciseId === "partiya") return "рабочая память · n-back";
  if (exerciseId === "sborka") return "кратковременная память · порядок";
  if (exerciseId === "raskladka") return "зрительно-пространственная · позиции";
  return "память";
}

function spanWord(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "деталь";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "детали";
  return "деталей";
}

function positionWord(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "позиция";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "позиции";
  return "позиций";
}

function id(date) {
  return `${date.getTime()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function buildSession(result, { date = new Date() } = {}) {
  return {
    id: id(date),
    mode: "single",
    exerciseId: result.exerciseId,
    exerciseTitle: result.exerciseTitle,
    date: date.toISOString(),
    volume: result.volume,
    level: result.level,
    accuracy: result.accuracy,
    durationMs: result.durationMs || 0,
    n: result.n,
    length: result.length,
    positions: result.positions,
    avgRt: result.avgRt,
    rounds: result.rounds,
  };
}

export function buildDailySession(parts, { date = new Date() } = {}) {
  const accuracy = parts.length
    ? Math.round(parts.reduce((sum, part) => sum + (part.accuracy || 0), 0) / parts.length)
    : 0;
  return {
    id: id(date),
    mode: "daily",
    exerciseId: "daily",
    exerciseTitle: "Тренировка дня",
    date: date.toISOString(),
    volume: null,
    accuracy,
    durationMs: parts.reduce((sum, part) => sum + (part.durationMs || 0), 0),
    parts: parts.map((part) => ({
      exerciseId: part.exerciseId,
      exerciseTitle: part.exerciseTitle,
      volume: part.volume,
      accuracy: part.accuracy,
    })),
  };
}

/* Полоса для метрики объёма: нормируем по потолкам упражнений. */
function volumeBar(exerciseId, volume) {
  const max = exerciseId === "partiya" ? 3 : 8;
  return Math.max(4, Math.min(100, Math.round((volume / max) * 100)));
}

export function metricRows(session) {
  const rows = [
    {
      label: "Объём памяти",
      value: volumeLabel(session.exerciseId, session.volume),
      bar: volumeBar(session.exerciseId, session.volume),
      hint:
        session.exerciseId === "partiya"
          ? "уровень n-back, который вы держите"
          : session.exerciseId === "sborka"
          ? "самая длинная удержанная последовательность"
          : "больше всего верно восстановленных позиций за раунд",
    },
    {
      label: "Точность",
      value: `${session.accuracy}%`,
      bar: session.accuracy,
      hint: "доля верных ответов за тренировку",
    },
  ];

  if (session.exerciseId === "partiya") {
    rows.push({
      label: "Время ответа",
      value: session.avgRt ? `${session.avgRt} мс` : "—",
      bar: session.avgRt ? Math.max(6, Math.min(100, Math.round(100 - (session.avgRt - 250) / 25))) : 0,
      hint: "среднее время ответа — вторичный показатель",
    });
  } else if (session.exerciseId === "sborka") {
    rows.push({
      label: "Попыток",
      value: String(session.rounds || 0),
      bar: Math.min(100, (session.rounds || 0) * 20),
      hint: "завершённых попыток за сессию",
    });
  } else {
    rows.push({
      label: "Раундов",
      value: String(session.rounds || 0),
      bar: Math.min(100, (session.rounds || 0) * 16),
      hint: "раскладок за сессию",
    });
  }

  return rows;
}

export function recommendationFor(session) {
  const accuracy = session.accuracy;

  if (session.exerciseId === "partiya") {
    if (accuracy < 60) {
      return "Пока трудно удерживать N шагов. Оставайтесь на 1-back, пока точность не дойдёт до 80% — это и есть тренировка.";
    }
    if (accuracy < 80) {
      return "Почти получается. Проговорите про себя деталь и отвечайте спокойно: цель — 80% точности, тогда уровень вырастет.";
    }
    return "Точность уверенная. Попробуйте задержаться на 2-back и 3-back — именно там растёт объём рабочей памяти.";
  }

  if (session.exerciseId === "sborka") {
    if (session.volume <= 3) {
      return "Начните с короткой группы: объединяйте 3 детали в один образ и повторяйте порядок вслух перед ответом.";
    }
    if (accuracy < 75) {
      return "Порядок даётся, но с ошибками. Делите последовательность на пары деталей и запоминайте парами.";
    }
    return "Хороший объём. Пробуйте удерживать на одну деталь больше за подход — так растёт кратковременная память.";
  }

  if (accuracy < 60) {
    return "Отмечайте не все ячейки, а по порядку: сверху вниз, слева направо. Так проще удержать раскладку.";
  }
  if (accuracy < 85) {
    return "Позиции почти запоминаются. Сгруппируйте детали в фигуру — мозг лучше хранит образ, чем отдельные точки.";
  }
  return "Раскладка уверенная. Держите 6–8 деталей на сетке 4×4 — это тренирует зрительно-пространственную память.";
}
