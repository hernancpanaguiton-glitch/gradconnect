"""Builds docs/manuscript/testing-kit/Testing-Tally-Sheet.xlsx: enter each tester's ratings and it
computes the counts, weighted means and interpretations for Tables 52 (Alpha) and 53 (Acceptance).
Usage: python testing-tally.py [output.xlsx]"""
import sys
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as col
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent / 'testing-kit' / 'Testing-Tally-Sheet.xlsx'
F = 'Times New Roman'
FONT, BOLD, GREY = Font(name=F, size=11), Font(name=F, size=11, bold=True), Font(name=F, size=11, italic=True, color='808080')
TITLE = Font(name=F, size=14, bold=True)
HEAD_FILL, INPUT_FILL = PatternFill('solid', fgColor='D9D9D9'), PatternFill('solid', fgColor='FFFF00')
thin = Side(style='thin', color='999999'); BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
WRAP = Alignment(wrap_text=True, vertical='top')

ALPHA = [('Graphical User Interface (GUI)', ['Consistency', 'Reusability', 'Forgiveness and Tolerance', 'Simplicity',
                                             'Readability', 'Clarity', 'Flexibility', 'User-friendliness']),
         ('System Performance', ['Conformance to the Requirements', 'Conformance to the Objectives', 'Efficiency',
                                 'Security', 'Integrity', 'Overall Impression'])]
ALPHA_LEVELS = ['Poor', 'Fair', 'Good', 'Very Good']
ALPHA_SCALE = [(3.26, 'Very Good'), (2.51, 'Good'), (1.76, 'Fair'), (1.00, 'Poor')]
ACC = ['Functionality', 'Robustness', 'User Interface/Experience', 'Operational', 'Security', 'Overall']
ACC_LEVELS = ['Poor', 'Fair', 'Good', 'Very Good', 'Excellent']
ACC_SCALE = [(4.21, 'Excellent'), (3.41, 'Very Good'), (2.61, 'Good'), (1.81, 'Fair'), (1.00, 'Poor')]
ROLES = ['Graduate Student', 'Alumni', 'Industry Partner', 'Alumni Affairs Office', 'Student Affairs Office',
         'Department Head', 'Admin']

def put(ws, ref, value, font=FONT, fill=None, fmt=None, box=True, wrap=False):
    c = ws[ref]; c.value = value; c.font = font
    if fill: c.fill = fill
    if fmt: c.number_format = fmt
    if box: c.border = BOX
    if wrap: c.alignment = WRAP
    return c

def interp(ref, scale):
    """Nested IF over the scale's lower bounds, compared at two decimals as reported."""
    expr = f'"{scale[-1][1]}"'
    for low, name in reversed(scale[:-1]):
        expr = f'IF(ROUND({ref},2)>={low},"{name}",{expr})'
    return f'=IF({ref}="","",{expr})'

def weighted(counts, n):
    terms = '+'.join(f'{c}*{i}' for i, c in enumerate(counts, 1))
    return f'=IF({n}=0,"",({terms})/{n})'

def rating_sheet(ws, title, first_cols, criteria, levels, scale, rows, example):
    """Input grid (yellow) at rows 6.., one example row (grey, not counted), then the summary table."""
    put(ws, 'A1', title, TITLE, box=False)
    put(ws, 'A2', 'Fill in the yellow cells only, one row per tester. Choose each rating from the drop-down list.',
        GREY, box=False)
    heads = first_cols + criteria
    for j, h in enumerate(heads, 1):
        put(ws, f'{col(j)}3', h, BOLD, HEAD_FILL, wrap=True)
        put(ws, f'{col(j)}4', example[j - 1], GREY)
    put(ws, 'A5', '↑ example of the format; not counted. Enter testers below.', GREY, box=False)
    first, last = 6, 5 + rows
    for r in range(first, last + 1):
        for j in range(1, len(heads) + 1):
            put(ws, f'{col(j)}{r}', None, fill=INPUT_FILL)
    k = len(first_cols)
    dv = DataValidation(type='list', formula1='"%s"' % ','.join(levels), allow_blank=True,
                        error='Choose a rating from the list.', showErrorMessage=True)
    ws.add_data_validation(dv); dv.add(f'{col(k + 1)}{first}:{col(k + len(criteria))}{last}')
    ws.column_dimensions['A'].width = 34
    for j in range(2, len(heads) + 1):
        ws.column_dimensions[col(j)].width = 15
    ws.row_dimensions[3].height = 45
    ws.freeze_panes = f'{col(k + 1)}{first}'

    s = last + 3
    put(ws, f'A{s}', 'Summary', TITLE, box=False)
    put(ws, f'A{s + 1}', f'Testers entered: ', BOLD, box=False)
    put(ws, f'B{s + 1}', f'=COUNTA(A{first}:A{last})', BOLD, box=False)
    h = s + 2
    for j, name in enumerate(['Criterion', *levels, 'Number of ratings', 'Weighted mean', 'Interpretation'], 1):
        put(ws, f'{col(j)}{h}', name, BOLD, HEAD_FILL, wrap=True)
    out = {}
    for i, crit in enumerate(criteria):
        r = h + 1 + i
        data = f'{col(k + 1 + i)}${first}:{col(k + 1 + i)}${last}'
        put(ws, f'A{r}', crit)
        counts = []
        for j, lv in enumerate(levels):
            ref = f'{col(2 + j)}{r}'
            put(ws, ref, f'=COUNTIF({data},"{lv}")'); counts.append(ref)
        n = f'{col(2 + len(levels))}{r}'
        put(ws, n, f'=SUM({counts[0]}:{counts[-1]})')
        wm = f'{col(3 + len(levels))}{r}'
        put(ws, wm, weighted(counts, n), fmt='0.00')
        put(ws, f'{col(4 + len(levels))}{r}', interp(wm, scale))
        out[crit] = r
    return h, out, col(3 + len(levels)), col(4 + len(levels))

def mean_row(ws, r, label, wm_col, interp_col, rows, scale):
    put(ws, f'A{r}', label, BOLD)
    ref = f'{wm_col}{r}'
    put(ws, ref, f'=IFERROR(AVERAGE({wm_col}{rows[0]}:{wm_col}{rows[-1]}),"")', BOLD, fmt='0.00')
    put(ws, f'{interp_col}{r}', interp(ref, scale), BOLD)

wb = Workbook()
how = wb.active; how.title = 'How to use'
lines = [
    ('GradConnect testing tally sheet', TITLE),
    ('Fill in only the yellow cells. Everything else is calculated.', FONT),
    ('', FONT),
    ('Alpha sheet (Table 52): one row per researcher, coded R1 to R4. Choose each rating: Poor, Fair, Good or Very Good.', FONT),
    ('Acceptance sheet (Table 53): one row per tester, coded A01, A02 and so on. Choose the role and each rating: Poor, Fair, Good, Very Good or Excellent.', FONT),
    ('Ratings from the Google Form can be pasted in as they are: the form records the same words.', FONT),
    ('Use codes, not names. The signed paper forms stay with the Project Manager.', FONT),
    ('', FONT),
    ('Each sheet\'s Summary gives, for each criterion: the count of each rating, the number of ratings, the weighted mean and its interpretation.', FONT),
    ('Weighted mean = (1 × Poor + 2 × Fair + 3 × Good + 4 × Very Good + 5 × Excellent) ÷ number of ratings. Alpha has no Excellent.', FONT),
    ('The interpretation ranges are on the Scales sheet. The Acceptance ranges are those of Table 3 of the manuscript.', FONT),
    ('Row 4 of each sheet is an example of the format and is not counted.', FONT),
]
for i, (t, f) in enumerate(lines, 1):
    put(how, f'A{i}', t, f, box=False)
how.column_dimensions['A'].width = 130

alpha = wb.create_sheet('Alpha')
crit = [c for _, cs in ALPHA for c in cs]
h, rows, wm, it = rating_sheet(alpha, 'Alpha Testing ratings (Table 52)', ['Tester code'], crit, ALPHA_LEVELS,
                               ALPHA_SCALE, 10, ['R1'] + ['Very Good', 'Good'] * 7)
r = h + 1 + len(crit) + 1
gui, perf = ALPHA[0][1], ALPHA[1][1]
mean_row(alpha, r, 'Graphical User Interface (GUI): mean', wm, it, [rows[gui[0]], rows[gui[-1]]], ALPHA_SCALE)
mean_row(alpha, r + 1, 'System Performance: mean', wm, it, [rows[perf[0]], rows[perf[-1]]], ALPHA_SCALE)
mean_row(alpha, r + 2, 'Overall mean (all criteria)', wm, it, [rows[crit[0]], rows[crit[-1]]], ALPHA_SCALE)

acc = wb.create_sheet('Acceptance')
comments = [f'Comment: {a}' for a in ACC]
h, rows, wm, it = rating_sheet(acc, 'Acceptance Testing ratings (Table 53)', ['Tester code', 'Role'], ACC, ACC_LEVELS,
                               ACC_SCALE, 60, ['A01', 'Graduate Student', 'Very Good', 'Good', 'Excellent', 'Very Good', 'Good', 'Very Good'])
# comment columns after the ratings: free text, yellow, not counted
first, last = 6, 65
for j, name in enumerate(comments, 3 + len(ACC)):
    put(acc, f'{col(j)}3', name, BOLD, HEAD_FILL, wrap=True)
    put(acc, f'{col(j)}4', '', GREY)
    acc.column_dimensions[col(j)].width = 28
    for rr in range(first, last + 1):
        put(acc, f'{col(j)}{rr}', None, fill=INPUT_FILL, wrap=True)
role_dv = DataValidation(type='list', formula1='"%s"' % ','.join(ROLES), allow_blank=True,
                         error='Choose a role from the list.', showErrorMessage=True)
acc.add_data_validation(role_dv); role_dv.add(f'B{first}:B{last}')
acc.column_dimensions['B'].width = 24
r = h + 1 + len(ACC) + 1
mean_row(acc, r, 'Overall mean (all attributes)', wm, it, [rows[ACC[0]], rows[ACC[-1]]], ACC_SCALE)

# weighted mean of each attribute for each role, to describe the groups
b = r + 3
put(acc, f'A{b}', 'Weighted mean by role', TITLE, box=False)
for j, name in enumerate(['Role', 'Testers', *ACC], 1):
    put(acc, f'{col(j)}{b + 1}', name, BOLD, HEAD_FILL, wrap=True)
for i, role in enumerate(ROLES):
    rr = b + 2 + i
    put(acc, f'A{rr}', role)
    put(acc, f'B{rr}', f'=COUNTIF($B${first}:$B${last},A{rr})')
    for j, a in enumerate(ACC):
        data = f'{col(3 + j)}${first}:{col(3 + j)}${last}'
        cnt = [f'COUNTIFS($B${first}:$B${last},$A{rr},{data},"{lv}")' for lv in ACC_LEVELS]
        n = '(' + '+'.join(cnt) + ')'
        num = '+'.join(f'{c}*{k}' for k, c in enumerate(cnt, 1))
        put(acc, f'{col(3 + j)}{rr}', f'=IF({n}=0,"",({num})/{n})', fmt='0.00')

sc = wb.create_sheet('Scales')
put(sc, 'A1', 'Interpretation of ratings', TITLE, box=False)
for start, name, scale, top in [(3, 'Alpha Testing (4-point)', ALPHA_SCALE, 4.00), (11, 'Acceptance Testing (5-point, as Table 3)', ACC_SCALE, 5.00)]:
    put(sc, f'A{start}', name, BOLD, box=False)
    for j, hname in enumerate(['Scale', 'Range', 'Interpretation'], 1):
        put(sc, f'{col(j)}{start + 1}', hname, BOLD, HEAD_FILL)
    hi = top
    for i, (low, label) in enumerate(scale):
        rr = start + 2 + i
        put(sc, f'A{rr}', len(scale) - i)
        put(sc, f'B{rr}', f'{low:.2f} – {hi:.2f}')
        put(sc, f'C{rr}', label)
        hi = round(low - 0.01, 2)
for c_, w_ in zip('ABC', (10, 16, 18)):
    sc.column_dimensions[c_].width = w_

OUT.parent.mkdir(parents=True, exist_ok=True)
wb.save(OUT)
print('Wrote', OUT)
