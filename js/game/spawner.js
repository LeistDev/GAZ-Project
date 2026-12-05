/* Подбор следующей детали. Целевые и дистракторы смешиваются,
   но на ленте всегда есть хотя бы одна цель. */
import { PARTS, PART_ORDER } from "./rules.js";

function pick(list, random) {
  return list[Math.floor(random() * list.length)];
}

function build(type, defective) {
  return {
    type,
    defective,
    warm: PARTS[type].warm,
  };
}

export function makePart(rule, options = {}) {
  const {
    forceTarget = null,
    defectChance = 0.16,
    random = Math.random,
  } = options;

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const type = pick(PART_ORDER, random);
    const defective = random() < defectChance;
    const part = build(type, defective);
    const target = rule.test(part);
    if (forceTarget === null || target === forceTarget) {
      return part;
    }
  }

  /* Страховка: деталь собирается под правило, а не подбирается случайно. */
  if (forceTarget === true) {
    if (rule.kind === "shape") return build(rule.partType, false);
    if (rule.kind === "color") {
      const types = PART_ORDER.filter((type) => PARTS[type].warm === rule.warm);
      return build(pick(types, random), false);
    }
    return build(pick(PART_ORDER, random), true);
  }

  if (forceTarget === false) {
    if (rule.kind === "defect") return build(pick(PART_ORDER, random), false);
    if (rule.kind === "shape") {
      const types = PART_ORDER.filter((type) => type !== rule.partType);
      return build(pick(types, random), false);
    }
    const types = PART_ORDER.filter((type) => PARTS[type].warm !== rule.warm);
    return build(pick(types, random), false);
  }

  return build(pick(PART_ORDER, random), false);
}