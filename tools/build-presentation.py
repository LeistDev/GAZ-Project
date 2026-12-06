# -*- coding: utf-8 -*-
"""Сборка презентации «Топливо для инноваций» (кейс №57, ГАЗ).

Запуск:  python tools/build-presentation.py
Результат: deliverables/presentation.pptx  (16:9, 19 слайдов)

Токены и шрифты — из DESIGN.md. Фирменные шрифты (Unbounded, Golos Text,
JetBrains Mono) должны быть установлены в системе, иначе PowerPoint
подставит замену. Скрипт печатает предупреждения, если текст не влезает
в свой блок (оценка по реальным метрикам TTF через Pillow).
"""
import os
import sys
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls, qn
from collections import defaultdict
from PIL import Image, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "deliverables", "presentation.pptx")
IMG = os.path.join(ROOT, "assets", "report")
FONT_CANDIDATES = [
    os.environ.get("GAZ_FONT_DIR"),
    os.path.join(ROOT, "assets", "fonts", "ttf"),
]
FONT_DIR = next((p for p in FONT_CANDIDATES if p and os.path.isdir(p)), None)
if not FONT_DIR:
    raise SystemExit("Не найдены TTF-шрифты в assets/fonts/ttf. Укажите папку в GAZ_FONT_DIR.")

# ---------------------------------------------------------------- tokens
INK, INK2 = "0E1319", "2A333D"
STEEL700, STEEL500, STEEL300 = "3A4754", "5B6B7C", "AEB9C4"
LINE, PAPER, WHITE = "D7DEE5", "F2F4F6", "FFFFFF"
BLUE, BLUE600, BLUE_SOFT = "123C8C", "1A4FB0", "E6EEFB"
FUEL, FUEL_SOFT = "FF5A1F", "FFE3D6"
STAGE, STAGE2, STAGE_LINE, STAGE_GRID = "0C1420", "101A28", "1E2A3A", "162131"
SUCCESS, WARNING, DANGER = "1FB574", "F2B705", "E5484D"
PART_BLUE, PART_YELLOW, PART_GREEN, PART_TEAL, PART_RED = "3B78E7", "F2B705", "1FB574", "14B8A6", "E5484D"

DISPLAY, BODYS, MONO = "Unbounded", "Golos Text", "JetBrains Mono"
FONT_FILES = {
    (DISPLAY, False): "Unbounded-Regular.ttf", (DISPLAY, True): "Unbounded-Bold.ttf",
    (BODYS, False): "GolosText-Regular.ttf", (BODYS, True): "GolosText-Bold.ttf",
    (MONO, False): "JetBrainsMono-Regular.ttf", (MONO, True): "JetBrainsMono-Bold.ttf",
}

W, H = 13.333, 7.5
ML, MR = 0.85, 0.85
CW = W - ML - MR
MISSING = []

prs = Presentation()
prs.slide_width = Inches(W)
prs.slide_height = Inches(H)
_slide_no = [0]
_cur = [0]
_pic_rects = defaultdict(list)
_txt_rects = defaultdict(list)
_warnings = []


def rgb(h):
    return RGBColor.from_string(h.lstrip("#"))


def _font(family, bold):
    return ImageFont.truetype(os.path.join(FONT_DIR, FONT_FILES[(family, bold)]), 40)


def measure(text, family, bold, pt, width_in):
    if not text:
        return 0.0
    font = _font(family, bold)
    scale = pt / 40.0
    max_w = width_in * 72.0
    lines = 0
    for raw in text.split("\n"):
        cur = ""
        for word in raw.split(" "):
            trial = word if not cur else cur + " " + word
            if font.getlength(trial) * scale <= max_w or not cur:
                cur = trial
            else:
                lines += 1
                cur = word
        lines += 1
    line_h = pt * (1.16 if family == BODYS else 1.12)
    return lines * line_h / 72.0


def check(text, family, bold, pt, w, h, tag):
    need = measure(text, family, bold, pt, w)
    if need > h + 0.02:
        _warnings.append(f"OVERFLOW [{tag}] need {need:.2f}in > box {h:.2f}in :: {text[:60]!r}")


def bg(slide, color):
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = rgb(color)


def rect(slide, x, y, w, h, fill=None, line=None, lw=1.0, shape=MSO_SHAPE.RECTANGLE):
    shp = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    shp.shadow.inherit = False
    if fill:
        shp.fill.solid()
        shp.fill.fore_color.rgb = rgb(fill)
    else:
        shp.fill.background()
    if line:
        shp.line.color.rgb = rgb(line)
        shp.line.width = Pt(lw)
    else:
        shp.line.fill.background()
    return shp


def cell_borders(cell, color=LINE, width_pt=1.0):
    """Visible cell grid: python-pptx omits borders on a plain table."""
    tcPr = cell._tc.get_or_add_tcPr()
    for tag in ("a:lnL", "a:lnR", "a:lnT", "a:lnB", "a:lnTlToBr", "a:lnBlToTr"):
        for el in tcPr.findall(qn(tag)):
            tcPr.remove(el)
    for i, tag in enumerate(("a:lnL", "a:lnR", "a:lnT", "a:lnB")):
        tcPr.insert(i, parse_xml(
            '<%s %s w="%d" cap="flat" cmpd="sng" algn="ctr">'
            '<a:solidFill><a:srgbClr val="%s"/></a:solidFill>'
            '<a:prstDash val="solid"/></%s>'
            % (tag, nsdecls("a"), int(width_pt * 12700), color, tag)))


def text(slide, s, x, y, w, h, family=BODYS, pt=16, color=INK, bold=False,
         align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, spacing=1.12, after=0,
         wrap=True, check_fit=True, tag="", record=True):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = wrap
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for i, line in enumerate(s.split("\n")):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = spacing
        p.space_after = Pt(after)
        p.space_before = Pt(0)
        run = p.add_run()
        run.text = line
        run.font.name = family
        run.font.size = Pt(pt)
        run.font.bold = bold
        run.font.color.rgb = rgb(color)
    if check_fit:
        check(s, family, bold, pt, w, h, tag or s[:24])
    if record:
        _txt_rects[_cur[0]].append((x, y, w, h, tag or s[:18]))
    return tb


def corner_marks(slide, color):
    L, ins = 0.42, 0.4
    for (x, y, dx, dy) in [(ins, ins, 1, 1), (W - ins, ins, -1, 1),
                           (ins, H - ins, 1, -1), (W - ins, H - ins, -1, -1)]:
        rect(slide, x if dx > 0 else x - L, y, L, 0.012, fill=color)
        rect(slide, x, y if dy > 0 else y - L, 0.012, L, fill=color)


def grid(slide, color, step=0.72):
    x = 0.0
    while x <= W + 0.001:
        rect(slide, x, 0, 0.008, H, fill=color)
        x += step
    y = 0.0
    while y <= H + 0.001:
        rect(slide, 0, y, W, 0.008, fill=color)
        y += step


def footer(slide, dark):
    _slide_no[0] += 1
    c = STEEL300 if dark else STEEL500
    text(slide, "Топливо для инноваций", ML, H - 0.58, 6.0, 0.3, family=BODYS, pt=9,
         color=c, check_fit=False, tag="footer", record=False)
    text(slide, f"{_slide_no[0]:02d} / {{TOTAL}}", W - MR - 1.6, H - 0.58, 1.6, 0.3,
         family=MONO, pt=9, color=c, align=PP_ALIGN.RIGHT, check_fit=False, tag="footer", record=False)


def kicker(slide, s, dark=False, y=0.62):
    text(slide, s, ML, y, CW, 0.3, family=BODYS, pt=12,
         color=(STEEL300 if dark else STEEL500), check_fit=False)


def title(slide, s, color=INK, y=0.96, size=33, w=CW, h=1.5):
    text(slide, s, ML, y, w, h, family=DISPLAY, pt=size, color=color, bold=True,
         spacing=1.02, tag="title")


def light_base(k):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    _cur[0] += 1
    bg(s, PAPER)
    corner_marks(s, LINE)
    footer(s, False)
    if k:
        kicker(s, k)
    return s


def dark_base():
    s = prs.slides.add_slide(prs.slide_layouts[6])
    _cur[0] += 1
    bg(s, STAGE)
    grid(s, STAGE_GRID, step=0.74)
    corner_marks(s, STAGE_LINE)
    footer(s, True)
    return s


def stat(slide, big, label, x, y, w=2.4, dark=False):
    text(slide, big, x, y, w, 0.9, family=DISPLAY, pt=40, color=(WHITE if dark else INK),
         bold=True, spacing=1.0, tag="stat-big")
    text(slide, label, x, y + 1.0, w, 0.6, family=BODYS, pt=13,
         color=(STEEL300 if dark else STEEL500), spacing=1.15, tag="stat-label")


def glyph(slide, kind, cx, cy, size, color, dark=True):
    s = size
    x, y = cx - s / 2, cy - s / 2
    fillc = STAGE2 if dark else WHITE
    if kind == "bolt":
        rect(slide, x, y, s, s, fill=fillc, line=color, lw=2.2, shape=MSO_SHAPE.HEXAGON)
        rect(slide, cx - s * 0.10, cy - s * 0.10, s * 0.20, s * 0.20, line=color, lw=1.8, shape=MSO_SHAPE.OVAL)
    elif kind == "gear":
        shp = getattr(MSO_SHAPE, "GEAR_6", MSO_SHAPE.OVAL)
        rect(slide, x, y, s, s, fill=fillc, line=color, lw=2.2, shape=shp)
        rect(slide, cx - s * 0.13, cy - s * 0.13, s * 0.26, s * 0.26, line=color, lw=1.8, shape=MSO_SHAPE.OVAL)
    elif kind == "piston":
        rect(slide, cx - s * 0.26, y, s * 0.52, s * 0.30, fill=fillc, line=color, lw=2.2)
        rect(slide, cx - s * 0.05, cy - s * 0.05, s * 0.10, s * 0.40, fill=color)
        rect(slide, cx - s * 0.14, cy + s * 0.34, s * 0.28, s * 0.28, line=color, lw=2.0, shape=MSO_SHAPE.OVAL)
    elif kind == "bearing":
        rect(slide, x, y, s, s, fill=fillc, line=color, lw=3.0, shape=MSO_SHAPE.DONUT)
    elif kind == "filter":
        rect(slide, cx - s * 0.34, y, s * 0.68, s, fill=fillc, line=color, lw=2.2)
        for i in range(1, 4):
            rect(slide, cx - s * 0.34 + s * 0.68 * i / 4.0, y + 0.02, 0.012, s - 0.04, fill=color)


def pic_fit(slide, name, x, y, w, h):
    path = os.path.join(IMG, name)
    if not os.path.exists(path):
        MISSING.append(name)
        rect(slide, x - 0.16, y - 0.16, w + 0.32, h + 0.32, fill=WHITE, line=LINE)
        text(slide, f"Нет файла: {name}", x, y + h / 2 - 0.2, w, 0.4,
             align=PP_ALIGN.CENTER, color=DANGER, check_fit=False)
        return
    rect(slide, x - 0.16, y - 0.16, w + 0.32, h + 0.32, fill=WHITE, line=LINE)
    _pic_rects[_cur[0]].append((x - 0.16, y - 0.16, w + 0.32, h + 0.32, name))
    with Image.open(path) as im:
        iw, ih = im.size
    sc = min(w / iw, h / ih)
    nw, nh = iw * sc, ih * sc
    slide.shapes.add_picture(path, Inches(x + (w - nw) / 2), Inches(y + (h - nh) / 2),
                             Inches(nw), Inches(nh))


def notes(slide, s):
    slide.notes_slide.notes_text_frame.text = s


# =====================================================================
# 1. Обложка
s = dark_base()
text(s, "Кейс №57 · Горьковский автомобильный завод", ML, 0.8, CW, 0.3, family=BODYS, pt=13,
     color=STEEL300, check_fit=False)
rect(s, ML, 1.58, 0.22, 0.22, fill=FUEL)
text(s, "Топливо\nдля инноваций", ML + 0.42, 1.42, 10.0, 2.6, family=DISPLAY, pt=54,
     color=WHITE, bold=True, spacing=0.98, tag="cover-title")
text(s, "Когнитивный тренажёр для тренировки памяти", ML + 0.44, 4.28, 9.2, 0.5, family=BODYS,
     pt=19, color=STEEL300, tag="cover-sub")
text(s, "декабрь 2026 · Груздев Е., Гулунов М.", ML + 0.44, 4.92, 8.0, 0.4, family=BODYS,
     pt=13, color=STEEL500)
px = ML + 0.44
for kind, col, nm in [("bolt", PART_BLUE, "Болт"), ("gear", PART_YELLOW, "Шестерня"),
                      ("piston", PART_GREEN, "Поршень"), ("bearing", PART_TEAL, "Подшипник"),
                      ("filter", PART_RED, "Фильтр")]:
    glyph(s, kind, px + 0.36, 6.05, 0.62, col, dark=True)
    text(s, nm, px, 6.48, 0.86, 0.3, pt=10, color=STEEL300, align=PP_ALIGN.CENTER, check_fit=False)
    px += 1.02
text(s, "57", 8.2, 1.0, 5.0, 4.4, family=DISPLAY, pt=250, color=STAGE_GRID, bold=True,
     align=PP_ALIGN.RIGHT, spacing=0.9, wrap=False, check_fit=False, record=False)
notes(s, "Приветствие: кейс №57, тренажёр памяти «Топливо для инноваций». Коротко: что это и зачем.")

# 2. Проблема
s = light_base("Проблема")
title(s, "Мозг перегружен,\nпамять страдает первой")
text(s, "Информационная перегрузка, уведомления и частая смена задач снижают концентрацию. "
       "Забываются детали, порядок действий и то, где что лежало. Короткого инструмента, "
       "чтобы поддержать память, почти нет.", ML, 2.62, 6.9, 1.7, pt=17, color=INK2, tag="s2-body")
rect(s, 8.15, 1.55, 4.35, 4.0, fill=WHITE, line=LINE)
text(s, "Нейропластичность", 8.5, 1.95, 3.7, 0.5, family=DISPLAY, pt=20, color=BLUE, bold=True)
text(s, "Мозг меняется под нагрузкой. Регулярная короткая тренировка помогает поддерживать память. "
       "Это не лечение и не «прокачка IQ».", 8.5, 2.6, 3.7, 2.4, pt=15, color=INK2, tag="s2-note")
text(s, "три грани памяти", 8.5, 4.95, 3.7, 0.4, family=BODYS, pt=12, color=STEEL500, check_fit=False)
notes(s, "Проблема из ТЗ: перегрузка, усталость, падение памяти. Опора — нейропластичность.")

# 3. Идея
s = light_base("Идея")
title(s, "Спортзал для памяти\nна три минуты", w=11.0)
text(s, "Короткая сессия между задачами, без регистрации и без отправки данных на сервер. "
       "После тренировки видно, как растёт число.", ML, 2.72, 8.6, 1.2, pt=17, color=INK2, tag="s3-body")
stat(s, "2-4", "минуты на сессию", ML, 4.35)
stat(s, "3", "упражнения", ML + 2.6, 4.35)
stat(s, "0", "регистраций", ML + 5.2, 4.35)
stat(s, "100", "баллов Lighthouse", ML + 7.8, 4.35)
notes(s, "Идея: тренажёр как спортзал, но для памяти. Три упражнения, короткая сессия.")

# 4. Одна функция
s = light_base("Одна функция")
title(s, "Одна функция: память")
text(s, "ТЗ просит выбрать одну когнитивную функцию. Память подходит лучше всего: у неё есть "
       "признанные методики с чистой метрикой, а рост объёма человек видит сам.",
     ML, 2.45, 6.7, 1.6, pt=16, color=INK2, tag="s4-body")
text(s, "Три грани одной функции", 7.7, 1.62, 4.6, 0.4, family=BODYS, pt=12, color=STEEL500, check_fit=False)


def facet(y, name, desc, col):
    rect(s, 7.7, y, 0.16, 0.16, fill=col)
    text(s, name, 8.0, y - 0.06, 4.3, 0.4, pt=16, color=INK, bold=True, check_fit=False)
    text(s, desc, 8.0, y + 0.32, 4.3, 0.4, pt=12.5, color=STEEL500, check_fit=False)


facet(2.15, "Рабочая", "удержать и сравнить, что было N шагов назад", PART_BLUE)
facet(3.15, "Кратковременная", "запомнить и повторить порядок", PART_GREEN)
facet(4.15, "Зрительно-пространственная", "восстановить, где лежали детали", PART_TEAL)
notes(s, "Функция одна — память. Три упражнения тренируют разные её грани, а не разные функции.")

# 5. Аудитория
s = light_base("Аудитория")
title(s, "Кому это нужно")
rect(s, ML, 2.3, 5.6, 3.1, fill=WHITE, line=LINE)
text(s, "Основная", ML + 0.4, 2.6, 4.8, 0.4, pt=12, color=BLUE, check_fit=False)
text(s, "Сотрудники ГАЗ 25-45 лет", ML + 0.4, 3.04, 4.9, 0.55, family=DISPLAY, pt=17, color=INK, bold=True)
text(s, "Инженеры, офис, производство. Много задач, совещаний и переключений между системами.",
     ML + 0.4, 3.72, 4.8, 1.3, pt=15, color=INK2, tag="s5a")
rect(s, 6.95, 2.3, 5.55, 3.1, fill=WHITE, line=LINE)
text(s, "Вторичная", 7.35, 2.6, 4.7, 0.4, pt=12, color=STEEL500, check_fit=False)
text(s, "Школьники, студенты, жюри", 7.35, 3.04, 4.9, 0.55, family=DISPLAY, pt=17, color=INK, bold=True)
text(s, "Демо-режим: правило понятно за полминуты, вход без регистрации.",
     7.35, 3.72, 4.7, 1.0, pt=15, color=INK2, tag="s5b")
notes(s, "Аудитория из ТЗ и вторичная аудитория ярмарки кейсов.")

# 6. Исследование: конкуренты
s = light_base("Исследование")
title(s, "Что уже есть на рынке", size=30)
rows = [
    ["Тренажёр", "Что хорошо", "Что улучшить", "Что возвращает"],
    ["Lumosity", "Библиотека игр, адаптивная сложность, ежедневная сессия", "Не всегда ясно, какая память тренируется; часть за подпиской", "Серия дней, челленджи"],
    ["NeuroNation", "Научная подача, персональные курсы", "Сухой интерфейс, пейволл", "Курс и статистика"],
    ["Peak", "Полированный мобайл, короткие сессии", "Мало глубины, подписка", "Ежедневные сессии, серии"],
    ["Викиум", "Русский язык, курсы на память", "Устаревшая подача, много монетизации", "Курсы, рейтинги"],
    ["n-back-приложения", "Признанная методика, честные метрики", "Голый интерфейс, слабый онбординг", "Рост уровня N"],
]
tw = [2.2, 3.5, 3.55, 2.35]
gt = s.shapes.add_table(len(rows), 4, Inches(ML), Inches(1.95), Inches(sum(tw)), Inches(0.5 * len(rows)))
tbl = gt.table
for i, cw in enumerate(tw):
    tbl.columns[i].width = Inches(cw)
tbl.rows[0].height = Inches(0.5)
for r in range(1, len(rows)):
    tbl.rows[r].height = Inches(0.72)
for r, row in enumerate(rows):
    for c, val in enumerate(row):
        cell = tbl.cell(r, c)
        cell.margin_left = Inches(0.12)
        cell.margin_right = Inches(0.1)
        cell.margin_top = Inches(0.05)
        cell.margin_bottom = Inches(0.05)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.fill.solid()
        if r == 0:
            cell.fill.fore_color.rgb = rgb(BLUE)
        elif r % 2 == 0:
            cell.fill.fore_color.rgb = rgb(PAPER)
        else:
            cell.fill.fore_color.rgb = rgb(WHITE)
        cell_borders(cell, color=STEEL300, width_pt=0.75)
        tf = cell.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.line_spacing = 1.02
        run = p.add_run()
        run.text = val
        run.font.name = BODYS
        run.font.size = Pt(10.5 if r else 11)
        run.font.bold = (r == 0) or (c == 0)
        run.font.color.rgb = rgb(WHITE if r == 0 else (INK if c == 0 else INK2))
        if r and c > 0:
            check(val, BODYS, False, 10.5, tw[c] - 0.25, 0.62, f"table-{r}-{c}")
notes(s, "Прямой ответ на вопрос ТЗ: что хорошо, что улучшить и что возвращает пользователя.")

# 7. Выводы -> принципы
s = light_base("Выводы исследования")
title(s, "Что берём в работу")
principles = [
    ("01", "Короткая сессия важнее длинной программы."),
    ("02", "Понятный отчёт важнее рейтинга без объяснения."),
    ("03", "Правило n-back нужно объяснить, иначе оно не читается."),
    ("04", "Серия дней возвращает, если не наказывает за пропуск."),
    ("05", "Русский язык и локальная метафора выигрывают у переводных интерфейсов."),
]
yy = 2.15
for num, txt in principles:
    text(s, num, ML, yy, 0.8, 0.4, family=MONO, pt=14, color=FUEL, check_fit=False)
    text(s, txt, ML + 0.9, yy - 0.04, 10.6, 0.5, pt=17, color=INK, tag="princ")
    yy += 0.92
notes(s, "Пять принципов, которые прямо выросли из конкурентного анализа.")

# 8. Метафора (dark)
s = dark_base()
kicker(s, "Метафора", dark=True)
title(s, "Смена на конвейере", color=WHITE)
text(s, "Игрок работает оператором контроля качества и держит в голове детали, порядок и раскладку. "
       "Материал один на все упражнения: пять типов деталей.",
     ML, 2.6, 10.5, 1.0, pt=16, color=STEEL300, tag="s8-body")
tx = ML
for kind, col, nm, shp in [("bolt", PART_BLUE, "Болт", "шестигранник"),
                           ("gear", PART_YELLOW, "Шестерня", "зубчатый круг"),
                           ("piston", PART_GREEN, "Поршень", "цилиндр и шток"),
                           ("bearing", PART_TEAL, "Подшипник", "кольцо с шариками"),
                           ("filter", PART_RED, "Фильтр", "гофра")]:
    rect(s, tx, 4.0, 2.16, 2.05, fill=STAGE2, line=STAGE_LINE)
    glyph(s, kind, tx + 1.08, 4.78, 0.95, col, dark=True)
    text(s, nm, tx + 0.12, 5.42, 1.92, 0.35, pt=15, color=WHITE, bold=True, align=PP_ALIGN.CENTER, check_fit=False)
    text(s, shp, tx + 0.12, 5.74, 1.92, 0.28, pt=10, color=STEEL500, align=PP_ALIGN.CENTER, check_fit=False)
    tx += 2.32
notes(s, "Метафора конвейера ГАЗ. Пять деталей — общий визуальный материал.")

# 9. Партия
s = light_base("Упражнение 1 · рабочая память")
title(s, "Партия", size=36)
text(s, "Детали идут через контрольную точку по одной. Нужно решить, совпадает ли текущая "
       "с той, что была N шагов назад.", ML, 2.35, 5.6, 1.4, pt=16, color=INK2, tag="s9-body")
text(s, "Сложность растёт сама", ML, 3.9, 5.2, 0.4, pt=12, color=STEEL500, check_fit=False)
text(s, "1-back, 2-back, 3-back, когда точность держится от 80%.",
     ML, 4.3, 5.5, 0.8, pt=15, color=INK, tag="s9-grow")
text(s, "Клавиши ← → или F / J. Тридцать проб за сессию.", ML, 5.2, 5.6, 0.5,
     family=MONO, pt=12, color=STEEL500, check_fit=False)
pic_fit(s, "03-partiya.jpeg", 6.75, 2.2, 5.5, 3.5)
text(s, "Рисунок 1. Партия: n-back на ленте конвейера", 6.75, 6.0, 5.5, 0.3, pt=10,
     color=STEEL500, check_fit=False)
notes(s, "Рабочая память: n-back. Сравнить текущую деталь с той, что была N шагов назад.")

# 10. Сборка
s = light_base("Упражнение 2 · кратковременная память")
title(s, "Сборка", size=36)
text(s, "Детали вспыхивают по одной. Повторите порядок, в котором они появились.",
     ML, 2.35, 5.6, 1.0, pt=16, color=INK2, tag="s10-body")
text(s, "Длина растёт с каждым успехом", ML, 3.6, 5.5, 0.4, pt=12, color=STEEL500, check_fit=False)
text(s, "Старт с трёх деталей, максимум восемь. Ошибка не сбрасывает в ноль, а повторяет ту же длину.",
     ML, 4.0, 5.6, 1.0, pt=15, color=INK, tag="s10-grow")
text(s, "Клавиши 1-5, Backspace убирает последнюю.", ML, 5.2, 5.6, 0.5,
     family=MONO, pt=12, color=STEEL500, check_fit=False)
pic_fit(s, "04-sborka.jpeg", 6.75, 2.2, 5.5, 3.5)
text(s, "Рисунок 2. Сборка: запоминание порядка деталей", 6.75, 6.0, 5.5, 0.3, pt=10,
     color=STEEL500, check_fit=False)
notes(s, "Кратковременная память на порядок: span-тест с деталями.")

# 11. Раскладка
s = light_base("Упражнение 3 · зрительно-пространственная память")
title(s, "Раскладка", size=36)
text(s, "На сетке ненадолго появляются детали. Отметьте, где они были, и нажмите «Проверить».",
     ML, 2.35, 5.6, 1.2, pt=16, color=INK2, tag="s11-body")
text(s, "Сетка и число деталей растут", ML, 3.85, 5.6, 0.4, pt=12, color=STEEL500, check_fit=False)
text(s, "От 3×3 к 4×4, от трёх деталей к восьми. Метку можно снять до проверки, "
       "случайный тап не считается ошибкой.", ML, 4.25, 5.6, 1.0, pt=15, color=INK, tag="s11-grow")
text(s, "Tab и Space или стрелки. Enter проверяет.", ML, 5.35, 5.6, 0.5,
     family=MONO, pt=12, color=STEEL500, check_fit=False)
pic_fit(s, "05-raskladka.jpeg", 6.75, 2.2, 5.5, 3.5)
text(s, "Рисунок 3. Раскладка: сетка позиций и кнопка проверки", 6.75, 6.0, 5.5, 0.3, pt=10,
     color=STEEL500, check_fit=False)
notes(s, "Зрительно-пространственная память: объект-место.")

# 12. Тренировка дня
s = light_base("Режим")
title(s, "Тренировка дня")
text(s, "Три упражнения подряд за одну сессию. Сложность поднимается при точности от 80% "
       "и опускается при ошибках, чтобы тренировка не превращалась в наказание.",
     ML, 2.5, 7.0, 1.4, pt=16, color=INK2, tag="s12-body")
text(s, "Это одна функция, а не батарея разных: все три упражнения тренируют память.",
     ML, 4.15, 7.0, 0.8, pt=15, color=STEEL500, tag="s12-note")
pic_fit(s, "02-exercises.jpeg", 8.5, 1.5, 2.05, 4.3)
text(s, "Рисунок 4. Выбор упражнения и тренировка дня", 8.0, 6.1, 3.2, 0.3, pt=10,
     color=STEEL500, align=PP_ALIGN.CENTER, check_fit=False)
notes(s, "Тренировка дня и адаптивная сложность.")

# 13. Метрики
s = light_base("Прогресс")
title(s, "Видно, что растёт")
text(s, "У каждого упражнения свой рекорд: уровень N, длина последовательности, число позиций. "
       "Вместе они дают индекс памяти от 0 до 100. История хранится в браузере.",
     ML, 2.4, 6.4, 1.4, pt=16, color=INK2, tag="s13-body")
text(s, "Объём памяти важнее скорости. Время ответа показываем, но не делаем из него цель.",
     ML, 4.05, 6.2, 1.0, pt=15, color=STEEL500, tag="s13-note")
pic_fit(s, "07-progress.jpeg", 8.35, 1.45, 2.3, 4.4)
text(s, "Рисунок 5. Прогресс: рекорды, индекс памяти, история", 7.8, 6.12, 3.4, 0.3, pt=10,
     color=STEEL500, align=PP_ALIGN.CENTER, check_fit=False)
notes(s, "Метрики: объём памяти и индекс. Цель — рост числа, а не магический рейтинг.")

# 14. Технологии и качество
s = light_base("Как устроено")
title(s, "Без сборки и без сервера")
text(s, "HTML, CSS и ES-модули. Нет npm, фреймворков и бэкенда. Прогресс и настройки лежат "
       "в localStorage, данные никуда не отправляются.", ML, 2.35, 7.2, 1.1, pt=16, color=INK2, tag="s14-body")
text(s, "Доступность", ML, 3.7, 5.0, 0.4, pt=12, color=STEEL500, check_fit=False)
text(s, "Клавиатура, видимый фокус, контраст AA, «меньше движения», звук выключен по умолчанию. "
       "Цвет не единственный носитель смысла: у деталей есть силуэт и подпись.",
     ML, 4.1, 7.2, 1.4, pt=15, color=INK, tag="s14-a11y")
text(s, "Lighthouse на живой версии", 8.3, 2.35, 4.2, 0.4, pt=12, color=STEEL500, check_fit=False)
for i, (val, label) in enumerate([("100", "доступность"), ("100", "стандарты"), ("100", "разметка")]):
    yy = 2.85 + i * 0.62
    text(s, val, 8.3, yy, 1.1, 0.5, family=DISPLAY, pt=24, color=INK, bold=True, check_fit=False)
    text(s, label, 9.5, yy + 0.12, 2.9, 0.4, pt=14, color=INK2, check_fit=False)
text(s, "360-1440 px · без переполнений", 8.3, 4.75, 4.2, 0.4, family=MONO, pt=12, color=INK2, check_fit=False)
notes(s, "Zero-build, localStorage, доступность и оценки Lighthouse.")

# 15. Апробация
s = light_base("Апробация")
title(s, "Проверяем на людях")
text(s, "Участник проходит онбординг без подсказок и одно упражнение. Смотрим, понял ли он правило, "
       "где запнулся, что пришлось объяснять и хочет ли вернуться.",
     ML, 2.4, 7.0, 1.3, pt=16, color=INK2, tag="s15-body")
text(s, "Отдельно идёт опрос: что мешает работать, сколько времени человек готов тратить "
       "на тренировку и что вернуло бы его на следующую сессию.",
     ML, 3.95, 7.0, 1.2, pt=15, color=STEEL500, tag="s15-note")
rect(s, 8.15, 1.9, 4.35, 3.6, fill=WHITE, line=LINE)
text(s, "Ориентиры", 8.5, 2.2, 3.7, 0.4, pt=12, color=BLUE, check_fit=False)
text(s, "5-10 участников", 8.5, 2.62, 3.7, 0.4, pt=15, color=INK, bold=True, check_fit=False)
text(s, "от 70% понимают правило", 8.5, 3.2, 3.7, 0.4, pt=14, color=INK2, check_fit=False)
text(s, "от 60% хотят вернуться", 8.5, 3.85, 3.7, 0.4, pt=14, color=INK2, check_fit=False)
text(s, "Итоговые цифры вносим после обработки ответов.", 8.5, 4.55, 3.7, 0.7, pt=12, color=STEEL500, tag="s15-t2")
notes(s, "Методика апробации и опроса. Цифры не выдумываем: вносим после сессии.")

# 16. Результат
s = light_base("Результат")
title(s, "Что уже работает")
stat(s, "3", "упражнения", ML, 2.5, w=2.4)
stat(s, "2-4", "минуты", ML + 2.7, 2.5, w=2.4)
stat(s, "0", "регистраций", ML + 5.4, 2.5, w=2.4)
stat(s, "100", "доступность", ML + 8.1, 2.5, w=2.4)
text(s, "Живой прототип, исследование и отчёт готовы. Тренажёр открывается по ссылке и работает без установки.",
     ML, 4.35, 11.5, 0.9, pt=17, color=INK2, tag="s16-body")
text(s, "https://leistdev.github.io/GAZ-Project/", ML, 5.35, 11.5, 0.5, family=MONO, pt=18,
     color=FUEL, check_fit=False)
notes(s, "Что уже сделано: работающий прототип, исследование, отчёт. Ссылка на живую версию.")

# 17. Ограничения
s = light_base("Честно")
title(s, "Чего мы не обещаем")
text(s, "Это учебный проект, а не медицинский инструмент. Мы не пишем «лечит» и «повышает IQ».",
     ML, 2.5, 10.8, 0.8, pt=17, color=INK, tag="s17-a")
text(s, "Перенос тренировки памяти в рабочую деятельность требует отдельного исследования, "
       "а выборка на апробации небольшая. Поэтому говорим о поддержании памяти, а не о гарантии результата.",
     ML, 3.6, 10.8, 1.4, pt=16, color=INK2, tag="s17-b")
notes(s, "Ограничения и научная аккуратность: без медицинских обещаний.")

# 18. Дальше
s = light_base("Дальше")
title(s, "Куда развиваем")
plans = ["Больше упражнений и сценариев тренировки", "Апробация на большей выборке",
         "Точнее настроить адаптацию сложности", "Встроить тренажёр в программы Академии ГАЗ"]
yy = 2.3
for i, txt in enumerate(plans, 1):
    text(s, f"{i:02d}", ML, yy, 0.8, 0.4, family=MONO, pt=15, color=FUEL, check_fit=False)
    text(s, txt, ML + 0.9, yy - 0.04, 10.6, 0.5, pt=18, color=INK, check_fit=False)
    yy += 0.92
notes(s, "Планы развития: упражнения, выборка, адаптация и интеграция в Академию ГАЗ.")

# 19. Финал
s = dark_base()
text(s, "Спасибо", ML, 2.0, 11.0, 1.6, family=DISPLAY, pt=64, color=WHITE, bold=True,
     spacing=1.0, check_fit=False)
text(s, "Топливо для инноваций · кейс №57 · ГАЗ", ML, 3.9, 11.0, 0.5, pt=18, color=STEEL300, check_fit=False)
text(s, "https://leistdev.github.io/GAZ-Project/", ML, 4.7, 11.0, 0.6, family=MONO, pt=20,
     color=FUEL, check_fit=False)
text(s, "Спасибо. Готовы ответить на вопросы.", ML, 5.7, 11.0, 0.5, pt=15,
     color=STEEL500, check_fit=False)
notes(s, "Финальный слайд: ссылка на тренажёр и контакт для вопросов.")

def _inter(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return ax < bx + bw and bx < ax + aw and ay < by + bh and by < ay + ah


for _pid in sorted(_pic_rects):
    for _pr in _pic_rects[_pid]:
        for _tr in _txt_rects.get(_pid, []):
            if _tr[4] in ("title", "kicker", "footer"):
                continue
            if _inter(_pr[:4], _tr[:4]):
                _warnings.append(f"OVERLAP slide {_pid}: text {_tr[4]!r} over image {_pr[4]}")
for _pid, _items in _txt_rects.items():
    for (_x, _y, _w, _h, _tag) in _items:
        if _tag == "footer":
            continue
        if _x < 0.3 or _y < 0.28 or _x + _w > W - 0.3 or _y + _h > H - 0.28:
            _warnings.append(f"OUT-OF-BOUNDS slide {_pid}: {_tag!r} ({_x:.2f},{_y:.2f})")

total_slides = len(prs.slides)
for slide in prs.slides:
    for shape in slide.shapes:
        if shape.has_text_frame and "{TOTAL}" in shape.text_frame.text:
            for paragraph in shape.text_frame.paragraphs:
                for run in paragraph.runs:
                    if "{TOTAL}" in run.text:
                        run.text = run.text.replace("{TOTAL}", str(total_slides))

if MISSING and "--allow-missing" not in sys.argv:
    print("ОШИБКА: не найдены изображения:", ", ".join(MISSING), file=sys.stderr)
    print("Запустите с --allow-missing, если нужно собрать без них.", file=sys.stderr)
    sys.exit(2)

_tmp = OUT + ".building"
prs.save(_tmp)
try:
    os.replace(_tmp, OUT)
    print("SAVED", OUT)
except (PermissionError, OSError) as exc:
    print("НЕ УДАЛОСЬ ЗАПИСАТЬ", OUT, "— файл занят:", exc)
    print("Новая версия сохранена как:", _tmp)
    print("Закройте presentation.pptx и запустите сборку снова.")
print("SLIDES", len(prs.slides._sldIdLst))
if _warnings:
    print("--- WARNINGS", len(_warnings), "---")
    for w in _warnings:
        print(w)
else:
    print("NO OVERFLOW WARNINGS")