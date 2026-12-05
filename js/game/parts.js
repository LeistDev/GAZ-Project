/* Материал упражнений: пять типов деталей. Цвет — не единственный носитель
   смысла: у каждого типа свой силуэт (SVG-символ) и подпись. */

export const PART_ORDER = ["bolt", "gear", "piston", "bearing", "filter"];

export const PARTS = {
  bolt: {
    name: "Болт",
    symbol: "#part-bolt",
    className: "is-bolt",
    shapeHint: "шестигранная головка и резьба",
  },
  gear: {
    name: "Шестерня",
    symbol: "#part-gear",
    className: "is-gear",
    shapeHint: "зубчатый круг",
  },
  piston: {
    name: "Поршень",
    symbol: "#part-piston",
    className: "is-piston",
    shapeHint: "цилиндр и шток",
  },
  bearing: {
    name: "Подшипник",
    symbol: "#part-bearing",
    className: "is-bearing",
    shapeHint: "кольцо с шариками",
  },
  filter: {
    name: "Фильтр",
    symbol: "#part-filter",
    className: "is-filter",
    shapeHint: "гофрированный корпус",
  },
};

export function randomType(random = Math.random) {
  return PART_ORDER[Math.floor(random() * PART_ORDER.length)];
}

export function describePart(type) {
  return PARTS[type] ? PARTS[type].name : "Деталь";
}
