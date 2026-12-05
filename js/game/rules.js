/* Детали и правила смены. Правило проверяет деталь в момент действия —
   после смены правила уже лежащие на ленте детали меняют статус. */
export const PART_ORDER = ["bolt", "gear", "piston", "bearing", "filter"];

export const PARTS = {
  bolt: {
    name: "Болт",
    plural: "болты",
    symbol: "#part-bolt",
    warm: false,
    shapeHint: "шестигранная головка и резьба",
  },
  gear: {
    name: "Шестерня",
    plural: "шестерни",
    symbol: "#part-gear",
    warm: true,
    shapeHint: "зубчатый круг",
  },
  piston: {
    name: "Поршень",
    plural: "поршни",
    symbol: "#part-piston",
    warm: false,
    shapeHint: "цилиндр и шток",
  },
  bearing: {
    name: "Подшипник",
    plural: "подшипники",
    symbol: "#part-bearing",
    warm: false,
    shapeHint: "кольцо с шариками",
  },
  filter: {
    name: "Фильтр",
    plural: "фильтры",
    symbol: "#part-filter",
    warm: true,
    shapeHint: "гофрированный корпус",
  },
};

export const RULE_CYCLE = ["shape", "color", "defect"];

export function nextRuleKind(currentKind) {
  if (!currentKind) return RULE_CYCLE[0];
  const index = RULE_CYCLE.indexOf(currentKind);
  return RULE_CYCLE[(index + 1) % RULE_CYCLE.length];
}

function pick(list, random) {
  return list[Math.floor(random() * list.length)];
}

export function createRule(kind, random = Math.random) {
  if (kind === "color") {
    const warm = random() < 0.5;
    const types = PART_ORDER.filter((type) => PARTS[type].warm === warm);
    return {
      kind: "color",
      warm,
      label: warm ? "Только тёплые детали" : "Только холодные детали",
      hint: warm
        ? "Цвет · жёлтый и красный корпус"
        : "Цвет · синий, зелёный, бирюзовый корпус",
      test: (part) => part.warm === warm,
      visual: { type: "color", types },
    };
  }

  if (kind === "defect") {
    return {
      kind: "defect",
      label: "Только детали с трещиной",
      hint: "Дефект · скол поверх корпуса",
      test: (part) => Boolean(part.defective),
      visual: { type: "defect" },
    };
  }

  const partType = pick(PART_ORDER, random);
  return {
    kind: "shape",
    partType,
    label: `Только ${PARTS[partType].plural}`,
    hint: `Форма · ${PARTS[partType].shapeHint}`,
    test: (part) => part.type === partType,
    visual: { type: "shape", partType },
  };
}

export function describePart(part) {
  const base = PARTS[part.type] ? PARTS[part.type].name : "Деталь";
  return part.defective ? `${base}, с трещиной` : base;
}