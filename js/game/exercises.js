/* Реестр упражнений. Одна функция — память, три её грани. */
import { Partiya } from "./partiya.js";
import { Sborka } from "./sborka.js";
import { Raskladka } from "./raskladka.js";

export const EXERCISES = {
  partiya: {
    id: "partiya",
    title: "Партия",
    memory: "Рабочая память",
    tagline: "N-back",
    engine: Partiya,
    description:
      "Детали идут через контрольную точку. Решите, совпадает ли текущая с той, что была N шагов назад.",
    hint: "клавиши ← / → или F / J",
  },
  sborka: {
    id: "sborka",
    title: "Сборка",
    memory: "Кратковременная память",
    tagline: "Порядок",
    engine: Sborka,
    description:
      "Детали вспыхивают по одной. Повторите порядок — длина растёт с каждым успехом.",
    hint: "клавиши 1–5",
  },
  raskladka: {
    id: "raskladka",
    title: "Раскладка",
    memory: "Зрительно-пространственная память",
    tagline: "Позиции",
    engine: Raskladka,
    description:
      "На сетке на миг появляются детали. Отметьте, где они были, и нажмите «Проверить».",
    hint: "мышь, тап или Tab и Space · Enter — проверить",
  },
};

export const EXERCISE_LIST = ["partiya", "sborka", "raskladka"];
